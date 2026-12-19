import {
  CatalogItem,
  FamilyRegistry,
  LinguisticProfile,
  PlanetRecord,
} from '../types/nomen';
import { INITIAL_PROFILES } from '../data/initialProfiles';
import { EMPTY_PLANETS_SYSTEM } from '../data/initialPlanets';

export type NomenDatasetKey = 'profiles' | 'catalog' | 'planetsSystem' | 'families';
export type NomenImportMode = 'merge' | 'replace';
export type NomenKeyState = 'present' | 'absent' | 'corrupted';

export const NOMEN_STORAGE_KEYS: Record<NomenDatasetKey, string> = {
  profiles: 'nomen_profiles_v1',
  catalog: 'nomen_catalog_v1',
  planetsSystem: 'nomen_planets_v1',
  families: 'nomen_families_v1',
};

export const NOMEN_COMPANION_ZIP_FILES: Record<NomenDatasetKey, string> = {
  profiles: 'nomen-profiles.json',
  catalog: 'nomen-catalog.json',
  planetsSystem: 'nomen-planets.json',
  families: 'nomen-families.json',
};

export const NOMEN_DATASET_LABELS: Record<NomenDatasetKey, string> = {
  profiles: 'perfis linguísticos',
  catalog: 'catálogo de nomes',
  planetsSystem: 'sistema planetário',
  families: 'registros de famílias',
};

export const ALL_NOMEN_DATASET_KEYS: NomenDatasetKey[] = [
  'profiles',
  'catalog',
  'planetsSystem',
  'families',
];

export interface NomenBackupPayload {
  profiles: LinguisticProfile[] | null;
  catalog: CatalogItem[] | null;
  planetsSystem: PlanetRecord[] | null;
  families: FamilyRegistry[] | null;
  keyStates?: Record<NomenDatasetKey, NomenKeyState>;
}

export interface NomenSyncEventPayload {
  mode: NomenImportMode;
  restoredDatasets: NomenDatasetKey[];
  profiles?: LinguisticProfile[];
  catalog?: CatalogItem[];
  planetsSystem?: PlanetRecord[];
  families?: FamilyRegistry[];
}

export interface NomenRestorePlan {
  nomenPresentInBackup: boolean;
  datasetsToCommit: Partial<{
    profiles: LinguisticProfile[];
    catalog: CatalogItem[];
    planetsSystem: PlanetRecord[];
    families: FamilyRegistry[];
  }>;
  restoredDatasets: NomenDatasetKey[];
  skippedAbsentDatasets: NomenDatasetKey[];
  failedDatasets: NomenDatasetKey[];
  warnings: string[];
  counts: Record<NomenDatasetKey, number>;
}

export const NOMEN_BACKUP_SYNC_EVENT = 'nomen:backup-restored';

type NomenSyncListener = (payload: NomenSyncEventPayload) => void;
const syncListeners = new Set<NomenSyncListener>();

export function subscribeNomenBackupSync(listener: NomenSyncListener): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function emitNomenBackupSync(payload: NomenSyncEventPayload): void {
  for (const listener of Array.from(syncListeners)) {
    try {
      listener(payload);
    } catch (err) {
      console.error('Erro ao sincronizar estado da interface do NOMEN:', err);
    }
  }

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent<NomenSyncEventPayload>(NOMEN_BACKUP_SYNC_EVENT, { detail: payload }));
    }
  } catch {
    // Ambiente sem suporte a CustomEvent DOM
  }
}

export function getSafeLocalStorage(explicitStorage?: Storage | null): Storage | null {
  if (explicitStorage !== undefined) return explicitStorage;
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage as Storage;
    }
  } catch {
    // ignore
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // ignore
  }
  return null;
}

function isPlainObject(val: unknown): val is Record<string, any> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function sanitizeHydratedProfiles(loaded: LinguisticProfile[]): LinguisticProfile[] {
  return loaded.map((p) => {
    if (!p.isPreset) return p;
    const presetRef = INITIAL_PROFILES.find((ip) => ip.id === p.id);
    if (!presetRef) return p;

    const rules = { ...p.rules };

    if (p.id === 'avenir') {
      const mergedClusters = Array.from(new Set([...(rules.permittedClusters || []), 'nt', 'rt', 'lt']));
      rules.permittedClusters = mergedClusters;
    } else if (p.id === 'zenith') {
      rules.predominantConsonants = (rules.predominantConsonants || []).filter(
        (c) => c !== 'st' && c !== 'dr'
      );
      rules.permittedClusters = Array.from(new Set([...(rules.permittedClusters || []), 'sv', 'sl']));
      rules.suffixes = (rules.suffixes || []).map((s) => (s === 'koff' ? 'kov' : s));
    } else if (p.id === 'kuun-juuret') {
      rules.suffixes = (rules.suffixes || []).map((s) => (s === 'kangas' ? 'kannas' : s));
      rules.permittedClusters = Array.from(new Set([...(rules.permittedClusters || []), 'nv', 'lm', 'rn']));
    } else if (p.id === 'etereo') {
      if (!(rules.consonants || []).includes('c')) {
        rules.consonants = ['c', ...(rules.consonants || [])];
      }
      rules.prefixes = (rules.prefixes || []).map((pr) => (pr === 'Zephy' ? 'Zely' : pr));
      rules.approvedExamples = (rules.approvedExamples || []).map((ex) =>
        ex === 'Lysandra' ? 'Lysantha' : ex
      );
      rules.permittedClusters = Array.from(new Set([...(rules.permittedClusters || []), 'nth', 'lv']));
    }

    return { ...p, rules };
  });
}

/**
 * Lê os dados persistentes do NOMEN diretamente das 4 chaves reais do localStorage.
 * NUNCA substitui chaves ausentes pelos exemplos/presets iniciais durante a exportação.
 */
export function readNomenBackupSnapshot(explicitStorage?: Storage | null): NomenBackupPayload {
  const storage = getSafeLocalStorage(explicitStorage);

  const keyStates: Record<NomenDatasetKey, NomenKeyState> = {
    profiles: 'absent',
    catalog: 'absent',
    planetsSystem: 'absent',
    families: 'absent',
  };

  const result: NomenBackupPayload = {
    profiles: null,
    catalog: null,
    planetsSystem: null,
    families: null,
    keyStates,
  };

  if (!storage) {
    return result;
  }

  for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
    const storageKey = NOMEN_STORAGE_KEYS[datasetKey];
    let raw: string | null = null;
    try {
      raw = storage.getItem(storageKey);
    } catch {
      raw = null;
    }

    if (raw === null) {
      result[datasetKey] = null;
      keyStates[datasetKey] = 'absent';
      continue;
    }

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        (result as any)[datasetKey] = parsed;
        keyStates[datasetKey] = 'present';
      } else {
        result[datasetKey] = null;
        keyStates[datasetKey] = 'corrupted';
      }
    } catch {
      result[datasetKey] = null;
      keyStates[datasetKey] = 'corrupted';
    }
  }

  return result;
}

export type DatasetValidationResult<T> =
  | { valid: true; data: T[] }
  | { valid: false; reason: string };

export function validateProfilesDataset(raw: unknown): DatasetValidationResult<LinguisticProfile> {
  if (!Array.isArray(raw)) {
    return { valid: false, reason: 'O conjunto "profiles" deve ser uma lista JSON válida.' };
  }
  if (raw.length === 0) {
    return { valid: true, data: [] };
  }
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      !isPlainObject(item.rules) ||
      !Array.isArray(item.rules.vowels) ||
      !Array.isArray(item.rules.consonants)
    ) {
      return {
        valid: false,
        reason: `Perfil linguístico inválido no índice ${i} (campos obrigatórios id, name e rules.vowels/consonants ausentes).`,
      };
    }
  }
  return { valid: true, data: sanitizeHydratedProfiles(raw as LinguisticProfile[]) };
}

export function validateCatalogDataset(raw: unknown): DatasetValidationResult<CatalogItem> {
  if (!Array.isArray(raw)) {
    return { valid: false, reason: 'O conjunto "catalog" deve ser uma lista JSON válida.' };
  }
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.category !== 'string' ||
      !item.category.trim()
    ) {
      return {
        valid: false,
        reason: `Item do catálogo inválido no índice ${i} (campos obrigatórios id, name e category ausentes).`,
      };
    }
  }
  return { valid: true, data: raw as CatalogItem[] };
}

export function validatePlanetsDataset(raw: unknown): DatasetValidationResult<PlanetRecord> {
  if (!Array.isArray(raw)) {
    return { valid: false, reason: 'O conjunto "planetsSystem" deve ser uma lista JSON válida.' };
  }
  if (raw.length !== 7) {
    return {
      valid: false,
      reason: `O sistema planetário do NOMEN exige exatamente 7 planetas (encontrados: ${raw.length}).`,
    };
  }
  const seenOrbits = new Set<number>();
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (
      !isPlainObject(item) ||
      typeof item.orbitPosition !== 'number' ||
      !Number.isInteger(item.orbitPosition) ||
      item.orbitPosition < 1 ||
      item.orbitPosition > 7 ||
      typeof item.officialName !== 'string' ||
      !Array.isArray(item.traditionalNames) ||
      typeof item.habitabilityStatus !== 'string' ||
      !item.habitabilityStatus.trim()
    ) {
      return {
        valid: false,
        reason: `Registro planetário inválido no índice ${i} (orbitPosition 1..7, officialName, traditionalNames e habitabilityStatus são obrigatórios).`,
      };
    }
    if (seenOrbits.has(item.orbitPosition)) {
      return {
        valid: false,
        reason: `Órbita planetária duplicada (${item.orbitPosition}) no backup do NOMEN.`,
      };
    }
    seenOrbits.add(item.orbitPosition);
  }
  const sorted = [...(raw as PlanetRecord[])].sort((a, b) => a.orbitPosition - b.orbitPosition);
  return { valid: true, data: sorted };
}

export function validateFamiliesDataset(raw: unknown): DatasetValidationResult<FamilyRegistry> {
  if (!Array.isArray(raw)) {
    return { valid: false, reason: 'O conjunto "families" deve ser uma lista JSON válida.' };
  }
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      !item.id.trim() ||
      typeof item.familyName !== 'string' ||
      !item.familyName.trim()
    ) {
      return {
        valid: false,
        reason: `Registro familiar inválido no índice ${i} (campos obrigatórios id e familyName ausentes).`,
      };
    }
  }
  return { valid: true, data: raw as FamilyRegistry[] };
}

function readExistingValidArray<T>(
  storage: Storage | null,
  storageKey: string,
  validator: (raw: unknown) => { valid: true; data: T[] } | { valid: false; reason: string }
): T[] | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(storageKey);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    const check = validator(parsed);
    return check.valid ? check.data : null;
  } catch {
    return null;
  }
}

export function mergeById<T extends { id: string }>(existing: T[], incoming: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function mergePlanetsByOrbit(existing: PlanetRecord[], incoming: PlanetRecord[]): PlanetRecord[] {
  const map = new Map<number, PlanetRecord>();
  const base = existing.length === 7 ? existing : EMPTY_PLANETS_SYSTEM;
  for (const planet of base) {
    map.set(planet.orbitPosition, planet);
  }
  for (const inc of incoming) {
    const prev = map.get(inc.orbitPosition);
    if (!prev) {
      map.set(inc.orbitPosition, inc);
      continue;
    }
    const mergedTraditionalMap = new Map<string, { culture: string; name: string }>();
    for (const tn of prev.traditionalNames || []) {
      mergedTraditionalMap.set(tn.culture, tn);
    }
    for (const tn of inc.traditionalNames || []) {
      const prevTn = mergedTraditionalMap.get(tn.culture);
      if (!prevTn || (tn.name && tn.name.trim()) || !(prevTn.name && prevTn.name.trim())) {
        mergedTraditionalMap.set(tn.culture, tn);
      }
    }
    const useIncomingName =
      Boolean(inc.officialName && inc.officialName.trim()) ||
      !Boolean(prev.officialName && prev.officialName.trim());

    map.set(inc.orbitPosition, {
      ...prev,
      ...inc,
      officialName: useIncomingName ? inc.officialName : prev.officialName,
      traditionalNames: Array.from(mergedTraditionalMap.values()),
    });
  }
  return Array.from(map.values()).sort((a, b) => a.orbitPosition - b.orbitPosition);
}

/**
 * Fase 1 (Validação pura, sem alterar o localStorage):
 * Analisa a seção `nomen` do backup e prepara os conjuntos finais a serem gravados.
 */
export function prepareNomenRestorePlan(
  nomenRaw: unknown,
  mode: NomenImportMode = 'merge',
  preFailures: Partial<Record<NomenDatasetKey, string>> = {},
  explicitStorage?: Storage | null
): NomenRestorePlan {
  const storage = getSafeLocalStorage(explicitStorage);

  const plan: NomenRestorePlan = {
    nomenPresentInBackup: false,
    datasetsToCommit: {},
    restoredDatasets: [],
    skippedAbsentDatasets: [],
    failedDatasets: [],
    warnings: [],
    counts: {
      profiles: 0,
      catalog: 0,
      planetsSystem: 0,
      families: 0,
    },
  };

  const hasPreFailures = Object.keys(preFailures).length > 0;

  if (nomenRaw === undefined && !hasPreFailures) {
    return plan;
  }

  plan.nomenPresentInBackup = true;

  if (nomenRaw !== undefined && !isPlainObject(nomenRaw)) {
    plan.failedDatasets = [...ALL_NOMEN_DATASET_KEYS];
    plan.warnings.push('A propriedade "nomen" do arquivo de backup está malformada (deve ser um objeto JSON).');
    return plan;
  }

  const nomenObj = (nomenRaw || {}) as Record<string, any>;
  const keyStates = isPlainObject(nomenObj.keyStates) ? nomenObj.keyStates : undefined;

  let sawExplicitMetadataOrValue = hasPreFailures || Boolean(keyStates);

  for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
    if (preFailures[datasetKey]) {
      plan.failedDatasets.push(datasetKey);
      plan.warnings.push(preFailures[datasetKey]!);
      continue;
    }

    const rawDataset =
      datasetKey === 'planetsSystem' && nomenObj.planetsSystem === undefined && nomenObj.planets !== undefined
        ? nomenObj.planets
        : nomenObj[datasetKey];
    const declaredState = keyStates?.[datasetKey] as NomenKeyState | undefined;

    if (declaredState === 'corrupted') {
      sawExplicitMetadataOrValue = true;
      plan.failedDatasets.push(datasetKey);
      plan.warnings.push(
        `O conjunto "${NOMEN_DATASET_LABELS[datasetKey]}" estava marcado como corrompido na origem do backup.`
      );
      continue;
    }

    if (rawDataset === undefined) {
      if (declaredState === 'absent') {
        plan.skippedAbsentDatasets.push(datasetKey);
      }
      continue;
    }

    sawExplicitMetadataOrValue = true;

    if (rawDataset === null) {
      // Chave ausente explicitamente na origem: preservar armazenamento atual sem erro
      plan.skippedAbsentDatasets.push(datasetKey);
      continue;
    }

    if (datasetKey === 'profiles') {
      const check = validateProfilesDataset(rawDataset);
      if (check.valid === false) {
        plan.failedDatasets.push('profiles');
        plan.warnings.push((check as { valid: false; reason: string }).reason);
        continue;
      }
      const existing = readExistingValidArray(storage, NOMEN_STORAGE_KEYS.profiles, validateProfilesDataset);
      const finalProfiles =
        mode === 'merge' && existing
          ? sanitizeHydratedProfiles(mergeById(existing, check.data))
          : check.data;
      plan.datasetsToCommit.profiles = finalProfiles;
      plan.restoredDatasets.push('profiles');
      plan.counts.profiles = finalProfiles.length;
    } else if (datasetKey === 'catalog') {
      const check = validateCatalogDataset(rawDataset);
      if (check.valid === false) {
        plan.failedDatasets.push('catalog');
        plan.warnings.push((check as { valid: false; reason: string }).reason);
        continue;
      }
      const existing = readExistingValidArray(storage, NOMEN_STORAGE_KEYS.catalog, validateCatalogDataset);
      const finalCatalog =
        mode === 'merge' && existing ? mergeById(existing, check.data) : check.data;
      plan.datasetsToCommit.catalog = finalCatalog;
      plan.restoredDatasets.push('catalog');
      plan.counts.catalog = finalCatalog.length;
    } else if (datasetKey === 'planetsSystem') {
      const check = validatePlanetsDataset(rawDataset);
      if (check.valid === false) {
        plan.failedDatasets.push('planetsSystem');
        plan.warnings.push((check as { valid: false; reason: string }).reason);
        continue;
      }
      const existing = readExistingValidArray(storage, NOMEN_STORAGE_KEYS.planetsSystem, validatePlanetsDataset);
      const finalPlanets =
        mode === 'merge' && existing ? mergePlanetsByOrbit(existing, check.data) : check.data;
      plan.datasetsToCommit.planetsSystem = finalPlanets;
      plan.restoredDatasets.push('planetsSystem');
      plan.counts.planetsSystem = finalPlanets.length;
    } else if (datasetKey === 'families') {
      const check = validateFamiliesDataset(rawDataset);
      if (check.valid === false) {
        plan.failedDatasets.push('families');
        plan.warnings.push((check as { valid: false; reason: string }).reason);
        continue;
      }
      const existing = readExistingValidArray(storage, NOMEN_STORAGE_KEYS.families, validateFamiliesDataset);
      const finalFamilies =
        mode === 'merge' && existing ? mergeById(existing, check.data) : check.data;
      plan.datasetsToCommit.families = finalFamilies;
      plan.restoredDatasets.push('families');
      plan.counts.families = finalFamilies.length;
    }
  }

  // Se `nomen: {}` foi fornecido vazio sem keyStates e sem nenhum conjunto válido, sinalizar incompletude
  if (
    !sawExplicitMetadataOrValue &&
    plan.restoredDatasets.length === 0 &&
    plan.skippedAbsentDatasets.length === 0 &&
    plan.failedDatasets.length === 0
  ) {
    plan.failedDatasets.push(...ALL_NOMEN_DATASET_KEYS);
    plan.warnings.push(
      'O bloco "nomen" do arquivo está vazio e não contém nenhum conjunto de dados reconhecido (profiles, catalog, planetsSystem ou families).'
    );
  }

  return plan;
}

/**
 * Fase 2 (Persistência e sincronização de interface):
 * Grava apenas os conjuntos validados no localStorage e atualiza o NomenProvider montado.
 */
export function commitNomenRestorePlan(
  plan: NomenRestorePlan,
  mode: NomenImportMode = 'merge',
  explicitStorage?: Storage | null
): void {
  if (plan.restoredDatasets.length === 0) {
    return;
  }

  const storage = getSafeLocalStorage(explicitStorage);
  if (storage) {
    if (plan.datasetsToCommit.profiles !== undefined) {
      storage.setItem(NOMEN_STORAGE_KEYS.profiles, JSON.stringify(plan.datasetsToCommit.profiles));
    }
    if (plan.datasetsToCommit.catalog !== undefined) {
      storage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(plan.datasetsToCommit.catalog));
    }
    if (plan.datasetsToCommit.planetsSystem !== undefined) {
      storage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(plan.datasetsToCommit.planetsSystem));
    }
    if (plan.datasetsToCommit.families !== undefined) {
      storage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(plan.datasetsToCommit.families));
    }
    try {
      // Marca a limpeza inicial como concluída para que a primeira abertura do NOMEN
      // nunca apague perfis preset, famílias ou planetas recém-restaurados do backup.
      storage.setItem('nomen_presets_cleaned_v1', '1');
    } catch {
      // ignore quota errors
    }
  }

  emitNomenBackupSync({
    mode,
    restoredDatasets: [...plan.restoredDatasets],
    profiles: plan.datasetsToCommit.profiles,
    catalog: plan.datasetsToCommit.catalog,
    planetsSystem: plan.datasetsToCommit.planetsSystem,
    families: plan.datasetsToCommit.families,
  });
}

// ============================================================================
// NOMEN INCREMENTAL CLOUD SYNC HELPERS (Firebase RTDB)
// ============================================================================

export const NOMEN_SYNC_QUEUE_KEY = 'story_codex_nomen_sync_queue_v1';
export const NOMEN_SYNC_META_KEY = 'story_codex_nomen_sync_meta_v1';

export interface NomenSyncChangeRecord {
  id: string; // `${dataset}:${itemId}`
  dataset: NomenDatasetKey;
  itemId: string;
  op: 'upsert' | 'delete';
  updatedAt: string;
}

export interface NomenSyncMetadata {
  ownerUid?: string;
  lastSyncedAt?: string;
  recordHashes: Record<string, string>; // `${dataset}:${itemId}` -> hash
  deletedTombstones: Record<string, string>; // `${dataset}:${itemId}` -> ISO timestamp
}

let nomenSyncSuppressedDepth = 0;
const nomenQueueListeners = new Set<(queue: NomenSyncChangeRecord[]) => void>();

export function isNomenSyncSuppressed(): boolean {
  return nomenSyncSuppressedDepth > 0;
}

export async function withNomenSyncSuppressed<T>(fn: () => Promise<T> | T): Promise<T> {
  nomenSyncSuppressedDepth += 1;
  try {
    return await fn();
  } finally {
    nomenSyncSuppressedDepth = Math.max(0, nomenSyncSuppressedDepth - 1);
  }
}

export function subscribeNomenSyncQueue(
  listener: (queue: NomenSyncChangeRecord[]) => void
): () => void {
  nomenQueueListeners.add(listener);
  return () => {
    nomenQueueListeners.delete(listener);
  };
}

function notifyNomenQueueListeners(queue: NomenSyncChangeRecord[]) {
  for (const listener of Array.from(nomenQueueListeners)) {
    try {
      listener(queue);
    } catch {
      // ignore
    }
  }
}

export function getNomenItemKey(dataset: NomenDatasetKey, item: any): string {
  if (dataset === 'planetsSystem') {
    return `orbit_${item?.orbitPosition ?? ''}`;
  }
  return String(item?.id || '');
}

export function readNomenSyncQueue(explicitStorage?: Storage | null): NomenSyncChangeRecord[] {
  const storage = getSafeLocalStorage(explicitStorage);
  if (!storage) return [];
  try {
    const raw = storage.getItem(NOMEN_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeNomenSyncQueue(
  queue: NomenSyncChangeRecord[],
  explicitStorage?: Storage | null
): void {
  const storage = getSafeLocalStorage(explicitStorage);
  if (!storage) return;
  try {
    storage.setItem(NOMEN_SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore quota errors
  }
  notifyNomenQueueListeners(queue);
}

export function enqueueNomenSyncChanges(
  changes: Array<{ dataset: NomenDatasetKey; itemId: string; op: 'upsert' | 'delete' }>,
  explicitStorage?: Storage | null
): void {
  if (nomenSyncSuppressedDepth > 0 || changes.length === 0) return;
  const current = readNomenSyncQueue(explicitStorage);
  const map = new Map<string, NomenSyncChangeRecord>();
  for (const entry of current) {
    map.set(entry.id, entry);
  }
  const now = new Date().toISOString();
  for (const ch of changes) {
    if (!ch.itemId) continue;
    const id = `${ch.dataset}:${ch.itemId}`;
    map.set(id, {
      id,
      dataset: ch.dataset,
      itemId: ch.itemId,
      op: ch.op,
      updatedAt: now,
    });
  }
  writeNomenSyncQueue(Array.from(map.values()), explicitStorage);
}

export function clearNomenSyncQueueItems(
  ids: string[],
  explicitStorage?: Storage | null
): void {
  if (!ids.length) return;
  const idSet = new Set(ids);
  const remaining = readNomenSyncQueue(explicitStorage).filter((c) => !idSet.has(c.id));
  writeNomenSyncQueue(remaining, explicitStorage);
}

export function clearAllNomenSyncQueue(explicitStorage?: Storage | null): void {
  writeNomenSyncQueue([], explicitStorage);
}

export function readNomenSyncMeta(explicitStorage?: Storage | null): NomenSyncMetadata {
  const storage = getSafeLocalStorage(explicitStorage);
  if (!storage) {
    return { recordHashes: {}, deletedTombstones: {} };
  }
  try {
    const raw = storage.getItem(NOMEN_SYNC_META_KEY);
    if (!raw) return { recordHashes: {}, deletedTombstones: {} };
    const parsed = JSON.parse(raw);
    return {
      ownerUid: typeof parsed?.ownerUid === 'string' ? parsed.ownerUid : undefined,
      lastSyncedAt: typeof parsed?.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
      recordHashes: isPlainObject(parsed?.recordHashes) ? parsed.recordHashes : {},
      deletedTombstones: isPlainObject(parsed?.deletedTombstones) ? parsed.deletedTombstones : {},
    };
  } catch {
    return { recordHashes: {}, deletedTombstones: {} };
  }
}

export function saveNomenSyncMeta(
  meta: NomenSyncMetadata,
  explicitStorage?: Storage | null
): void {
  const storage = getSafeLocalStorage(explicitStorage);
  if (!storage) return;
  try {
    storage.setItem(NOMEN_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export function readEffectiveNomenDatasets(explicitStorage?: Storage | null): {
  profiles: LinguisticProfile[];
  catalog: CatalogItem[];
  planetsSystem: PlanetRecord[];
  families: FamilyRegistry[];
} {
  const snap = readNomenBackupSnapshot(explicitStorage);
  return {
    profiles: snap.profiles ? sanitizeHydratedProfiles(snap.profiles) : [],
    catalog: snap.catalog || [],
    planetsSystem:
      snap.planetsSystem && snap.planetsSystem.length === 7
        ? snap.planetsSystem
        : [...EMPTY_PLANETS_SYSTEM],
    families: snap.families || [],
  };
}

export async function applyRemoteNomenDatasets(
  datasets: Partial<{
    profiles: LinguisticProfile[];
    catalog: CatalogItem[];
    planetsSystem: PlanetRecord[];
    families: FamilyRegistry[];
  }>,
  explicitStorage?: Storage | null
): Promise<void> {
  const restoredDatasets: NomenDatasetKey[] = [];
  const storage = getSafeLocalStorage(explicitStorage);

  await withNomenSyncSuppressed(() => {
    if (datasets.profiles !== undefined) {
      const clean = sanitizeHydratedProfiles(datasets.profiles);
      storage?.setItem(NOMEN_STORAGE_KEYS.profiles, JSON.stringify(clean));
      restoredDatasets.push('profiles');
      datasets.profiles = clean;
    }
    if (datasets.catalog !== undefined) {
      storage?.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify(datasets.catalog));
      restoredDatasets.push('catalog');
    }
    if (datasets.planetsSystem !== undefined && datasets.planetsSystem.length === 7) {
      const sorted = [...datasets.planetsSystem].sort(
        (a, b) => a.orbitPosition - b.orbitPosition
      );
      storage?.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(sorted));
      restoredDatasets.push('planetsSystem');
      datasets.planetsSystem = sorted;
    }
    if (datasets.families !== undefined) {
      storage?.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify(datasets.families));
      restoredDatasets.push('families');
    }

    if (restoredDatasets.length > 0) {
      emitNomenBackupSync({
        mode: 'replace',
        restoredDatasets,
        profiles: datasets.profiles,
        catalog: datasets.catalog,
        planetsSystem: datasets.planetsSystem,
        families: datasets.families,
      });
    }
  });
}

export async function clearLocalNomenForAccountSwitch(
  explicitStorage?: Storage | null
): Promise<void> {
  await withNomenSyncSuppressed(() => {
    const storage = getSafeLocalStorage(explicitStorage);
    if (storage) {
      storage.setItem(NOMEN_STORAGE_KEYS.profiles, JSON.stringify([]));
      storage.setItem(NOMEN_STORAGE_KEYS.catalog, JSON.stringify([]));
      storage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(EMPTY_PLANETS_SYSTEM));
      storage.setItem(NOMEN_STORAGE_KEYS.families, JSON.stringify([]));
      storage.removeItem(NOMEN_SYNC_QUEUE_KEY);
      storage.removeItem(NOMEN_SYNC_META_KEY);
    }
    notifyNomenQueueListeners([]);
    emitNomenBackupSync({
      mode: 'replace',
      restoredDatasets: [...ALL_NOMEN_DATASET_KEYS],
      profiles: [],
      catalog: [],
      planetsSystem: [...EMPTY_PLANETS_SYSTEM],
      families: [],
    });
  });
}

