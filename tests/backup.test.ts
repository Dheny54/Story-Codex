import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import JSZip from 'jszip';

import { codexDB } from '../src/db/indexedDB';
import {
  buildProjectBackupBundle,
  createFullProjectZipArchive,
  exportProjectBackupJSON,
  importProjectBackupFile,
  importProjectBackupJSON,
  importProjectBackupZip,
} from '../src/services/exportService';
import {
  NOMEN_STORAGE_KEYS,
  NomenSyncEventPayload,
  readNomenBackupSnapshot,
  subscribeNomenBackupSync,
} from '../src/nomen/utils/nomenBackupSync';
import { INITIAL_PROFILES } from '../src/nomen/data/initialProfiles';
import { INITIAL_PLANETS_SYSTEM } from '../src/nomen/data/initialPlanets';
import {
  CatalogItem,
  FamilyRegistry,
  LinguisticProfile,
  PlanetRecord,
} from '../src/nomen/types/nomen';
import {
  Entity,
  EntityFolder,
  Project,
  Relation,
  TimelineEvent,
} from '../src/types/codex';
import {
  DEFAULT_CLIENT_AI_TIMEOUT_MS,
  DEFAULT_GEMINI_TIMEOUT_MS,
  createNomenApiRouter,
  isConfiguredApiKey,
  NomenServiceConfig,
  resolveGeminiTimeoutMs,
} from '../src/server/geminiNomenService';

/**
 * Implementação determinística de Storage em memória para simular o localStorage do navegador.
 */
class MemoryLocalStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(String(key), String(value));
  }
}

const memoryStorage = new MemoryLocalStorage();
(globalThis as any).localStorage = memoryStorage;

function resetBrowserEnvironment(): void {
  memoryStorage.clear();
  codexDB.resetStorageCache();
}

function makeCustomProfile(): LinguisticProfile {
  const base = JSON.parse(JSON.stringify(INITIAL_PROFILES[0])) as LinguisticProfile;
  return {
    ...base,
    id: 'prof_custom_solaris',
    name: 'Solaris Arcano',
    alternativeName: 'Língua Solar',
    isPreset: false,
    isFavorite: true,
    associatedCulture: 'Ordem Heliocêntrica de Solaris',
    description: 'Dialeto litúrgico personalizado criado pelo autor.',
    rules: {
      ...base.rules,
      vowels: ['a', 'e', 'i', 'o', 'u'],
      consonants: ['s', 'l', 'r', 'n', 'v', 't', 'm'],
      prefixes: ['Sol', 'Aur', 'Lum'],
      suffixes: ['ion', 'aris', 'iel'],
    },
  };
}

function makeSampleCatalog(): CatalogItem[] {
  return [
    {
      id: 'cat_item_001',
      name: 'Aurionis',
      category: 'personagens',
      subCategory: 'Arquimagos',
      linguisticOrigin: 'Solaris Arcano',
      profileId: 'prof_custom_solaris',
      pronunciation: '/aw.ɾi.ˈo.nis/',
      meaning: 'Portador da chama matinal',
      description: 'Primeiro observador da Cúpula Dourada.',
      status: 'aprovado',
      isFavorite: true,
      notes: 'Registrado com metadados fonéticos completos.',
      createdAt: '2026-04-01T12:00:00.000Z',
      relations: [
        {
          id: 'rel_cat_1',
          targetId: 'cat_item_002',
          targetName: 'Vaelaris',
          targetCategory: 'lugares',
          relationType: 'fundador_de',
        },
      ],
      metadata: {
        gender: 'masculino',
        nobilityTitle: 'Grão-Lente',
        syllables: 4,
      },
    },
    {
      id: 'cat_item_002',
      name: 'Vaelaris',
      category: 'lugares',
      subCategory: 'Cidadelas',
      linguisticOrigin: 'Solaris Arcano',
      profileId: 'prof_custom_solaris',
      pronunciation: '/va.e.ˈla.ɾis/',
      meaning: 'Fortaleza do Zênite',
      description: 'Observatório sobre as escarpas brancas.',
      status: 'provisorio',
      isFavorite: false,
      notes: 'Capital astronômica.',
      createdAt: '2026-04-02T15:30:00.000Z',
      relations: [],
      metadata: {
        region: 'Cordilheira Boreal',
      },
    },
  ];
}

function makeSamplePlanets(): PlanetRecord[] {
  return INITIAL_PLANETS_SYSTEM.map((planet) =>
    planet.orbitPosition === 3
      ? {
          ...planet,
          officialName: 'Thalassia Prime',
          namingCivilization: 'Solaris Arcano',
          traditionalNames: [{ culture: 'Solaris', name: 'Thalas' }],
          historicalNotes: 'Planeta natal personalizado pelo usuário.',
        }
      : planet.orbitPosition === 7
      ? {
          ...planet,
          officialName: 'Nyxion Velo',
          historicalNotes: 'Sentinela da Borda Gelada',
        }
      : { ...planet }
  );
}

function makeSampleFamilies(): FamilyRegistry[] {
  return [
    {
      id: 'fam_custom_01',
      familyName: 'Lumielis',
      originProfileId: 'prof_custom_solaris',
      familyType: 'dinastia',
      nobleStatus: true,
      motto: 'A Luz Precede o Nome',
      region: 'terraço Solar',
      status: 'ativa',
      notes: 'Guardiões dos astrolábios imperiais.',
      phoneticAnchor: 'lum',
    },
  ];
}

async function seedSampleStoryCodexProject(projectId = 'proj_solaris_01'): Promise<{
  project: Project;
  entityA: Entity;
  entityB: Entity;
  relation: Relation;
  timelineEvent: TimelineEvent;
  folder: EntityFolder;
}> {
  const project: Project = {
    id: projectId,
    name: 'Crônicas de Solaris',
    description: 'Universo completo para validação de backup combinado.',
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-10T10:00:00.000Z',
    theme: 'cosmico',
    fontSetting: 'cinzel',
  };

  const folder: EntityFolder = {
    id: 'fold_astronomia',
    projectId,
    name: 'Conselho Solar',
    categoryId: 'personagem',
    createdAt: '2026-04-01T10:05:00.000Z',
    updatedAt: '2026-04-01T10:05:00.000Z',
  };

  const entityA: Entity = {
    id: 'ent_aurion',
    projectId,
    type: 'personagem',
    folderId: folder.id,
    name: 'Aurionis Lumielis',
    subtitle: 'Grão-Astrônomo',
    status: 'canonico',
    isFavorite: true,
    tags: ['astronomia', 'solaris'],
    sections: [
      {
        id: 'sec_bio',
        title: 'Biografia',
        order: 1,
        secrecy: 'publico',
        fields: [
          {
            id: 'f_origem',
            label: 'Origem',
            type: 'text',
            value: 'Vaelaris',
            order: 1,
            visible: true,
            secrecy: 'publico',
          },
        ],
      },
    ],
    authorNotes: 'Segredo de estado sobre o sétimo planeta.',
    createdAt: '2026-04-01T10:10:00.000Z',
    updatedAt: '2026-04-01T10:10:00.000Z',
  };

  const entityB: Entity = {
    id: 'ent_vaelaris',
    projectId,
    type: 'lugar',
    name: 'Cidadela de Vaelaris',
    subtitle: 'Capital Celeste',
    status: 'canonico',
    isFavorite: false,
    tags: ['capital'],
    sections: [],
    createdAt: '2026-04-01T10:12:00.000Z',
    updatedAt: '2026-04-01T10:12:00.000Z',
  };

  const relation: Relation = {
    id: 'rel_aurion_vaelaris',
    projectId,
    sourceEntityId: entityA.id,
    targetEntityId: entityB.id,
    type: 'governa',
    description: 'Rege o observatório central.',
  };

  const timelineEvent: TimelineEvent = {
    id: 'evt_alinhamento',
    projectId,
    title: 'Grande Alinhamento dos Sete Orbes',
    year: 1420,
    dateDisplay: 'Ano 1420 E.S.',
    era: 'Era Solar',
    description: 'Os sete planetas alinharam-se sobre Vaelaris.',
    entityIds: [entityA.id, entityB.id],
  };

  await codexDB.saveProject(project);
  await codexDB.saveFolder(folder);
  await codexDB.saveEntity(entityA);
  await codexDB.saveEntity(entityB);
  await codexDB.saveRelation(relation);
  await codexDB.saveTimelineEvent(timelineEvent);
  await codexDB.saveStoryConflict({
    id: 'conf_eclipse',
    projectId,
    name: 'O Eclipse Proibido',
    sideAIds: [entityA.id],
    sideBIds: [],
    origin: 'Profecia orbital',
    goalA: 'Proteger Vaelaris',
    goalB: 'Ocultar o sétimo orbe',
    obstacles: 'Conselho dividido',
    consequences: 'Ruptura da ordem',
    stakes: 'Perda das rotas astrais',
    status: 'iniciado',
  });
  await codexDB.saveNote({
    id: 'note_01',
    projectId,
    title: 'Nota de Revisão',
    content: 'Verificar genealogia Lumielis.',
    tags: ['revisao'],
    createdAt: '2026-04-02T00:00:00.000Z',
  });

  return { project, entityA, entityB, relation, timelineEvent, folder };
}

describe('Parte 3 — Backup e Restauração Integral (Story Codex + NOMEN)', () => {
  beforeEach(() => {
    resetBrowserEnvironment();
  });

  it('1. Exporta backup JSON (schemaVersion 2) incluindo perfis personalizados do NOMEN, sem substituir chaves ausentes por exemplos iniciais e mantendo NOMEN no fallback', async () => {
    const { project, entityA, relation, timelineEvent, folder } = await seedSampleStoryCodexProject();
    const customProfile = makeCustomProfile();
    const profilesToSave = [...INITIAL_PROFILES, customProfile];

    // Grava apenas nomen_profiles_v1; deixa catalog, planets e families ausentes de propósito
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.profiles, JSON.stringify(profilesToSave));

    const exported = await exportProjectBackupJSON(
      project,
      [entityA],
      [relation],
      [timelineEvent],
      [folder]
    );

    assert.equal(exported.schemaVersion, 2);
    assert.equal(exported.appName, 'Story Codex');
    assert.equal(exported.project.id, project.id);
    assert.ok(Array.isArray(exported.nomen.profiles));
    assert.ok(exported.nomen.profiles!.some((p) => p.id === 'prof_custom_solaris'));
    assert.equal(exported.nomen.keyStates?.profiles, 'present');

    // Chaves ausentes no localStorage NUNCA devem ser preenchidas com presets/exemplos iniciais
    assert.equal(exported.nomen.catalog, null);
    assert.equal(exported.nomen.planetsSystem, null);
    assert.equal(exported.nomen.families, null);
    assert.equal(exported.nomen.keyStates?.catalog, 'absent');
    assert.equal(exported.nomen.keyStates?.planetsSystem, 'absent');
    assert.equal(exported.nomen.keyStates?.families, 'absent');

    // Simula falha no caminho principal (exportFullProjectBundle) e confirma que o objeto alternativo mantém o NOMEN
    const originalExport = codexDB.exportFullProjectBundle.bind(codexDB);
    (codexDB as any).exportFullProjectBundle = async () => {
      throw new Error('Falha simulada do IndexedDB');
    };
    try {
      const fallbackBundle = await buildProjectBackupBundle(
        project,
        [entityA],
        [relation],
        [timelineEvent],
        [folder]
      );
      assert.equal(fallbackBundle.schemaVersion, 2);
      assert.equal(fallbackBundle.project.id, project.id);
      assert.ok(fallbackBundle.nomen.profiles?.some((p) => p.id === 'prof_custom_solaris'));
      assert.equal(fallbackBundle.nomen.families, null, 'Fallback também não deve inventar famílias padrão');
    } finally {
      (codexDB as any).exportFullProjectBundle = originalExport;
    }
  });

  it('2. Exporta e restaura os nomes salvos no catálogo do NOMEN (nomen_catalog_v1) preservando metadados e relações', async () => {
    const { project } = await seedSampleStoryCodexProject();
    const sampleCatalog = makeSampleCatalog();
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(sampleCatalog));

    const exported = await buildProjectBackupBundle(project, [], [], [], []);
    const backupJson = JSON.stringify(exported);

    resetBrowserEnvironment();

    const report = await importProjectBackupJSON(backupJson);
    assert.equal(report.fullyRestored, true);
    assert.ok(report.restoredNomenDatasets.includes('catalog'));

    const restoredRaw = memoryStorage.getItem(NOMEN_STORAGE_KEYS.catalog);
    assert.ok(restoredRaw, 'nomen_catalog_v1 deve existir após restauração');
    const restoredCatalog = JSON.parse(restoredRaw!) as CatalogItem[];
    assert.equal(restoredCatalog.length, 2);
    assert.equal(restoredCatalog[0].name, 'Aurionis');
    assert.equal(restoredCatalog[0].pronunciation, '/aw.ɾi.ˈo.nis/');
    assert.equal(restoredCatalog[0].metadata?.nobilityTitle, 'Grão-Lente');
    assert.equal(restoredCatalog[0].relations.length, 1);
    assert.equal(restoredCatalog[0].relations[0].targetName, 'Vaelaris');
  });

  it('3. Exporta e restaura as configurações do sistema planetário de 7 órbitas (nomen_planets_v1)', async () => {
    const { project } = await seedSampleStoryCodexProject();
    const customPlanets = makeSamplePlanets();
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(customPlanets));

    const backupJson = JSON.stringify(await buildProjectBackupBundle(project, [], [], [], []));
    resetBrowserEnvironment();

    const report = await importProjectBackupJSON(backupJson);
    assert.equal(report.fullyRestored, true);
    assert.ok(report.restoredNomenDatasets.includes('planetsSystem'));

    const restoredPlanets = JSON.parse(
      memoryStorage.getItem(NOMEN_STORAGE_KEYS.planetsSystem)!
    ) as PlanetRecord[];
    assert.equal(restoredPlanets.length, 7);
    assert.equal(restoredPlanets.find((p) => p.orbitPosition === 3)?.officialName, 'Thalassia Prime');
    assert.equal(restoredPlanets.find((p) => p.orbitPosition === 7)?.officialName, 'Nyxion Velo');
  });

  it('4. Exporta e restaura os registros de famílias do NOMEN (nomen_families_v1)', async () => {
    const { project } = await seedSampleStoryCodexProject();
    const customFamilies = makeSampleFamilies();
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(customFamilies));

    const backupJson = JSON.stringify(await buildProjectBackupBundle(project, [], [], [], []));
    resetBrowserEnvironment();

    const report = await importProjectBackupJSON(backupJson);
    assert.equal(report.fullyRestored, true);
    assert.ok(report.restoredNomenDatasets.includes('families'));

    const restoredFamilies = JSON.parse(
      memoryStorage.getItem(NOMEN_STORAGE_KEYS.families)!
    ) as FamilyRegistry[];
    assert.equal(restoredFamilies.length, 1);
    assert.equal(restoredFamilies[0].familyName, 'Lumielis');
    assert.equal(restoredFamilies[0].motto, 'A Luz Precede o Nome');
    assert.equal(restoredFamilies[0].phoneticAnchor, 'lum');
  });

  it('5. Importa o backup JSON integral em uma nova instalação limpa e restaura 100% do Story Codex e dos 4 conjuntos do NOMEN', async () => {
    const { project } = await seedSampleStoryCodexProject('proj_clean_install');
    const customProfile = makeCustomProfile();
    memoryStorage.setItem(
      NOMEN_STORAGE_KEYS.profiles,
      JSON.stringify([...INITIAL_PROFILES, customProfile])
    );
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(makeSampleCatalog()));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(makeSamplePlanets()));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(makeSampleFamilies()));

    const fullBackupJson = JSON.stringify(await buildProjectBackupBundle(project, [], [], [], []));

    // Simula navegador recém-instalado (localStorage e cache do Codex completamente vazios)
    resetBrowserEnvironment();
    assert.equal(memoryStorage.length, 0);

    const file = new File([fullBackupJson], 'cronicas_solaris_backup.json', {
      type: 'application/json',
    });
    const report = await importProjectBackupFile(file);

    assert.equal(report.status, 'complete');
    assert.equal(report.fullyRestored, true);
    assert.equal(report.codexRestored, true);
    assert.equal(report.nomenRestored, true);
    assert.deepEqual(
      report.restoredNomenDatasets.sort(),
      ['catalog', 'families', 'planetsSystem', 'profiles']
    );

    // Verifica dados do Story Codex na nova instalação
    const restoredProject = await codexDB.getProject('proj_clean_install');
    assert.equal(restoredProject?.name, 'Crônicas de Solaris');
    const restoredEntities = await codexDB.getEntities('proj_clean_install');
    assert.equal(restoredEntities.length, 2);
    const restoredRelations = await codexDB.getRelations('proj_clean_install');
    assert.equal(restoredRelations.length, 1);
    const restoredTimeline = await codexDB.getTimeline('proj_clean_install');
    assert.equal(restoredTimeline.length, 1);
    const restoredFolders = await codexDB.getFolders('proj_clean_install');
    assert.equal(restoredFolders.length, 1);

    // Verifica os 4 conjuntos do NOMEN na nova instalação
    const snapshot = readNomenBackupSnapshot();
    assert.ok(snapshot.profiles?.some((p) => p.id === 'prof_custom_solaris'));
    assert.equal(snapshot.catalog?.length, 2);
    assert.equal(snapshot.planetsSystem?.find((p) => p.orbitPosition === 3)?.officialName, 'Thalassia Prime');
    assert.equal(snapshot.families?.length, 1);
    assert.equal(snapshot.families?.[0].familyName, 'Lumielis');
  });

  it('6. Importa um backup antigo (schemaVersion 1 sem propriedade nomen) sem apagar nem redefinir os dados atuais do NOMEN', async () => {
    // Usuário já possui dados valiosos no NOMEN local
    const existingProfiles = [...INITIAL_PROFILES, makeCustomProfile()];
    const existingCatalog = makeSampleCatalog();
    const existingPlanets = makeSamplePlanets();
    const existingFamilies = makeSampleFamilies();

    memoryStorage.setItem(NOMEN_STORAGE_KEYS.profiles, JSON.stringify(existingProfiles));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(existingCatalog));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(existingPlanets));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(existingFamilies));

    const legacyV1Backup = {
      schemaVersion: 1,
      appName: 'Story Codex',
      exportedAt: '2025-12-01T00:00:00.000Z',
      project: {
        id: 'proj_legacy_v1',
        name: 'Projeto Legado V1',
        description: 'Exportado antes da unificação com o NOMEN',
        createdAt: '2025-12-01T00:00:00.000Z',
        updatedAt: '2025-12-01T00:00:00.000Z',
      },
      entities: [
        {
          id: 'ent_leg_1',
          projectId: 'proj_legacy_v1',
          type: 'personagem',
          name: 'Aldric',
          sections: [],
          tags: [],
          aliases: [],
        },
      ],
      relations: [],
      timeline: [],
      folders: [],
    };

    // Mesmo se o usuário estiver no modo "replace", ausência de `nomen` NUNCA apaga os dados atuais!
    const report = await importProjectBackupJSON(JSON.stringify(legacyV1Backup), {
      nomenMode: 'replace',
    });

    assert.equal(report.status, 'complete_legacy');
    assert.equal(report.fullyRestored, true);
    assert.equal(report.nomenPresentInBackup, false);
    assert.equal(report.nomenRestored, false);

    // Todos os 4 conjuntos locais do NOMEN permanecem 100% intactos
    const afterSnapshot = readNomenBackupSnapshot();
    assert.equal(afterSnapshot.profiles?.length, existingProfiles.length);
    assert.equal(afterSnapshot.catalog?.length, existingCatalog.length);
    assert.equal(
      afterSnapshot.planetsSystem?.find((p) => p.orbitPosition === 3)?.officialName,
      'Thalassia Prime'
    );
    assert.equal(afterSnapshot.families?.[0].familyName, 'Lumielis');
  });

  it('7. Exporta e importa pacotes ZIP nos 3 formatos possíveis (v2 combinado, legado com nomen-*.json e arquivos separados) sem ignorar nem duplicar dados', async () => {
    const { project } = await seedSampleStoryCodexProject('proj_zip_test');
    memoryStorage.setItem(
      NOMEN_STORAGE_KEYS.profiles,
      JSON.stringify([...INITIAL_PROFILES, makeCustomProfile()])
    );
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(makeSampleCatalog()));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(makeSamplePlanets()));
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(makeSampleFamilies()));

    // Caso 7A: ZIP exportado pela nova versão (contém story-codex-backup.json v2 + nomen-*.json)
    const { zip: exportedZip } = await createFullProjectZipArchive('proj_zip_test');
    const zipBufferA = await exportedZip.generateAsync({ type: 'uint8array' });

    resetBrowserEnvironment();
    const zipFileA = new File([zipBufferA], 'solaris_v2.zip', { type: 'application/zip' });
    const reportA = await importProjectBackupFile(zipFileA);
    assert.equal(reportA.status, 'complete');
    assert.equal(reportA.fullyRestored, true);
    assert.equal(reportA.nomenCounts.catalog, 2, 'Não pode duplicar itens do catálogo no ZIP v2');
    assert.equal(reportA.nomenCounts.families, 1, 'Não pode duplicar famílias no ZIP v2');

    // Caso 7B: ZIP legado onde story-codex-backup.json NÃO tem `.nomen`, mas existem arquivos nomen-*.json ao lado!
    const legacyZip = new JSZip();
    legacyZip.file(
      'story-codex-backup.json',
      JSON.stringify({
        schemaVersion: 1,
        appName: 'Story Codex',
        project: {
          id: 'proj_zip_legacy',
          name: 'ZIP Legado com Arquivos NOMEN',
          description: '',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        entities: [],
        relations: [],
        timeline: [],
        folders: [],
      })
    );
    legacyZip.file('nomen-profiles.json', JSON.stringify([...INITIAL_PROFILES, makeCustomProfile()]));
    legacyZip.file('nomen-catalog.json', JSON.stringify(makeSampleCatalog()));
    legacyZip.file('nomen-planets.json', JSON.stringify(makeSamplePlanets()));
    legacyZip.file('nomen-families.json', JSON.stringify(makeSampleFamilies()));
    const zipBufferB = await legacyZip.generateAsync({ type: 'uint8array' });

    resetBrowserEnvironment();
    const reportB = await importProjectBackupZip(zipBufferB);
    assert.equal(reportB.status, 'complete');
    assert.equal(reportB.fullyRestored, true);
    assert.deepEqual(
      reportB.restoredNomenDatasets.sort(),
      ['catalog', 'families', 'planetsSystem', 'profiles'],
      'Não pode retornar cedo ao achar story-codex-backup.json ignorando nomen-*.json'
    );
    assert.equal(
      readNomenBackupSnapshot().planetsSystem?.find((p) => p.orbitPosition === 3)?.officialName,
      'Thalassia Prime'
    );

    // Caso 7C: ZIP com arquivos separados (project.json + entities.json + nomen-*.json, sem story-codex-backup.json)
    const splitZip = new JSZip();
    splitZip.file(
      'project.json',
      JSON.stringify({
        id: 'proj_zip_split',
        name: 'ZIP Modular Separado',
        description: '',
        createdAt: '2026-02-01T00:00:00.000Z',
        updatedAt: '2026-02-01T00:00:00.000Z',
      })
    );
    splitZip.file('entities.json', JSON.stringify([]));
    splitZip.file('nomen-catalog.json', JSON.stringify(makeSampleCatalog()));
    splitZip.file('nomen-families.json', JSON.stringify(makeSampleFamilies()));
    const zipBufferC = await splitZip.generateAsync({ type: 'uint8array' });

    resetBrowserEnvironment();
    const reportC = await importProjectBackupZip(zipBufferC);
    assert.equal(reportC.status, 'complete');
    assert.equal(reportC.fullyRestored, true);
    assert.deepEqual(reportC.restoredNomenDatasets.sort(), ['catalog', 'families']);
    assert.equal(readNomenBackupSnapshot().catalog?.length, 2);
  });

  it('8. Sincroniza imediatamente o estado vivo do NOMEN (sem recarregar a página) e respeita mesclagem sem duplicação vs substituição explícita', async () => {
    const { project } = await seedSampleStoryCodexProject('proj_sync_ui');

    // Estado inicial já carregado no NomenContext vivo do usuário
    const localExtraItem: CatalogItem = {
      id: 'cat_local_only',
      name: 'Kaelmont',
      category: 'sobrenomes',
      subCategory: 'Casas',
      linguisticOrigin: 'Avenir',
      pronunciation: '/ka.el.ˈmõt/',
      meaning: 'Monte sereno',
      description: '',
      status: 'aprovado',
      isFavorite: false,
      notes: '',
      createdAt: '2026-04-03T00:00:00.000Z',
      relations: [],
      metadata: {},
    };
    memoryStorage.setItem(
      NOMEN_STORAGE_KEYS.catalog,
      JSON.stringify([localExtraItem, makeSampleCatalog()[0]])
    );

    // Simula um NomenProvider montado escutando eventos de sincronização
    let liveState: NomenSyncEventPayload | null = null;
    const unsubscribe = subscribeNomenBackupSync((payload) => {
      liveState = payload;
    });

    try {
      const incomingBundle = {
        schemaVersion: 2,
        appName: 'Story Codex',
        exportedAt: new Date().toISOString(),
        project,
        entities: [],
        relations: [],
        timeline: [],
        folders: [],
        nomen: {
          profiles: [...INITIAL_PROFILES, makeCustomProfile()],
          catalog: makeSampleCatalog(), // contém cat_item_001 (já existente) + cat_item_002 (novo)
          planetsSystem: makeSamplePlanets(),
          families: makeSampleFamilies(),
        },
      };

      // 8A: Modo padrão 'merge' -> preserva cat_local_only, não duplica cat_item_001 e adiciona cat_item_002
      const mergeReport = await importProjectBackupJSON(JSON.stringify(incomingBundle), {
        nomenMode: 'merge',
      });
      assert.equal(mergeReport.nomenCounts.catalog, 3);
      assert.ok(liveState !== null, 'Listener de sincronização da interface NOMEN deve ser disparado');
      assert.equal((liveState as NomenSyncEventPayload).catalog?.length, 3);
      assert.ok(
        (liveState as NomenSyncEventPayload).catalog?.some((c) => c.id === 'cat_local_only'),
        'Modo merge não pode apagar registros locais ausentes do backup'
      );

      // 8B: Modo explícito 'replace' -> substitui pelos 2 itens exatos do backup
      const replaceReport = await importProjectBackupJSON(JSON.stringify(incomingBundle), {
        nomenMode: 'replace',
      });
      assert.equal(replaceReport.nomenCounts.catalog, 2);
      assert.equal((liveState as NomenSyncEventPayload).mode, 'replace');
      assert.equal((liveState as NomenSyncEventPayload).catalog?.length, 2);
      assert.equal(
        (liveState as NomenSyncEventPayload).catalog?.some((c) => c.id === 'cat_local_only'),
        false,
        'Modo replace deve substituir pelos registros do backup'
      );
    } finally {
      unsubscribe();
    }
  });

  it('9. Rejeita backups malformados antes de alterar dados e NUNCA apresenta backup incompleto do NOMEN como restauração completa', async () => {
    const { project } = await seedSampleStoryCodexProject('proj_guard');
    const safePlanets = makeSamplePlanets();
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(safePlanets));

    // 9A: JSON quebrado ou sem project.id -> lança erro antes de tocar no armazenamento
    await assert.rejects(
      () => importProjectBackupJSON('{ json quebrado '),
      /inválido ou corrompido/i
    );
    await assert.rejects(
      () => importProjectBackupJSON(JSON.stringify({ schemaVersion: 2, project: { name: 'Sem ID' } })),
      /project\.id/i
    );
    await assert.rejects(
      () =>
        importProjectBackupJSON(
          JSON.stringify({
            schemaVersion: 2,
            project: { id: 'p1', name: 'Entidades Corrompidas' },
            entities: 'nao_eh_lista',
          })
        ),
      /entities/i
    );

    // 9B: Backup combinado com sistema planetário incompleto (apenas 2 planetas em vez de 7) e catálogo válido
    const partialBackup = {
      schemaVersion: 2,
      appName: 'Story Codex',
      exportedAt: new Date().toISOString(),
      project,
      entities: [],
      relations: [],
      timeline: [],
      folders: [],
      nomen: {
        catalog: makeSampleCatalog(),
        planetsSystem: [
          {
            orbitPosition: 1,
            officialName: 'Incompleto',
            traditionalNames: [],
            habitabilityStatus: 'Hostil',
          },
        ],
      },
    };

    const partialReport = await importProjectBackupJSON(JSON.stringify(partialBackup), {
      nomenMode: 'replace',
    });
    assert.equal(partialReport.status, 'partial');
    assert.equal(
      partialReport.fullyRestored,
      false,
      'Backup com conjunto NOMEN inválido nunca pode ser reportado como fullyRestored=true'
    );
    assert.equal(partialReport.nomenRestored, false);
    assert.ok(partialReport.failedNomenDatasets.includes('planetsSystem'));
    assert.ok(partialReport.restoredNomenDatasets.includes('catalog'));
    assert.ok(partialReport.warnings.length > 0);

    // O conjunto inválido (planetsSystem) NÃO pode ter sobrescrito os 7 planetas salvos anteriormente!
    const preservedPlanets = JSON.parse(
      memoryStorage.getItem(NOMEN_STORAGE_KEYS.planetsSystem)!
    ) as PlanetRecord[];
    assert.equal(preservedPlanets.length, 7);
    assert.equal(preservedPlanets.find((p) => p.orbitPosition === 3)?.officialName, 'Thalassia Prime');

    // 9C: Pacote ZIP com arquivo complementar nomen-catalog.json corrompido
    const badZip = new JSZip();
    badZip.file(
      'story-codex-backup.json',
      JSON.stringify({
        schemaVersion: 1,
        appName: 'Story Codex',
        project,
        entities: [],
        relations: [],
        timeline: [],
        folders: [],
      })
    );
    badZip.file('nomen-catalog.json', '{ corrompido !!!');
    const badZipBuffer = await badZip.generateAsync({ type: 'uint8array' });
    const badZipReport = await importProjectBackupZip(badZipBuffer);
    assert.equal(badZipReport.status, 'partial');
    assert.equal(badZipReport.fullyRestored, false);
    assert.ok(badZipReport.failedNomenDatasets.includes('catalog'));
  });

  it('10. Preserva todas as funcionalidades existentes do Story Codex (entidades, seções, pastas, relações, cronologia, notas e ferramentas narrativas)', async () => {
    const seeded = await seedSampleStoryCodexProject('proj_full_codex_check');
    memoryStorage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(makeSampleCatalog()));

    const backupBundle = await buildProjectBackupBundle(
      seeded.project,
      [seeded.entityA, seeded.entityB],
      [seeded.relation],
      [seeded.timelineEvent],
      [seeded.folder]
    );

    resetBrowserEnvironment();
    const report = await importProjectBackupJSON(JSON.stringify(backupBundle));
    assert.equal(report.fullyRestored, true);

    const entities = await codexDB.getEntities('proj_full_codex_check');
    assert.equal(entities.length, 2);
    const aurion = entities.find((e) => e.id === 'ent_aurion')!;
    assert.equal(aurion.sections[0].fields[0].value, 'Vaelaris');
    assert.equal(aurion.folderId, 'fold_astronomia');

    const conflicts = await codexDB.getAllStoryConflicts('proj_full_codex_check');
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0].name, 'O Eclipse Proibido');

    const notes = await codexDB.getNotes('proj_full_codex_check');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].title, 'Nota de Revisão');
  });

  it('11. Importa JSON unificado com os 3 módulos (Story Codex + NOMEN + Atlas), preserva IDs/vínculos, evita duplicação e protege presets restaurados', async () => {
    const seeded = await seedSampleStoryCodexProject('proj_three_modules');
    const atlasMap = {
      id: 'map_main_1',
      projectId: 'proj_three_modules',
      name: 'Continente de Aethel',
      width: 1000,
      height: 800,
      assetId: 'asset_map_1',
      createdAt: '2026-04-01T00:00:00.000Z',
      updatedAt: '2026-04-01T00:00:00.000Z',
    };
    const atlasLayer = {
      id: 'layer_pol_1',
      projectId: 'proj_three_modules',
      mapId: 'map_main_1',
      name: 'Político',
      visible: true,
      order: 0,
    };
    const atlasRegion = {
      id: 'reg_1',
      projectId: 'proj_three_modules',
      mapId: 'map_main_1',
      layerId: 'layer_pol_1',
      name: 'Reino do Norte',
      entityId: seeded.entityA.id,
      points: [{ x: 10, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 100 }],
      color: '#3b82f6',
    };
    const atlasMarker = {
      id: 'mkr_1',
      projectId: 'proj_three_modules',
      mapId: 'map_main_1',
      layerId: 'layer_pol_1',
      label: 'Cidadela Aurion',
      entityId: seeded.entityA.id,
      x: 50,
      y: 50,
    };
    const atlasPath = {
      id: 'path_1',
      projectId: 'proj_three_modules',
      mapId: 'map_main_1',
      layerId: 'layer_pol_1',
      name: 'Estrada Real',
      points: [{ x: 0, y: 0 }, { x: 50, y: 50 }],
    };
    const atlasMapRelation = {
      id: 'mrel_1',
      projectId: 'proj_three_modules',
      parentMapId: 'map_main_1',
      childMapId: 'map_main_1',
      label: 'Sub-região',
    };
    const atlasAsset = {
      id: 'asset_map_1',
      projectId: 'proj_three_modules',
      filename: 'aethel.png',
      mimeType: 'image/png',
      sizeBytes: 68,
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      createdAt: '2026-04-01T00:00:00.000Z',
    };

    const fullBundle = {
      schemaVersion: 2,
      appName: 'Story Codex',
      exportedAt: '2026-04-05T12:00:00.000Z',
      project: seeded.project,
      entities: [seeded.entityA, seeded.entityB],
      relations: [seeded.relation],
      timeline: [seeded.timelineEvent],
      folders: [seeded.folder],
      nomen: {
        profiles: [...INITIAL_PROFILES, makeCustomProfile()],
        catalog: makeSampleCatalog(),
        planetsSystem: makeSamplePlanets(),
        families: makeSampleFamilies(),
      },
      atlas: {
        maps: [atlasMap],
        layers: [atlasLayer],
        regions: [atlasRegion],
        markers: [atlasMarker],
        paths: [atlasPath],
        mapRelations: [atlasMapRelation],
        assets: [atlasAsset],
      },
    };

    resetBrowserEnvironment();
    const report = await importProjectBackupJSON(JSON.stringify(fullBundle), { nomenMode: 'merge' });

    assert.equal(report.status, 'complete');
    assert.equal(report.fullyRestored, true);
    assert.equal(report.codexRestored, true);
    assert.equal(report.nomenRestored, true);
    assert.equal(report.atlasPresentInBackup, true);
    assert.equal(report.atlasRestored, true);
    assert.equal(report.atlasCounts.maps, 1);
    assert.equal(report.atlasCounts.layers, 1);
    assert.equal(report.atlasCounts.regions, 1);
    assert.equal(report.atlasCounts.markers, 1);
    assert.equal(report.atlasCounts.paths, 1);
    assert.equal(report.atlasCounts.mapRelations, 1);
    assert.equal(report.atlasCounts.assets, 1);

    // Verify NOMEN cleanup flag was set so restored presets/families survive first NOMEN open
    assert.equal(memoryStorage.getItem('nomen_presets_cleaned_v1'), '1');

    // Verify Atlas data and cross-module entityId links persisted in IndexedDB
    const atlasData = await codexDB.getAtlasProjectData('proj_three_modules');
    assert.equal(atlasData.maps.length, 1);
    assert.equal(atlasData.layers.length, 1);
    assert.equal(atlasData.regions.length, 1);
    assert.equal(atlasData.markers.length, 1);
    assert.equal(atlasData.paths.length, 1);
    assert.equal(atlasData.mapRelations.length, 1);
    assert.equal(atlasData.markers[0].entityId, seeded.entityA.id);
    assert.equal(atlasData.regions[0].entityId, seeded.entityA.id);

    // Re-import the exact same JSON -> no duplication in any of the 3 modules
    await importProjectBackupJSON(JSON.stringify(fullBundle), { nomenMode: 'merge' });
    const entitiesAfter = await codexDB.getEntities('proj_three_modules');
    const atlasAfter = await codexDB.getAtlasProjectData('proj_three_modules');
    const nomenAfter = readNomenBackupSnapshot();
    assert.equal(entitiesAfter.length, 2);
    assert.equal(atlasAfter.maps.length, 1);
    assert.equal(atlasAfter.markers.length, 1);
    assert.equal(nomenAfter.catalog?.length, 2);
  });

  it('12. Mantém compatibilidade com formatos legados (nomen no topo, atlasData com aliases e backup v1 sem atlas/nomen)', async () => {
    resetBrowserEnvironment();
    const legacyShape = {
      schemaVersion: 1,
      project: {
        id: 'proj_legacy_aliases',
        name: 'Universo Legado',
        description: '',
        createdAt: '2025-01-01T00:00:00.000Z',
        updatedAt: '2025-01-01T00:00:00.000Z',
      },
      entities: [],
      relations: [],
      timeline: [],
      folders: [],
      // Top-level NOMEN keys (legacy shape)
      profiles: [makeCustomProfile()],
      catalog: makeSampleCatalog(),
      planets: makeSamplePlanets(),
      families: makeSampleFamilies(),
      // Legacy atlasData with vectorPaths / relations aliases and omitted projectId
      atlasData: {
        maps: [{ id: 'map_leg_1', name: 'Mapa Legado', width: 800, height: 600 }],
        vectorPaths: [{ id: 'vp_leg_1', mapId: 'map_leg_1', name: 'Rio Antigo', points: [] }],
        relations: [{ id: 'ar_leg_1', parentMapId: 'map_leg_1', childMapId: 'map_leg_1' }],
      },
    };

    const report = await importProjectBackupJSON(JSON.stringify(legacyShape), { nomenMode: 'merge' });
    assert.equal(report.status, 'complete');
    assert.equal(report.fullyRestored, true);
    assert.equal(report.nomenRestored, true);
    assert.equal(report.atlasRestored, true);
    assert.equal(report.atlasCounts.maps, 1);
    assert.equal(report.atlasCounts.paths, 1);
    assert.equal(report.atlasCounts.mapRelations, 1);

    const atlasData = await codexDB.getAtlasProjectData('proj_legacy_aliases');
    assert.equal(atlasData.maps.length, 1);
    assert.equal(atlasData.maps[0].projectId, 'proj_legacy_aliases');
    assert.equal(atlasData.paths.length, 1);
    assert.equal(atlasData.paths[0].projectId, 'proj_legacy_aliases');
    assert.equal(atlasData.mapRelations.length, 1);
    assert.equal(readNomenBackupSnapshot().catalog?.length, 2);
  });
});

describe('Parte 4 — Verificação de Limites de Tempo (Timeout) do Modo "Gerar com IA" (Gemini)', () => {
  async function withTimeoutServer(
    config: NomenServiceConfig,
    fn: (baseUrl: string) => Promise<void>
  ): Promise<void> {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use('/api', createNomenApiRouter(config));
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address() as { port: number };
    try {
      await fn(`http://127.0.0.1:${address.port}`);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it('1. Configura 90000 ms por padrão no servidor, respeita GEMINI_TIMEOUT_MS do ambiente e configura 100000 ms no cliente sem timeout fixo de 5500 ms', () => {
    assert.equal(DEFAULT_GEMINI_TIMEOUT_MS, 90000);
    assert.equal(DEFAULT_CLIENT_AI_TIMEOUT_MS, 100000);

    const prevTimeoutEnv = process.env.GEMINI_TIMEOUT_MS;
    try {
      delete process.env.GEMINI_TIMEOUT_MS;
      assert.equal(resolveGeminiTimeoutMs(undefined), 90000);
      process.env.GEMINI_TIMEOUT_MS = '65000';
      assert.equal(resolveGeminiTimeoutMs(undefined), 65000);
      assert.equal(resolveGeminiTimeoutMs('90000'), 90000);
    } finally {
      if (prevTimeoutEnv === undefined) {
        delete process.env.GEMINI_TIMEOUT_MS;
      } else {
        process.env.GEMINI_TIMEOUT_MS = prevTimeoutEnv;
      }
    }

    const hubSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/nomen/components/generator/HubGenerator.tsx'),
      'utf8'
    );
    assert.equal(
      hubSource.includes('5500'),
      false,
      'HubGenerator.tsx não deve conter nenhum timeout fixo de 5500 ms'
    );
    assert.ok(
      hubSource.includes('O Gemini está elaborando os nomes. Isso pode levar alguns segundos.'),
      'HubGenerator.tsx deve informar claramente o estado de espera durante a geração com Gemini'
    );
    assert.ok(
      hubSource.includes('finally {'),
      'HubGenerator.tsx deve utilizar try/catch/finally para liberar temporizador e estado de carregamento'
    );
  });

  it('2. Conclui geração lenta (> 5,5 segundos) e lotes de 10 e 20 nomes sem cancelamento prematuro por CLIENT_TIMEOUT', async () => {
    const zenith = INITIAL_PROFILES.find((p) => p.id === 'zenith')!;
    const { LinguisticEngine } = await import('../src/nomen/engine/linguisticEngine');
    const generatedPool = LinguisticEngine.generateNames(
      'sobrenomes',
      zenith,
      {
        count: 50,
        profileId: 'zenith',
        length: 'todos',
        sonority: 'todas',
        structure: 'todas',
        requiredLetters: '',
        excludedLetters: '',
        letterPreference: 'balanceada',
        syllableCount: 'qualquer',
        customPrefix: '',
        customSuffix: '',
        subCategory: 'Geral',
        surnameType: 'isolado',
      },
      INITIAL_PROFILES
    );
    const validZenithPool = Array.from(new Set(generatedPool.map((item) => item.name)));
    assert.ok(validZenithPool.length >= 25, 'Pool válido para Zenith deve conter ao menos 25 nomes únicos');

    await withTimeoutServer(
      {
        getApiKey: () => 'AIzaSyTimeoutVerificationKey1234567890',
        getTimeoutMs: () => 90000,
        modelsClientFactory: () => ({
          generateContent: async ({ contents }) => {
            const matchCount = contents.match(/Quantidade exata de nomes originais solicitada:\s*(\d+)/);
            const requested = matchCount ? Number(matchCount[1]) : 10;
            const isSlowTest = contents.includes('SOLICITACAO_LENTA_6S');

            if (isSlowTest) {
              // Demora 5800 ms (> 5500 ms do antigo bug)
              await new Promise((resolve) => setTimeout(resolve, 5800));
            }

            const items = validZenithPool.slice(0, requested).map((n, idx) => ({
              name: n.charAt(0).toUpperCase() + n.slice(1),
              meaning: `Linhagem do norte #${idx + 1}`,
            }));
            return { text: JSON.stringify({ results: items }) };
          },
        }),
      },
      async (baseUrl) => {
        // Verifica /api/status sincronizado
        const statusRes = await fetch(`${baseUrl}/api/status`);
        const statusJson = await statusRes.json();
        assert.equal(statusJson.serverTimeoutMs, 90000);
        assert.equal(statusJson.recommendedClientTimeoutMs, 100000);

        // 2A: Solicitação com 10 nomes
        const res10 = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Gere 10 sobrenomes eslavos de Zenith',
            count: 10,
            category: 'sobrenomes',
            profile: zenith,
          }),
        });
        assert.equal(res10.status, 200);
        const data10 = await res10.json();
        assert.equal(data10.results.length, 10);

        // 2B: Solicitação com 20 nomes
        const res20 = await fetch(`${baseUrl}/api/generate-freeform`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Gere 20 sobrenomes nobres de Zenith',
            count: 20,
            category: 'sobrenomes',
            profile: zenith,
          }),
        });
        assert.equal(res20.status, 200);
        const data20 = await res20.json();
        assert.equal(data20.results.length, 20);

        // 2C: Solicitação que demora mais de 5,5 segundos (5800 ms) com AbortController de cliente (100000 ms)
        const controller = new AbortController();
        const timerId = setTimeout(
          () => controller.abort(new Error('CLIENT_TIMEOUT')),
          statusJson.recommendedClientTimeoutMs
        );
        try {
          const startedAt = Date.now();
          const slowRes = await fetch(`${baseUrl}/api/generate-freeform`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              prompt: 'SOLICITACAO_LENTA_6S para sobrenomes de Zenith',
              count: 10,
              category: 'sobrenomes',
              profile: zenith,
            }),
          });
          const rawText = await slowRes.text();
          const elapsed = Date.now() - startedAt;
          assert.ok(elapsed >= 5600, `A chamada lenta deveria durar >5,5s (durou ${elapsed}ms)`);
          assert.equal(slowRes.status, 200);
          const slowData = JSON.parse(rawText);
          assert.equal(slowData.ok, true);
          assert.equal(slowData.results.length, 10);
        } finally {
          clearTimeout(timerId);
        }
      }
    );

    // Se houver GEMINI_API_KEY real no ambiente, testa também geração real com 10 e 20 nomes contra o Gemini
    if (isConfiguredApiKey(process.env.GEMINI_API_KEY)) {
      await withTimeoutServer({ getTimeoutMs: () => 90000 }, async (baseUrl) => {
        for (const realCount of [10, 20] as const) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(new Error('CLIENT_TIMEOUT')), 100000);
          try {
            const liveRes = await fetch(`${baseUrl}/api/generate-freeform`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                prompt: `Gere ${realCount} nomes de lugares antigos inspirados em Avenir`,
                count: realCount,
                category: 'lugares',
                profile: INITIAL_PROFILES.find((p) => p.id === 'avenir'),
              }),
            });
            const body = await liveRes.json();
            if (liveRes.status === 200) {
              assert.equal(body.ok, true);
              assert.equal(body.source, 'ia_gemini');
              assert.ok(body.results.length >= 1, `Geração real de ${realCount} nomes retornou resultados válidos`);
            } else {
              assert.ok(
                [429, 503, 504].includes(liveRes.status),
                `Status inesperado na geração real de ${realCount} nomes: ${liveRes.status} (${JSON.stringify(body)})`
              );
            }
          } finally {
            clearTimeout(timer);
          }
        }
      });
    }
  });
});

describe('Parte 5 — Verificação de Atualização e Integridade dos Arquivos no Pacote story-codex.zip', () => {
  it('Contém todos os arquivos standalone, servidor, código-fonte, documentação e testes sincronizados com o disco, sem incluir .env', async () => {
    const rootZipPath = path.resolve(process.cwd(), 'story-codex.zip');
    const publicZipPath = path.resolve(process.cwd(), 'public', 'story-codex.zip');
    const distZipPath = path.resolve(process.cwd(), 'dist', 'story-codex.zip');

    assert.equal(fs.existsSync(rootZipPath), true, 'story-codex.zip deve existir na raiz');
    assert.equal(fs.existsSync(publicZipPath), true, 'public/story-codex.zip deve existir');
    assert.equal(fs.existsSync(distZipPath), true, 'dist/story-codex.zip deve existir');

    const rootZipBuf = fs.readFileSync(rootZipPath);
    const publicZipBuf = fs.readFileSync(publicZipPath);
    const distZipBuf = fs.readFileSync(distZipPath);
    assert.equal(
      Buffer.compare(rootZipBuf, publicZipBuf),
      0,
      'story-codex.zip e public/story-codex.zip devem estar idênticos'
    );
    assert.equal(
      Buffer.compare(rootZipBuf, distZipBuf),
      0,
      'story-codex.zip e dist/story-codex.zip devem estar idênticos'
    );

    const zip = await JSZip.loadAsync(rootZipBuf);

    // Segurança: .env real e arquivos .zip aninhados nunca devem estar no pacote
    assert.equal(zip.file('.env'), null, '.env nunca deve ser incluído no ZIP');
    const nestedZips = Object.keys(zip.files).filter((name) => name.toLowerCase().endsWith('.zip'));
    assert.deepEqual(nestedZips, [], 'Nenhum arquivo .zip recursivo deve estar dentro de story-codex.zip');

    // Verificar paridade exata de conteúdo entre os arquivos do disco e os arquivos dentro do ZIP
    const requiredSyncedFiles = [
      'index.html',
      'iniciar.bat',
      'LEIA-ME_COMO_RODAR_LOCAL.md',
      'README.md',
      '.env.example',
      '.gitignore',
      'metadata.json',
      'package.json',
      'tsconfig.json',
      'vite.config.ts',
      'server.ts',
      'scripts/prepare-standalone.js',
      'src/App.tsx',
      'src/db/indexedDB.ts',
      'src/services/exportService.ts',
      'src/services/spellcheckService.ts',
      'src/utils/ptBrDictionary.ts',
      'src/utils/ptBrLexiconData.ts',
      'src/contexts/SpellcheckContext.tsx',
      'src/components/SpellcheckUnderlinesOverlay.tsx',
      'src/components/SpellcheckPopover.tsx',
      'src/components/SpellcheckModal.tsx',
      'src/components/RelationGraph.tsx',
      'src/components/StoryToolsView.tsx',
      'src/components/Sidebar.tsx',
      'src/components/ExportModal.tsx',
      'src/server/geminiNomenService.ts',
      'src/nomen/utils/nomenBackupSync.ts',
      'src/nomen/context/NomenContext.tsx',
      'src/nomen/components/generator/HubGenerator.tsx',
      'tests/nomen.test.ts',
      'tests/backup.test.ts',
      'tests/ui_improvements.test.ts',
    ];

    for (const relPath of requiredSyncedFiles) {
      const entry = zip.file(relPath);
      assert.ok(entry, `O arquivo "${relPath}" deve estar presente dentro de story-codex.zip`);
      const zipText = await entry.async('string');
      const diskText = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.equal(
        zipText,
        diskText,
        `O conteúdo de "${relPath}" dentro de story-codex.zip deve estar 100% atualizado com o disco`
      );
    }

    // Verificar HTML standalone compilado dentro do ZIP
    for (const standaloneName of [
      'story-codex.html',
      'story-codex-offline.html',
      'public/story-codex.html',
      'public/story-codex-offline.html',
    ]) {
      const htmlEntry = zip.file(standaloneName);
      assert.ok(htmlEntry, `O HTML standalone "${standaloneName}" deve existir no ZIP`);
      const htmlText = await htmlEntry.async('string');
      const diskStandalone = fs.readFileSync(path.resolve(process.cwd(), 'story-codex.html'), 'utf8');
      assert.equal(htmlText, diskStandalone, `"${standaloneName}" no ZIP deve coincidir com story-codex.html compilado`);
      assert.equal(
        htmlText.includes('id="file-protocol-redirect"'),
        false,
        `"${standaloneName}" não deve conter script de redirecionamento file://`
      );
      assert.ok(
        htmlText.includes('Mesclar sem duplicar'),
        `"${standaloneName}" deve incluir a interface atualizada de backup/restauração do NOMEN`
      );
      assert.ok(
        htmlText.includes('O Gemini está elaborando os nomes. Isso pode levar alguns segundos.'),
        `"${standaloneName}" deve incluir o estado visual atualizado do modo Gerar com IA`
      );
      assert.ok(
        htmlText.includes('Pelo contexto da frase, parece tratar-se da forma verbal'),
        `"${standaloneName}" deve embutir o motor contextual e ortográfico pt-BR atualizado`
      );
    }
  });
});
