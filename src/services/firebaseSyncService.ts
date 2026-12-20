import {
  Database,
  get,
  getDatabase,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onValue,
  ref,
  remove,
  set,
  update,
} from 'firebase/database';
import { codexDB } from '../db/indexedDB';
import { Project } from '../types/codex';
import {
  CloudSyncState,
  ProjectSyncMetadata,
  SyncConflictRecord,
  VersionSnapshotRecord,
} from '../types/settingsSyncShare';
import {
  getAppPreferences,
  loadAppPreferences,
  saveAppPreferences,
  subscribeAppPreferences,
} from './appPreferencesService';
import {
  applyRemoteSpellcheckSnapshot,
  exportSpellcheckSyncSnapshot,
  subscribeSpellcheckChanges,
} from './spellcheckService';
import {
  GoogleAuthStateSnapshot,
  RtdbAccessProbeResult,
  getFirebaseAuth,
  getFirebaseDatabase,
  getFirebaseDatabaseDiagnostics,
  getFirebaseDatabaseUrl,
  getGoogleAuthStateSnapshot,
  probeRealtimeDatabaseAccess,
  subscribeGoogleAuth,
} from './googleAuthService';
import { attemptThreeWayMerge, stableRecordHash } from './syncMergeUtils';
import {
  CODEX_ASSET_URI_PREFIX,
  RemoteAssetPayload,
  SkippedAssetWarning,
  dehydrateRecordMediaForRemote,
  hydrateAtlasAssetFromRemote,
  hydrateRecordMediaFromRemote,
  serializeAtlasAssetForRemote,
} from './mediaAssetService';
import {
  ALL_NOMEN_DATASET_KEYS,
  NOMEN_STORAGE_KEYS,
  NomenDatasetKey,
  applyRemoteNomenDatasets,
  clearAllNomenSyncQueue,
  clearLocalNomenForAccountSwitch,
  clearNomenSyncQueueItems,
  getNomenItemKey,
  getSafeLocalStorage,
  readEffectiveNomenDatasets,
  readNomenSyncMeta,
  readNomenSyncQueue,
  saveNomenSyncMeta,
  subscribeNomenSyncQueue,
} from '../nomen/utils/nomenBackupSync';

export { attemptThreeWayMerge, stableRecordHash };

const DEVICE_ID_STORAGE_KEY = 'story_codex_device_id_v1';
const THEME_STORAGE_KEY = 'story_codex_theme';
const THEME_UPDATED_AT_STORAGE_KEY = 'story_codex_theme_updated_at_v1';
const TEMPLATES_TOMBSTONES_STORAGE_KEY = 'story_codex_templates_tombstones_v1';

export const PROJECT_RECORD_STORES = [
  'entities',
  'relations',
  'timeline',
  'notes',
  'categories',
  'tags',
  'folders',
  'arcs',
  'motivations',
  'conflicts',
  'scenes',
  'beats',
  'spines',
  'clues',
  'works',
  'workParts',
  'chapters',
  'atlasMaps',
  'atlasLayers',
  'atlasRegions',
  'atlasMarkers',
  'atlasPaths',
  'atlasMapRelations',
] as const;

export type ProjectRecordStoreName = (typeof PROJECT_RECORD_STORES)[number];

export interface SyncStatusSnapshot {
  state: CloudSyncState;
  lastSyncedAt: string | null;
  pendingCount: number;
  conflictsCount: number;
  lastError: string | null;
  currentProjectId: string | null;
  activeStep: string | null;
  migrationStatus: 'idle' | 'completed' | 'not_needed';
  warnings: string[];
}

export interface RealtimeDbAdapter {
  get(path: string): Promise<any>;
  set(path: string, value: any): Promise<void>;
  update(path: string, patches: Record<string, any>): Promise<void>;
  remove(path: string): Promise<void>;
  subscribeChildEvents?(
    path: string,
    handlers: {
      onAdded?: (key: string, val: any) => void;
      onChanged?: (key: string, val: any) => void;
      onRemoved?: (key: string) => void;
    }
  ): () => void;
  subscribeValue?(path: string, onValueCb: (val: any) => void): () => void;
}

export interface SyncEngineDependencies {
  db: typeof codexDB;
  getAuthSnapshot: () => GoogleAuthStateSnapshot;
  subscribeAuth: (cb: (snap: GoogleAuthStateSnapshot) => void) => () => void;
  getDbAdapter: () => RealtimeDbAdapter | null;
  isConfigured: () => boolean;
  isOnline: () => boolean;
  getStorage: () => Storage | null;
  probeConnection?: (uid: string) => Promise<RtdbAccessProbeResult>;
  deviceId?: string;
  onRemoteDataApplied?: (info: {
    projectIds: string[];
    nomenUpdated: boolean;
    themeUpdated?: string | null;
    spellcheckUpdated?: boolean;
    templatesUpdated?: boolean;
  }) => Promise<void> | void;
  debounceMs?: number;
}

export function encodeRtdbKey(raw: string): string {
  return raw
    .replace(/%/g, '%25')
    .replace(/\./g, '%2E')
    .replace(/\$/g, '%24')
    .replace(/#/g, '%23')
    .replace(/\[/g, '%5B')
    .replace(/\]/g, '%5D')
    .replace(/\//g, '%2F');
}

export function decodeRtdbKey(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

export function makeTombstoneKey(storeName: string, recordId: string): string {
  return `${storeName}__${encodeRtdbKey(recordId)}`;
}

function getOrCreateDeviceId(storage: Storage | null): string {
  try {
    if (storage) {
      const existing = storage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing) return existing;
      const created = `dev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      storage.setItem(DEVICE_ID_STORAGE_KEY, created);
      return created;
    }
  } catch {
    // ignore
  }
  return `dev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function getRemoteAssetFromSnapshot(
  remoteAssetsRoot: Record<string, RemoteAssetPayload> | null | undefined,
  assetId: string
): RemoteAssetPayload | undefined {
  if (!remoteAssetsRoot || !assetId) return undefined;
  return remoteAssetsRoot[encodeRtdbKey(assetId)] || remoteAssetsRoot[assetId];
}

function pushUniqueWarning(warningsOut: string[], message: string, maxWarnings = 40): void {
  if (!message || warningsOut.includes(message)) return;
  if (warningsOut.length < maxWarnings) {
    warningsOut.push(message);
  }
}

function readTemplateTombstones(storage: Storage | null): Record<string, string> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(TEMPLATES_TOMBSTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveTemplateTombstones(
  storage: Storage | null,
  tombstones: Record<string, string>
): void {
  if (!storage) return;
  try {
    storage.setItem(TEMPLATES_TOMBSTONES_STORAGE_KEY, JSON.stringify(tombstones));
  } catch {
    // ignore quota errors
  }
}

function sanitizeForRtdb(value: unknown): any {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : sanitizeForRtdb(item)));
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined || k === 'blob') continue;
    out[k] = sanitizeForRtdb(v);
  }
  return out;
}

function extractRecordsMapForProject(dataset: Awaited<ReturnType<typeof codexDB.getProjectSyncDataset>>): Record<
  ProjectRecordStoreName,
  any[]
> {
  return {
    entities: dataset.entities || [],
    relations: dataset.relations || [],
    timeline: dataset.timeline || [],
    notes: dataset.notes || [],
    categories: dataset.categories || [],
    tags: dataset.tags || [],
    folders: dataset.folders || [],
    arcs: dataset.arcs || [],
    motivations: dataset.motivations || [],
    conflicts: dataset.conflicts || [],
    scenes: dataset.scenes || [],
    beats: dataset.beats || [],
    spines: dataset.spine ? [dataset.spine] : [],
    clues: dataset.clues || [],
    works: dataset.works || [],
    workParts: dataset.workParts || [],
    chapters: dataset.chapters || [],
    atlasMaps: dataset.atlasMaps || [],
    atlasLayers: dataset.atlasLayers || [],
    atlasRegions: dataset.atlasRegions || [],
    atlasMarkers: dataset.atlasMarkers || [],
    atlasPaths: dataset.atlasPaths || [],
    atlasMapRelations: dataset.atlasMapRelations || [],
  };
}

function isDefaultStarterProjectName(name?: string): boolean {
  const n = (name || '').trim();
  return !n || n === 'Novo Universo' || n === 'Meu Primeiro Universo';
}

export function isUntouchedDefaultStarterMeta(project: Partial<Project> | null | undefined): boolean {
  if (!project || project.id !== 'proj_default') return false;
  if (!isDefaultStarterProjectName(project.name)) return false;
  if (project.description && project.description.trim().length > 0) return false;
  if (project.coverImage) return false;
  return true;
}

function isProjectSubstantivelyModified(
  project: Project | undefined,
  dataset: Awaited<ReturnType<typeof codexDB.getProjectSyncDataset>>
): boolean {
  if (!project) return false;
  if (project.id !== 'proj_default') return true;
  if (!isDefaultStarterProjectName(project.name)) {
    return true;
  }
  if (project.description && project.description.trim().length > 0) return true;
  if (project.coverImage) return true;
  return (
    dataset.entities.length > 0 ||
    dataset.relations.length > 0 ||
    dataset.timeline.length > 0 ||
    dataset.notes.length > 0 ||
    dataset.tags.length > 0 ||
    dataset.folders.length > 0 ||
    dataset.arcs.length > 0 ||
    dataset.motivations.length > 0 ||
    dataset.conflicts.length > 0 ||
    dataset.scenes.length > 0 ||
    dataset.beats.length > 0 ||
    Boolean(dataset.spine) ||
    dataset.clues.length > 0 ||
    dataset.works.length > 0 ||
    dataset.workParts.length > 0 ||
    dataset.chapters.length > 0 ||
    dataset.atlasMaps.length > 0 ||
    dataset.atlasLayers.length > 0 ||
    dataset.atlasRegions.length > 0 ||
    dataset.atlasMarkers.length > 0 ||
    dataset.atlasPaths.length > 0 ||
    dataset.atlasMapRelations.length > 0
  );
}

function hasRemoteRecordsData(remoteProjSnapshot: any): boolean {
  if (!remoteProjSnapshot || typeof remoteProjSnapshot !== 'object') return false;
  const records = remoteProjSnapshot.records;
  if (!records || typeof records !== 'object') return false;
  for (const bucket of Object.values(records)) {
    if (bucket && typeof bucket === 'object' && Object.keys(bucket).length > 0) {
      return true;
    }
  }
  return false;
}

function getRecordTimestamp(rec: any): string {
  if (!rec || typeof rec !== 'object') return '';
  if (typeof rec.updatedAt === 'string' && rec.updatedAt.trim()) return rec.updatedAt.trim();
  if (typeof rec.createdAt === 'string' && rec.createdAt.trim()) return rec.createdAt.trim();
  return '';
}

export interface RecoverableProjectCandidate {
  key: string;
  source: 'snapshot' | 'conflict' | 'orphan_records' | 'local_storage' | 'cloud';
  projectId: string;
  name: string;
  updatedAt?: string;
  summary: string;
  snapshotId?: string;
  conflictId?: string;
  conflictSide?: 'local' | 'remote';
  entitiesCount?: number;
  chaptersCount?: number;
  mapsCount?: number;
  canRestoreAsCopy: boolean;
}

export function isValidProjectRecord(rec: any): rec is Project {
  return Boolean(
    rec &&
      typeof rec === 'object' &&
      !Array.isArray(rec) &&
      typeof rec.id === 'string' &&
      rec.id.trim().length > 0 &&
      typeof rec.name === 'string' &&
      rec.name.trim().length > 0
  );
}

export function isValidStoreRecord(storeName: ProjectRecordStoreName, rec: any): boolean {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
  if (typeof rec.id !== 'string' || rec.id.trim().length === 0) return false;

  const semanticKeys = Object.keys(rec).filter(
    (k) => k !== 'id' && k !== 'projectId' && k !== 'updatedAt' && k !== 'createdAt'
  );
  if (semanticKeys.length === 0) return false;

  switch (storeName) {
    case 'entities':
      return (
        typeof rec.type === 'string' &&
        rec.type.trim().length > 0 &&
        (typeof rec.name === 'string' || Array.isArray(rec.sections))
      );
    case 'relations':
      return (
        (typeof rec.sourceEntityId === 'string' && typeof rec.targetEntityId === 'string') ||
        (typeof rec.sourceId === 'string' && typeof rec.targetId === 'string')
      );
    case 'works':
    case 'workParts':
      return typeof rec.title === 'string';
    case 'chapters':
      return typeof rec.title === 'string' || typeof rec.workId === 'string';
    case 'atlasMaps':
      return typeof rec.name === 'string' && rec.name.trim().length > 0;
    case 'categories':
    case 'tags':
    case 'folders':
      return typeof rec.name === 'string' || typeof rec.label === 'string';
    default:
      return true;
  }
}

export function isValidNomenItem(datasetKey: NomenDatasetKey, item: any): boolean {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  switch (datasetKey) {
    case 'profiles':
    case 'catalog':
      return (
        typeof item.id === 'string' &&
        item.id.trim().length > 0 &&
        typeof item.name === 'string' &&
        item.name.trim().length > 0
      );
    case 'families':
      return (
        typeof item.id === 'string' &&
        item.id.trim().length > 0 &&
        typeof item.familyName === 'string' &&
        item.familyName.trim().length > 0
      );
    case 'planetsSystem':
      return (
        typeof item.orbitPosition === 'number' &&
        Number.isFinite(item.orbitPosition) &&
        typeof item.officialName === 'string'
      );
    default:
      return false;
  }
}

const RTDB_OPERATION_TIMEOUT_MS = 25000;
export const DEFAULT_RTDB_BATCH_MAX_ENTRIES = 25;
export const DEFAULT_RTDB_BATCH_MAX_BYTES = 450 * 1024;

export interface StagedRtdbEntry {
  path: string;
  value: any;
  phase: 'asset' | 'record';
  queueIds?: string[];
  recordHashEntry?: { key: string; hash: string | null };
  assetHashEntry?: { id: string; hash: string };
  tombstoneEntry?: { key: string; deletedAt: string };
}

export interface RtdbUpdateBatch {
  patches: Record<string, any>;
  queueIds: string[];
  recordHashes: Array<{ key: string; hash: string | null }>;
  assetHashes: Array<{ id: string; hash: string }>;
  tombstones: Array<{ key: string; deletedAt: string }>;
  approxBytes: number;
}

function estimateRtdbEntryBytes(path: string, value: unknown): number {
  try {
    return path.length + (value === null ? 4 : JSON.stringify(value).length) + 16;
  } catch {
    return path.length + 1024;
  }
}

export function buildRtdbUpdateBatches(
  entries: StagedRtdbEntry[],
  options: { maxEntriesPerBatch?: number; maxBytesPerBatch?: number } = {}
): RtdbUpdateBatch[] {
  if (entries.length === 0) return [];
  const maxEntries = options.maxEntriesPerBatch ?? DEFAULT_RTDB_BATCH_MAX_ENTRIES;
  const maxBytes = options.maxBytesPerBatch ?? DEFAULT_RTDB_BATCH_MAX_BYTES;

  // Deduplicate by path while preserving asset-before-record order
  const dedupedMap = new Map<string, StagedRtdbEntry>();
  for (const entry of entries) {
    const existing = dedupedMap.get(entry.path);
    if (!existing) {
      dedupedMap.set(entry.path, {
        ...entry,
        queueIds: entry.queueIds ? [...entry.queueIds] : [],
      });
    } else {
      const mergedQueueIds = Array.from(
        new Set([...(existing.queueIds || []), ...(entry.queueIds || [])])
      );
      dedupedMap.set(entry.path, {
        ...entry,
        phase: existing.phase === 'asset' || entry.phase === 'asset' ? 'asset' : 'record',
        queueIds: mergedQueueIds,
      });
    }
  }

  const ordered = [
    ...Array.from(dedupedMap.values()).filter((e) => e.phase === 'asset'),
    ...Array.from(dedupedMap.values()).filter((e) => e.phase !== 'asset'),
  ];

  const batches: RtdbUpdateBatch[] = [];
  let current: RtdbUpdateBatch | null = null;
  let currentCount = 0;

  const flushCurrent = () => {
    if (current && currentCount > 0) {
      batches.push(current);
    }
    current = null;
    currentCount = 0;
  };

  let prevPhase: 'asset' | 'record' | null = null;
  for (const entry of ordered) {
    const entryBytes = estimateRtdbEntryBytes(entry.path, entry.value);
    if (
      current &&
      (prevPhase !== entry.phase ||
        currentCount >= maxEntries ||
        current.approxBytes + entryBytes > maxBytes)
    ) {
      flushCurrent();
    }

    if (!current) {
      current = {
        patches: {},
        queueIds: [],
        recordHashes: [],
        assetHashes: [],
        tombstones: [],
        approxBytes: 0,
      };
    }

    current.patches[entry.path] = entry.value;
    current.approxBytes += entryBytes;
    currentCount += 1;
    prevPhase = entry.phase;

    if (entry.queueIds?.length) {
      current.queueIds.push(...entry.queueIds);
    }
    if (entry.recordHashEntry) {
      current.recordHashes.push(entry.recordHashEntry);
    }
    if (entry.assetHashEntry) {
      current.assetHashes.push(entry.assetHashEntry);
    }
    if (entry.tombstoneEntry) {
      current.tombstones.push(entry.tombstoneEntry);
    }
  }

  flushCurrent();
  return batches;
}

async function withRtdbTimeout<T>(
  operationLabel: string,
  promise: Promise<T>,
  timeoutMs = RTDB_OPERATION_TIMEOUT_MS
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          const diag = getFirebaseDatabaseDiagnostics();
          if (diag.projectMismatch) {
            reject(new Error('PERMISSION_DENIED'));
            return;
          }
          reject(
            new Error(
              `DB_TIMEOUT: Tempo limite excedido ao ${operationLabel} no Firebase Realtime Database (${Math.round(
                timeoutMs / 1000
              )}s).`
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function createSdkRealtimeDbAdapter(database: Database): RealtimeDbAdapter {
  return {
    async get(path: string) {
      const snap = await withRtdbTimeout('ler dados', get(ref(database, path)));
      return snap.exists() ? snap.val() : null;
    },
    async set(path: string, value: any) {
      await withRtdbTimeout('gravar dados', set(ref(database, path), sanitizeForRtdb(value)));
    },
    async update(path: string, patches: Record<string, any>) {
      const cleanPatches: Record<string, any> = {};
      for (const [k, v] of Object.entries(patches)) {
        cleanPatches[k] = v === null ? null : sanitizeForRtdb(v);
      }
      await withRtdbTimeout('atualizar registros', update(ref(database, path), cleanPatches));
    },
    async remove(path: string) {
      await withRtdbTimeout('remover registro', remove(ref(database, path)));
    },
    subscribeChildEvents(path, handlers) {
      const dbRef = ref(database, path);
      const unsubs: Array<() => void> = [];
      if (handlers.onAdded) {
        unsubs.push(
          onChildAdded(dbRef, (snap) => {
            if (snap.key) handlers.onAdded?.(snap.key, snap.val());
          })
        );
      }
      if (handlers.onChanged) {
        unsubs.push(
          onChildChanged(dbRef, (snap) => {
            if (snap.key) handlers.onChanged?.(snap.key, snap.val());
          })
        );
      }
      if (handlers.onRemoved) {
        unsubs.push(
          onChildRemoved(dbRef, (snap) => {
            if (snap.key) handlers.onRemoved?.(snap.key);
          })
        );
      }
      return () => {
        unsubs.forEach((u) => {
          try {
            u();
          } catch {
            // ignore
          }
        });
      };
    },
    subscribeValue(path, onValueCb) {
      const dbRef = ref(database, path);
      return onValue(dbRef, (snap) => {
        onValueCb(snap.exists() ? snap.val() : null);
      });
    },
  };
}

let cachedSdkDatabase: Database | null = null;
let cachedSdkAdapter: RealtimeDbAdapter | null = null;

function getDefaultSdkAdapter(): RealtimeDbAdapter | null {
  try {
    const database = getFirebaseDatabase();
    if (!database) return null;
    if (cachedSdkDatabase !== database || !cachedSdkAdapter) {
      cachedSdkDatabase = database;
      cachedSdkAdapter = createSdkRealtimeDbAdapter(database);
    }
    return cachedSdkAdapter;
  } catch {
    return null;
  }
}

export function classifySyncError(err: any): {
  state: 'unconfigured' | 'needs_auth' | 'permission_denied' | 'db_unavailable' | 'offline' | 'error';
  message: string;
} {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');
  const lower = msg.toLowerCase();

  if (
    msg.startsWith('AUTH_REQUIRED:') ||
    msg.startsWith('AUTH_TOKEN_') ||
    msg.startsWith('AUTH_UID_MISMATCH:') ||
    code === 'auth/user-token-expired' ||
    code === 'auth/invalid-user-token'
  ) {
    return {
      state: 'needs_auth',
      message:
        msg.replace(/^AUTH_[A-Z_]+:\s*/i, '') ||
        'Sessão Google inválida ou expirada para autenticar no Firebase Realtime Database. Entre novamente com sua conta Google.',
    };
  }
  if (
    code === 'PERMISSION_DENIED' ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied')
  ) {
    const diag = getFirebaseDatabaseDiagnostics();
    if (diag.projectMismatch && diag.projectId && diag.databaseProjectId) {
      return {
        state: 'permission_denied',
        message:
          `Permissão negada no Firebase Realtime Database (PERMISSION_DENIED): a URL configurada pertence ao projeto "${diag.databaseProjectId}", enquanto o Firebase Authentication está no projeto "${diag.projectId}". Crie o Realtime Database no projeto "${diag.projectId}" (publicando database.rules.json) ou alinhe os projetos. Suas alterações locais continuam salvas no IndexedDB.`,
      };
    }
    return {
      state: 'permission_denied',
      message:
        'Permissão negada no Firebase Realtime Database (PERMISSION_DENIED). Confirme se as regras de database.rules.json foram publicadas no Console do Firebase e se você está conectado à conta correta.',
    };
  }
  if (
    msg.includes('DATABASE_NOT_CONFIGURED') ||
    msg.includes('não está configurado') ||
    msg.includes('databaseURL')
  ) {
    const diag = getFirebaseDatabaseDiagnostics();
    return {
      state: 'unconfigured',
      message:
        diag.validationError ||
        'Firebase Realtime Database não está configurado neste projeto (defina databaseURL em firebase-applet-config.json ou VITE_FIREBASE_DATABASE_URL após habilitar o Realtime Database no Console).',
    };
  }
  if (msg.startsWith('DB_TIMEOUT:')) {
    return {
      state: 'error',
      message:
        msg.replace(/^DB_TIMEOUT:\s*/i, '') ||
        'Tempo limite excedido durante o envio em lotes para o Firebase Realtime Database. Os lotes já confirmados foram salvos e as alterações restantes permanecem preservadas na fila local.',
    };
  }
  if (
    msg.startsWith('DB_UNAVAILABLE:') ||
    code === 'UNAVAILABLE' ||
    lower.includes('not found') ||
    lower.includes('database does not exist')
  ) {
    return {
      state: 'db_unavailable',
      message:
        msg.replace(/^DB_UNAVAILABLE:\s*/i, '') ||
        'Banco Firebase Realtime Database indisponível ou inacessível na URL configurada.',
    };
  }
  if (lower.includes('tempo limite')) {
    return {
      state: 'error',
      message:
        msg ||
        'Tempo limite excedido durante o envio em lotes para o Firebase Realtime Database. Os lotes já confirmados foram salvos e as alterações restantes permanecem preservadas na fila local.',
    };
  }
  if (
    msg.startsWith('NETWORK_OFFLINE:') ||
    lower.includes('network') ||
    msg.includes('DISCONNECTED') ||
    lower.includes('offline')
  ) {
    return {
      state: 'offline',
      message:
        'Sem conexão estável com o Firebase Realtime Database. Suas alterações pendentes permanecem salvas localmente.',
    };
  }
  return {
    state: 'error',
    message: msg || 'Erro durante a sincronização com a nuvem.',
  };
}

function formatSyncError(err: any): string {
  return classifySyncError(err).message;
}

export function createFirebaseSyncEngine(deps: SyncEngineDependencies) {
  let syncSnapshot: SyncStatusSnapshot = {
    state: 'disconnected',
    lastSyncedAt: null,
    pendingCount: 0,
    conflictsCount: 0,
    lastError: null,
    currentProjectId: null,
    activeStep: null,
    migrationStatus: 'idle',
    warnings: [],
  };

  const syncListeners = new Set<(snapshot: SyncStatusSnapshot) => void>();
  const baseRecordsByProject = new Map<string, Map<string, any>>();
  let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let activeSyncPromise: Promise<void> | null = null;
  let lifecycleBound = false;
  let listenerUnsubs: Array<() => void> = [];
  let listenerContextKey: string | null = null;
  let lastNotifiedUid: string | null = null;
  let syncedAccountUid: string | null = null;
  const deviceId = deps.deviceId || getOrCreateDeviceId(deps.getStorage());

  function emitSyncSnapshot(patch?: Partial<SyncStatusSnapshot>) {
    if (patch) {
      syncSnapshot = { ...syncSnapshot, ...patch };
    }
    const snap: SyncStatusSnapshot = {
      ...syncSnapshot,
      warnings: [...syncSnapshot.warnings],
    };
    syncListeners.forEach((cb) => {
      try {
        cb(snap);
      } catch {
        // ignore
      }
    });
  }

  function getBaseCache(projectId: string): Map<string, any> {
    let map = baseRecordsByProject.get(projectId);
    if (!map) {
      map = new Map<string, any>();
      baseRecordsByProject.set(projectId, map);
    }
    return map;
  }

  let attachedProjectIds = new Set<string>();
  const persistentOversizeWarnings = new Map<string, string>();

  function detachRemoteListeners() {
    for (const unsub of listenerUnsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    listenerUnsubs = [];
    listenerContextKey = null;
    attachedProjectIds = new Set<string>();
  }

  async function notifyRemoteDataApplied(
    projectIds: string[],
    nomenUpdated: boolean,
    extras?: {
      themeUpdated?: string | null;
      spellcheckUpdated?: boolean;
      templatesUpdated?: boolean;
    }
  ) {
    if (!deps.onRemoteDataApplied) return;
    if (
      projectIds.length === 0 &&
      !nomenUpdated &&
      !extras?.themeUpdated &&
      !extras?.spellcheckUpdated &&
      !extras?.templatesUpdated
    ) {
      return;
    }
    try {
      await deps.onRemoteDataApplied({
        projectIds,
        nomenUpdated,
        ...extras,
      });
    } catch {
      // ignore UI reload callback errors
    }
  }

  async function refreshSyncCounters(projectId?: string): Promise<void> {
    const [codexQueue, conflicts] = await Promise.all([
      deps.db.getSyncQueue(projectId),
      deps.db.getSyncConflicts(projectId),
    ]);
    const nomenQueue = readNomenSyncQueue(deps.getStorage());
    const pendingCount = codexQueue.length + nomenQueue.length;

    const auth = deps.getAuthSnapshot();
    const meta = projectId ? await deps.db.getSyncMeta(projectId) : null;
    const isErrorState =
      syncSnapshot.state === 'needs_auth' ||
      syncSnapshot.state === 'permission_denied' ||
      syncSnapshot.state === 'db_unavailable' ||
      syncSnapshot.state === 'error';

    let nextState: CloudSyncState = syncSnapshot.state;
    let nextError: string | null = syncSnapshot.lastError;

    if (!auth.user) {
      nextState = 'disconnected';
      nextError = auth.authError || null;
    } else if (!deps.isConfigured()) {
      nextState = 'unconfigured';
      const diag = getFirebaseDatabaseDiagnostics();
      nextError =
        diag.validationError || formatSyncError(new Error('DATABASE_NOT_CONFIGURED'));
    } else if (!deps.isOnline()) {
      nextState = 'offline';
      nextError = 'Sem conexão com a internet no momento. Suas alterações permanecem salvas no IndexedDB local.';
    } else if (syncSnapshot.state === 'syncing') {
      nextState = 'syncing';
    } else if (isErrorState && syncSnapshot.lastError) {
      nextState = syncSnapshot.state;
    } else if (conflicts.length > 0) {
      nextState = 'conflict';
      nextError = null;
    } else if (pendingCount > 0) {
      nextState = 'pending';
      nextError = null;
    } else if (meta?.lastSyncedAt || syncSnapshot.lastSyncedAt) {
      nextState = 'synced';
      nextError = null;
    } else {
      nextState = 'pending';
      nextError = null;
    }

    emitSyncSnapshot({
      state: nextState,
      pendingCount,
      conflictsCount: conflicts.length,
      lastError: nextError,
      lastSyncedAt: meta?.lastSyncedAt || syncSnapshot.lastSyncedAt,
      currentProjectId: projectId || syncSnapshot.currentProjectId,
    });
  }

  async function createManualCheckpoint(
    projectId: string,
    reason: VersionSnapshotRecord['reason'] = 'manual_checkpoint',
    summary?: string
  ): Promise<VersionSnapshotRecord> {
    const bundle = await deps.db.exportFullProjectBundle(projectId);
    const snapshot: VersionSnapshotRecord = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      projectId,
      createdAt: new Date().toISOString(),
      reason,
      summary:
        summary ||
        `Snapshot (${bundle.entities.length} fichas, ${bundle.storyTools.chapters.length} capítulos)`,
      payload: bundle,
    };
    await deps.db.saveVersionSnapshot(snapshot);
    return snapshot;
  }

  async function restoreVersionSnapshot(snapshotId: string, projectId: string): Promise<Project> {
    const snapshots = await deps.db.getVersionSnapshots(projectId);
    const target = snapshots.find((s) => s.id === snapshotId);
    if (!target) {
      throw new Error('Snapshot de recuperação não encontrado.');
    }
    await createManualCheckpoint(projectId, 'pre_restore', 'Backup automático antes da restauração');
    return deps.db.importFullProjectBundle(target.payload);
  }

  /**
   * Ensures strict multi-account isolation on the same browser/device:
   * - If previousOwnerUid === null -> keep local data so first sign-in can migrate safely.
   * - If previousOwnerUid !== null && previousOwnerUid !== currentUid ->
   *   purge previous account's synced cache (projects + NOMEN + queues) before loading new account.
   */
  async function ensureAccountIsolation(uid: string): Promise<{ switchedAccount: boolean }> {
    const prevOwner = deps.db.getSyncOwnerUid();
    const storage = deps.getStorage();
    const nomenMeta = readNomenSyncMeta(storage);
    const effectivePrevOwner = prevOwner || nomenMeta.ownerUid || null;

    if (effectivePrevOwner && effectivePrevOwner !== uid) {
      const allMeta = await deps.db.getAllSyncMeta();
      const allProjects = await deps.db.getProjects();
      const projectIdsToPurge = new Set<string>();

      for (const m of allMeta) {
        if (!m.ownerUid || m.ownerUid === effectivePrevOwner) {
          projectIdsToPurge.add(m.projectId);
        }
      }
      for (const p of allProjects) {
        const meta = allMeta.find((m) => m.projectId === p.id);
        if (!meta || meta.ownerUid === effectivePrevOwner) {
          projectIdsToPurge.add(p.id);
        }
      }

      for (const pid of projectIdsToPurge) {
        await deps.db.clearProjectLocalData(pid);
        baseRecordsByProject.delete(pid);
      }

      await deps.db.clearAllSyncQueue();
      await clearLocalNomenForAccountSwitch(storage);

      deps.db.setSyncOwnerUid(uid);
      saveNomenSyncMeta(
        {
          ownerUid: uid,
          recordHashes: {},
          deletedTombstones: {},
        },
        storage
      );
      return { switchedAccount: true };
    }

    deps.db.setSyncOwnerUid(uid);
    if (nomenMeta.ownerUid !== uid) {
      saveNomenSyncMeta({ ...nomenMeta, ownerUid: uid }, storage);
    }
    return { switchedAccount: false };
  }

  async function runIdempotentMigrationIfNeeded(
    adapter: RealtimeDbAdapter,
    uid: string
  ): Promise<boolean> {
    const migrationPath = `users/${uid}/meta/migration`;
    const existingMigration = await adapter.get(migrationPath);
    if (existingMigration && existingMigration.version >= 1) {
      emitSyncSnapshot({ migrationStatus: 'not_needed' });
      return false;
    }

    // Check if there are local projects with real user data or local NOMEN data
    const localProjects = await deps.db.getProjects();
    const remoteProjectsObj = (await adapter.get(`users/${uid}/projects`)) || {};
    const hasRemoteProjects = Object.keys(remoteProjectsObj).length > 0;

    let migratedCount = 0;
    for (const proj of localProjects) {
      const ds = await deps.db.getProjectSyncDataset(proj.id);
      const hasContent = isProjectSubstantivelyModified(ds.project, ds);
      if (!hasContent && hasRemoteProjects) {
        // Don't upload empty default starter over an existing cloud library
        continue;
      }
      if (hasContent) {
        const existingSnaps = await deps.db.getVersionSnapshots(proj.id);
        if (existingSnaps.length === 0) {
          await createManualCheckpoint(
            proj.id,
            'pre_sync',
            `Snapshot preventivo pré-migração para nuvem (${proj.name})`
          ).catch(() => {});
        }
        migratedCount += 1;
      }
    }

    await adapter.set(migrationPath, {
      version: 1,
      migratedAt: new Date().toISOString(),
      source: 'local_or_legacy_drive',
      deviceId,
      projectCount: migratedCount,
    });

    emitSyncSnapshot({ migrationStatus: migratedCount > 0 ? 'completed' : 'not_needed' });
    return migratedCount > 0;
  }

  async function syncSingleProject(
    adapter: RealtimeDbAdapter,
    uid: string,
    projectId: string,
    warningsOut: string[]
  ): Promise<{ changedLocally: boolean }> {
    const basePath = `users/${uid}/projects/${encodeRtdbKey(projectId)}`;
    const localMeta = await deps.db.getSyncMeta(projectId);
    const localDataset = await deps.db.getProjectSyncDataset(projectId);
    const pendingQueue = await deps.db.getSyncQueue(projectId);
    const pendingIds = new Set(pendingQueue.map((q) => q.id));
    const baseCache = getBaseCache(projectId);

    const existingConflicts = await deps.db.getSyncConflicts(projectId);
    const conflictKeys = new Set(existingConflicts.map((c) => `${c.storeName}:${c.recordId}`));

    // Check if whole project was deleted remotely
    const deletedProjectMarker = await adapter.get(
      `users/${uid}/meta/deletedProjects/${encodeRtdbKey(projectId)}`
    );
    const projectQueueItem = pendingQueue.find(
      (q) => q.storeName === 'projects' && q.recordId === projectId
    );
    if (projectQueueItem?.op === 'delete') {
      await adapter.set(`users/${uid}/meta/deletedProjects/${encodeRtdbKey(projectId)}`, {
        id: projectId,
        deletedAt: projectQueueItem.updatedAt,
        deletedByDeviceId: deviceId,
      });
      await adapter.remove(basePath);
      await deps.db.deleteSyncMeta(projectId);
      const idsToClear = pendingQueue
        .filter((q) => q.storeName !== 'templates')
        .map((q) => q.id);
      if (idsToClear.length > 0) await deps.db.clearSyncQueueItems(idsToClear);
      return { changedLocally: false };
    }

    if (deletedProjectMarker && !pendingQueue.length) {
      const markerDeletedAt =
        typeof deletedProjectMarker.deletedAt === 'string' ? deletedProjectMarker.deletedAt : '';
      const localUpdatedAt = getRecordTimestamp(localDataset.project);
      const localIsNewerOrSubstantive =
        Boolean(localDataset.project) &&
        (!markerDeletedAt || (localUpdatedAt && localUpdatedAt > markerDeletedAt));
      if (!localDataset.project) {
        return { changedLocally: false };
      }
      if (localMeta.ownerUid === uid && !localIsNewerOrSubstantive) {
        await createManualCheckpoint(
          projectId,
          'pre_sync',
          `Backup automático antes de remover universo excluído na nuvem (${localDataset.project.name})`
        ).catch(() => {});
        await deps.db.clearProjectLocalData(projectId);
        return { changedLocally: true };
      }
    }

    // Fetch project remote subtree once
    const remoteProjSnapshot = (await adapter.get(basePath)) || {};
    const remoteMetaNode = remoteProjSnapshot.meta || null;
    const remoteRecordsRoot: Record<string, Record<string, any>> = remoteProjSnapshot.records || {};
    const remoteAssetsRoot: Record<string, RemoteAssetPayload> = remoteProjSnapshot.assets || {};
    const remoteTombstonesRoot: Record<string, { storeName: string; recordId: string; deletedAt: string }> =
      remoteProjSnapshot.tombstones || {};

    const confirmedRecordHashes: Record<string, string> = { ...(localMeta.recordHashes || {}) };
    const confirmedMediaAssetHashes: Record<string, string> = { ...(localMeta.mediaAssetHashes || {}) };
    const confirmedTombstones: Record<string, string> = { ...(localMeta.deletedTombstones || {}) };
    const workingMediaAssetHashes: Record<string, string> = { ...confirmedMediaAssetHashes };
    const stagedEntries: StagedRtdbEntry[] = [];
    const convergedQueueIds: string[] = [];
    let changedLocally = false;

    const resolveRemoteAssetDataUrl = async (assetId: string): Promise<string | null> => {
      const fromSnap = getRemoteAssetFromSnapshot(remoteAssetsRoot, assetId)?.dataUrl;
      if (fromSnap) return fromSnap;
      const fetched = await adapter.get(`${basePath}/assets/${encodeRtdbKey(assetId)}`);
      return fetched?.dataUrl || null;
    };

    // Merge remote tombstones into local confirmed tombstones
    for (const [, tomb] of Object.entries(remoteTombstonesRoot)) {
      if (!tomb?.storeName || !tomb?.recordId) continue;
      const key = `${tomb.storeName}:${tomb.recordId}`;
      const existingAt = confirmedTombstones[key];
      if (!existingAt || tomb.deletedAt > existingAt) {
        confirmedTombstones[key] = tomb.deletedAt;
      }
    }

    const workingTombstones: Record<string, string> = { ...confirmedTombstones };

    // Process local pending deletes first (skip global 'templates' handled by syncPreferencesIfNeeded)
    for (const qItem of pendingQueue) {
      if (qItem.op !== 'delete' || qItem.storeName === 'templates') continue;
      const key = `${qItem.storeName}:${qItem.recordId}`;
      const deletedAt = qItem.updatedAt || new Date().toISOString();
      const tombKey = makeTombstoneKey(qItem.storeName, qItem.recordId);
      workingTombstones[key] = deletedAt;

      stagedEntries.push({
        path: `tombstones/${tombKey}`,
        value: {
          storeName: qItem.storeName,
          recordId: qItem.recordId,
          deletedAt,
          deletedByDeviceId: deviceId,
        },
        phase: 'record',
        queueIds: [qItem.id],
        recordHashEntry: { key, hash: null },
        tombstoneEntry: { key, deletedAt },
      });

      if (qItem.storeName === 'atlasAssets') {
        stagedEntries.push({
          path: `assets/${encodeRtdbKey(qItem.recordId)}`,
          value: null,
          phase: 'record',
        });
      } else if (qItem.storeName !== 'projects') {
        stagedEntries.push({
          path: `records/${qItem.storeName}/${encodeRtdbKey(qItem.recordId)}`,
          value: null,
          phase: 'record',
        });
      }
    }

    // Apply remote tombstones locally if local wasn't recreated newer
    const localStoresMap = extractRecordsMapForProject(localDataset);
    for (const [key, deletedAt] of Object.entries(confirmedTombstones)) {
      const sep = key.indexOf(':');
      if (sep <= 0) continue;
      const storeName = key.slice(0, sep);
      const recordId = key.slice(sep + 1);
      if (storeName === 'atlasAssets') {
        const localAsset = localDataset.atlasAssets.find((a) => a.id === recordId);
        if (localAsset && (!localAsset.updatedAt || localAsset.updatedAt <= deletedAt)) {
          await deps.db.deleteRemoteSyncRecord('atlasAssets', recordId);
          changedLocally = true;
        }
        continue;
      }
      const list = (localStoresMap as Record<string, any[]>)[storeName];
      if (!list) continue;
      const localRec = list.find((item) => item.id === recordId);
      if (localRec) {
        const localUpdatedAt = localRec.updatedAt || '';
        const pendingUpsert = pendingQueue.find((q) => q.id === key && q.op === 'upsert');
        if (!pendingUpsert || (pendingUpsert.updatedAt <= deletedAt && localUpdatedAt <= deletedAt)) {
          await deps.db.deleteRemoteSyncRecord(storeName, recordId);
          const idx = list.findIndex((i) => i.id === recordId);
          if (idx >= 0) list.splice(idx, 1);
          delete confirmedRecordHashes[key];
          if (pendingUpsert) convergedQueueIds.push(pendingUpsert.id);
          changedLocally = true;
        }
      }
    }

    // Reconcile Project Meta record (only accept valid non-empty project metadata; never clobber distinct universes!)
    let preserveLocalProjectMetaOverRemote = false;
    const remoteHasRecords = hasRemoteRecordsData(remoteProjSnapshot);
    if (remoteMetaNode) {
      const hydratedRemoteProj = await hydrateRecordMediaFromRemote(
        remoteMetaNode,
        resolveRemoteAssetDataUrl
      );
      if (isValidProjectRecord(hydratedRemoteProj)) {
        const cleanRemoteProj: Project = {
          id: hydratedRemoteProj.id,
          name: hydratedRemoteProj.name,
          description: hydratedRemoteProj.description || '',
          coverImage: hydratedRemoteProj.coverImage || undefined,
          theme: hydratedRemoteProj.theme || 'preto',
          fontSetting: hydratedRemoteProj.fontSetting || 'padrao',
          createdAt: hydratedRemoteProj.createdAt || new Date().toISOString(),
          updatedAt: hydratedRemoteProj.updatedAt || new Date().toISOString(),
        };
        const projKey = `projects:${projectId}`;
        const remoteProjHash = stableRecordHash(cleanRemoteProj);
        const localProj = localDataset.project;
        const localProjHash = localProj ? stableRecordHash(localProj) : null;
        const baseProjHash = localMeta.recordHashes?.[projKey];
        const localSubstantive = localProj ? isProjectSubstantivelyModified(localProj, localDataset) : false;
        const remoteIsEmptyStarter = isUntouchedDefaultStarterMeta(cleanRemoteProj) && !remoteHasRecords;

        if (!localProj) {
          await deps.db.applyRemoteSyncRecord('projects', cleanRemoteProj);
          confirmedRecordHashes[projKey] = remoteProjHash;
          baseCache.set(projKey, cleanRemoteProj);
          changedLocally = true;
        } else if (remoteIsEmptyStarter && localSubstantive) {
          // Never allow an untouched default starter project from another device to overwrite real user data
          preserveLocalProjectMetaOverRemote = true;
        } else if (localProjHash !== remoteProjHash) {
          const localDirty =
            pendingIds.has(projKey) || (baseProjHash !== undefined && localProjHash !== baseProjHash);
          const remoteDirty = !baseProjHash || remoteProjHash !== baseProjHash;
          const distinctNamedUniverses =
            !isDefaultStarterProjectName(localProj.name) &&
            !isDefaultStarterProjectName(cleanRemoteProj.name) &&
            localProj.name.trim().toLowerCase() !== cleanRemoteProj.name.trim().toLowerCase();
          const localAt = getRecordTimestamp(localProj);
          const remoteAt = getRecordTimestamp(cleanRemoteProj);

          if (!localDirty && remoteDirty) {
            if (baseProjHash === undefined && distinctNamedUniverses) {
              // Two devices collided on the same project ID (e.g. proj_default) with DIFFERENT universe names!
              // Never silently overwrite either universe — checkpoint local & raise explicit conflict.
              preserveLocalProjectMetaOverRemote = true;
              if (!conflictKeys.has(projKey)) {
                await createManualCheckpoint(
                  projectId,
                  'conflict_backup',
                  `Backup preventivo: colisão entre "${localProj.name}" e "${cleanRemoteProj.name}"`
                ).catch(() => {});
                await deps.db.saveSyncConflict({
                  id: `conf_${projKey}`,
                  projectId,
                  storeName: 'projects',
                  recordId: projectId,
                  recordTitle: `${localProj.name} vs ${cleanRemoteProj.name}`,
                  localRecord: localProj,
                  remoteRecord: cleanRemoteProj,
                  baseRecord: undefined,
                  detectedAt: new Date().toISOString(),
                  reason:
                    `Dois universos distintos compartilharam o mesmo identificador ("${projectId}"): "${localProj.name}" neste dispositivo e "${cleanRemoteProj.name}" na nuvem. Nenhum dado foi sobrescrito.`,
                });
                conflictKeys.add(projKey);
              }
            } else if (baseProjHash === undefined && localAt && (!remoteAt || localAt > remoteAt)) {
              // First sync without baseline and local metadata is newer -> keep local and push it
              preserveLocalProjectMetaOverRemote = true;
            } else if (
              baseProjHash === undefined &&
              (!localAt || !remoteAt || localAt === remoteAt) &&
              localSubstantive
            ) {
              // Ambiguous first sync without clear newer timestamp -> protect local with conflict record
              preserveLocalProjectMetaOverRemote = true;
              if (!conflictKeys.has(projKey)) {
                await createManualCheckpoint(
                  projectId,
                  'conflict_backup',
                  `Backup preventivo de metadados do universo "${localProj.name}"`
                ).catch(() => {});
                await deps.db.saveSyncConflict({
                  id: `conf_${projKey}`,
                  projectId,
                  storeName: 'projects',
                  recordId: projectId,
                  recordTitle: localProj.name,
                  localRecord: localProj,
                  remoteRecord: cleanRemoteProj,
                  baseRecord: undefined,
                  detectedAt: new Date().toISOString(),
                  reason: 'Metadados do universo diferem entre este dispositivo e a nuvem sem base comum.',
                });
                conflictKeys.add(projKey);
              }
            } else {
              await deps.db.applyRemoteSyncRecord('projects', cleanRemoteProj);
              confirmedRecordHashes[projKey] = remoteProjHash;
              baseCache.set(projKey, cleanRemoteProj);
              changedLocally = true;
            }
          } else if (localDirty && remoteDirty) {
            // 3-way merge on project fields
            const baseProj = baseCache.get(projKey);
            const mergeRes =
              distinctNamedUniverses && !baseProj
                ? { merged: localProj, conflictingFields: ['name'] }
                : attemptThreeWayMerge(baseProj, localProj, cleanRemoteProj);
            if (mergeRes.conflictingFields.length === 0) {
              await deps.db.applyRemoteSyncRecord('projects', mergeRes.merged);
              const mergedDehydrated = await dehydrateRecordMediaForRemote(projectId, mergeRes.merged);
              for (const asset of mergedDehydrated.assets) {
                if (workingMediaAssetHashes[asset.id] !== asset.hash) {
                  workingMediaAssetHashes[asset.id] = asset.hash;
                  stagedEntries.push({
                    path: `assets/${encodeRtdbKey(asset.id)}`,
                    value: asset,
                    phase: 'asset',
                    assetHashEntry: { id: asset.id, hash: asset.hash },
                  });
                }
              }
              const mergedProjHash = stableRecordHash(mergeRes.merged);
              stagedEntries.push({
                path: 'meta',
                value: {
                  ...mergedDehydrated.sanitizedRecord,
                  updatedAt: mergedDehydrated.sanitizedRecord.updatedAt || new Date().toISOString(),
                  revision: Math.max(localMeta.revision, remoteMetaNode.revision || 0) + 1,
                  lastSyncedAt: new Date().toISOString(),
                  lastSyncedByDeviceId: deviceId,
                },
                phase: 'record',
                queueIds: pendingIds.has(projKey) ? [projKey] : undefined,
                recordHashEntry: { key: projKey, hash: mergedProjHash },
              });
              baseCache.set(projKey, mergeRes.merged);
              changedLocally = true;
            } else {
              // Never silently overwrite conflicting project metadata — backup & preserve both versions!
              preserveLocalProjectMetaOverRemote = true;
              if (!conflictKeys.has(projKey)) {
                await createManualCheckpoint(
                  projectId,
                  'conflict_backup',
                  `Backup automático antes de conflito nos metadados de "${localProj.name}"`
                ).catch(() => {});
                await deps.db.saveSyncConflict({
                  id: `conf_${projKey}`,
                  projectId,
                  storeName: 'projects',
                  recordId: projectId,
                  recordTitle: distinctNamedUniverses
                    ? `${localProj.name} vs ${cleanRemoteProj.name}`
                    : localProj.name,
                  localRecord: localProj,
                  remoteRecord: cleanRemoteProj,
                  baseRecord: baseProj,
                  detectedAt: new Date().toISOString(),
                  reason: `Campos do universo alterados simultaneamente em dois dispositivos: ${mergeRes.conflictingFields.join(', ')}.`,
                });
                conflictKeys.add(projKey);
              }
            }
          }
        } else {
          confirmedRecordHashes[projKey] = remoteProjHash;
          baseCache.set(projKey, localProj);
        }
      }
    }

    // Upload local project meta if local has a valid project and meta differs or missing (and no unresolved conflict)
    const freshLocalProj = (await deps.db.getProjects()).find((p) => p.id === projectId);
    if (isValidProjectRecord(freshLocalProj)) {
      const projKey = `projects:${projectId}`;
      const localProjHash = stableRecordHash(freshLocalProj);
      const localIsEmptyStarter =
        isUntouchedDefaultStarterMeta(freshLocalProj) &&
        !isProjectSubstantivelyModified(freshLocalProj, localDataset);
      const remoteHasValidMeta = isValidProjectRecord(remoteMetaNode);
      const shouldSkipStarterOverwrite =
        localIsEmptyStarter && remoteHasValidMeta && !isUntouchedDefaultStarterMeta(remoteMetaNode);

      if (!conflictKeys.has(projKey) && !shouldSkipStarterOverwrite) {
        const prepared = await dehydrateRecordMediaForRemote(projectId, freshLocalProj);
        for (const w of prepared.skipped) {
          persistentOversizeWarnings.set(w.assetId, w.reason);
          pushUniqueWarning(warningsOut, w.reason);
        }
        for (const asset of prepared.assets) {
          if (
            workingMediaAssetHashes[asset.id] !== asset.hash ||
            !getRemoteAssetFromSnapshot(remoteAssetsRoot, asset.id)
          ) {
            workingMediaAssetHashes[asset.id] = asset.hash;
            stagedEntries.push({
              path: `assets/${encodeRtdbKey(asset.id)}`,
              value: asset,
              phase: 'asset',
              assetHashEntry: { id: asset.id, hash: asset.hash },
            });
          }
        }
        if (
          !remoteHasValidMeta ||
          preserveLocalProjectMetaOverRemote ||
          confirmedRecordHashes[projKey] !== localProjHash ||
          pendingIds.has(projKey)
        ) {
          const nowMetaIso = new Date().toISOString();
          stagedEntries.push({
            path: 'meta',
            value: {
              ...prepared.sanitizedRecord,
              updatedAt: prepared.sanitizedRecord.updatedAt || nowMetaIso,
              revision: Math.max(localMeta.revision, remoteMetaNode?.revision || 0) + 1,
              lastSyncedAt: nowMetaIso,
              lastSyncedByDeviceId: deviceId,
            },
            phase: 'record',
            queueIds: pendingIds.has(projKey) ? [projKey] : undefined,
            recordHashEntry: { key: projKey, hash: localProjHash },
          });
          baseCache.set(projKey, freshLocalProj);
        } else if (pendingIds.has(projKey)) {
          convergedQueueIds.push(projKey);
        }
      } else if (shouldSkipStarterOverwrite && pendingIds.has(projKey)) {
        convergedQueueIds.push(projKey);
      }
    }

    // Pull Atlas binary assets first or on demand so maps render immediately
    for (const [assetKey, remoteAsset] of Object.entries(remoteAssetsRoot)) {
      if (!remoteAsset || remoteAsset.kind !== 'atlas') continue;
      const key = `atlasAssets:${remoteAsset.id || assetKey}`;
      if (workingTombstones[key]) continue;
      const localAsset = localDataset.atlasAssets.find((a) => a.id === remoteAsset.id);
      const localHash = localAsset ? confirmedRecordHashes[key] : null;
      if (!localAsset || (remoteAsset.hash && remoteAsset.hash !== localHash && !pendingIds.has(key))) {
        const hydrated = hydrateAtlasAssetFromRemote(remoteAsset);
        await deps.db.applyRemoteSyncRecord('atlasAssets', hydrated);
        confirmedRecordHashes[key] =
          remoteAsset.hash || stableRecordHash({ id: hydrated.id, updatedAt: hydrated.updatedAt });
        changedLocally = true;
      }
    }

    // Push local Atlas binary assets
    for (const asset of localDataset.atlasAssets) {
      const key = `atlasAssets:${asset.id}`;
      if (workingTombstones[key]) {
        if (pendingIds.has(key)) {
          const q = pendingQueue.find((item) => item.id === key);
          if (q?.op === 'upsert') convergedQueueIds.push(key);
        }
        continue;
      }
      const { payload, skipped } = await serializeAtlasAssetForRemote(asset);
      if (skipped) {
        persistentOversizeWarnings.set(skipped.assetId, skipped.reason);
        pushUniqueWarning(warningsOut, skipped.reason);
        if (pendingIds.has(key)) convergedQueueIds.push(key);
        continue;
      }
      persistentOversizeWarnings.delete(asset.id);
      let stagedAssetUpload = false;
      if (payload) {
        const existingRemote = getRemoteAssetFromSnapshot(remoteAssetsRoot, asset.id);
        if (!existingRemote || existingRemote.hash !== payload.hash || confirmedRecordHashes[key] !== payload.hash) {
          stagedEntries.push({
            path: `assets/${encodeRtdbKey(asset.id)}`,
            value: payload,
            phase: 'asset',
            queueIds: pendingIds.has(key) ? [key] : undefined,
            recordHashEntry: { key, hash: payload.hash },
          });
          stagedAssetUpload = true;
        }
      }
      if (pendingIds.has(key) && !stagedAssetUpload) {
        convergedQueueIds.push(key);
      }
    }

    // Reconcile all 23 project record stores incrementally
    for (const storeName of PROJECT_RECORD_STORES) {
      const localList = localStoresMap[storeName] || [];
      const localById = new Map<string, any>(localList.map((item: any) => [item.id, item]));
      const remoteBucket = remoteRecordsRoot[storeName] || {};

      // A) Pull remote -> local
      for (const [rawKey, remoteRaw] of Object.entries(remoteBucket)) {
        if (!remoteRaw || typeof remoteRaw !== 'object') continue;
        const recordId = remoteRaw.id || decodeRtdbKey(rawKey);
        const key = `${storeName}:${recordId}`;
        if (workingTombstones[key] || conflictKeys.has(key)) continue;

        const hydratedRemote = await hydrateRecordMediaFromRemote(
          remoteRaw,
          resolveRemoteAssetDataUrl
        );
        if (!isValidStoreRecord(storeName, hydratedRemote)) {
          pushUniqueWarning(
            warningsOut,
            `Registro remoto inválido ignorado em ${storeName} (${recordId}).`
          );
          continue;
        }
        const remoteHash = stableRecordHash(hydratedRemote);
        const localRec = localById.get(recordId);
        const localHash = localRec ? stableRecordHash(localRec) : null;
        const baseHash = localMeta.recordHashes?.[key];

        if (!localRec) {
          await deps.db.applyRemoteSyncRecord(storeName, hydratedRemote);
          localById.set(recordId, hydratedRemote);
          confirmedRecordHashes[key] = remoteHash;
          baseCache.set(key, hydratedRemote);
          changedLocally = true;
        } else if (localHash !== remoteHash) {
          const localDirty =
            pendingIds.has(key) || (baseHash !== undefined && localHash !== baseHash);
          const remoteDirty = baseHash === undefined || remoteHash !== baseHash;

          if (!localDirty && remoteDirty) {
            const localAt = getRecordTimestamp(localRec);
            const remoteAt = getRecordTimestamp(hydratedRemote);
            if (baseHash === undefined && localAt && (!remoteAt || localAt > remoteAt)) {
              // First sync without baseline and local record is newer: keep local and upload in phase B
            } else if (baseHash === undefined && (!localAt || !remoteAt || localAt === remoteAt)) {
              // First sync without baseline and ambiguous timestamps: preserve both via conflict record
              const title =
                localRec.name ||
                localRec.title ||
                hydratedRemote.name ||
                hydratedRemote.title ||
                recordId;
              await createManualCheckpoint(
                projectId,
                'conflict_backup',
                `Backup automático antes de conflito inicial em "${title}"`
              ).catch(() => {});
              await deps.db.saveSyncConflict({
                id: `conf_${key}`,
                projectId,
                storeName,
                recordId,
                recordTitle: title,
                localRecord: localRec,
                remoteRecord: hydratedRemote,
                baseRecord: undefined,
                detectedAt: new Date().toISOString(),
                reason: 'Registro existente nos dois dispositivos com conteúdo diferente e sem base comum.',
              });
              conflictKeys.add(key);
            } else {
              await deps.db.applyRemoteSyncRecord(storeName, hydratedRemote);
              localById.set(recordId, hydratedRemote);
              confirmedRecordHashes[key] = remoteHash;
              baseCache.set(key, hydratedRemote);
              changedLocally = true;
            }
          } else if (localDirty && remoteDirty) {
            const baseRecord = baseCache.get(key);
            const mergeResult = attemptThreeWayMerge(baseRecord, localRec, hydratedRemote);
            if (mergeResult.conflictingFields.length === 0 && baseRecord) {
              await deps.db.applyRemoteSyncRecord(storeName, mergeResult.merged);
              localById.set(recordId, mergeResult.merged);
              const mergedHash = stableRecordHash(mergeResult.merged);
              baseCache.set(key, mergeResult.merged);
              // Push merged version back up
              const preparedMerged = await dehydrateRecordMediaForRemote(projectId, mergeResult.merged);
              for (const w of preparedMerged.skipped) {
                persistentOversizeWarnings.set(w.assetId, w.reason);
                pushUniqueWarning(warningsOut, w.reason);
              }
              for (const asset of preparedMerged.assets) {
                if (
                  workingMediaAssetHashes[asset.id] !== asset.hash ||
                  !getRemoteAssetFromSnapshot(remoteAssetsRoot, asset.id)
                ) {
                  workingMediaAssetHashes[asset.id] = asset.hash;
                  stagedEntries.push({
                    path: `assets/${encodeRtdbKey(asset.id)}`,
                    value: asset,
                    phase: 'asset',
                    assetHashEntry: { id: asset.id, hash: asset.hash },
                  });
                }
              }
              stagedEntries.push({
                path: `records/${storeName}/${encodeRtdbKey(recordId)}`,
                value: preparedMerged.sanitizedRecord,
                phase: 'record',
                queueIds: pendingIds.has(key) ? [key] : undefined,
                recordHashEntry: { key, hash: mergedHash },
              });
              changedLocally = true;
            } else {
              // Create automatic backup + conflict record (never lose either version!)
              const title =
                localRec.name ||
                localRec.title ||
                hydratedRemote.name ||
                hydratedRemote.title ||
                recordId;
              await createManualCheckpoint(
                projectId,
                'conflict_backup',
                `Backup automático antes de conflito em "${title}"`
              ).catch(() => {});
              const conflict: SyncConflictRecord = {
                id: `conf_${key}`,
                projectId,
                storeName,
                recordId,
                recordTitle: title,
                localRecord: localRec,
                remoteRecord: hydratedRemote,
                baseRecord,
                detectedAt: new Date().toISOString(),
                reason:
                  mergeResult.conflictingFields.length > 0
                    ? `Campos alterados simultaneamente em dois dispositivos: ${mergeResult.conflictingFields.join(', ')}.`
                    : 'Registro modificado simultaneamente em dispositivos diferentes.',
              };
              await deps.db.saveSyncConflict(conflict);
              conflictKeys.add(key);
            }
          } else if (localDirty && !remoteDirty) {
            // Remote matches base; local wins and will be uploaded below
          }
        } else {
          confirmedRecordHashes[key] = remoteHash;
          baseCache.set(key, localRec);
        }
      }

      // B) Push local -> remote (only changed or missing valid records!)
      for (const localRec of localById.values()) {
        if (!isValidStoreRecord(storeName, localRec)) {
          pushUniqueWarning(
            warningsOut,
            `Registro local incompleto não enviado em ${storeName} (${localRec?.id || 'sem id'}).`
          );
          continue;
        }
        const recordId = localRec.id;
        const key = `${storeName}:${recordId}`;
        if (conflictKeys.has(key)) continue;

        const localHash = stableRecordHash(localRec);
        const existingRemote = remoteBucket[encodeRtdbKey(recordId)] || remoteBucket[recordId];

        if (
          !existingRemote ||
          !isValidStoreRecord(storeName, existingRemote) ||
          confirmedRecordHashes[key] !== localHash ||
          pendingIds.has(key)
        ) {
          const prepared = await dehydrateRecordMediaForRemote(projectId, localRec);
          for (const w of prepared.skipped) {
            persistentOversizeWarnings.set(w.assetId, w.reason);
            pushUniqueWarning(warningsOut, w.reason);
          }
          for (const asset of prepared.assets) {
            if (
              workingMediaAssetHashes[asset.id] !== asset.hash ||
              !getRemoteAssetFromSnapshot(remoteAssetsRoot, asset.id)
            ) {
              workingMediaAssetHashes[asset.id] = asset.hash;
              stagedEntries.push({
                path: `assets/${encodeRtdbKey(asset.id)}`,
                value: asset,
                phase: 'asset',
                assetHashEntry: { id: asset.id, hash: asset.hash },
              });
            }
          }
          stagedEntries.push({
            path: `records/${storeName}/${encodeRtdbKey(recordId)}`,
            value: prepared.sanitizedRecord,
            phase: 'record',
            queueIds: pendingIds.has(key) ? [key] : undefined,
            recordHashEntry: { key, hash: localHash },
          });
          baseCache.set(key, localRec);
        } else if (pendingIds.has(key)) {
          convergedQueueIds.push(key);
        }
      }
    }

    // Commit staged updates in safe chunks; clear queue items & hashes ONLY after each batch is confirmed by RTDB
    const batches = buildRtdbUpdateBatches(stagedEntries);
    let currentRevision = Math.max(localMeta.revision, remoteMetaNode?.revision || 0);

    for (let idx = 0; idx < batches.length; idx++) {
      const batch = batches[idx];
      if (batches.length > 1) {
        emitSyncSnapshot({
          activeStep: `Enviando dados para a nuvem (lote ${idx + 1}/${batches.length})...`,
        });
      }
      await adapter.update(basePath, batch.patches);

      for (const rh of batch.recordHashes) {
        if (rh.hash === null) delete confirmedRecordHashes[rh.key];
        else confirmedRecordHashes[rh.key] = rh.hash;
      }
      for (const ah of batch.assetHashes) {
        confirmedMediaAssetHashes[ah.id] = ah.hash;
      }
      for (const tb of batch.tombstones) {
        confirmedTombstones[tb.key] = tb.deletedAt;
      }

      currentRevision += 1;
      await deps.db.saveSyncMeta({
        id: `syncmeta_${projectId}`,
        projectId,
        ownerUid: uid,
        migratedAt: localMeta.migratedAt || new Date().toISOString(),
        revision: currentRevision,
        lastSyncedAt: localMeta.lastSyncedAt,
        lastSyncedByDeviceId: deviceId,
        recordHashes: confirmedRecordHashes,
        deletedTombstones: confirmedTombstones,
        mediaAssetHashes: confirmedMediaAssetHashes,
      });

      if (batch.queueIds.length > 0) {
        await deps.db.clearSyncQueueItems(Array.from(new Set(batch.queueIds)));
      }
      await refreshSyncCounters(projectId);
    }

    // Save final sync metadata after all batches succeeded
    const nowIso = new Date().toISOString();
    const nextMeta: ProjectSyncMetadata = {
      id: `syncmeta_${projectId}`,
      projectId,
      ownerUid: uid,
      migratedAt: localMeta.migratedAt || nowIso,
      revision: currentRevision + (batches.length === 0 ? 1 : 0),
      lastSyncedAt: nowIso,
      lastSyncedByDeviceId: deviceId,
      recordHashes: confirmedRecordHashes,
      deletedTombstones: confirmedTombstones,
      mediaAssetHashes: confirmedMediaAssetHashes,
    };
    await deps.db.saveSyncMeta(nextMeta);

    // Clean up orphaned/stale upsert queue entries whose records no longer exist locally (never touching conflicts or global templates)
    const stagedQueueIdSet = new Set<string>();
    for (const entry of stagedEntries) {
      entry.queueIds?.forEach((qid) => stagedQueueIdSet.add(qid));
    }
    const convergedIdSet = new Set(convergedQueueIds);
    const localAtlasAssetIds = new Set(localDataset.atlasAssets.map((a) => a.id));
    for (const qItem of pendingQueue) {
      if (qItem.op !== 'upsert' || qItem.storeName === 'templates') continue;
      if (conflictKeys.has(qItem.id) || stagedQueueIdSet.has(qItem.id) || convergedIdSet.has(qItem.id)) {
        continue;
      }
      if (qItem.storeName === 'projects') {
        if (!freshLocalProj) {
          convergedQueueIds.push(qItem.id);
          convergedIdSet.add(qItem.id);
        }
        continue;
      }
      if (qItem.storeName === 'atlasAssets') {
        if (!localAtlasAssetIds.has(qItem.recordId)) {
          convergedQueueIds.push(qItem.id);
          convergedIdSet.add(qItem.id);
        }
        continue;
      }
      const list = (localStoresMap as Record<string, any[]>)[qItem.storeName];
      const existsLocally = Array.isArray(list) && list.some((item) => item.id === qItem.recordId);
      if (!existsLocally) {
        convergedQueueIds.push(qItem.id);
        convergedIdSet.add(qItem.id);
      }
    }

    if (convergedQueueIds.length > 0) {
      await deps.db.clearSyncQueueItems(Array.from(new Set(convergedQueueIds)));
    }

    return { changedLocally };
  }

  async function syncNomenDatasets(
    adapter: RealtimeDbAdapter,
    uid: string,
    warningsOut: string[] = []
  ): Promise<{ changedLocally: boolean }> {
    const storage = deps.getStorage();
    const nomenPath = `users/${uid}/nomen`;
    const remoteNomen = (await adapter.get(nomenPath)) || {};
    const localDatasets = readEffectiveNomenDatasets(storage);
    const localMeta = readNomenSyncMeta(storage);
    const pendingQueue = readNomenSyncQueue(storage);
    const pendingIds = new Set(pendingQueue.map((q) => q.id));

    const nextRecordHashes: Record<string, string> = { ...localMeta.recordHashes };
    const nextTombstones: Record<string, string> = { ...localMeta.deletedTombstones };
    const remoteTombstones: Record<string, { dataset: NomenDatasetKey; itemId: string; deletedAt: string }> =
      remoteNomen.tombstones || {};

    for (const [, tomb] of Object.entries(remoteTombstones)) {
      if (!tomb?.dataset || !tomb?.itemId) continue;
      const key = `${tomb.dataset}:${tomb.itemId}`;
      const prevAt = nextTombstones[key];
      if (!prevAt || tomb.deletedAt > prevAt) {
        nextTombstones[key] = tomb.deletedAt;
      }
    }

    const stagedEntries: StagedRtdbEntry[] = [];
    const convergedIds: string[] = [];
    const workingTombstones: Record<string, string> = { ...nextTombstones };

    // 1. Apply local deletes to remote
    for (const qItem of pendingQueue) {
      if (qItem.op !== 'delete') continue;
      const key = `${qItem.dataset}:${qItem.itemId}`;
      const deletedAt = qItem.updatedAt || new Date().toISOString();
      workingTombstones[key] = deletedAt;
      stagedEntries.push({
        path: `tombstones/${qItem.dataset}__${encodeRtdbKey(qItem.itemId)}`,
        value: {
          dataset: qItem.dataset,
          itemId: qItem.itemId,
          deletedAt,
          deletedByDeviceId: deviceId,
        },
        phase: 'record',
        queueIds: [qItem.id],
        recordHashEntry: { key, hash: null },
        tombstoneEntry: { key, deletedAt },
      });
      stagedEntries.push({
        path: `${qItem.dataset}/${encodeRtdbKey(qItem.itemId)}`,
        value: null,
        phase: 'record',
      });
    }

    const nextDatasetsToCommit: Partial<{
      profiles: any[];
      catalog: any[];
      planetsSystem: any[];
      families: any[];
    }> = {};
    let changedLocally = false;

    for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
      const localList = [...(localDatasets[datasetKey] || [])];
      const byItemKey = new Map<string, any>();
      for (const item of localList) {
        const itemKey = getNomenItemKey(datasetKey, item);
        if (itemKey) byItemKey.set(itemKey, item);
      }

      const remoteBucket: Record<string, any> = remoteNomen[datasetKey] || {};
      let datasetChangedLocally = false;

      // Apply remote tombstones locally
      for (const [k, deletedAt] of Object.entries(nextTombstones)) {
        const prefix = `${datasetKey}:`;
        if (!k.startsWith(prefix)) continue;
        const itemId = k.slice(prefix.length);
        if (datasetKey === 'planetsSystem') continue; // Always keep 7 orbits locally
        if (byItemKey.has(itemId)) {
          const pendingUpsert = pendingQueue.find((q) => q.id === k && q.op === 'upsert');
          if (!pendingUpsert || pendingUpsert.updatedAt <= deletedAt) {
            byItemKey.delete(itemId);
            delete nextRecordHashes[k];
            datasetChangedLocally = true;
          }
        }
      }

      // Pull remote -> local
      for (const [rawKey, remoteItem] of Object.entries(remoteBucket)) {
        if (!isValidNomenItem(datasetKey, remoteItem)) continue;
        const itemId = getNomenItemKey(datasetKey, remoteItem) || decodeRtdbKey(rawKey);
        const fullKey = `${datasetKey}:${itemId}`;
        if (workingTombstones[fullKey]) continue;

        const remoteHash = stableRecordHash(remoteItem);
        const localItem = byItemKey.get(itemId);
        const localHash = localItem ? stableRecordHash(localItem) : null;
        const baseHash = localMeta.recordHashes?.[fullKey];

        if (!localItem) {
          byItemKey.set(itemId, remoteItem);
          nextRecordHashes[fullKey] = remoteHash;
          datasetChangedLocally = true;
        } else if (localHash !== remoteHash) {
          const localDirty =
            pendingIds.has(fullKey) || (baseHash !== undefined && localHash !== baseHash);
          const remoteDirty = baseHash === undefined || remoteHash !== baseHash;
          if (!localDirty && remoteDirty) {
            byItemKey.set(itemId, remoteItem);
            nextRecordHashes[fullKey] = remoteHash;
            datasetChangedLocally = true;
          } else if (localDirty && remoteDirty) {
            const localAt = getRecordTimestamp(localItem);
            const remoteAt = getRecordTimestamp(remoteItem);
            const label = localItem.name || localItem.familyName || localItem.officialName || itemId;
            if (localAt && remoteAt && remoteAt > localAt) {
              byItemKey.set(itemId, remoteItem);
              nextRecordHashes[fullKey] = remoteHash;
              datasetChangedLocally = true;
              pushUniqueWarning(
                warningsOut,
                `NOMEN (${datasetKey}): "${label}" foi alterado nos dois dispositivos; aplicada a versão mais recente da nuvem.`
              );
            } else if (localAt && remoteAt && localAt > remoteAt) {
              pushUniqueWarning(
                warningsOut,
                `NOMEN (${datasetKey}): "${label}" foi alterado nos dois dispositivos; mantida a versão local mais recente.`
              );
            } else {
              // Missing or tied timestamps — keep local version safely and warn user
              pushUniqueWarning(
                warningsOut,
                `NOMEN (${datasetKey}): conflito em "${label}" sem diferença clara de horário; versão local preservada.`
              );
            }
          }
        } else {
          nextRecordHashes[fullKey] = remoteHash;
        }
      }

      // Push local -> remote
      for (const [itemId, localItem] of byItemKey.entries()) {
        if (!isValidNomenItem(datasetKey, localItem)) {
          if (pendingIds.has(`${datasetKey}:${itemId}`)) {
            pushUniqueWarning(
              warningsOut,
              `NOMEN (${datasetKey}): item local incompleto não enviado (${itemId}).`
            );
          }
          continue;
        }
        const fullKey = `${datasetKey}:${itemId}`;
        const localHash = stableRecordHash(localItem);
        const existingRemote = remoteBucket[encodeRtdbKey(itemId)] || remoteBucket[itemId];
        if (
          !existingRemote ||
          !isValidNomenItem(datasetKey, existingRemote) ||
          nextRecordHashes[fullKey] !== localHash ||
          pendingIds.has(fullKey)
        ) {
          stagedEntries.push({
            path: `${datasetKey}/${encodeRtdbKey(itemId)}`,
            value: localItem,
            phase: 'record',
            queueIds: pendingIds.has(fullKey) ? [fullKey] : undefined,
            recordHashEntry: { key: fullKey, hash: localHash },
          });
        } else if (pendingIds.has(fullKey)) {
          convergedIds.push(fullKey);
        }
      }

      // Clear stale NOMEN upsert queue items whose record no longer exists locally (or was tombstoned)
      const datasetPrefix = `${datasetKey}:`;
      for (const qItem of pendingQueue) {
        if (qItem.op !== 'upsert' || qItem.dataset !== datasetKey) continue;
        if (!byItemKey.has(qItem.itemId)) {
          convergedIds.push(qItem.id || `${datasetPrefix}${qItem.itemId}`);
        }
      }

      if (datasetChangedLocally) {
        const finalArray = Array.from(byItemKey.values());
        if (datasetKey === 'planetsSystem') {
          finalArray.sort((a, b) => a.orbitPosition - b.orbitPosition);
          if (finalArray.length === 7) {
            nextDatasetsToCommit.planetsSystem = finalArray;
            changedLocally = true;
          } else {
            pushUniqueWarning(
              warningsOut,
              `NOMEN (planetsSystem): recebidos ${finalArray.length} itens em vez de 7; sistema planetário local preservado.`
            );
          }
        } else {
          (nextDatasetsToCommit as any)[datasetKey] = finalArray;
          changedLocally = true;
        }
      }
    }

    if (changedLocally) {
      await applyRemoteNomenDatasets(nextDatasetsToCommit, storage);
    }

    if (stagedEntries.length > 0) {
      stagedEntries.push({
        path: 'meta',
        value: {
          updatedAt: new Date().toISOString(),
          updatedByDeviceId: deviceId,
        },
        phase: 'record',
      });
      const nomenBatches = buildRtdbUpdateBatches(stagedEntries);
      for (const batch of nomenBatches) {
        await adapter.update(nomenPath, batch.patches);
        for (const rh of batch.recordHashes) {
          if (rh.hash === null) delete nextRecordHashes[rh.key];
          else nextRecordHashes[rh.key] = rh.hash;
        }
        for (const tb of batch.tombstones) {
          nextTombstones[tb.key] = tb.deletedAt;
        }
        saveNomenSyncMeta(
          {
            ownerUid: uid,
            lastSyncedAt: localMeta.lastSyncedAt,
            recordHashes: nextRecordHashes,
            deletedTombstones: nextTombstones,
          },
          storage
        );
        if (batch.queueIds.length > 0) {
          clearNomenSyncQueueItems(Array.from(new Set(batch.queueIds)), storage);
        }
      }
    }

    saveNomenSyncMeta(
      {
        ownerUid: uid,
        lastSyncedAt: new Date().toISOString(),
        recordHashes: nextRecordHashes,
        deletedTombstones: nextTombstones,
      },
      storage
    );

    if (convergedIds.length > 0) {
      clearNomenSyncQueueItems(Array.from(new Set(convergedIds)), storage);
    }

    return { changedLocally };
  }

  async function applyRemotePreferencesPayload(
    remotePrefs: any,
    options: { allowUploadBack?: boolean; adapter?: RealtimeDbAdapter; uid?: string } = {}
  ): Promise<{
    themeUpdated: string | null;
    spellcheckUpdated: boolean;
    templatesUpdated: boolean;
    shouldUploadMerged: boolean;
    mergedPayload: any;
  }> {
    const storage = deps.getStorage();
    const localPrefs = loadAppPreferences();
    const localTheme = storage?.getItem(THEME_STORAGE_KEY) || null;
    const localThemeAt = storage?.getItem(THEME_UPDATED_AT_STORAGE_KEY) || '';
    const localSpellcheck = exportSpellcheckSyncSnapshot(storage);
    const localTemplates: any[] =
      typeof (deps.db as any).getTemplates === 'function' ? await (deps.db as any).getTemplates() : [];
    const localTemplateTombstones = readTemplateTombstones(storage);

    const localPrefsAt = localPrefs.updatedAt || '';
    const remotePrefsAt = typeof remotePrefs?.updatedAt === 'string' ? remotePrefs.updatedAt : '';
    const remoteThemeAt =
      typeof remotePrefs?.themeUpdatedAt === 'string'
        ? remotePrefs.themeUpdatedAt
        : remotePrefsAt;
    const remoteTheme =
      typeof remotePrefs?.theme === 'string' && remotePrefs.theme.trim()
        ? remotePrefs.theme.trim()
        : null;

    let shouldUploadMerged = false;
    let themeUpdated: string | null = null;
    let spellcheckUpdated = false;
    let templatesUpdated = false;

    // 1. App preferences
    let finalAppPrefs = localPrefs;
    if (
      remotePrefs?.appPreferences &&
      typeof remotePrefs.appPreferences === 'object' &&
      !Array.isArray(remotePrefs.appPreferences) &&
      Object.keys(remotePrefs.appPreferences).length > 0
    ) {
      const rpAt =
        typeof remotePrefs.appPreferences.updatedAt === 'string'
          ? remotePrefs.appPreferences.updatedAt
          : remotePrefsAt;
      if (
        remotePrefs.updatedByDeviceId !== deviceId &&
        (!localPrefsAt || (rpAt && rpAt > localPrefsAt))
      ) {
        finalAppPrefs = saveAppPreferences(remotePrefs.appPreferences, { source: 'remote' });
      } else if (localPrefsAt && (!rpAt || localPrefsAt > rpAt)) {
        shouldUploadMerged = true;
      }
    } else if (localPrefsAt || !remotePrefs) {
      shouldUploadMerged = true;
    }

    // 2. Theme (story_codex_theme)
    let finalTheme = localTheme;
    let finalThemeAt = localThemeAt;
    if (
      remoteTheme &&
      remotePrefs?.updatedByDeviceId !== deviceId &&
      (!localThemeAt || (remoteThemeAt && remoteThemeAt > localThemeAt))
    ) {
      if (remoteTheme !== localTheme) {
        themeUpdated = remoteTheme;
      }
      finalTheme = remoteTheme;
      finalThemeAt = remoteThemeAt || new Date().toISOString();
      try {
        storage?.setItem(THEME_STORAGE_KEY, finalTheme);
        storage?.setItem(THEME_UPDATED_AT_STORAGE_KEY, finalThemeAt);
      } catch {
        // ignore quota errors
      }
    } else if (localTheme && (!remoteTheme || (localThemeAt && localThemeAt > remoteThemeAt))) {
      shouldUploadMerged = true;
    }

    // 3. Spellcheck settings, custom dictionary & ignored occurrences
    let finalSpellcheck = localSpellcheck;
    if (remotePrefs?.spellcheck && typeof remotePrefs.spellcheck === 'object') {
      const mergedRes = applyRemoteSpellcheckSnapshot(remotePrefs.spellcheck, storage);
      finalSpellcheck = mergedRes.merged;
      spellcheckUpdated = mergedRes.changed;
      if (
        JSON.stringify(finalSpellcheck.customDictionary) !==
          JSON.stringify(remotePrefs.spellcheck.customDictionary || []) ||
        JSON.stringify(finalSpellcheck.ignoredOccurrences) !==
          JSON.stringify(remotePrefs.spellcheck.ignoredOccurrences || []) ||
        (localSpellcheck.updatedAt &&
          (!remotePrefs.spellcheck.updatedAt ||
            localSpellcheck.updatedAt > remotePrefs.spellcheck.updatedAt))
      ) {
        shouldUploadMerged = true;
      }
    } else if (
      localSpellcheck.customDictionary.length > 0 ||
      localSpellcheck.ignoredOccurrences.length > 0 ||
      localSpellcheck.updatedAt
    ) {
      shouldUploadMerged = true;
    }

    // 4. Global entity templates (Modelos de ficha)
    const canSyncTemplates = typeof (deps.db as any).getTemplates === 'function';
    const nextTemplatesMap = new Map<string, any>();
    const mergedTemplateTombstones: Record<string, string> = { ...localTemplateTombstones };
    if (canSyncTemplates) {
      const remoteTombstones: Record<string, string> =
        remotePrefs?.deletedTemplates && typeof remotePrefs.deletedTemplates === 'object'
          ? remotePrefs.deletedTemplates
          : {};
      for (const [k, at] of Object.entries(remoteTombstones)) {
        const id = decodeRtdbKey(k);
        if (typeof at === 'string' && (!mergedTemplateTombstones[id] || at > mergedTemplateTombstones[id])) {
          mergedTemplateTombstones[id] = at;
        }
      }

      const pendingAll = await deps.db.getSyncQueue();
      const pendingTemplateDeletes = pendingAll.filter(
        (q) => q.storeName === 'templates' && q.op === 'delete'
      );
      for (const del of pendingTemplateDeletes) {
        const at = del.updatedAt || new Date().toISOString();
        if (!mergedTemplateTombstones[del.recordId] || at > mergedTemplateTombstones[del.recordId]) {
          mergedTemplateTombstones[del.recordId] = at;
          shouldUploadMerged = true;
        }
      }

      for (const tpl of localTemplates) {
        if (!tpl?.id) continue;
        const tombAt = mergedTemplateTombstones[tpl.id];
        const tplAt = getRecordTimestamp(tpl);
        if (tombAt && (!tplAt || tplAt <= tombAt)) {
          await deps.db.deleteRemoteSyncRecord('templates', tpl.id);
          templatesUpdated = true;
          continue;
        }
        nextTemplatesMap.set(tpl.id, tpl);
      }

      const remoteTemplatesObj: Record<string, any> =
        remotePrefs?.templates && typeof remotePrefs.templates === 'object'
          ? remotePrefs.templates
          : {};
      for (const [rawKey, remoteTpl] of Object.entries(remoteTemplatesObj)) {
        if (!remoteTpl || typeof remoteTpl !== 'object') continue;
        const id = remoteTpl.id || decodeRtdbKey(rawKey);
        if (!id) continue;
        const tombAt = mergedTemplateTombstones[id];
        const remoteAt = getRecordTimestamp(remoteTpl);
        if (tombAt && (!remoteAt || remoteAt <= tombAt)) continue;
        const localTpl = nextTemplatesMap.get(id);
        if (!localTpl) {
          nextTemplatesMap.set(id, remoteTpl);
          await deps.db.applyRemoteSyncRecord('templates', remoteTpl);
          templatesUpdated = true;
        } else {
          const localHash = stableRecordHash(localTpl);
          const remoteHash = stableRecordHash(remoteTpl);
          if (localHash !== remoteHash) {
            const localAt = getRecordTimestamp(localTpl);
            if (remoteAt && (!localAt || remoteAt > localAt)) {
              nextTemplatesMap.set(id, remoteTpl);
              await deps.db.applyRemoteSyncRecord('templates', remoteTpl);
              templatesUpdated = true;
            } else {
              shouldUploadMerged = true;
            }
          }
        }
      }

      for (const id of nextTemplatesMap.keys()) {
        const enc = encodeRtdbKey(id);
        if (!remoteTemplatesObj[enc] && !remoteTemplatesObj[id]) {
          shouldUploadMerged = true;
        }
      }

      saveTemplateTombstones(storage, mergedTemplateTombstones);
    }

    const encodedTemplates: Record<string, any> = {};
    for (const [id, tpl] of nextTemplatesMap.entries()) {
      encodedTemplates[encodeRtdbKey(id)] = sanitizeForRtdb(tpl);
    }
    const encodedTombstones: Record<string, string> = {};
    for (const [id, at] of Object.entries(mergedTemplateTombstones)) {
      encodedTombstones[encodeRtdbKey(id)] = at;
    }

    const nowIso = new Date().toISOString();
    const maxAt = [localPrefsAt, finalThemeAt, finalSpellcheck.updatedAt, remotePrefsAt]
      .filter(Boolean)
      .sort()
      .pop();

    const mergedPayload = {
      appPreferences: sanitizeForRtdb(finalAppPrefs),
      theme: finalTheme,
      themeUpdatedAt: finalThemeAt || nowIso,
      spellcheck: sanitizeForRtdb(finalSpellcheck),
      ...(canSyncTemplates
        ? {
            templates: encodedTemplates,
            deletedTemplates: encodedTombstones,
          }
        : {}),
      updatedAt: shouldUploadMerged ? nowIso : maxAt || nowIso,
      updatedByDeviceId: deviceId,
    };

    if (options.allowUploadBack && options.adapter && options.uid) {
      if (!remotePrefs || shouldUploadMerged) {
        await options.adapter.set(`users/${options.uid}/meta/preferences`, mergedPayload);
      }
      if (canSyncTemplates) {
        const pendingAll = await deps.db.getSyncQueue();
        const templateQueueIds = pendingAll
          .filter((q) => q.storeName === 'templates')
          .map((q) => q.id);
        if (templateQueueIds.length > 0) {
          await deps.db.clearSyncQueueItems(templateQueueIds);
        }
      }
    }

    return {
      themeUpdated,
      spellcheckUpdated,
      templatesUpdated,
      shouldUploadMerged,
      mergedPayload,
    };
  }

  async function syncPreferencesIfNeeded(
    adapter: RealtimeDbAdapter,
    uid: string
  ): Promise<{
    themeUpdated: string | null;
    spellcheckUpdated: boolean;
    templatesUpdated: boolean;
  }> {
    const prefsPath = `users/${uid}/meta/preferences`;
    const remotePrefs = await adapter.get(prefsPath);
    const res = await applyRemotePreferencesPayload(remotePrefs, {
      allowUploadBack: true,
      adapter,
      uid,
    });
    return {
      themeUpdated: res.themeUpdated,
      spellcheckUpdated: res.spellcheckUpdated,
      templatesUpdated: res.templatesUpdated,
    };
  }

  function attachRealtimeListeners(uid: string, projectIds: string[]) {
    const adapter = deps.getDbAdapter();
    if (!adapter?.subscribeChildEvents || !deps.isConfigured() || !deps.isOnline()) return;

    const uniqueIds = Array.from(new Set(projectIds.filter(Boolean))).sort();
    const ctxKey = `${uid}::${uniqueIds.join(',')}`;
    if (listenerContextKey === ctxKey) return;
    detachRemoteListeners();
    listenerContextKey = ctxKey;
    attachedProjectIds = new Set(uniqueIds);

    for (const projectId of uniqueIds) {
      const projectPath = `users/${uid}/projects/${encodeRtdbKey(projectId)}`;

      // Subscribe per-store record child events (incremental, minimal bandwidth!)
      for (const storeName of PROJECT_RECORD_STORES) {
        const unsub = adapter.subscribeChildEvents(`${projectPath}/records/${storeName}`, {
          onAdded: (key, val) => {
            handleRealtimeRecordEvent(uid, projectId, storeName, key, val).catch(() => {});
          },
          onChanged: (key, val) => {
            handleRealtimeRecordEvent(uid, projectId, storeName, key, val).catch(() => {});
          },
          onRemoved: (key) => {
            handleRealtimeRecordRemoval(projectId, storeName, key).catch(() => {});
          },
        });
        listenerUnsubs.push(unsub);
      }

      // Subscribe to universe metadata changes (name, description, cover, theme, font)
      if (adapter.subscribeValue) {
        listenerUnsubs.push(
          adapter.subscribeValue(`${projectPath}/meta`, (val) => {
            handleRealtimeMetaEvent(uid, projectId, val).catch(() => {});
          })
        );
      }

      // Subscribe to Atlas/media assets arriving in real time
      listenerUnsubs.push(
        adapter.subscribeChildEvents(`${projectPath}/assets`, {
          onAdded: (key, val) => {
            handleRealtimeAssetEvent(uid, projectId, key, val).catch(() => {});
          },
          onChanged: (key, val) => {
            handleRealtimeAssetEvent(uid, projectId, key, val).catch(() => {});
          },
        })
      );

      // Subscribe to tombstones for cross-device deletions
      listenerUnsubs.push(
        adapter.subscribeChildEvents(`${projectPath}/tombstones`, {
          onAdded: (_key, val) => {
            if (!val?.storeName || !val?.recordId) return;
            if (val.deletedByDeviceId === deviceId) return;
            handleRealtimeRecordRemoval(projectId, val.storeName, val.recordId).catch(() => {});
          },
        })
      );
    }

    // Subscribe to new universes created on other devices
    listenerUnsubs.push(
      adapter.subscribeChildEvents(`users/${uid}/projects`, {
        onAdded: (key) => {
          if (activeSyncPromise || deps.db.isReadOnlyMode() || !deps.isOnline()) return;
          const addedPid = decodeRtdbKey(key);
          if (!addedPid || attachedProjectIds.has(addedPid)) return;
          attachedProjectIds.add(addedPid);
          scheduleCoalescedAutoSync(addedPid);
        },
      })
    );

    // Subscribe to global preferences (theme, appPreferences, spellcheck, templates)
    if (adapter.subscribeValue) {
      listenerUnsubs.push(
        adapter.subscribeValue(`users/${uid}/meta/preferences`, (val) => {
          if (!val || activeSyncPromise || deps.db.isReadOnlyMode() || !deps.isOnline()) return;
          if (val.updatedByDeviceId === deviceId) return;
          applyRemotePreferencesPayload(val, { allowUploadBack: false })
            .then((res) => {
              if (res.themeUpdated || res.spellcheckUpdated || res.templatesUpdated) {
                return notifyRemoteDataApplied([], false, {
                  themeUpdated: res.themeUpdated,
                  spellcheckUpdated: res.spellcheckUpdated,
                  templatesUpdated: res.templatesUpdated,
                });
              }
            })
            .catch(() => {});
        })
      );
    }

    // Subscribe to project deletion events (only apply if strictly newer than local and no pending changes)
    listenerUnsubs.push(
      adapter.subscribeChildEvents(`users/${uid}/meta/deletedProjects`, {
        onAdded: (key, val) => {
          if (val?.deletedByDeviceId === deviceId) return;
          const deletedPid = val?.id || decodeRtdbKey(key);
          const markerDeletedAt = typeof val?.deletedAt === 'string' ? val.deletedAt : '';
          (async () => {
            const [localProjects, pendingQueue, meta] = await Promise.all([
              deps.db.getProjects(),
              deps.db.getSyncQueue(deletedPid),
              deps.db.getSyncMeta(deletedPid),
            ]);
            const localProj = localProjects.find((p) => p.id === deletedPid);
            if (!localProj || pendingQueue.length > 0 || meta.ownerUid !== uid) return;
            const localAt = getRecordTimestamp(localProj);
            if (!markerDeletedAt || (localAt && localAt > markerDeletedAt)) return;
            await createManualCheckpoint(
              deletedPid,
              'pre_sync',
              `Backup preventivo antes de exclusão remota (${localProj.name})`
            ).catch(() => {});
            await deps.db.clearProjectLocalData(deletedPid);
            await notifyRemoteDataApplied([deletedPid], false);
          })().catch(() => {});
        },
      })
    );

    // Subscribe to NOMEN datasets incrementally
    for (const datasetKey of ALL_NOMEN_DATASET_KEYS) {
      listenerUnsubs.push(
        adapter.subscribeChildEvents(`users/${uid}/nomen/${datasetKey}`, {
          onAdded: (key, val) => {
            handleRealtimeNomenEvent(uid, datasetKey, key, val).catch(() => {});
          },
          onChanged: (key, val) => {
            handleRealtimeNomenEvent(uid, datasetKey, key, val).catch(() => {});
          },
          onRemoved: (key) => {
            handleRealtimeNomenRemoval(uid, datasetKey, key).catch(() => {});
          },
        })
      );
    }
  }

  async function handleRealtimeMetaEvent(
    uid: string,
    projectId: string,
    remoteMetaNode: any
  ): Promise<void> {
    if (!remoteMetaNode || activeSyncPromise || deps.db.isReadOnlyMode() || !deps.isOnline()) {
      return;
    }
    if (remoteMetaNode.lastSyncedByDeviceId === deviceId) return;
    const adapter = deps.getDbAdapter();
    if (!adapter) return;
    const hydrated = await hydrateRecordMediaFromRemote(remoteMetaNode, async (assetId) => {
      const asset = await adapter.get(
        `users/${uid}/projects/${encodeRtdbKey(projectId)}/assets/${encodeRtdbKey(assetId)}`
      );
      return asset?.dataUrl || null;
    });
    if (!isValidProjectRecord(hydrated)) return;
    const cleanRemoteProj: Project = {
      id: hydrated.id || projectId,
      name: hydrated.name,
      description: hydrated.description || '',
      coverImage: hydrated.coverImage || undefined,
      theme: hydrated.theme || 'preto',
      fontSetting: hydrated.fontSetting || 'padrao',
      createdAt: hydrated.createdAt || new Date().toISOString(),
      updatedAt: hydrated.updatedAt || new Date().toISOString(),
    };
    const projKey = `projects:${projectId}`;
    const localMeta = await deps.db.getSyncMeta(projectId);
    const remoteHash = stableRecordHash(cleanRemoteProj);
    if (localMeta.recordHashes?.[projKey] === remoteHash) return;

    const queue = await deps.db.getSyncQueue(projectId);
    if (queue.some((q) => q.id === projKey)) {
      scheduleCoalescedAutoSync(projectId);
      return;
    }
    const localProjects = await deps.db.getProjects();
    const localProj = localProjects.find((p) => p.id === projectId);
    if (localProj) {
      const localHash = stableRecordHash(localProj);
      if (localHash === remoteHash) return;
      const baseHash = localMeta.recordHashes?.[projKey];
      const localAt = getRecordTimestamp(localProj);
      const remoteAt = getRecordTimestamp(cleanRemoteProj);
      if (baseHash === undefined || (localAt && (!remoteAt || localAt > remoteAt))) {
        scheduleCoalescedAutoSync(projectId);
        return;
      }
    }
    await deps.db.applyRemoteSyncRecord('projects', cleanRemoteProj);
    getBaseCache(projectId).set(projKey, cleanRemoteProj);
    await deps.db.saveSyncMeta({
      ...localMeta,
      ownerUid: uid,
      recordHashes: {
        ...localMeta.recordHashes,
        [projKey]: remoteHash,
      },
      lastSyncedAt: new Date().toISOString(),
    });
    await notifyRemoteDataApplied([projectId], false);
  }

  async function handleRealtimeAssetEvent(
    uid: string,
    projectId: string,
    rawKey: string,
    remoteAsset: any
  ): Promise<void> {
    if (
      !remoteAsset ||
      remoteAsset.kind !== 'atlas' ||
      activeSyncPromise ||
      deps.db.isReadOnlyMode() ||
      !deps.isOnline()
    ) {
      return;
    }
    const assetId = remoteAsset.id || decodeRtdbKey(rawKey);
    const key = `atlasAssets:${assetId}`;
    const localMeta = await deps.db.getSyncMeta(projectId);
    if (localMeta.deletedTombstones?.[key]) return;
    if (remoteAsset.hash && localMeta.recordHashes?.[key] === remoteAsset.hash) return;
    const queue = await deps.db.getSyncQueue(projectId);
    if (queue.some((q) => q.id === key)) return;

    const hydrated = hydrateAtlasAssetFromRemote(remoteAsset as RemoteAssetPayload);
    await deps.db.applyRemoteSyncRecord('atlasAssets', hydrated);
    await deps.db.saveSyncMeta({
      ...localMeta,
      ownerUid: uid,
      recordHashes: {
        ...localMeta.recordHashes,
        [key]:
          remoteAsset.hash || stableRecordHash({ id: hydrated.id, updatedAt: hydrated.updatedAt }),
      },
      lastSyncedAt: new Date().toISOString(),
    });
    await notifyRemoteDataApplied([projectId], false);
  }

  async function handleRealtimeRecordEvent(
    uid: string,
    projectId: string,
    storeName: ProjectRecordStoreName,
    rawKey: string,
    remoteVal: any
  ): Promise<void> {
    if (
      !remoteVal ||
      typeof remoteVal !== 'object' ||
      activeSyncPromise ||
      deps.db.isReadOnlyMode() ||
      !deps.isOnline()
    ) {
      return;
    }
    const adapter = deps.getDbAdapter();
    if (!adapter) return;
    const recordId = remoteVal.id || decodeRtdbKey(rawKey);
    const fullKey = `${storeName}:${recordId}`;
    const localMeta = await deps.db.getSyncMeta(projectId);
    const hydrated = await hydrateRecordMediaFromRemote(remoteVal, async (assetId) => {
      const asset = await adapter.get(
        `users/${uid}/projects/${encodeRtdbKey(projectId)}/assets/${encodeRtdbKey(assetId)}`
      );
      return asset?.dataUrl || null;
    });
    if (!isValidStoreRecord(storeName, hydrated)) return;
    const remoteHash = stableRecordHash(hydrated);
    if (localMeta.recordHashes?.[fullKey] === remoteHash) {
      return; // Already up-to-date locally!
    }
    const queue = await deps.db.getSyncQueue(projectId);
    if (queue.some((q) => q.id === fullKey)) {
      // Trigger structured sync so 3-way merge or conflict check runs safely
      scheduleCoalescedAutoSync(projectId);
      return;
    }

    // Never silently overwrite an unsynced or newer local record via realtime listener
    const baseHash = localMeta.recordHashes?.[fullKey];
    const localDataset = await deps.db.getProjectSyncDataset(projectId);
    const localList = (extractRecordsMapForProject(localDataset) as Record<string, any[]>)[storeName] || [];
    const localRec = localList.find((r) => r.id === recordId);
    if (localRec) {
      const localHash = stableRecordHash(localRec);
      if (localHash === remoteHash) return;
      const localAt = getRecordTimestamp(localRec);
      const remoteAt = getRecordTimestamp(hydrated);
      if (baseHash === undefined || (localAt && (!remoteAt || localAt > remoteAt))) {
        scheduleCoalescedAutoSync(projectId);
        return;
      }
    }

    await deps.db.applyRemoteSyncRecord(storeName, hydrated);
    getBaseCache(projectId).set(fullKey, hydrated);
    await deps.db.saveSyncMeta({
      ...localMeta,
      ownerUid: uid,
      recordHashes: {
        ...localMeta.recordHashes,
        [fullKey]: remoteHash,
      },
      lastSyncedAt: new Date().toISOString(),
    });
    await notifyRemoteDataApplied([projectId], false);
    await refreshSyncCounters(projectId);
  }

  async function handleRealtimeRecordRemoval(
    projectId: string,
    storeName: string,
    rawKey: string
  ): Promise<void> {
    if (activeSyncPromise || deps.db.isReadOnlyMode() || !deps.isOnline()) return;
    const recordId = decodeRtdbKey(rawKey);
    const fullKey = `${storeName}:${recordId}`;
    const queue = await deps.db.getSyncQueue(projectId);
    if (queue.some((q) => q.id === fullKey)) return;

    await deps.db.deleteRemoteSyncRecord(storeName, recordId);
    const localMeta = await deps.db.getSyncMeta(projectId);
    const nextHashes = { ...localMeta.recordHashes };
    delete nextHashes[fullKey];
    await deps.db.saveSyncMeta({
      ...localMeta,
      recordHashes: nextHashes,
      deletedTombstones: {
        ...localMeta.deletedTombstones,
        [fullKey]: new Date().toISOString(),
      },
    });
    await notifyRemoteDataApplied([projectId], false);
    await refreshSyncCounters(projectId);
  }

  async function handleRealtimeNomenEvent(
    uid: string,
    datasetKey: NomenDatasetKey,
    rawKey: string,
    remoteVal: any
  ): Promise<void> {
    if (
      !isValidNomenItem(datasetKey, remoteVal) ||
      activeSyncPromise ||
      deps.db.isReadOnlyMode() ||
      !deps.isOnline()
    ) {
      return;
    }
    const storage = deps.getStorage();
    const itemId = getNomenItemKey(datasetKey, remoteVal) || decodeRtdbKey(rawKey);
    const fullKey = `${datasetKey}:${itemId}`;
    const meta = readNomenSyncMeta(storage);
    const remoteHash = stableRecordHash(remoteVal);
    if (meta.recordHashes?.[fullKey] === remoteHash) return;

    const queue = readNomenSyncQueue(storage);
    if (queue.some((q) => q.id === fullKey)) {
      scheduleCoalescedAutoSync(syncSnapshot.currentProjectId || 'proj_default');
      return;
    }

    const current = readEffectiveNomenDatasets(storage);
    const nextArr = [...(current[datasetKey] as any[])];
    const idx = nextArr.findIndex((i) => getNomenItemKey(datasetKey, i) === itemId);
    if (idx >= 0) {
      const localItem = nextArr[idx];
      const localHash = stableRecordHash(localItem);
      if (localHash === remoteHash) return;
      const baseHash = meta.recordHashes?.[fullKey];
      const localAt = getRecordTimestamp(localItem);
      const remoteAt = getRecordTimestamp(remoteVal);
      if (
        (baseHash !== undefined && localHash !== baseHash) ||
        (localAt && (!remoteAt || localAt >= remoteAt))
      ) {
        scheduleCoalescedAutoSync(syncSnapshot.currentProjectId || 'proj_default');
        return;
      }
      nextArr[idx] = remoteVal;
    } else {
      nextArr.push(remoteItemOrFallback(remoteVal));
    }

    await applyRemoteNomenDatasets({ [datasetKey]: nextArr } as any, storage);
    saveNomenSyncMeta(
      {
        ...meta,
        ownerUid: uid,
        recordHashes: { ...meta.recordHashes, [fullKey]: remoteHash },
        lastSyncedAt: new Date().toISOString(),
      },
      storage
    );
    await notifyRemoteDataApplied([], true);
  }

  function remoteItemOrFallback(val: any) {
    return val;
  }

  async function handleRealtimeNomenRemoval(
    uid: string,
    datasetKey: NomenDatasetKey,
    rawKey: string
  ): Promise<void> {
    if (
      activeSyncPromise ||
      deps.db.isReadOnlyMode() ||
      !deps.isOnline() ||
      datasetKey === 'planetsSystem'
    ) {
      return;
    }
    const storage = deps.getStorage();
    const itemId = decodeRtdbKey(rawKey);
    const fullKey = `${datasetKey}:${itemId}`;
    const queue = readNomenSyncQueue(storage);
    if (queue.some((q) => q.id === fullKey)) return;

    const current = readEffectiveNomenDatasets(storage);
    const filtered = (current[datasetKey] as any[]).filter(
      (i) => getNomenItemKey(datasetKey, i) !== itemId
    );
    await applyRemoteNomenDatasets({ [datasetKey]: filtered } as any, storage);
    const meta = readNomenSyncMeta(storage);
    const nextHashes = { ...meta.recordHashes };
    delete nextHashes[fullKey];
    saveNomenSyncMeta(
      {
        ...meta,
        ownerUid: uid,
        recordHashes: nextHashes,
        deletedTombstones: { ...meta.deletedTombstones, [fullKey]: new Date().toISOString() },
      },
      storage
    );
    await notifyRemoteDataApplied([], true);
  }

  async function syncProjectNow(
    projectId: string,
    options: { syncAllProjects?: boolean } = {}
  ): Promise<void> {
    if (deps.db.isReadOnlyMode()) return;
    const auth = deps.getAuthSnapshot();
    if (!auth.user) {
      detachRemoteListeners();
      emitSyncSnapshot({ state: 'disconnected', activeStep: null });
      return;
    }
    if (!deps.isConfigured()) {
      const msg = formatSyncError(new Error('DATABASE_NOT_CONFIGURED'));
      emitSyncSnapshot({
        state: 'unconfigured',
        lastError: msg,
        activeStep: null,
      });
      throw new Error(msg);
    }
    if (!deps.isOnline()) {
      emitSyncSnapshot({
        state: 'offline',
        lastError: 'Sem conexão com a internet no momento.',
        activeStep: null,
      });
      return;
    }

    if (activeSyncPromise) {
      return activeSyncPromise;
    }

    if (autoSyncTimer) {
      clearTimeout(autoSyncTimer);
      autoSyncTimer = null;
    }

    const uid = auth.user.uid;
    activeSyncPromise = (async () => {
      const warnings: string[] = [];
      try {
        emitSyncSnapshot({
          state: 'syncing',
          currentProjectId: projectId,
          lastError: null,
          activeStep: 'Verificando conta e conexão com o banco...',
          warnings: [],
        });

        const fbAuth = getFirebaseAuth();
        if (fbAuth && typeof (fbAuth as any).authStateReady === 'function') {
          await (fbAuth as any).authStateReady();
        }
        if (fbAuth && fbAuth.currentUser && fbAuth.currentUser.uid !== uid) {
          throw new Error(
            'AUTH_UID_MISMATCH: A sessão Google ativa no Firebase Auth diverge do usuário exibido. Saia e entre novamente.'
          );
        }

        const adapter = deps.getDbAdapter();
        if (!adapter) {
          throw new Error('DATABASE_NOT_CONFIGURED');
        }

        if (deps.probeConnection) {
          const probe = await deps.probeConnection(uid);
          if (!probe.ok && probe.error) {
            throw new Error(probe.error);
          }
        }

        await ensureAccountIsolation(uid);

        // Register/update user profile meta once per authenticated session UID
        if (syncedAccountUid !== uid) {
          await adapter.set(`users/${uid}/meta/account`, {
            uid,
            email: auth.user?.email || '',
            displayName: auth.user?.displayName || '',
            lastDeviceId: deviceId,
            updatedAt: new Date().toISOString(),
          });
          syncedAccountUid = uid;
        }

        emitSyncSnapshot({ activeStep: 'Verificando migração inicial...' });
        await runIdempotentMigrationIfNeeded(adapter, uid);

        // Determine all project IDs to sync (active if substantively modified/queued/remote, plus all remote + queued + local with content)
        const remoteProjectsObj = (await adapter.get(`users/${uid}/projects`)) || {};
        const localProjects = await deps.db.getProjects();
        const queuedAll = await deps.db.getSyncQueue();
        const projectIdsToSync = new Set<string>();
        const hasRemoteProjects = Object.keys(remoteProjectsObj).length > 0;

        if (projectId) {
          const activeProj = localProjects.find((p) => p.id === projectId);
          const activeDs = activeProj ? await deps.db.getProjectSyncDataset(projectId) : null;
          const activeHasQueue = queuedAll.some((q) => q.projectId === projectId);
          const activeExistsRemote = Boolean(
            remoteProjectsObj[encodeRtdbKey(projectId)] || remoteProjectsObj[projectId]
          );
          if (
            options.syncAllProjects === false ||
            !hasRemoteProjects ||
            activeExistsRemote ||
            activeHasQueue ||
            (activeProj && activeDs && isProjectSubstantivelyModified(activeProj, activeDs))
          ) {
            projectIdsToSync.add(projectId);
          }
        }

        if (options.syncAllProjects !== false) {
          for (const rpKey of Object.keys(remoteProjectsObj)) {
            projectIdsToSync.add(decodeRtdbKey(rpKey));
          }
          for (const lp of localProjects) {
            const ds = await deps.db.getProjectSyncDataset(lp.id);
            if (isProjectSubstantivelyModified(lp, ds) || !hasRemoteProjects) {
              projectIdsToSync.add(lp.id);
            }
          }
          for (const q of queuedAll) {
            if (q.projectId && q.storeName !== 'templates') projectIdsToSync.add(q.projectId);
          }
        }

        const locallyChangedProjects: string[] = [];
        for (const pid of projectIdsToSync) {
          emitSyncSnapshot({ activeStep: `Sincronizando universo (${pid})...` });
          const res = await syncSingleProject(adapter, uid, pid, warnings);
          if (res.changedLocally) locallyChangedProjects.push(pid);
        }

        emitSyncSnapshot({ activeStep: 'Sincronizando NOMEN Lab...' });
        const nomenRes = await syncNomenDatasets(adapter, uid, warnings);

        emitSyncSnapshot({ activeStep: 'Sincronizando preferências globais...' });
        const prefsRes = await syncPreferencesIfNeeded(adapter, uid);

        for (const msg of persistentOversizeWarnings.values()) {
          pushUniqueWarning(warnings, msg);
        }

        if (
          locallyChangedProjects.length > 0 ||
          nomenRes.changedLocally ||
          prefsRes.themeUpdated ||
          prefsRes.spellcheckUpdated ||
          prefsRes.templatesUpdated
        ) {
          await notifyRemoteDataApplied(locallyChangedProjects, nomenRes.changedLocally, {
            themeUpdated: prefsRes.themeUpdated,
            spellcheckUpdated: prefsRes.spellcheckUpdated,
            templatesUpdated: prefsRes.templatesUpdated,
          });
        }

        const remainingConflicts = await deps.db.getSyncConflicts();
        const remainingCodexQueue = await deps.db.getSyncQueue();
        const remainingNomenQueue = readNomenSyncQueue(deps.getStorage());
        const remainingPending = remainingCodexQueue.length + remainingNomenQueue.length;
        const nowIso = new Date().toISOString();

        emitSyncSnapshot({
          state:
            remainingConflicts.length > 0
              ? 'conflict'
              : remainingPending > 0
              ? 'pending'
              : 'synced',
          lastSyncedAt: nowIso,
          pendingCount: remainingPending,
          conflictsCount: remainingConflicts.length,
          lastError: null,
          activeStep: null,
          warnings,
        });

        const allKnownProjects = await deps.db.getProjects();
        const listenerIds = Array.from(
          new Set([
            ...Array.from(projectIdsToSync),
            ...allKnownProjects.map((p) => p.id),
            ...(projectId ? [projectId] : []),
          ])
        );
        attachRealtimeListeners(uid, listenerIds);
      } catch (err: any) {
        const classified = classifySyncError(err);
        if (classified.state === 'needs_auth' || classified.state === 'permission_denied') {
          syncedAccountUid = null;
        }
        emitSyncSnapshot({
          state: classified.state,
          lastError: classified.message,
          activeStep: null,
          warnings,
        });
        throw err;
      } finally {
        activeSyncPromise = null;
      }
    })();

    return activeSyncPromise;
  }

  async function pullRemoteProjectsList(): Promise<Array<{ id: string; name: string; updatedAt: string }>> {
    const auth = deps.getAuthSnapshot();
    if (!auth.user) {
      throw new Error('Entre com sua conta Google para buscar universos na nuvem.');
    }
    if (!deps.isConfigured()) {
      const msg = formatSyncError(new Error('DATABASE_NOT_CONFIGURED'));
      emitSyncSnapshot({ state: 'unconfigured', lastError: msg });
      throw new Error(msg);
    }
    if (!deps.isOnline()) {
      emitSyncSnapshot({ state: 'offline' });
      throw new Error('Sem conexão com a internet para consultar o Realtime Database.');
    }
    const adapter = deps.getDbAdapter();
    if (!adapter) {
      const msg = 'Instância do Firebase Realtime Database indisponível.';
      emitSyncSnapshot({ state: 'db_unavailable', lastError: msg });
      throw new Error(msg);
    }

    try {
      const fbAuth = getFirebaseAuth();
      if (fbAuth && typeof (fbAuth as any).authStateReady === 'function') {
        await (fbAuth as any).authStateReady();
      }
      if (deps.probeConnection) {
        const probe = await deps.probeConnection(auth.user.uid);
        if (!probe.ok && probe.error) {
          throw new Error(probe.error);
        }
      }
      const remoteProjects = (await adapter.get(`users/${auth.user.uid}/projects`)) || {};
      const list: Array<{ id: string; name: string; updatedAt: string }> = [];
      for (const [key, node] of Object.entries<any>(remoteProjects)) {
        if (node?.meta?.name) {
          list.push({
            id: node.meta.id || decodeRtdbKey(key),
            name: node.meta.name,
            updatedAt: node.meta.updatedAt || node.meta.lastSyncedAt || new Date().toISOString(),
          });
        }
      }
      return list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    } catch (err: any) {
      const classified = classifySyncError(err);
      emitSyncSnapshot({
        state: classified.state,
        lastError: classified.message,
        activeStep: null,
      });
      throw new Error(classified.message);
    }
  }

  async function importRemoteProjectFromCloud(projectId: string): Promise<void> {
    const auth = deps.getAuthSnapshot();
    if (!auth.user) throw new Error('Entre com sua conta Google para sincronizar o universo.');
    await syncProjectNow(projectId, { syncAllProjects: false });
  }

  async function deleteRemoteProjectFromCloud(
    projectId: string,
    options: { userConfirmed: boolean }
  ): Promise<void> {
    if (!options?.userConfirmed) {
      throw new Error('Confirmação explícita obrigatória antes de remover dados da nuvem.');
    }
    const auth = deps.getAuthSnapshot();
    const adapter = deps.getDbAdapter();
    if (!auth.user || !adapter) {
      throw new Error('Conta Google não conectada ou banco indisponível.');
    }
    const uid = auth.user.uid;
    await adapter.set(`users/${uid}/meta/deletedProjects/${encodeRtdbKey(projectId)}`, {
      id: projectId,
      deletedAt: new Date().toISOString(),
      deletedByDeviceId: deviceId,
    });
    await adapter.remove(`users/${uid}/projects/${encodeRtdbKey(projectId)}`);
    await deps.db.deleteSyncMeta(projectId).catch(() => {});
    const remainingQueue = await deps.db.getSyncQueue(projectId);
    const idsToClear = remainingQueue
      .filter((q) => q.projectId === projectId || (q.storeName === 'projects' && q.recordId === projectId))
      .map((q) => q.id);
    if (idsToClear.length > 0) {
      await deps.db.clearSyncQueueItems(idsToClear).catch(() => {});
    }
    await refreshSyncCounters(syncSnapshot.currentProjectId || undefined);
  }

  async function resolveSyncConflict(
    conflictId: string,
    choice: 'keep_local' | 'use_remote' | 'keep_both'
  ): Promise<void> {
    const allConflicts = await deps.db.getSyncConflicts();
    const conflict = allConflicts.find((c) => c.id === conflictId);
    if (!conflict) return;

    await createManualCheckpoint(
      conflict.projectId,
      'conflict_backup',
      `Backup pré-resolução de conflito em ${conflict.recordTitle}`
    );

    if (choice === 'use_remote') {
      await deps.db.applyRemoteSyncRecord(conflict.storeName, conflict.remoteRecord);
      const meta = await deps.db.getSyncMeta(conflict.projectId);
      const key = `${conflict.storeName}:${conflict.recordId}`;
      await deps.db.saveSyncMeta({
        ...meta,
        recordHashes: {
          ...meta.recordHashes,
          [key]: stableRecordHash(conflict.remoteRecord),
        },
      });
      await deps.db.clearSyncQueueItems([key]);
    } else if (choice === 'keep_both') {
      const suffix = ' (Versão do outro dispositivo)';
      const newId =
        conflict.storeName === 'projects'
          ? `proj_copy_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
          : `${conflict.recordId}_copy_${Date.now().toString(36)}`;
      const clonedRemote = {
        ...conflict.remoteRecord,
        id: newId,
        ...(conflict.remoteRecord.name ? { name: `${conflict.remoteRecord.name}${suffix}` } : {}),
        ...(conflict.remoteRecord.title ? { title: `${conflict.remoteRecord.title}${suffix}` } : {}),
        updatedAt: new Date().toISOString(),
      };
      if (conflict.storeName === 'projects') {
        await deps.db.saveProject(clonedRemote);
      } else if (conflict.storeName === 'entities') {
        await deps.db.saveEntity(clonedRemote);
      } else if (conflict.storeName === 'chapters') {
        await deps.db.saveChapter(clonedRemote);
      } else {
        await deps.db.applyRemoteSyncRecord(conflict.storeName, clonedRemote);
      }
      // Also bump local record so local wins on its original ID
      const updatedLocal = { ...conflict.localRecord, updatedAt: new Date().toISOString() };
      if (conflict.storeName === 'projects') {
        await deps.db.saveProject(updatedLocal);
      } else if (conflict.storeName === 'entities') {
        await deps.db.saveEntity(updatedLocal);
      } else if (conflict.storeName === 'chapters') {
        await deps.db.saveChapter(updatedLocal);
      } else {
        await deps.db.applyRemoteSyncRecord(conflict.storeName, updatedLocal);
      }
    } else {
      const updatedLocal = { ...conflict.localRecord, updatedAt: new Date().toISOString() };
      if (conflict.storeName === 'projects') {
        await deps.db.saveProject(updatedLocal);
      } else if (conflict.storeName === 'entities') {
        await deps.db.saveEntity(updatedLocal);
      } else if (conflict.storeName === 'chapters') {
        await deps.db.saveChapter(updatedLocal);
      } else {
        await deps.db.applyRemoteSyncRecord(conflict.storeName, updatedLocal);
      }
    }

    await deps.db.deleteSyncConflict(conflictId);
    await refreshSyncCounters(conflict.projectId);
  }

  function scheduleCoalescedAutoSync(projectId: string): void {
    if (!projectId || deps.db.isReadOnlyMode() || activeSyncPromise) return;
    if (
      syncSnapshot.state === 'permission_denied' ||
      syncSnapshot.state === 'needs_auth' ||
      syncSnapshot.state === 'unconfigured'
    ) {
      return;
    }
    const prefs = getAppPreferences();
    if (!prefs.autoSyncEnabled) return;
    const auth = deps.getAuthSnapshot();
    if (!auth.user || !deps.isConfigured() || !deps.isOnline()) return;

    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      if (activeSyncPromise) return;
      syncProjectNow(projectId).catch(() => {
        // status snapshot already updated
      });
    }, deps.debounceMs ?? 1200);
  }

  function bindSyncLifecycle(
    getActiveProjectId: () => string | null,
    onRemoteApplied?: (info: {
      projectIds: string[];
      nomenUpdated: boolean;
      themeUpdated?: string | null;
      spellcheckUpdated?: boolean;
      templatesUpdated?: boolean;
    }) => Promise<void> | void
  ): () => void {
    if (onRemoteApplied) {
      deps.onRemoteDataApplied = onRemoteApplied;
    }
    if (lifecycleBound) return () => {};
    lifecycleBound = true;

    const unsubQueue = deps.db.subscribeSyncQueue((queue) => {
      const pid = getActiveProjectId();
      refreshSyncCounters(pid || undefined).catch(() => {});
      if (pid && !activeSyncPromise && queue.length > 0) {
        scheduleCoalescedAutoSync(pid);
      }
    });

    const unsubNomen = subscribeNomenSyncQueue((queue) => {
      const pid = getActiveProjectId();
      refreshSyncCounters(pid || undefined).catch(() => {});
      if (pid && !activeSyncPromise && queue.length > 0) {
        scheduleCoalescedAutoSync(pid);
      }
    });

    const unsubPrefs = subscribeAppPreferences((_prefs, meta) => {
      if (meta?.source === 'remote') return;
      const pid = getActiveProjectId() || 'proj_default';
      if (!activeSyncPromise) {
        scheduleCoalescedAutoSync(pid);
      }
    });

    const unsubSpellcheck = subscribeSpellcheckChanges((source) => {
      if (source === 'remote') return;
      const pid = getActiveProjectId() || 'proj_default';
      if (!activeSyncPromise) {
        scheduleCoalescedAutoSync(pid);
      }
    });

    const unsubAuth = deps.subscribeAuth((auth) => {
      const pid = getActiveProjectId() || 'proj_default';
      if (!auth.user) {
        lastNotifiedUid = null;
        syncedAccountUid = null;
        detachRemoteListeners();
        refreshSyncCounters(pid).catch(() => {});
        return;
      }

      const uidChanged = lastNotifiedUid !== auth.user.uid;
      lastNotifiedUid = auth.user.uid;
      if (uidChanged) syncedAccountUid = null;
      refreshSyncCounters(pid).catch(() => {});

      if (uidChanged && deps.isOnline() && deps.isConfigured()) {
        syncProjectNow(pid).catch(() => {});
      }
    });

    const onOnline = () => {
      const pid = getActiveProjectId() || 'proj_default';
      refreshSyncCounters(pid).catch(() => {});
      const auth = deps.getAuthSnapshot();
      if (auth.user && deps.isConfigured()) {
        syncProjectNow(pid).catch(() => {});
      }
    };
    const onOffline = () => {
      detachRemoteListeners();
      emitSyncSnapshot({
        state: 'offline',
        lastError: 'Sem conexão com a internet no momento. Suas alterações permanecem salvas no IndexedDB local.',
        activeStep: null,
      });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
    }

    return () => {
      lifecycleBound = false;
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      detachRemoteListeners();
      unsubQueue();
      unsubNomen();
      unsubPrefs();
      unsubSpellcheck();
      unsubAuth();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
      }
    };
  }

  async function scanRecoverableProjects(): Promise<RecoverableProjectCandidate[]> {
    const candidates: RecoverableProjectCandidate[] = [];
    const currentProjects = await deps.db.getProjects();
    const currentById = new Map(currentProjects.map((p) => [p.id, p]));

    // 1. Scan all version snapshots (finds overwritten or deleted universe versions)
    try {
      const allSnapshots =
        typeof (deps.db as any).getAllVersionSnapshots === 'function'
          ? await (deps.db as any).getAllVersionSnapshots()
          : [];
      for (const snap of allSnapshots) {
        const snapProj = snap?.payload?.project;
        if (!isValidProjectRecord(snapProj)) continue;
        const curr = currentById.get(snapProj.id);
        const differsInName =
          curr && curr.name.trim().toLowerCase() !== snapProj.name.trim().toLowerCase();
        if (!curr || differsInName || (snap.payload?.entities?.length || 0) > 0) {
          candidates.push({
            key: `snapshot:${snap.id}`,
            source: 'snapshot',
            projectId: snapProj.id,
            name: snapProj.name,
            updatedAt: snap.createdAt,
            summary: snap.summary || `Snapshot local (${snap.reason})`,
            snapshotId: snap.id,
            entitiesCount: Array.isArray(snap.payload?.entities) ? snap.payload.entities.length : 0,
            chaptersCount: Array.isArray(snap.payload?.storyTools?.chapters)
              ? snap.payload.storyTools.chapters.length
              : 0,
            mapsCount: Array.isArray(snap.payload?.atlas?.maps) ? snap.payload.atlas.maps.length : 0,
            canRestoreAsCopy: Boolean(curr),
          });
        }
      }
    } catch {
      // ignore snapshot scan error
    }

    // 2. Scan sync conflicts preserving previous project metadata
    try {
      const allConflicts = await deps.db.getSyncConflicts();
      for (const conf of allConflicts) {
        if (conf.storeName !== 'projects') continue;
        if (isValidProjectRecord(conf.localRecord)) {
          candidates.push({
            key: `conflict_local:${conf.id}`,
            source: 'conflict',
            projectId: conf.localRecord.id,
            name: conf.localRecord.name,
            updatedAt: conf.localRecord.updatedAt || conf.detectedAt,
            summary: 'Versão local preservada em conflito de sincronização',
            conflictId: conf.id,
            conflictSide: 'local',
            canRestoreAsCopy: true,
          });
        }
        if (isValidProjectRecord(conf.remoteRecord)) {
          candidates.push({
            key: `conflict_remote:${conf.id}`,
            source: 'conflict',
            projectId: conf.remoteRecord.id,
            name: conf.remoteRecord.name,
            updatedAt: conf.remoteRecord.updatedAt || conf.detectedAt,
            summary: 'Versão da nuvem preservada em conflito de sincronização',
            conflictId: conf.id,
            conflictSide: 'remote',
            canRestoreAsCopy: true,
          });
        }
      }
    } catch {
      // ignore conflict scan error
    }

    // 3. Scan orphan records in IndexedDB (projectId missing from projects list)
    try {
      if (typeof (deps.db as any).getOrphanProjectSummaries === 'function') {
        const orphans: Array<{
          projectId: string;
          entitiesCount: number;
          chaptersCount: number;
          mapsCount: number;
          totalCount: number;
        }> = await (deps.db as any).getOrphanProjectSummaries();
        for (const o of orphans) {
          if (currentById.has(o.projectId)) continue;
          candidates.push({
            key: `orphan:${o.projectId}`,
            source: 'orphan_records',
            projectId: o.projectId,
            name:
              o.projectId === 'proj_fragmentos'
                ? 'Fragmentos do Inominável (Registros Órfãos)'
                : `Universo recuperável (${o.projectId})`,
            summary: `${o.entitiesCount} ficha(s), ${o.chaptersCount} capítulo(s), ${o.mapsCount} mapa(s) encontrados no IndexedDB`,
            entitiesCount: o.entitiesCount,
            chaptersCount: o.chaptersCount,
            mapsCount: o.mapsCount,
            canRestoreAsCopy: false,
          });
        }
      }
    } catch {
      // ignore orphan scan error
    }

    // 4. Scan LocalStorage fallback metadata list
    try {
      const storage = deps.getStorage();
      const raw = storage?.getItem('story_codex_v2_projects');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const p of parsed) {
            if (!isValidProjectRecord(p)) continue;
            const curr = currentById.get(p.id);
            if (!curr || curr.name.trim().toLowerCase() !== p.name.trim().toLowerCase()) {
              candidates.push({
                key: `ls:${p.id}:${p.name}`,
                source: 'local_storage',
                projectId: p.id,
                name: p.name,
                updatedAt: p.updatedAt,
                summary: 'Metadados encontrados no cache local do navegador',
                canRestoreAsCopy: Boolean(curr),
              });
            }
          }
        }
      }
    } catch {
      // ignore localStorage scan error
    }

    // 5. Scan cloud projects if signed in (read-only)
    const auth = deps.getAuthSnapshot();
    const adapter = deps.getDbAdapter();
    if (auth.user && adapter && deps.isConfigured() && deps.isOnline()) {
      try {
        const remoteObj = (await adapter.get(`users/${auth.user.uid}/projects`)) || {};
        for (const [key, node] of Object.entries<any>(remoteObj)) {
          if (!isValidProjectRecord(node?.meta)) continue;
          const rid = node.meta.id || decodeRtdbKey(key);
          const curr = currentById.get(rid);
          if (!curr || curr.name.trim().toLowerCase() !== node.meta.name.trim().toLowerCase()) {
            candidates.push({
              key: `cloud:${rid}`,
              source: 'cloud',
              projectId: rid,
              name: node.meta.name,
              updatedAt: node.meta.updatedAt || node.meta.lastSyncedAt,
              summary: 'Encontrado na sua conta do Firebase Realtime Database',
              canRestoreAsCopy: Boolean(curr),
            });
          }
        }
      } catch {
        // ignore cloud scan error (offline/permission)
      }
    }

    return candidates.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  async function recoverProjectFromCandidate(
    candidate: RecoverableProjectCandidate
  ): Promise<Project> {
    const existingProjects = await deps.db.getProjects();
    const existingIds = new Set(existingProjects.map((p) => p.id));

    if (candidate.source === 'snapshot' && candidate.snapshotId) {
      const allSnapshots =
        typeof (deps.db as any).getAllVersionSnapshots === 'function'
          ? await (deps.db as any).getAllVersionSnapshots()
          : await deps.db.getVersionSnapshots(candidate.projectId);
      const snap = allSnapshots.find((s: VersionSnapshotRecord) => s.id === candidate.snapshotId);
      if (!snap?.payload?.project) {
        throw new Error('Snapshot selecionado não está mais disponível.');
      }
      const targetProj = snap.payload.project;
      if (existingIds.has(targetProj.id)) {
        await createManualCheckpoint(
          targetProj.id,
          'pre_restore',
          `Backup automático antes de recuperar "${targetProj.name}"`
        ).catch(() => {});
        const newId = `proj_recovered_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const remappedBundle = remapProjectBundleIds(snap.payload, newId);
        return deps.db.importFullProjectBundle(remappedBundle);
      }
      return deps.db.importFullProjectBundle(snap.payload);
    }

    if (candidate.source === 'conflict' && candidate.conflictId) {
      const allConflicts = await deps.db.getSyncConflicts();
      const conf = allConflicts.find((c) => c.id === candidate.conflictId);
      if (!conf) throw new Error('Registro de conflito não encontrado.');
      const chosen = candidate.conflictSide === 'remote' ? conf.remoteRecord : conf.localRecord;
      if (!isValidProjectRecord(chosen)) {
        throw new Error('Metadados preservados do conflito estão incompletos.');
      }
      const recoveredProj: Project = {
        ...chosen,
        id: existingIds.has(chosen.id)
          ? `proj_recovered_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
          : chosen.id,
        name: existingIds.has(chosen.id) ? `${chosen.name} (Recuperado)` : chosen.name,
        updatedAt: new Date().toISOString(),
      };
      await deps.db.saveProject(recoveredProj);
      return recoveredProj;
    }

    if (candidate.source === 'orphan_records') {
      const now = new Date().toISOString();
      const recoveredProj: Project = {
        id: candidate.projectId,
        name:
          candidate.projectId === 'proj_fragmentos'
            ? 'Fragmentos do Inominável'
            : candidate.name.replace(/^Universo recuperável\s*\((.+)\)$/, '$1'),
        description: 'Universo recuperado a partir de registros existentes preservados no IndexedDB.',
        theme: 'preto',
        fontSetting: 'serif',
        createdAt: now,
        updatedAt: now,
      };
      await deps.db.saveProject(recoveredProj);
      return recoveredProj;
    }

    if (candidate.source === 'cloud') {
      await syncProjectNow(candidate.projectId, { syncAllProjects: false });
      const found = (await deps.db.getProjects()).find((p) => p.id === candidate.projectId);
      if (!found) {
        throw new Error('Não foi possível baixar o universo da nuvem.');
      }
      return found;
    }

    throw new Error('Esta origem não contém os registros completos para restauração automática. Use um snapshot ou backup JSON.');
  }

  function remapProjectBundleIds(bundle: any, newProjectId: string): any {
    const mapProjectId = (arr: any) =>
      Array.isArray(arr)
        ? arr.map((item) => (item && typeof item === 'object' ? { ...item, projectId: newProjectId } : item))
        : arr;

    const cloned = JSON.parse(JSON.stringify(bundle));
    cloned.project = {
      ...cloned.project,
      id: newProjectId,
      name: cloned.project.name.includes('(Recuperado)')
        ? cloned.project.name
        : `${cloned.project.name} (Recuperado)`,
      updatedAt: new Date().toISOString(),
    };
    cloned.entities = mapProjectId(cloned.entities);
    cloned.relations = mapProjectId(cloned.relations);
    cloned.timeline = mapProjectId(cloned.timeline);
    cloned.notes = mapProjectId(cloned.notes);
    cloned.categories = mapProjectId(cloned.categories);
    cloned.tags = mapProjectId(cloned.tags);
    cloned.folders = mapProjectId(cloned.folders);
    if (cloned.storyTools && typeof cloned.storyTools === 'object') {
      for (const k of ['arcs', 'motivations', 'conflicts', 'scenes', 'beats', 'clues', 'works', 'workParts', 'chapters']) {
        cloned.storyTools[k] = mapProjectId(cloned.storyTools[k]);
      }
      if (cloned.storyTools.spine && typeof cloned.storyTools.spine === 'object') {
        cloned.storyTools.spine = { ...cloned.storyTools.spine, projectId: newProjectId };
      }
    }
    if (cloned.atlas && typeof cloned.atlas === 'object') {
      for (const k of ['maps', 'layers', 'regions', 'markers', 'paths', 'mapRelations', 'assets']) {
        cloned.atlas[k] = mapProjectId(cloned.atlas[k]);
      }
    }
    return cloned;
  }

  return {
    subscribeSyncStatus(listener: (snapshot: SyncStatusSnapshot) => void): () => void {
      syncListeners.add(listener);
      listener({ ...syncSnapshot, warnings: [...syncSnapshot.warnings] });
      return () => {
        syncListeners.delete(listener);
      };
    },
    getSyncStatusSnapshot(): SyncStatusSnapshot {
      return { ...syncSnapshot, warnings: [...syncSnapshot.warnings] };
    },
    refreshSyncCounters,
    syncProjectNow,
    pullRemoteProjectsList,
    importRemoteProjectFromCloud,
    deleteRemoteProjectFromCloud,
    createManualCheckpoint,
    restoreVersionSnapshot,
    resolveSyncConflict,
    scanRecoverableProjects,
    recoverProjectFromCandidate,
    scheduleCoalescedAutoSync,
    bindSyncLifecycle,
    ensureAccountIsolation,
    detachRemoteListeners,
    dispose() {
      detachRemoteListeners();
      if (autoSyncTimer) {
        clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
      }
      syncListeners.clear();
    },
  };
}

function defaultIsOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export const firebaseSyncService = createFirebaseSyncEngine({
  db: codexDB,
  getAuthSnapshot: getGoogleAuthStateSnapshot,
  subscribeAuth: subscribeGoogleAuth,
  getDbAdapter: getDefaultSdkAdapter,
  probeConnection: probeRealtimeDatabaseAccess,
  isConfigured: () => Boolean(getFirebaseDatabaseUrl()),
  isOnline: defaultIsOnline,
  getStorage: () => getSafeLocalStorage(),
});

export const subscribeSyncStatus = firebaseSyncService.subscribeSyncStatus;
export const getSyncStatusSnapshot = firebaseSyncService.getSyncStatusSnapshot;
export const refreshSyncCounters = firebaseSyncService.refreshSyncCounters;
export const syncProjectNow = firebaseSyncService.syncProjectNow;
export const pullRemoteProjectsList = firebaseSyncService.pullRemoteProjectsList;
export const importRemoteProjectFromCloud = firebaseSyncService.importRemoteProjectFromCloud;
export const deleteRemoteProjectFromCloud = firebaseSyncService.deleteRemoteProjectFromCloud;
export const createManualCheckpoint = firebaseSyncService.createManualCheckpoint;
export const restoreVersionSnapshot = firebaseSyncService.restoreVersionSnapshot;
export const resolveSyncConflict = firebaseSyncService.resolveSyncConflict;
export const scanRecoverableProjects = firebaseSyncService.scanRecoverableProjects;
export const recoverProjectFromCandidate = firebaseSyncService.recoverProjectFromCandidate;
export const scheduleCoalescedAutoSync = firebaseSyncService.scheduleCoalescedAutoSync;
export const bindSyncLifecycle = firebaseSyncService.bindSyncLifecycle;
