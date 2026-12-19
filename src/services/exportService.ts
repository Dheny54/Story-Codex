import JSZip from 'jszip';
import html2canvas from 'html2canvas';
import { Entity, Project, Relation, TimelineEvent, EntityFolder } from '../types/codex';
import { AtlasProjectBundleData } from '../types/atlas';
import { codexDB } from '../db/indexedDB';
import { getRelationCategoryColor, getRelationTypeInfo } from '../utils/relationTypes';
import {
  ALL_NOMEN_DATASET_KEYS,
  NOMEN_COMPANION_ZIP_FILES,
  NOMEN_DATASET_LABELS,
  NomenBackupPayload,
  NomenDatasetKey,
  NomenImportMode,
  commitNomenRestorePlan,
  getSafeLocalStorage,
  prepareNomenRestorePlan,
  readNomenBackupSnapshot,
} from '../nomen/utils/nomenBackupSync';
import {
  CustomDictionaryEntry,
  importCustomDictionarySnapshot,
  loadCustomDictionary,
} from './spellcheckService';

export function escapeHTML(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function sanitizeFilename(name: string): string {
  return (name || 'documento')
    .trim()
    .replace(/[^a-zA-Z0-9_\u00C0-\u00FF\s-]/g, '')
    .replace(/\s+/g, '_') || 'codex_export';
}

export function downloadFile(filename: string, content: string, mimeType: string): void {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      if (document.body.contains(a)) {
        document.body.removeChild(a);
      }
      URL.revokeObjectURL(url);
    }, 1000);
  } catch (err) {
    console.error('Erro ao acionar download de arquivo:', err);
  }
}

/**
 * Generates an encyclopedia/Wikipedia style HTML article for an entity
 */
export function generateEntityPrintableHTML(
  entity: Entity,
  allEntities: Entity[] = [],
  isAuthorMode: boolean = false
): string {
  const entityMap = new Map<string, string>();
  allEntities.forEach((e) => entityMap.set(e.id, e.name));

  // Build Infobox fields (first section or notable key fields)
  const infoboxFields: { label: string; value: string }[] = [];
  infoboxFields.push({ label: 'Categoria', value: ((entity.type || '')).toUpperCase() });
  infoboxFields.push({ label: 'Status Canônico', value: ((entity.status || 'ativo')).toUpperCase() });

  // Scan fields across sections for infobox candidates
  entity.sections.forEach((sec) => {
    if (!isAuthorMode && sec.secrecy === 'autor') return;
    sec.fields.forEach((f) => {
      if (!isAuthorMode && f.secrecy === 'autor') return;
      if (
        f.visible &&
        f.value !== '' &&
        f.value !== null &&
        f.value !== undefined &&
        ['espécie', 'idade', 'origem', 'afiliação', 'ocupação', 'facção', 'título', 'status'].some((k) =>
          f.label.toLowerCase().includes(k)
        )
      ) {
        let displayVal = f.value;
        if (f.type === 'reference') {
          displayVal = entityMap.get(String(f.value)) || f.value;
        } else if (f.type === 'multi-reference' && Array.isArray(f.value)) {
          displayVal = f.value.map((id: string) => entityMap.get(id) || id).join(', ');
        }
        infoboxFields.push({ label: f.label, value: String(displayVal) });
      }
    });
  });

  const infoboxHTML = `
    <aside class="wiki-infobox">
      <div class="infobox-title">${escapeHTML(entity.name)}</div>
      ${
        entity.image
          ? `<div class="infobox-image"><img src="${entity.image}" alt="${escapeHTML(entity.name)}" /></div>`
          : ''
      }
      ${
        entity.subtitle
          ? `<div class="infobox-caption">${escapeHTML(entity.subtitle)}</div>`
          : ''
      }
      <table class="infobox-data">
        <tbody>
          ${infoboxFields
            .map(
              (item) => `
            <tr>
              <th scope="row">${escapeHTML(item.label)}</th>
              <td>${escapeHTML(item.value)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    </aside>
  `;

  const visibleSections = entity.sections.filter(
    (sec) =>
      isAuthorMode ||
      (sec.secrecy !== 'autor' &&
        sec.fields.some(
          (f) =>
            f.visible &&
            f.secrecy !== 'autor' &&
            f.value !== '' &&
            f.value !== null &&
            f.value !== undefined
        ))
  );

  // Table of Contents
  const tocHTML = `
    <nav class="wiki-toc">
      <div class="toc-header">
        <span class="toc-title">Conteúdo</span>
      </div>
      <ul class="toc-list">
        ${visibleSections
          .map(
            (sec, idx) => `
          <li><a href="#sec-${escapeHTML(sec.id)}">${idx + 1}. ${escapeHTML(sec.title)}</a></li>
        `
          )
          .join('')}
        ${entity.authorNotes && isAuthorMode ? `<li><a href="#sec-notas">${visibleSections.length + 1}. Notas do Autor</a></li>` : ''}
      </ul>
    </nav>
  `;

  // Main Sections HTML
  const sectionsHTML = visibleSections
    .map((sec, idx) => {
      const fieldsHTML = sec.fields
        .filter((f) => f.visible && (isAuthorMode || f.secrecy !== 'autor') && f.value !== '' && f.value !== null && f.value !== undefined)
        .map((f) => {
          let displayVal = f.value;
          if (f.type === 'reference') {
            displayVal = entityMap.get(String(f.value)) || f.value;
          } else if (f.type === 'multi-reference' && Array.isArray(f.value)) {
            displayVal = f.value.map((id: string) => entityMap.get(id) || id).join(', ');
          } else if (f.type === 'checkbox') {
            displayVal = f.value ? 'Sim' : 'Não';
          }
          return `
            <div class="wiki-field">
              <strong class="field-label">${escapeHTML(f.label)}:</strong>
              <div class="field-body">${escapeHTML(String(displayVal))}</div>
            </div>
          `;
        })
        .join('');

      return `
        <section id="sec-${escapeHTML(sec.id)}" class="wiki-section">
          <h2 class="section-heading"><span class="mw-headline">${idx + 1}. ${escapeHTML(sec.title)}</span></h2>
          <div class="section-content">
            ${fieldsHTML || '<p class="empty-note">Nenhum detalhe adicional preenchido nesta seção.</p>'}
          </div>
        </section>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>${escapeHTML(entity.name)} — Story Codex</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 15px;
      line-height: 1.65;
      color: #202122;
      background: #f8f9fa;
      padding: 30px 20px;
    }
    .wiki-container {
      max-width: 960px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #a7d7f9;
      border-radius: 4px;
      padding: 36px 40px;
      box-shadow: 0 2px 10px rgba(0,0,0,0.05);
    }
    .first-heading {
      font-family: 'Linux Libertine', Georgia, Times, serif;
      font-size: 32px;
      font-weight: normal;
      border-bottom: 1px solid #a2a9b1;
      padding-bottom: 8px;
      margin-bottom: 6px;
      color: #000;
    }
    .site-sub {
      font-size: 12px;
      color: #54595d;
      margin-bottom: 20px;
    }
    .wiki-infobox {
      float: right;
      width: 300px;
      margin: 0 0 20px 24px;
      border: 1px solid #a2a9b1;
      background: #f8f9fa;
      padding: 10px;
      font-size: 13px;
      line-height: 1.4;
      border-radius: 2px;
    }
    .infobox-title {
      font-weight: bold;
      text-align: center;
      font-size: 15px;
      padding: 6px;
      background: #eaecf0;
      border-bottom: 1px solid #a2a9b1;
      margin: -10px -10px 10px -10px;
    }
    .infobox-image img {
      width: 100%;
      height: auto;
      max-height: 320px;
      object-fit: cover;
      display: block;
      border: 1px solid #ccc;
      margin-bottom: 6px;
    }
    .infobox-caption {
      text-align: center;
      font-size: 12px;
      font-style: italic;
      color: #555;
      margin-bottom: 8px;
    }
    .infobox-data {
      width: 100%;
      border-collapse: collapse;
    }
    .infobox-data th {
      text-align: left;
      vertical-align: top;
      padding: 5px 6px;
      font-weight: 600;
      color: #222;
      border-bottom: 1px solid #eaecf0;
      width: 40%;
    }
    .infobox-data td {
      padding: 5px 6px;
      border-bottom: 1px solid #eaecf0;
      color: #202122;
    }
    .wiki-toc {
      border: 1px solid #a2a9b1;
      background: #f8f9fa;
      padding: 12px 16px;
      display: inline-block;
      min-width: 240px;
      margin-bottom: 24px;
      border-radius: 2px;
    }
    .toc-title {
      font-weight: bold;
      font-size: 13px;
      text-align: center;
      display: block;
      margin-bottom: 8px;
      border-bottom: 1px solid #eaecf0;
      padding-bottom: 4px;
    }
    .toc-list {
      list-style: none;
      font-size: 13px;
    }
    .toc-list li {
      margin-bottom: 4px;
    }
    .toc-list a {
      color: #0645ad;
      text-decoration: none;
    }
    .toc-list a:hover {
      text-decoration: underline;
    }
    .wiki-section {
      margin-top: 26px;
      clear: both;
    }
    .section-heading {
      font-family: 'Linux Libertine', Georgia, Times, serif;
      font-size: 22px;
      font-weight: normal;
      border-bottom: 1px solid #a2a9b1;
      padding-bottom: 4px;
      margin-bottom: 14px;
      color: #000;
    }
    .wiki-field {
      margin-bottom: 14px;
    }
    .field-label {
      font-size: 14px;
      color: #333;
      display: inline-block;
      margin-bottom: 3px;
    }
    .field-body {
      font-size: 15px;
      white-space: pre-wrap;
      color: #222;
    }
    .tag-pill {
      display: inline-block;
      background: #eaecf0;
      color: #333;
      padding: 2px 8px;
      border-radius: 3px;
      font-size: 12px;
      margin-right: 6px;
      margin-top: 6px;
    }
    .wiki-footer {
      margin-top: 50px;
      padding-top: 16px;
      border-top: 1px solid #a2a9b1;
      font-size: 12px;
      color: #72777d;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .wiki-container { border: none; box-shadow: none; padding: 0; }
      .wiki-infobox { width: 260px; }
      @page { margin: 1.5cm; }
    }
  </style>
</head>
<body>
  <article class="wiki-container">
    <h1 class="first-heading">${escapeHTML(entity.name)}</h1>
    <div class="site-sub">De Story Codex, a enciclopédia narrativa livre do seu universo.</div>

    ${infoboxHTML}

    ${tocHTML}

    <div class="wiki-content">
      ${sectionsHTML}

      ${
        entity.authorNotes && isAuthorMode
          ? `
        <section id="sec-notas" class="wiki-section">
          <h2 class="section-heading"><span class="mw-headline">Notas do Autor & Referências</span></h2>
          <div class="field-body" style="font-style: italic; background: #fffbe6; padding: 12px; border-left: 3px solid #f59e0b;">
            ${escapeHTML(entity.authorNotes)}
          </div>
        </section>
      `
          : ''
      }

      <div style="margin-top: 24px;">
        <strong>Etiquetas:</strong>
        <div style="margin-top: 4px;">
          ${(entity.tags || []).map((t) => `<span class="tag-pill">#${escapeHTML(t)}</span>`).join('')}
        </div>
      </div>
    </div>

    <footer class="wiki-footer">
      <span>Story Codex — Registro Permanente</span>
      <span>Status do Registro: ${escapeHTML(((entity.status || 'ativo')).toUpperCase())}</span>
    </footer>
  </article>
</body>
</html>`;
}

/**
 * Downloads a single entity's encyclopedia-formatted HTML
 */
export async function exportEntityToHTML(entity: Entity, allEntities: Entity[]): Promise<void> {
  const htmlContent = generateEntityPrintableHTML(entity, allEntities);
  downloadFile(`${sanitizeFilename(entity.name)}.html`, htmlContent, 'text/html;charset=utf-8');
}

/**
 * Prints the entity sheet / saves as PDF cleanly via dedicated print iframe
 */
export function printEntitySheet(entity?: Entity, allEntities: Entity[] = []): void {
  if (entity) {
    const printableHTML = generateEntityPrintableHTML(entity, allEntities);

    // Create a hidden iframe to isolate the print job from the React app and UI chrome
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(printableHTML);
      doc.close();

      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (err) {
          console.warn('Iframe print blocked, falling back to window.print:', err);
          window.print();
        } finally {
          setTimeout(() => {
            if (document.body.contains(iframe)) {
              document.body.removeChild(iframe);
            }
          }, 3000);
        }
      }, 400);
      return;
    }
  }

  // Fallback
  window.print();
}

export async function exportEntityToPNG(elementId: string, filename: string): Promise<void> {
  const element = document.getElementById(elementId);
  if (!element) {
    throw new Error('Elemento da ficha não encontrado para captura de imagem.');
  }

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff'
  });

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = `${sanitizeFilename(filename)}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) {
      document.body.removeChild(link);
    }
  }, 1000);
}

export function exportEntityToJSON(entity: Entity): void {
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    entity
  };
  downloadFile(`${sanitizeFilename(entity.name)}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export function exportEntitiesToJSON(entities: Entity[], filename: string): void {
  const payload = {
    schemaVersion: 1,
    count: entities.length,
    exportedAt: new Date().toISOString(),
    entities
  };
  downloadFile(`${sanitizeFilename(filename)}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

export interface CombinedProjectBackupBundle {
  schemaVersion: number;
  appName: string;
  exportedAt: string;
  project: Project;
  entities: Entity[];
  relations: Relation[];
  timeline: TimelineEvent[];
  folders: EntityFolder[];
  categories?: any[];
  tags?: any[];
  notes?: any[];
  storyTools?: Record<string, any>;
  templates?: any[];
  atlas?: AtlasProjectBundleData;
  nomen: NomenBackupPayload;
  customDictionary?: CustomDictionaryEntry[];
}

export interface BackupImportOptions {
  nomenMode?: NomenImportMode;
}

export interface BackupImportReport {
  id: string;
  name: string;
  project: Project;
  schemaVersion: number;
  sourceFormat: 'json' | 'zip';
  nomenMode: NomenImportMode;
  status: 'complete' | 'complete_legacy' | 'partial';
  fullyRestored: boolean;
  codexRestored: boolean;
  nomenPresentInBackup: boolean;
  nomenRestored: boolean;
  atlasPresentInBackup: boolean;
  atlasRestored: boolean;
  restoredNomenDatasets: NomenDatasetKey[];
  skippedAbsentNomenDatasets: NomenDatasetKey[];
  failedNomenDatasets: NomenDatasetKey[];
  codexCounts: {
    entities: number;
    relations: number;
    timeline: number;
    folders: number;
    notes: number;
  };
  atlasCounts: {
    maps: number;
    layers: number;
    regions: number;
    markers: number;
    paths: number;
    mapRelations: number;
    assets: number;
  };
  nomenCounts: Record<NomenDatasetKey, number>;
  warnings: string[];
  summaryMessage: string;
}

function isPlainRecord(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function unwrapLegacyBundleEnvelope(raw: unknown): unknown {
  if (!isPlainRecord(raw)) return raw;
  if (!raw.project && isPlainRecord(raw.storyCodex) && isPlainRecord(raw.storyCodex.project)) {
    const inner = raw.storyCodex;
    return {
      ...inner,
      ...(raw.schemaVersion !== undefined && inner.schemaVersion === undefined
        ? { schemaVersion: raw.schemaVersion }
        : {}),
      ...(raw.nomen !== undefined && inner.nomen === undefined ? { nomen: raw.nomen } : {}),
      ...(raw.nomenLab !== undefined && inner.nomenLab === undefined ? { nomenLab: raw.nomenLab } : {}),
      ...(raw.nomenData !== undefined && inner.nomenData === undefined ? { nomenData: raw.nomenData } : {}),
      ...(raw.atlas !== undefined && inner.atlas === undefined ? { atlas: raw.atlas } : {}),
      ...(raw.atlasData !== undefined && inner.atlasData === undefined ? { atlasData: raw.atlasData } : {}),
      ...(raw.customDictionary !== undefined && inner.customDictionary === undefined
        ? { customDictionary: raw.customDictionary }
        : {}),
    };
  }
  return raw;
}

function resolveNormalizedNomenPayload(bundle: Record<string, any>): unknown {
  if (bundle.nomen !== undefined) return bundle.nomen;
  if (bundle.nomenLab !== undefined) return bundle.nomenLab;
  if (bundle.nomenData !== undefined) return bundle.nomenData;

  const hasTopLevel =
    bundle.profiles !== undefined ||
    bundle.catalog !== undefined ||
    bundle.planetsSystem !== undefined ||
    bundle.planets !== undefined ||
    bundle.families !== undefined;

  if (!hasTopLevel) return undefined;

  const payload: Record<string, any> = {};
  if (bundle.profiles !== undefined) payload.profiles = bundle.profiles;
  if (bundle.catalog !== undefined) payload.catalog = bundle.catalog;
  if (bundle.planetsSystem !== undefined) payload.planetsSystem = bundle.planetsSystem;
  else if (bundle.planets !== undefined) payload.planetsSystem = bundle.planets;
  if (bundle.families !== undefined) payload.families = bundle.families;
  return payload;
}

function resolveNormalizedAtlasPayload(bundle: Record<string, any>): {
  present: boolean;
  data: {
    maps: any[];
    layers: any[];
    regions: any[];
    markers: any[];
    paths: any[];
    mapRelations: any[];
    assets: any[];
  };
} {
  const empty = {
    maps: [],
    layers: [],
    regions: [],
    markers: [],
    paths: [],
    mapRelations: [],
    assets: [],
  };

  const hasObj =
    (bundle.atlas !== undefined && bundle.atlas !== null) ||
    (bundle.atlasData !== undefined && bundle.atlasData !== null);
  const rawAtlas = isPlainRecord(bundle.atlas)
    ? bundle.atlas
    : isPlainRecord(bundle.atlasData)
    ? bundle.atlasData
    : undefined;

  const hasTopLevel =
    bundle.atlasMaps !== undefined ||
    bundle.atlasLayers !== undefined ||
    bundle.atlasRegions !== undefined ||
    bundle.atlasMarkers !== undefined ||
    bundle.atlasPaths !== undefined ||
    bundle.atlasMapRelations !== undefined ||
    bundle.atlasAssets !== undefined;

  if (!hasObj && !hasTopLevel) {
    return { present: false, data: empty };
  }

  const pick = (primary: any, fallback?: any, topLevel?: any) => {
    if (Array.isArray(primary)) return primary;
    if (Array.isArray(fallback)) return fallback;
    if (Array.isArray(topLevel)) return topLevel;
    return [];
  };

  return {
    present: true,
    data: {
      maps: pick(rawAtlas?.maps, undefined, bundle.atlasMaps),
      layers: pick(rawAtlas?.layers, undefined, bundle.atlasLayers),
      regions: pick(rawAtlas?.regions, undefined, bundle.atlasRegions),
      markers: pick(rawAtlas?.markers, undefined, bundle.atlasMarkers),
      paths: pick(rawAtlas?.paths, rawAtlas?.vectorPaths, bundle.atlasPaths),
      mapRelations: pick(rawAtlas?.mapRelations, rawAtlas?.relations, bundle.atlasMapRelations),
      assets: pick(rawAtlas?.assets, undefined, bundle.atlasAssets),
    },
  };
}

/**
 * Valida a integridade estrutural do pacote do Story Codex antes de alterar qualquer armazenamento.
 */
export function validateStoryCodexBundle(bundle: unknown): asserts bundle is Record<string, any> & { project: Project } {
  if (!isPlainRecord(bundle)) {
    throw new Error('Formato inválido: o conteúdo do backup deve ser um objeto JSON.');
  }

  if (!isPlainRecord(bundle.project)) {
    throw new Error('Formato inválido: o backup não contém o objeto "project" do Story Codex.');
  }

  if (typeof bundle.project.id !== 'string' || !bundle.project.id.trim()) {
    throw new Error('Backup incompleto: o projeto do Story Codex não possui um identificador ("project.id") válido.');
  }

  if (typeof bundle.project.name !== 'string' || !bundle.project.name.trim()) {
    throw new Error('Backup incompleto: o projeto do Story Codex não possui um nome ("project.name") válido.');
  }

  const arrayFields = [
    'entities',
    'relations',
    'timeline',
    'folders',
    'categories',
    'tags',
    'notes',
    'templates',
  ] as const;

  for (const field of arrayFields) {
    if (bundle[field] !== undefined && !Array.isArray(bundle[field])) {
      throw new Error(`Backup malformado: a propriedade "${field}" do Story Codex deve ser uma lista.`);
    }
  }

  if (Array.isArray(bundle.entities)) {
    for (let i = 0; i < bundle.entities.length; i++) {
      const ent = bundle.entities[i];
      if (!isPlainRecord(ent) || typeof ent.id !== 'string' || !ent.id.trim() || typeof ent.name !== 'string') {
        throw new Error(`Backup malformado: entidade inválida na posição ${i} de "entities".`);
      }
    }
  }

  if (Array.isArray(bundle.relations)) {
    for (let i = 0; i < bundle.relations.length; i++) {
      const rel = bundle.relations[i];
      if (
        !isPlainRecord(rel) ||
        typeof rel.id !== 'string' ||
        typeof rel.sourceEntityId !== 'string' ||
        typeof rel.targetEntityId !== 'string'
      ) {
        throw new Error(`Backup malformado: relação inválida na posição ${i} de "relations".`);
      }
    }
  }

  if (Array.isArray(bundle.timeline)) {
    for (let i = 0; i < bundle.timeline.length; i++) {
      const evt = bundle.timeline[i];
      if (!isPlainRecord(evt) || typeof evt.id !== 'string' || typeof evt.title !== 'string') {
        throw new Error(`Backup malformado: evento cronológico inválido na posição ${i} de "timeline".`);
      }
    }
  }

  if (Array.isArray(bundle.folders)) {
    for (let i = 0; i < bundle.folders.length; i++) {
      const folder = bundle.folders[i];
      if (!isPlainRecord(folder) || typeof folder.id !== 'string' || typeof folder.name !== 'string') {
        throw new Error(`Backup malformado: pasta inválida na posição ${i} de "folders".`);
      }
    }
  }

  if (bundle.storyTools !== undefined && bundle.storyTools !== null) {
    if (!isPlainRecord(bundle.storyTools)) {
      throw new Error('Backup malformado: a propriedade "storyTools" deve ser um objeto.');
    }
    const toolArrayFields = [
      'arcs',
      'motivations',
      'conflicts',
      'scenes',
      'beats',
      'clues',
      'works',
      'workParts',
      'chapters',
    ] as const;
    for (const tf of toolArrayFields) {
      if (bundle.storyTools[tf] !== undefined && !Array.isArray(bundle.storyTools[tf])) {
        throw new Error(`Backup malformado: "storyTools.${tf}" deve ser uma lista.`);
      }
    }
  }

  if (bundle.atlas !== undefined && bundle.atlas !== null) {
    if (!isPlainRecord(bundle.atlas)) {
      throw new Error('Backup malformado: a propriedade "atlas" deve ser um objeto.');
    }
    const atlasArrays = ['maps', 'layers', 'regions', 'markers', 'paths', 'vectorPaths', 'mapRelations', 'relations', 'assets'] as const;
    for (const af of atlasArrays) {
      if (bundle.atlas[af] !== undefined && !Array.isArray(bundle.atlas[af])) {
        throw new Error(`Backup malformado: "atlas.${af}" deve ser uma lista.`);
      }
    }
  }

  if (bundle.atlasData !== undefined && bundle.atlasData !== null) {
    if (!isPlainRecord(bundle.atlasData)) {
      throw new Error('Backup malformado: a propriedade "atlasData" deve ser um objeto.');
    }
    const atlasArrays = ['maps', 'layers', 'regions', 'markers', 'paths', 'vectorPaths', 'mapRelations', 'relations', 'assets'] as const;
    for (const af of atlasArrays) {
      if (bundle.atlasData[af] !== undefined && !Array.isArray(bundle.atlasData[af])) {
        throw new Error(`Backup malformado: "atlasData.${af}" deve ser uma lista.`);
      }
    }
  }

  const topAtlasFields = [
    'atlasMaps',
    'atlasLayers',
    'atlasRegions',
    'atlasMarkers',
    'atlasPaths',
    'atlasMapRelations',
    'atlasAssets',
  ] as const;
  for (const tf of topAtlasFields) {
    if (bundle[tf] !== undefined && !Array.isArray(bundle[tf])) {
      throw new Error(`Backup malformado: a propriedade "${tf}" deve ser uma lista.`);
    }
  }
}

function buildImportSummaryMessage(
  project: Project,
  status: 'complete' | 'complete_legacy' | 'partial',
  restoredDatasets: NomenDatasetKey[],
  failedDatasets: NomenDatasetKey[],
  warnings: string[],
  atlasRestored: boolean,
  atlasMapsCount: number
): string {
  const restoredLabels = restoredDatasets.map((k) => NOMEN_DATASET_LABELS[k]);
  const failedLabels = failedDatasets.map((k) => NOMEN_DATASET_LABELS[k]);
  const atlasLabel = atlasRestored
    ? ` e Atlas (${atlasMapsCount} ${atlasMapsCount === 1 ? 'mapa' : 'mapas'})`
    : '';

  if (status === 'complete') {
    if (restoredLabels.length > 0) {
      return `Projeto "${project.name}" (Story Codex), NOMEN (${restoredLabels.join(', ')})${atlasLabel} restaurados com sucesso.`;
    }
    return `Projeto "${project.name}" (Story Codex)${atlasLabel} restaurado com sucesso. Nenhuma chave gravada do NOMEN constava na origem; os dados atuais do NOMEN foram preservados.`;
  }

  if (status === 'complete_legacy') {
    return `Projeto "${project.name}" (Story Codex)${atlasLabel} restaurado a partir de backup anterior. O arquivo não continha dados do NOMEN — os dados atuais do NOMEN foram mantidos intactos.`;
  }

  const partialParts: string[] = [
    `Restauração parcial: os dados do projeto "${project.name}" (Story Codex)${atlasLabel} foram importados`,
  ];
  if (restoredLabels.length > 0) {
    partialParts.push(`conjuntos válidos do NOMEN restaurados (${restoredLabels.join(', ')})`);
  }
  if (failedLabels.length > 0) {
    partialParts.push(`falha na validação de (${failedLabels.join(', ')})`);
  }
  const extraDetail = warnings.length > 0 ? ` Detalhes: ${warnings.join(' ')}` : '';
  return `${partialParts.join('; ')}.${extraDetail}`;
}

async function restoreCombinedProjectBundle(
  rawBundle: unknown,
  options: BackupImportOptions = {},
  sourceFormat: 'json' | 'zip' = 'json',
  preFailures: Partial<Record<NomenDatasetKey, string>> = {}
): Promise<BackupImportReport> {
  const nomenMode: NomenImportMode = options.nomenMode === 'replace' ? 'replace' : 'merge';
  const bundle = unwrapLegacyBundleEnvelope(rawBundle);

  // 1. Validar estrutura do Story Codex e Atlas antes de alterar qualquer banco
  validateStoryCodexBundle(bundle);

  // 2. Normalizar e validar NOMEN e Atlas em memória antes de persistir
  const normalizedNomenRaw = resolveNormalizedNomenPayload(bundle);
  const nomenPlan = prepareNomenRestorePlan(normalizedNomenRaw, nomenMode, preFailures);
  const atlasInfo = resolveNormalizedAtlasPayload(bundle);

  const normalizedBundle: Record<string, any> = atlasInfo.present
    ? { ...bundle, atlas: atlasInfo.data }
    : bundle;

  // 3. Importar dados do Story Codex e Atlas (preservando IDs e vínculos entre módulos)
  const importedProject = await codexDB.importFullProjectBundle(normalizedBundle);
  try {
    getSafeLocalStorage()?.setItem('story_codex_active_project_id', importedProject.id);
  } catch {
    // ignore
  }

  // 4. Restaurar dicionário personalizado (quando presente no backup, sem limpar entradas existentes caso ausente)
  if (Array.isArray((bundle as any).customDictionary)) {
    importCustomDictionarySnapshot((bundle as any).customDictionary, nomenMode);
  }

  // 5. Persistir conjuntos válidos do NOMEN e atualizar estado reativo da interface do NOMEN e Ortografia
  commitNomenRestorePlan(nomenPlan, nomenMode);

  // 6. Consolidar diagnóstico detalhado sem mascarar falhas parciais
  const hasNomenFailures = nomenPlan.failedDatasets.length > 0;
  let status: 'complete' | 'complete_legacy' | 'partial';
  if (hasNomenFailures) {
    status = 'partial';
  } else if (!nomenPlan.nomenPresentInBackup) {
    status = 'complete_legacy';
  } else {
    status = 'complete';
  }

  const fullyRestored = !hasNomenFailures;
  const nomenRestored = !hasNomenFailures && nomenPlan.restoredDatasets.length > 0;

  const atlasCounts = {
    maps: atlasInfo.data.maps.length,
    layers: atlasInfo.data.layers.length,
    regions: atlasInfo.data.regions.length,
    markers: atlasInfo.data.markers.length,
    paths: atlasInfo.data.paths.length,
    mapRelations: atlasInfo.data.mapRelations.length,
    assets: atlasInfo.data.assets.length,
  };
  const atlasTotalRecords =
    atlasCounts.maps +
    atlasCounts.layers +
    atlasCounts.regions +
    atlasCounts.markers +
    atlasCounts.paths +
    atlasCounts.mapRelations +
    atlasCounts.assets;
  const atlasRestored = atlasInfo.present && atlasTotalRecords > 0;

  const codexCounts = {
    entities: Array.isArray(bundle.entities) ? bundle.entities.length : 0,
    relations: Array.isArray(bundle.relations) ? bundle.relations.length : 0,
    timeline: Array.isArray(bundle.timeline) ? bundle.timeline.length : 0,
    folders: Array.isArray(bundle.folders) ? bundle.folders.length : 0,
    notes: Array.isArray(bundle.notes) ? bundle.notes.length : 0,
  };

  const summaryMessage = buildImportSummaryMessage(
    importedProject,
    status,
    nomenPlan.restoredDatasets,
    nomenPlan.failedDatasets,
    nomenPlan.warnings,
    atlasRestored,
    atlasCounts.maps
  );

  return {
    id: importedProject.id,
    name: importedProject.name,
    project: importedProject,
    schemaVersion: typeof bundle.schemaVersion === 'number' ? bundle.schemaVersion : 1,
    sourceFormat,
    nomenMode,
    status,
    fullyRestored,
    codexRestored: true,
    nomenPresentInBackup: nomenPlan.nomenPresentInBackup,
    nomenRestored,
    atlasPresentInBackup: atlasInfo.present,
    atlasRestored,
    restoredNomenDatasets: nomenPlan.restoredDatasets,
    skippedAbsentNomenDatasets: nomenPlan.skippedAbsentDatasets,
    failedNomenDatasets: nomenPlan.failedDatasets,
    codexCounts,
    atlasCounts,
    nomenCounts: nomenPlan.counts,
    warnings: nomenPlan.warnings,
    summaryMessage,
  };
}

/**
 * Monta o pacote ZIP completo em memória (Story Codex + NOMEN unificado e em arquivos complementares).
 */
export async function createFullProjectZipArchive(
  projectId: string
): Promise<{ zip: JSZip; bundle: CombinedProjectBackupBundle }> {
  const codexBundle = await codexDB.exportFullProjectBundle(projectId);
  const nomenSnapshot = readNomenBackupSnapshot();
  const customDictionary = loadCustomDictionary();

  const bundle: CombinedProjectBackupBundle = {
    ...codexBundle,
    schemaVersion: 2,
    appName: codexBundle.appName || 'Story Codex',
    exportedAt: codexBundle.exportedAt || new Date().toISOString(),
    folders: codexBundle.folders || [],
    nomen: nomenSnapshot,
    ...(customDictionary.length > 0 ? { customDictionary } : {}),
  };

  const zip = new JSZip();

  zip.file('project.json', JSON.stringify(bundle.project, null, 2));
  zip.file('entities.json', JSON.stringify(bundle.entities, null, 2));
  zip.file('folders.json', JSON.stringify(bundle.folders || [], null, 2));
  zip.file('categories.json', JSON.stringify(bundle.categories || [], null, 2));
  zip.file('relations.json', JSON.stringify(bundle.relations, null, 2));
  zip.file('timeline.json', JSON.stringify(bundle.timeline, null, 2));
  zip.file('storyTools.json', JSON.stringify(bundle.storyTools, null, 2));
  zip.file('notes.json', JSON.stringify(bundle.notes, null, 2));
  zip.file('tags.json', JSON.stringify(bundle.tags || [], null, 2));
  zip.file('templates.json', JSON.stringify(bundle.templates, null, 2));
  zip.file('story-codex-backup.json', JSON.stringify(bundle, null, 2));

  if (bundle.atlas) {
    const atlasMetadataOnly = {
      ...bundle.atlas,
      assets: (bundle.atlas.assets || []).map(({ dataUrl: _d, ...meta }) => meta),
    };
    zip.file('atlas.json', JSON.stringify(atlasMetadataOnly, null, 2));
    for (const asset of bundle.atlas.assets || []) {
      if (asset.dataUrl && asset.dataUrl.startsWith('data:')) {
        const commaIdx = asset.dataUrl.indexOf(',');
        const b64 = commaIdx >= 0 ? asset.dataUrl.slice(commaIdx + 1) : asset.dataUrl;
        const ext = (asset.mimeType || 'image/png').split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        zip.file(`atlas-assets/${asset.id}.${ext}`, b64, { base64: true });
      }
    }
  }

  if (customDictionary.length > 0) {
    zip.file('custom-dictionary.json', JSON.stringify(customDictionary, null, 2));
  }

  // Incluir também os arquivos complementares do NOMEN para as chaves efetivamente existentes
  for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
    if (nomenSnapshot.keyStates?.[datasetKey] === 'present' && nomenSnapshot[datasetKey] !== null) {
      zip.file(
        NOMEN_COMPANION_ZIP_FILES[datasetKey],
        JSON.stringify(nomenSnapshot[datasetKey], null, 2)
      );
    }
  }

  // Include standalone runnable HTML directly in the root of the ZIP when running in browser
  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      let standaloneHtml = '';
      const candidateUrls = [
        './story-codex.html',
        '/story-codex.html',
        './story-codex-offline.html',
        '/story-codex-offline.html',
        './index.html',
        '/index.html',
      ];
      for (const url of candidateUrls) {
        try {
          const res = await fetch(url);
          if (res && res.ok) {
            const text = await res.text();
            if (text && text.includes('id="root"') && !text.includes('src="/src/main.tsx"')) {
              standaloneHtml = text;
              break;
            }
          }
        } catch {
          // try next candidate
        }
      }
      if (standaloneHtml) {
        const safeJson = JSON.stringify(bundle).replace(/</g, '\\u003c');
        const embeddedDataTag = `<script type="application/json" id="preloaded-codex-data">${safeJson}</script>`;
        if (standaloneHtml.includes('id="root"')) {
          standaloneHtml = standaloneHtml.replace('<div id="root"></div>', `<div id="root"></div>\n    ${embeddedDataTag}`);
        } else {
          standaloneHtml = standaloneHtml.replace('</body>', `  ${embeddedDataTag}\n</body>`);
        }
        zip.file('index.html', standaloneHtml);
        zip.file('story-codex.html', standaloneHtml);
        zip.file('story-codex-offline.html', standaloneHtml);
      }
    } catch (err) {
      console.warn('Could not bundle standalone HTML into zip:', err);
    }
  }

  // Helpful starter files for Windows / macOS / Linux offline execution and backup restoration
  zip.file(
    'iniciar.bat',
    `@echo off\r\ntitle Story Codex + NOMEN\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\necho ====================================================\r\necho   Story Codex + NOMEN — Backup Portatil Offline\r\necho ====================================================\r\necho.\r\necho Abrindo o Story Codex no seu navegador padrao...\r\necho.\r\nstart "" "story-codex.html"\r\nexit\r\n`
  );

  zip.file(
    'LEIA-ME_COMO_RODAR_LOCAL.md',
    `# Pacote de Projeto e Backup Completo — Story Codex + NOMEN (v2)\n\nEste arquivo \`.zip\` contém tanto o seu backup integral unificado quanto a versão portátil offline do aplicativo:\n\n## 1. Abrir Diretamente (100% Offline)\n1. **Extraia o arquivo .ZIP** para uma pasta no seu computador.\n2. Dê um duplo clique em **\`story-codex.html\`** (ou **\`index.html\`** / **\`iniciar.bat\`** no Windows).\n3. O aplicativo abrirá no seu navegador padrão com o projeto do Story Codex e os dados do NOMEN pré-carregados.\n\n## 2. Restaurar em Outra Instalação (incluindo Servidor Local com IA Gemini)\nVocê pode importar este mesmo arquivo \`.zip\` (ou o arquivo interno \`story-codex-backup.json\`) em qualquer instalação do Story Codex + NOMEN:\n1. Abra o Story Codex (por exemplo, em \`http://localhost:3000\`).\n2. Clique em **Backup e Exportação → Restaurar Backup Anterior (.json ou .zip)**.\n3. Escolha entre **Mesclar sem duplicar** ou **Substituir dados atuais do NOMEN** e selecione este arquivo \`.zip\`.\n\n## Arquivos de Dados Incluídos\n- \`story-codex-backup.json\`: pacote combinado (\`schemaVersion: 2\`) com Story Codex + NOMEN.\n- \`project.json\`, \`entities.json\`, \`folders.json\`, \`categories.json\`, \`relations.json\`, \`timeline.json\`, \`storyTools.json\`, \`notes.json\`, \`tags.json\`, \`templates.json\`: coleções individuais do Story Codex.\n- \`nomen-profiles.json\`, \`nomen-catalog.json\`, \`nomen-planets.json\`, \`nomen-families.json\`: conjuntos complementares do NOMEN (quando presentes).\n`
  );

  return { zip, bundle };
}

export async function exportFullProjectZip(projectId: string): Promise<void> {
  const { zip, bundle } = await createFullProjectZipArchive(projectId);

  if (typeof document === 'undefined') {
    return;
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = `${sanitizeFilename(bundle.project.name || 'story_codex')}_projeto.zip`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (document.body.contains(a)) {
      document.body.removeChild(a);
    }
    URL.revokeObjectURL(url);
  }, 1000);
}

/**
 * Monta o objeto JSON integral (schemaVersion 2) contendo Story Codex + NOMEN,
 * incluindo o caminho alternativo de contingência caso exportFullProjectBundle falhe.
 */
export async function buildProjectBackupBundle(
  project: Project,
  entities: Entity[],
  relations: Relation[],
  timeline: TimelineEvent[],
  folders: EntityFolder[] = []
): Promise<CombinedProjectBackupBundle> {
  const nomen = readNomenBackupSnapshot();
  const customDictionary = loadCustomDictionary();

  try {
    const codexBundle = await codexDB.exportFullProjectBundle(project.id);
    return {
      ...codexBundle,
      schemaVersion: 2,
      appName: codexBundle.appName || 'Story Codex',
      exportedAt: codexBundle.exportedAt || new Date().toISOString(),
      folders: codexBundle.folders || folders || [],
      nomen,
      ...(customDictionary.length > 0 ? { customDictionary } : {}),
    };
  } catch {
    return {
      schemaVersion: 2,
      appName: 'Story Codex',
      exportedAt: new Date().toISOString(),
      project,
      entities,
      relations,
      timeline,
      folders,
      categories: [],
      tags: [],
      notes: [],
      storyTools: {},
      templates: [],
      nomen,
      ...(customDictionary.length > 0 ? { customDictionary } : {}),
    };
  }
}

export async function exportProjectBackupJSON(
  project: Project,
  entities: Entity[],
  relations: Relation[],
  timeline: TimelineEvent[],
  folders: EntityFolder[] = []
): Promise<CombinedProjectBackupBundle> {
  const payload = await buildProjectBackupBundle(project, entities, relations, timeline, folders);
  if (typeof document !== 'undefined') {
    downloadFile(
      `${sanitizeFilename(project.name)}_backup.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
  }
  return payload;
}

export async function importProjectBackupJSON(
  jsonString: string,
  options: BackupImportOptions = {}
): Promise<BackupImportReport> {
  const cleanText = typeof jsonString === 'string' ? jsonString.replace(/^\uFEFF/, '').trim() : '';
  if (!cleanText) {
    throw new Error('O arquivo de backup JSON está vazio.');
  }

  let data: unknown;
  try {
    data = JSON.parse(cleanText);
  } catch (err: any) {
    throw new Error(`Arquivo JSON inválido ou corrompido: ${err?.message || 'erro de sintaxe'}.`);
  }

  return restoreCombinedProjectBundle(data, options, 'json');
}

async function parseZipJsonEntry(zip: JSZip, filename: string, required: boolean): Promise<any> {
  const entry = zip.file(filename);
  if (!entry) {
    if (required) {
      throw new Error(`Arquivo obrigatório "${filename}" não encontrado dentro do pacote ZIP.`);
    }
    return undefined;
  }
  const raw = await entry.async('string');
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, '').trim());
  } catch (err: any) {
    throw new Error(`O arquivo "${filename}" dentro do ZIP está corrompido: ${err?.message || 'JSON inválido'}.`);
  }
}

export async function importProjectBackupZip(
  zipInput: ArrayBuffer | Uint8Array | Blob,
  options: BackupImportOptions = {}
): Promise<BackupImportReport> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipInput as any);
  } catch (err: any) {
    throw new Error(`Não foi possível abrir o arquivo ZIP: ${err?.message || 'arquivo compactado inválido'}.`);
  }

  const backupEntry = zip.file('story-codex-backup.json') || zip.file('backup.json');
  const projectEntry = zip.file('project.json');

  if (!backupEntry && !projectEntry) {
    throw new Error(
      'Arquivo ZIP incompleto: não foram encontrados "story-codex-backup.json" nem "project.json".'
    );
  }

  let rawBundle: Record<string, any>;

  if (backupEntry) {
    const backupName = zip.file('story-codex-backup.json') ? 'story-codex-backup.json' : 'backup.json';
    const parsedBackup = await parseZipJsonEntry(zip, backupName, true);
    if (!isPlainRecord(parsedBackup)) {
      throw new Error(`O arquivo "${backupName}" dentro do ZIP não contém um objeto de projeto válido.`);
    }
    rawBundle = { ...parsedBackup };
  } else {
    const project = await parseZipJsonEntry(zip, 'project.json', true);
    const entities = (await parseZipJsonEntry(zip, 'entities.json', false)) ?? [];
    const relations = (await parseZipJsonEntry(zip, 'relations.json', false)) ?? [];
    const timeline = (await parseZipJsonEntry(zip, 'timeline.json', false)) ?? [];
    const folders = (await parseZipJsonEntry(zip, 'folders.json', false)) ?? [];
    const categories = (await parseZipJsonEntry(zip, 'categories.json', false)) ?? [];
    const tags = (await parseZipJsonEntry(zip, 'tags.json', false)) ?? [];
    const notes = (await parseZipJsonEntry(zip, 'notes.json', false)) ?? [];
    const storyTools = (await parseZipJsonEntry(zip, 'storyTools.json', false)) ?? {};
    const templates = (await parseZipJsonEntry(zip, 'templates.json', false)) ?? [];
    const atlas = await parseZipJsonEntry(zip, 'atlas.json', false);

    rawBundle = {
      schemaVersion: 1,
      appName: 'Story Codex',
      project,
      entities,
      relations,
      timeline,
      folders,
      categories,
      tags,
      notes,
      storyTools,
      templates,
      ...(atlas ? { atlas } : {}),
    };
  }

  // Rehydrate Atlas binary image assets from atlas-assets/ if missing inline dataUrl
  const normalizedZipAtlas = resolveNormalizedAtlasPayload(rawBundle);
  if (normalizedZipAtlas.present && normalizedZipAtlas.data.assets.length > 0) {
    for (const asset of normalizedZipAtlas.data.assets) {
      if (!asset.dataUrl && asset.id) {
        const ext = (asset.mimeType || 'image/png').split('/')[1]?.replace('jpeg', 'jpg') || 'png';
        const entry =
          zip.file(`atlas-assets/${asset.id}.${ext}`) ||
          zip.file(`atlas-assets/${asset.id}.png`) ||
          zip.file(`atlas-assets/${asset.id}.jpg`) ||
          zip.file(`atlas-assets/${asset.id}.webp`);
        if (entry) {
          const b64 = await entry.async('base64');
          asset.dataUrl = `data:${asset.mimeType || 'image/png'};base64,${b64}`;
        }
      }
    }
    rawBundle.atlas = normalizedZipAtlas.data;
  }

  // Consolidar dados do NOMEN a partir do backup combinado OU dos arquivos complementares nomen-*.json,
  // sem retornar prematuramente e sem importar o mesmo conjunto duas vezes.
  const preFailures: Partial<Record<NomenDatasetKey, string>> = {};
  const embeddedNomenRaw = rawBundle.nomen;

  if (embeddedNomenRaw !== undefined && !isPlainRecord(embeddedNomenRaw)) {
    return restoreCombinedProjectBundle(rawBundle, options, 'zip', preFailures);
  }

  const embeddedNomen = isPlainRecord(embeddedNomenRaw) ? embeddedNomenRaw : undefined;
  const embeddedKeyStates = isPlainRecord(embeddedNomen?.keyStates) ? embeddedNomen!.keyStates : undefined;

  let anyNomenSourceFound = Boolean(embeddedNomen);
  const consolidatedNomen: Record<string, any> = embeddedNomen ? { ...embeddedNomen } : {};
  const consolidatedKeyStates: Record<string, any> = embeddedKeyStates ? { ...embeddedKeyStates } : {};

  for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
    const embeddedVal =
      datasetKey === 'planetsSystem' &&
      consolidatedNomen.planetsSystem === undefined &&
      consolidatedNomen.planets !== undefined
        ? consolidatedNomen.planets
        : consolidatedNomen[datasetKey];
    const embeddedState = consolidatedKeyStates[datasetKey];

    const alreadyProvidedByEmbedded =
      (embeddedVal !== undefined && embeddedVal !== null) || embeddedState === 'corrupted';

    if (alreadyProvidedByEmbedded) {
      // Já definido no story-codex-backup.json combinado -> ignorar nomen-*.json correspondente para não duplicar
      continue;
    }

    const companionFilename = NOMEN_COMPANION_ZIP_FILES[datasetKey];
    const companionEntry = zip.file(companionFilename);

    if (companionEntry) {
      anyNomenSourceFound = true;
      try {
        const companionRaw = await companionEntry.async('string');
        const parsedCompanion = JSON.parse(companionRaw.replace(/^\uFEFF/, '').trim());
        consolidatedNomen[datasetKey] = parsedCompanion;
        consolidatedKeyStates[datasetKey] = 'present';
      } catch (err: any) {
        preFailures[datasetKey] = `O arquivo complementar "${companionFilename}" no ZIP está corrompido (${err?.message || 'JSON inválido'}).`;
      }
    }
  }

  if (anyNomenSourceFound) {
    if (Object.keys(consolidatedKeyStates).length > 0) {
      consolidatedNomen.keyStates = consolidatedKeyStates;
    }
    rawBundle.nomen = consolidatedNomen;
  }

  if (rawBundle.customDictionary === undefined && zip.file('custom-dictionary.json')) {
    try {
      const parsedDict = await parseZipJsonEntry(zip, 'custom-dictionary.json', false);
      if (Array.isArray(parsedDict)) {
        rawBundle.customDictionary = parsedDict;
      }
    } catch {
      // ignora dicionário complementar inválido sem abortar o projeto principal
    }
  }

  return restoreCombinedProjectBundle(rawBundle, options, 'zip', preFailures);
}

export const ACCEPTED_BACKUP_EXTENSIONS = ['.json', '.zip', '.storypack'] as const;

export function validateBackupFileExtensionAndSize(file: File): 'json' | 'zip' {
  if (!file) {
    throw new Error('Nenhum arquivo foi selecionado para restauração.');
  }

  const lowerName = (file.name || '').trim().toLowerCase();
  const isZipLike = lowerName.endsWith('.zip') || lowerName.endsWith('.storypack');
  const isJsonLike = lowerName.endsWith('.json');

  if (!isZipLike && !isJsonLike) {
    const dotIdx = lowerName.lastIndexOf('.');
    const ext = dotIdx !== -1 ? lowerName.slice(dotIdx) : 'sem extensão';
    throw new Error(
      `Formato incompatível (${ext}). Utilize um arquivo de backup válido do Story Codex (.json, .zip ou .storypack).`
    );
  }

  if (typeof file.size === 'number' && file.size === 0) {
    throw new Error(`O arquivo "${file.name}" está vazio e não pode ser importado.`);
  }

  return isZipLike ? 'zip' : 'json';
}

export async function importProjectBackupFile(
  file: File,
  options: BackupImportOptions = {}
): Promise<BackupImportReport> {
  const format = validateBackupFileExtensionAndSize(file);

  if (format === 'zip') {
    const zipBuffer = typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : (file as any);
    return importProjectBackupZip(zipBuffer, options);
  }

  const text = await file.text();
  return importProjectBackupJSON(text, options);
}

export async function exportAllEntitiesToHTML(
  projectName: string,
  entities: Entity[],
  relations: Relation[] = [],
  timeline: TimelineEvent[] = [],
  folders: EntityFolder[] = [],
  isAuthorMode: boolean = false
): Promise<void> {
  const title = projectName || 'Story Codex';
  const entityMap = new Map<string, string>();
  entities.forEach((e: Entity) => entityMap.set(e.id, e.name));

  const folderMap = new Map<string, EntityFolder>();
  folders.forEach((f) => folderMap.set(f.id, f));

  // Entidades HTML
  const entityCardsHTML = entities
    .map((entity: Entity) => {
      const catColor = (entity as any).color || '#3b82f6';
      const visibleSections = (entity.sections || []).filter(
        (sec) => isAuthorMode || sec.secrecy !== 'autor'
      );

      const fieldsHTML = visibleSections
        .map(
          (sec) => `
        <div style="margin-top: 18px; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px;">
          <h4 style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin-bottom: 8px;">${escapeHTML(sec.title)}</h4>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px;">
            ${sec.fields
              .filter((f) => f.visible && (isAuthorMode || f.secrecy !== 'autor') && f.value !== '' && f.value !== null && f.value !== undefined)
              .map((f) => {
                let displayVal = f.value;
                if (f.type === 'reference') {
                  displayVal = entityMap.get(String(f.value)) || f.value;
                } else if (f.type === 'multi-reference' && Array.isArray(f.value)) {
                  displayVal = f.value.map((id: string) => entityMap.get(id) || id).join(', ');
                } else if (f.type === 'checkbox') {
                  displayVal = f.value ? 'Sim' : 'Não';
                }
                return `
                <div style="font-size: 13px; line-height: 1.4;">
                  <strong style="color: #475569;">${escapeHTML(f.label)}:</strong> <span style="color: #0f172a;">${escapeHTML(String(displayVal))}</span>
                </div>
              `;
              })
              .join('')}
          </div>
        </div>
      `
        )
        .join('');

      return `
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 24px; margin-bottom: 24px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); border-left: 5px solid ${catColor};">
        <div style="display: flex; gap: 18px; align-items: flex-start; margin-bottom: 16px; border-bottom: 1px solid #f1f5f9; padding-bottom: 16px;">
          ${
            entity.image
              ? `<img src="${entity.image}" style="width: 80px; height: 105px; object-fit: cover; border-radius: 6px; border: 1px solid #cbd5e1;" />`
              : `<div style="width: 80px; height: 105px; border-radius: 6px; background: #f1f5f9; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 20px; color: #64748b;">${escapeHTML(
                  (entity.name || 'E').slice(0, 2).toUpperCase()
                )}</div>`
          }
          <div style="flex: 1;">
            <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 4px; flex-wrap: wrap;">
              <span style="font-size: 10px; text-transform: uppercase; font-weight: bold; letter-spacing: 0.5px; background: #e0f2fe; color: #0369a1; padding: 2px 8px; border-radius: 4px;">${escapeHTML(
                entity.type
              )}</span>
              ${
                entity.folderId && folderMap.get(entity.folderId)
                  ? `<span style="font-size: 10px; font-weight: bold; background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 4px; border: 1px solid #fde68a;">📁 ${escapeHTML(
                      folderMap.get(entity.folderId)!.name
                    )}</span>`
                  : ''
              }
              <span style="font-size: 10px; text-transform: uppercase; font-weight: bold; background: #f1f5f9; color: #64748b; padding: 2px 6px; border-radius: 3px;">${escapeHTML(
                entity.status || 'canonico'
              )}</span>
            </div>
            <h2 style="font-size: 22px; margin: 4px 0; color: #0f172a;">${escapeHTML(entity.name)}</h2>
            ${entity.subtitle ? `<p style="font-style: italic; color: #64748b; font-size: 13px;">${escapeHTML(entity.subtitle)}</p>` : ''}
          </div>
        </div>
        ${fieldsHTML}
        ${
          entity.authorNotes && isAuthorMode
            ? `<div style="margin-top: 12px; font-size: 12px; background: #fffbeb; border-left: 3px solid #f59e0b; padding: 8px 12px; color: #92400e;">
                <strong>Notas do Autor:</strong> ${escapeHTML(entity.authorNotes)}
              </div>`
            : ''
        }
        ${
          entity.tags && entity.tags.length > 0
            ? `<div style="margin-top: 14px; display: flex; gap: 6px; flex-wrap: wrap;">
                ${entity.tags.map((t) => `<span style="font-size: 11px; background: #f1f5f9; color: #475569; padding: 2px 8px; border-radius: 4px; border: 1px solid #e2e8f0;">#${escapeHTML(t)}</span>`).join('')}
              </div>`
            : ''
        }
      </div>
    `;
    })
    .join('');

  // Linha do tempo
  const sortedTimeline = [...timeline].sort((a, b) => (Number(a.year) || 0) - (Number(b.year) || 0));
  const timelineHTML =
    sortedTimeline.length > 0
      ? `
    <div style="margin-top: 40px; margin-bottom: 30px;">
      <h2 style="font-size: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 16px; color: #0f172a;">Linha do Tempo (${sortedTimeline.length} eventos)</h2>
      <div style="display: flex; flex-direction: column; gap: 12px;">
        ${sortedTimeline
          .map(
            (evt) => `
          <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 18px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <strong style="font-size: 15px; color: #0f172a;">${escapeHTML(evt.title)}</strong>
              <span style="font-size: 12px; font-weight: bold; color: #2563eb; font-family: monospace;">${escapeHTML(
                evt.dateDisplay || (evt.year ? String(evt.year) : '')
              )}</span>
            </div>
            ${evt.era ? `<div style="font-size: 11px; color: #64748b; margin-bottom: 6px;">Era: ${escapeHTML(evt.era)}</div>` : ''}
            <p style="font-size: 13px; color: #334155; margin: 0;">${escapeHTML(evt.description)}</p>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `
      : '';

  // Relações
  const relationsHTML =
    relations.length > 0
      ? `
    <div style="margin-top: 40px; margin-bottom: 30px;">
      <h2 style="font-size: 20px; border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 16px; color: #0f172a;">Relações Narrativas (${relations.length})</h2>
      <div style="display: flex; flex-direction: column; gap: 10px;">
        ${relations
          .map((rel) => {
            const src = entityMap.get(rel.sourceEntityId) || rel.sourceEntityId;
            const tgt = entityMap.get(rel.targetEntityId) || rel.targetEntityId;
            const relInfo = getRelationTypeInfo(rel.type);
            const relColor = getRelationCategoryColor(rel.type);
            return `
            <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;">
              <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600;">
                <span style="color: #0f172a;">${escapeHTML(src)}</span>
                <span style="color: #94a3b8;">➔</span>
                <span style="font-size: 11px; font-weight: bold; padding: 2px 8px; border-radius: 12px; background: ${relColor}20; color: ${relColor}; border: 1px solid ${relColor}40;">
                  ${escapeHTML(relInfo.icon || '🔗')} ${escapeHTML(rel.type)}
                </span>
                <span style="color: #94a3b8;">➔</span>
                <span style="color: #0f172a;">${escapeHTML(tgt)}</span>
              </div>
              ${rel.description ? `<span style="font-size: 12px; color: #64748b;">${escapeHTML(rel.description)}</span>` : ''}
            </div>
          `;
          })
          .join('')}
      </div>
    </div>
  `
      : '';

  const fullHTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHTML(title)} — Fichas do Story Codex</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background: #f8fafc; color: #0f172a; padding: 40px 20px; line-height: 1.6; }
    .container { max-width: 960px; margin: 0 auto; }
    .header-box { border-bottom: 2px solid #0f172a; padding-bottom: 16px; margin-bottom: 30px; display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 12px; }
    h1 { font-size: 28px; font-weight: 800; color: #0f172a; }
    .stats { font-size: 13px; color: #64748b; font-weight: 600; }
    @media print {
      body { background: #fff; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header-box">
      <div>
        <h1>${escapeHTML(title)}</h1>
        <p style="font-size: 13px; color: #64748b; margin-top: 4px;">Story Codex — Universo Narrativo &amp; Fichas Cadastradas</p>
      </div>
      <div class="stats">${entities.length} fichas cadastradas</div>
    </div>
    ${entityCardsHTML || '<p style="color: #64748b; font-style: italic;">Nenhuma ficha cadastrada ainda.</p>'}
    ${timelineHTML}
    ${relationsHTML}
  </div>
</body>
</html>`;

  downloadFile(`${sanitizeFilename(title)}_fichas.html`, fullHTML, 'text/html;charset=utf-8');
}

