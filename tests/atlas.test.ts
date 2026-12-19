import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

import { codexDB } from '../src/db/indexedDB';
import {
  createFullProjectZipArchive,
  importProjectBackupJSON,
  importProjectBackupZip,
} from '../src/services/exportService';
import {
  getDefaultVectorizeParams,
  runVectorizationPipeline,
} from '../src/utils/atlasVisionCore';
import {
  mergePolygons,
  pointInPolygon,
  polygonArea,
  polygonCentroid,
  simplifyDouglasPeucker,
  splitPolygonByPolyline,
} from '../src/utils/atlasGeometry';
import {
  AtlasAssetRecord,
  AtlasLayer,
  AtlasMap,
  AtlasMapRelation,
  AtlasMarker,
  AtlasPoint,
  AtlasRegion,
  AtlasVectorPath,
} from '../src/types/atlas';
import { Entity, Project } from '../src/types/codex';
import {
  ATLAS_MAX_ZOOM,
  ATLAS_MIN_ZOOM,
  clampAtlasZoom,
  computeFitView,
  computePanToCenterNorm,
  computeZoomAtPointer,
} from '../src/utils/atlasViewportMath';
import { resolveModalPortalTarget } from '../src/components/ModalPortal';
import { NOMEN_STORAGE_KEYS } from '../src/nomen/utils/nomenBackupSync';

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

function resetTestEnv(): void {
  memoryStorage.clear();
  codexDB.resetStorageCache();
}

function makeRgbaCanvas(
  width: number,
  height: number,
  bg: [number, number, number] = [245, 240, 225]
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const off = i * 4;
    data[off] = bg[0];
    data[off + 1] = bg[1];
    data[off + 2] = bg[2];
    data[off + 3] = 255;
  }
  return data;
}

function fillRectRgba(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  rgb: [number, number, number]
): void {
  const minX = Math.max(0, Math.floor(x0));
  const maxX = Math.min(width - 1, Math.floor(x1));
  const minY = Math.max(0, Math.floor(y0));
  const maxY = Math.min(height - 1, Math.floor(y1));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const off = (y * width + x) * 4;
      data[off] = rgb[0];
      data[off + 1] = rgb[1];
      data[off + 2] = rgb[2];
      data[off + 3] = 255;
    }
  }
}

describe('Atlas — Geometria Vetorial (atlasGeometry)', () => {
  it('calcula área, centróide interior e point-in-polygon incluindo polígonos côncavos em U', () => {
    const square: AtlasPoint[] = [
      { x: 0.2, y: 0.2 },
      { x: 0.6, y: 0.2 },
      { x: 0.6, y: 0.6 },
      { x: 0.2, y: 0.6 },
    ];
    assert.ok(Math.abs(polygonArea(square) - 0.16) < 1e-6);
    const c = polygonCentroid(square);
    assert.ok(Math.abs(c.x - 0.4) < 1e-4);
    assert.ok(Math.abs(c.y - 0.4) < 1e-4);
    assert.equal(pointInPolygon({ x: 0.4, y: 0.4 }, square), true);
    assert.equal(pointInPolygon({ x: 0.8, y: 0.8 }, square), false);

    // Polígono côncavo em U fino: centróide geométrico cairia fora; garantimos ponto interior
    const concaveU: AtlasPoint[] = [
      { x: 0.1, y: 0.1 },
      { x: 0.2, y: 0.1 },
      { x: 0.2, y: 0.7 },
      { x: 0.8, y: 0.7 },
      { x: 0.8, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.9, y: 0.8 },
      { x: 0.1, y: 0.8 },
    ];
    const interior = polygonCentroid(concaveU);
    assert.equal(pointInPolygon(interior, concaveU), true);
  });

  it('simplifica pontos colineares via Douglas-Peucker sem corromper o contorno', () => {
    const pts: AtlasPoint[] = [
      { x: 0.1, y: 0.1 },
      { x: 0.25, y: 0.1 },
      { x: 0.4, y: 0.1 },
      { x: 0.6, y: 0.1 },
      { x: 0.6, y: 0.5 },
      { x: 0.1, y: 0.5 },
    ];
    const simplified = simplifyDouglasPeucker(pts, 0.002, true);
    assert.equal(simplified.length, 4);
  });

  it('divide uma região por linha de corte e mescla novamente em um único polígono', () => {
    const rect: AtlasPoint[] = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.8, y: 0.8 },
      { x: 0.2, y: 0.8 },
    ];
    const splitLine: AtlasPoint[] = [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ];

    const halves = splitPolygonByPolyline(rect, splitLine);
    assert.ok(halves !== null, 'splitPolygonByPolyline deve retornar duas metades');
    assert.equal(halves.length, 2);

    const sumArea = polygonArea(halves[0]) + polygonArea(halves[1]);
    assert.ok(
      Math.abs(sumArea - polygonArea(rect)) < 0.02,
      `Soma das áreas (${sumArea}) deve aproximar área original (${polygonArea(rect)})`
    );

    const merged = mergePolygons(halves);
    assert.ok(merged !== null && merged.length >= 4, 'mergePolygons deve unir as duas regiões');
    const mergedArea = polygonArea(merged);
    assert.ok(
      Math.abs(mergedArea - polygonArea(rect)) < 0.04,
      `Área mesclada (${mergedArea}) deve corresponder ao polígono unido (${polygonArea(rect)})`
    );
  });
});

describe('Atlas — Motor Offline de Vetorização (atlasVisionCore)', () => {
  it('detecta silhueta continental sólida no modo geográfico com coordenadas normalizadas', () => {
    const w = 160;
    const h = 100;
    const rgba = makeRgbaCanvas(w, h, [242, 236, 220]);
    fillRectRgba(rgba, w, h, 40, 22, 120, 76, [68, 92, 66]);

    const params = {
      ...getDefaultVectorizeParams('geografico'),
      minAreaPct: 1,
    };

    const result = runVectorizationPipeline(rgba, w, h, params);
    assert.ok(result.regions.length >= 1, 'Deve extrair pelo menos 1 região continental');
    const main = result.regions[0];
    assert.ok(main.points.length >= 4);
    assert.ok(main.confidence > 0.2);
    for (const pt of main.points) {
      assert.ok(pt.x >= 0 && pt.x <= 1, 'x deve estar normalizado entre 0 e 1');
      assert.ok(pt.y >= 0 && pt.y <= 1, 'y deve estar normalizado entre 0 e 1');
    }
    assert.ok(result.previewMaskRgba && result.previewMaskRgba.length === w * h * 4);
  });

  it('segmenta múltiplos territórios fechados no modo territorial mesmo com pequenas falhas de traço', () => {
    const w = 180;
    const h = 120;
    const rgba = makeRgbaCanvas(w, h, [250, 248, 242]);
    // Moldura externa escura
    fillRectRgba(rgba, w, h, 8, 8, 171, 12, [25, 25, 25]);
    fillRectRgba(rgba, w, h, 8, 108, 171, 112, [25, 25, 25]);
    fillRectRgba(rgba, w, h, 8, 8, 12, 112, [25, 25, 25]);
    fillRectRgba(rgba, w, h, 167, 8, 171, 112, [25, 25, 25]);

    // Divisória vertical e divisória horizontal formando 4 territórios
    fillRectRgba(rgba, w, h, 88, 10, 92, 110, [25, 25, 25]);
    fillRectRgba(rgba, w, h, 10, 58, 170, 62, [25, 25, 25]);

    // Pequena abertura proposital de 2px na linha vertical (testa fechamento morfológico)
    fillRectRgba(rgba, w, h, 88, 30, 92, 31, [250, 248, 242]);

    const params = {
      ...getDefaultVectorizeParams('territorial'),
      closeGaps: 3,
      minAreaPct: 1,
    };

    const result = runVectorizationPipeline(rgba, w, h, params);
    assert.ok(
      result.regions.length >= 3,
      `Esperado pelo menos 3 territórios detectados, obteve ${result.regions.length}`
    );
  });

  it('trata imagem vazia ou minúscula sem erro e retorna aviso claro em português', () => {
    const w = 4;
    const h = 4;
    const rgba = makeRgbaCanvas(w, h, [255, 255, 255]);
    const res = runVectorizationPipeline(rgba, w, h, getDefaultVectorizeParams('personalizado'));
    assert.equal(res.regions.length, 0);
    assert.ok(res.warnings.length > 0);
  });
});

describe('Atlas — Persistência IndexedDB, Hierarquia, Isolamento e Backup ZIP/JSON', () => {
  beforeEach(() => {
    resetTestEnv();
  });

  it('persiste mapas, camadas, regiões, caminhos, marcadores e imagem binária sem estourar o JSON de localStorage', async () => {
    const proj: Project = {
      id: 'proj_atlas_a',
      name: 'Império de Aethel',
      description: 'Mundo cartográfico principal',
      theme: 'preto',
      fontSetting: 'padrao',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveProject(proj);

    const kingdomEntity: Entity = {
      id: 'ent_valerion',
      projectId: proj.id,
      type: 'pais',
      name: 'Reino de Valerion',
      status: 'canonico',
      tags: ['Norte'],
      sections: [],
      isFavorite: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveEntity(kingdomEntity);

    // 1x1 PNG mínimo válido
    const pngBytes = Uint8Array.from([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1,
      0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84,
      120, 156, 99, 96, 0, 0, 0, 2, 0, 1, 226, 33, 188, 51, 0, 0, 0, 0, 73, 69,
      78, 68, 174, 66, 96, 130,
    ]);
    const asset: AtlasAssetRecord = {
      id: 'asset_world_png',
      projectId: proj.id,
      mapId: 'map_world',
      mimeType: 'image/png',
      fileName: 'mundo.png',
      width: 1200,
      height: 800,
      sizeBytes: pngBytes.byteLength,
      blob: new Blob([pngBytes], { type: 'image/png' }),
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveAtlasAsset(asset);

    const rootMap: AtlasMap = {
      id: 'map_world',
      projectId: proj.id,
      name: 'Mapa-Múndi de Aethel',
      description: 'Mapa continental',
      type: 'continente',
      assetId: asset.id,
      imageWidth: 1200,
      imageHeight: 800,
      viewSettings: {
        showImage: true,
        imageOpacity: 1,
        showLabels: true,
        showGrid: false,
        backgroundStyle: 'theme',
      },
      customMarkerCategories: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const childMap: AtlasMap = {
      ...rootMap,
      id: 'map_capital',
      name: 'Cidade de Solária',
      type: 'cidade',
      parentMapId: rootMap.id,
      assetId: undefined,
    };
    await codexDB.saveAtlasMap(rootMap);
    await codexDB.saveAtlasMap(childMap);

    const layer: AtlasLayer = {
      id: 'layer_reg',
      projectId: proj.id,
      mapId: rootMap.id,
      name: 'Territórios',
      kind: 'regioes',
      visible: true,
      locked: false,
      opacity: 1,
      order: 0,
    };
    await codexDB.saveAtlasLayer(layer);

    const region: AtlasRegion = {
      id: 'reg_valerion',
      projectId: proj.id,
      mapId: rootMap.id,
      layerId: layer.id,
      name: 'Valerion',
      description: 'Região ao norte',
      entityId: kingdomEntity.id,
      points: [
        { x: 0.1, y: 0.1 },
        { x: 0.4, y: 0.1 },
        { x: 0.4, y: 0.4 },
        { x: 0.1, y: 0.4 },
      ],
      fillColor: '#2563eb',
      fillOpacity: 0.3,
      strokeColor: '#1d4ed8',
      strokeWidth: 2,
      strokeStyle: 'solid',
      visible: true,
      source: 'vectorized',
      confidence: 0.92,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveAtlasRegion(region);

    const pathItem: AtlasVectorPath = {
      id: 'path_river',
      projectId: proj.id,
      mapId: rootMap.id,
      layerId: layer.id,
      name: 'Rio Prateado',
      description: 'Curso d’água principal',
      points: [
        { x: 0.15, y: 0.12 },
        { x: 0.35, y: 0.38 },
      ],
      closed: false,
      strokeColor: '#0284c7',
      strokeWidth: 3,
      strokeOpacity: 1,
      strokeStyle: 'solid',
      visible: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveAtlasPath(pathItem);

    const marker: AtlasMarker = {
      id: 'mk_citadel',
      projectId: proj.id,
      mapId: rootMap.id,
      layerId: layer.id,
      name: 'Cidadela do Norte',
      description: 'Fortaleza fronteiriça',
      category: 'cidade',
      x: 0.25,
      y: 0.25,
      color: '#dc2626',
      icon: 'Castle',
      size: 'md',
      entityId: kingdomEntity.id,
      visible: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveAtlasMarker(marker);

    const mapRel: AtlasMapRelation = {
      id: 'amrel_1',
      projectId: proj.id,
      sourceMapId: rootMap.id,
      targetMapId: childMap.id,
      relationType: 'submapa',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveAtlasMapRelation(mapRel);

    // Garantir que atlasAssets binários não são serializados dentro da chave JSON de localStorage
    const rawFallback = memoryStorage.getItem('story_codex_fallback_db_v1') || '';
    assert.ok(!rawFallback.includes('atlasAssets'), 'Blobs binários não devem ocupar cota do localStorage');

    // Duplicar mapa preserva camadas, regiões, caminhos e marcadores
    const dupMap = await codexDB.duplicateAtlasMap(rootMap.id);
    assert.ok(dupMap.id !== rootMap.id);
    assert.equal((await codexDB.getAtlasRegions(dupMap.id)).length, 1);
    assert.equal((await codexDB.getAtlasMarkers(dupMap.id)).length, 1);
    assert.equal((await codexDB.getAtlasPaths(dupMap.id)).length, 1);

    // Exportação ZIP completa com assets binários em atlas-assets/ e restauração integral
    const { zip } = await createFullProjectZipArchive(proj.id);
    assert.ok(zip.file('atlas.json'), 'ZIP deve incluir atlas.json');
    assert.ok(
      zip.file(`atlas-assets/${asset.id}.png`),
      'ZIP deve incluir imagem binária em atlas-assets/'
    );

    const zipArrayBuffer = await zip.generateAsync({ type: 'arraybuffer' });
    const loadedZip = await JSZip.loadAsync(zipArrayBuffer);
    assert.ok(loadedZip.file('atlas.json'));

    // Simular ambiente limpo e restaurar pelo ZIP
    resetTestEnv();
    const report = await importProjectBackupZip(zipArrayBuffer, { nomenMode: 'merge' });
    assert.equal(report.project.id, proj.id);

    const restoredData = await codexDB.getAtlasProjectData(proj.id);
    assert.equal(restoredData.maps.length, 3);
    assert.equal(restoredData.regions.length, 2);
    assert.equal(restoredData.markers.length, 2);
    assert.equal(restoredData.paths.length, 2);
    assert.equal(restoredData.mapRelations.length, 1);

    const restoredAsset = await codexDB.getAtlasAsset(asset.id);
    assert.ok(restoredAsset?.blob, 'Blob da imagem do mapa deve ser restaurado no banco');
    assert.equal(restoredAsset.blob.size, pngBytes.byteLength);

    // Deletar mapa pai re-ancora submapa filho sem perder a árvore
    await codexDB.deleteAtlasMap(rootMap.id);
    const remainingChild = await codexDB.getAtlasMap(childMap.id);
    assert.ok(remainingChild, 'Submapa filho deve permanecer após remoção do mapa pai');
    assert.equal(remainingChild.parentMapId, undefined);
  });

  it('mantém compatibilidade integral ao importar backups antigos sem campo atlas e isola projetos', async () => {
    const legacyProj: Project = {
      id: 'proj_legacy',
      name: 'Universo Legado',
      description: '',
      theme: 'preto',
      fontSetting: 'padrao',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveProject(legacyProj);
    const legacyBundle = await codexDB.exportFullProjectBundle(legacyProj.id);
    delete (legacyBundle as any).atlas;
    const legacyJson = JSON.stringify(legacyBundle);

    resetTestEnv();
    const imported = await importProjectBackupJSON(legacyJson);
    const atlasAfterLegacy = await codexDB.getAtlasProjectData(imported.project.id);
    assert.equal(atlasAfterLegacy.maps.length, 0);
    assert.equal(atlasAfterLegacy.regions.length, 0);

    // Isolamento entre projetos + duplicação de projeto com Atlas
    const p1: Project = {
      id: 'proj_iso_1',
      name: 'Universo 1',
      description: '',
      theme: 'preto',
      fontSetting: 'padrao',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await codexDB.saveProject(p1);
    await codexDB.saveAtlasMap({
      id: 'map_iso_1',
      projectId: p1.id,
      name: 'Mapa Exclusivo U1',
      description: '',
      type: 'planeta',
      viewSettings: {
        showImage: true,
        imageOpacity: 1,
        showLabels: true,
        showGrid: false,
        backgroundStyle: 'theme',
      },
      customMarkerCategories: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const p2 = await codexDB.duplicateProject(p1.id);
    const u1Data = await codexDB.getAtlasProjectData(p1.id);
    const u2Data = await codexDB.getAtlasProjectData(p2.id);
    assert.equal(u1Data.maps.length, 1);
    assert.equal(u2Data.maps.length, 1);
    assert.notEqual(u2Data.maps[0].id, u1Data.maps[0].id);

    await codexDB.deleteProject(p1.id);
    const u1AfterDelete = await codexDB.getAtlasProjectData(p1.id);
    const u2AfterDelete = await codexDB.getAtlasProjectData(p2.id);
    assert.equal(u1AfterDelete.maps.length, 0);
    assert.equal(u2AfterDelete.maps.length, 1);
  });
});

describe('Atlas — Matemática de Viewport (Zoom & Pan)', () => {
  it('calcula zoom ajustado e preserva ponto sob o ponteiro ao dar zoom com o scroll', () => {
    const fitted = computeFitView(1600, 1000, 1000, 700);
    assert.ok(fitted.zoom > ATLAS_MIN_ZOOM && fitted.zoom <= ATLAS_MAX_ZOOM);
    assert.equal(clampAtlasZoom(99), ATLAS_MAX_ZOOM);
    assert.equal(clampAtlasZoom(0.01), ATLAS_MIN_ZOOM);

    // Ponto do ponteiro no container deve mapear para a mesma coordenada do palco após o zoom
    const pointerX = 620;
    const pointerY = 410;
    const oldWorldX = (pointerX - fitted.pan.x) / fitted.zoom;
    const oldWorldY = (pointerY - fitted.pan.y) / fitted.zoom;

    const zoomed = computeZoomAtPointer(
      fitted.zoom,
      fitted.pan,
      1.4,
      pointerX,
      pointerY
    );
    const newWorldX = (pointerX - zoomed.pan.x) / zoomed.zoom;
    const newWorldY = (pointerY - zoomed.pan.y) / zoomed.zoom;

    assert.ok(Math.abs(oldWorldX - newWorldX) < 1e-6);
    assert.ok(Math.abs(oldWorldY - newWorldY) < 1e-6);

    const centeredPan = computePanToCenterNorm(1.5, 0.25, 0.75, 1600, 1000, 800, 600);
    assert.ok(Math.abs(centeredPan.x - (400 - 0.25 * 1600 * 1.5)) < 1e-6);
    assert.ok(Math.abs(centeredPan.y - (300 - 0.75 * 1000 * 1.5)) < 1e-6);
  });
});

describe('Portalização de Modais (ModalPortal)', () => {
  it('direciona para fullscreenElement quando ativo ou para body como fallback', () => {
    const fakeBody = { tagName: 'BODY' } as unknown as HTMLElement;
    const fakeFs = { tagName: 'DIV' } as unknown as Element;

    const normalDoc = { body: fakeBody, fullscreenElement: null } as unknown as Document;
    assert.equal(resolveModalPortalTarget(normalDoc), fakeBody);

    const fsDoc = { body: fakeBody, fullscreenElement: fakeFs } as unknown as Document;
    assert.equal(resolveModalPortalTarget(fsDoc), fakeFs);
  });
});

describe('Criação limpa de novos projetos', () => {
  beforeEach(() => {
    resetTestEnv();
  });

  it('cria novo projeto completamente vazio sem fichas de exemplo ou demonstrativos', async () => {
    const newProject: Project = {
      id: 'proj_limpo_teste',
      name: 'Universo Limpo',
      description: 'Projeto criado do zero.',
      theme: 'preto',
      fontSetting: 'serif',
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };
    await codexDB.saveProject(newProject);

    const [entities, relations, timeline, arcs, motivations, conflicts, scenes, beats, clues, notes, works, chapters, atlas, spine] =
      await Promise.all([
        codexDB.getAllEntities(newProject.id),
        codexDB.getAllRelations(newProject.id),
        codexDB.getAllTimelineEvents(newProject.id),
        codexDB.getAllCharacterArcs(newProject.id),
        codexDB.getAllCharacterMotivations(newProject.id),
        codexDB.getAllStoryConflicts(newProject.id),
        codexDB.getAllStoryScenes(newProject.id),
        codexDB.getAllStoryBeats(newProject.id),
        codexDB.getAllForeshadowingClues(newProject.id),
        codexDB.getNotes(newProject.id),
        codexDB.getWorks(newProject.id),
        codexDB.getAllChaptersByProject(newProject.id),
        codexDB.getAtlasProjectData(newProject.id),
        codexDB.getStorySpine(newProject.id),
      ]);

    assert.equal(entities.length, 0);
    assert.equal(relations.length, 0);
    assert.equal(timeline.length, 0);
    assert.equal(arcs.length, 0);
    assert.equal(motivations.length, 0);
    assert.equal(conflicts.length, 0);
    assert.equal(scenes.length, 0);
    assert.equal(beats.length, 0);
    assert.equal(clues.length, 0);
    assert.equal(notes.length, 0);
    assert.equal(works.length, 0);
    assert.equal(chapters.length, 0);
    assert.equal(atlas.maps.length, 0);
    assert.equal(spine, undefined);
    assert.equal(memoryStorage.getItem(NOMEN_STORAGE_KEYS.catalog), null);
  });

  it('inicializa proj_default e armazenamento NOMEN sem fichas, spines ou perfis demonstrativos', async () => {
    const projects = await codexDB.getProjects();
    const defaultProj = projects.find((p) => p.id === 'proj_default');
    assert.ok(defaultProj);
    assert.equal(defaultProj.name, 'Meu Primeiro Universo');
    assert.equal(defaultProj.description, '');

    const [entities, relations, timeline, arcs, motivations, conflicts, scenes, beats, clues, notes, atlas, spine] =
      await Promise.all([
        codexDB.getAllEntities('proj_default'),
        codexDB.getAllRelations('proj_default'),
        codexDB.getAllTimelineEvents('proj_default'),
        codexDB.getAllCharacterArcs('proj_default'),
        codexDB.getAllCharacterMotivations('proj_default'),
        codexDB.getAllStoryConflicts('proj_default'),
        codexDB.getAllStoryScenes('proj_default'),
        codexDB.getAllStoryBeats('proj_default'),
        codexDB.getAllForeshadowingClues('proj_default'),
        codexDB.getNotes('proj_default'),
        codexDB.getAtlasProjectData('proj_default'),
        codexDB.getStorySpine('proj_default'),
      ]);

    assert.equal(entities.length, 0);
    assert.equal(relations.length, 0);
    assert.equal(timeline.length, 0);
    assert.equal(arcs.length, 0);
    assert.equal(motivations.length, 0);
    assert.equal(conflicts.length, 0);
    assert.equal(scenes.length, 0);
    assert.equal(beats.length, 0);
    assert.equal(clues.length, 0);
    assert.equal(notes.length, 0);
    assert.equal(atlas.maps.length, 0);
    assert.equal(spine, undefined);

    // Excluir ou recarregar o banco não deve ressuscitar dados demonstrativos
    codexDB.resetStorageCache();
    await codexDB.getProjects();
    assert.equal((await codexDB.getAllEntities('proj_default')).length, 0);
    assert.equal(await codexDB.getStorySpine('proj_default'), undefined);

    // NOMEN não deve injetar perfis ou famílias padrão no storage
    assert.equal(memoryStorage.getItem(NOMEN_STORAGE_KEYS.profiles), null);
    assert.equal(memoryStorage.getItem(NOMEN_STORAGE_KEYS.families), null);
    assert.equal(memoryStorage.getItem(NOMEN_STORAGE_KEYS.planetsSystem), null);
  });
});


