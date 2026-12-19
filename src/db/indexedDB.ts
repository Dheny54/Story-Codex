import {
  Project,
  Entity,
  Relation,
  TimelineEvent,
  CharacterArc,
  CharacterMotivation,
  StoryConflict,
  StoryScene,
  StoryBeat,
  StorySpine,
  ForeshadowingClue,
  QuickNote,
  EntityTemplate,
  TagDef,
  CategoryDefinition,
  EntityFolder,
  LiteraryWork,
  WorkPart,
  Chapter,
  ChapterSummary
} from '../types/codex';
import {
  AtlasAssetRecord,
  AtlasLayer,
  AtlasMap,
  AtlasMapRelation,
  AtlasMarker,
  AtlasProjectBundleData,
  AtlasRegion,
  AtlasVectorPath,
} from '../types/atlas';
import {
  computeTextMetrics,
  sanitizeManuscriptHtml
} from '../utils/manuscriptUtils';
import {
  INITIAL_PROJECT,
  DEFAULT_TEMPLATES
} from './defaultData';
import { DEFAULT_CATEGORIES } from './categoryData';

import {
  ProjectSyncMetadata,
  StorageHealthSnapshot,
  StorageHealthStatus,
  SyncChangeRecord,
  SyncConflictRecord,
  SyncOperationType,
  VersionSnapshotRecord,
} from '../types/settingsSyncShare';

const DB_NAME = 'StoryCodexDB';
const DB_VERSION = 12;
const LOCAL_STORAGE_PREFIX = 'story_codex_v2_';
const STORAGE_META_KEY = 'story_codex_storage_meta_v1';
const SYNC_QUEUE_LS_KEY = 'story_codex_sync_queue_v1';
const LEGACY_PRUNED_MARKER = 'story_codex_ls_pruned_v3';
const SYNC_OWNER_UID_LS_KEY = 'story_codex_sync_owner_uid_v1';

const INTERNAL_SYNC_STORES = new Set([
  'syncQueue',
  'syncMeta',
  'versionSnapshots',
  'syncConflicts',
]);

// Stores whose records should NOT be duplicated as full arrays in LocalStorage when IndexedDB is healthy
const HEAVY_STORES = new Set([
  'entities',
  'relations',
  'timeline',
  'arcs',
  'motivations',
  'conflicts',
  'scenes',
  'beats',
  'spines',
  'clues',
  'notes',
  'templates',
  'tags',
  'categories',
  'folders',
  'works',
  'workParts',
  'chapters',
  'atlasMaps',
  'atlasLayers',
  'atlasRegions',
  'atlasMarkers',
  'atlasPaths',
  'atlasMapRelations',
  'atlasAssets',
]);

export class ReadOnlyAccessError extends Error {
  constructor(
    message = 'Modo de leitura: alterações não são permitidas em um universo compartilhado.'
  ) {
    super(message);
    this.name = 'ReadOnlyAccessError';
  }
}

export async function atlasBlobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Falha ao converter Blob de mapa.'));
      reader.readAsDataURL(blob);
    });
  }
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const b64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  return `data:${blob.type || 'image/png'};base64,${b64}`;
}

export function atlasDataUrlToBlob(dataUrl: string, fallbackMime = 'image/png'): Blob {
  const match = /^data:([^;]+);base64,(.+)$/i.exec(dataUrl.trim());
  const mimeType = match ? match[1] : fallbackMime;
  const b64 = match ? match[2] : dataUrl;
  let bytes: Uint8Array;
  if (typeof atob === 'function') {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } else {
    bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  }
  return new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
}

export class CodexStorage {
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private isIndexedDBAvailable: boolean = true;
  private memoryCache: Map<string, any[]> = new Map();
  private binaryAssetCache: Map<string, AtlasAssetRecord> = new Map();
  private readOnlyMode: boolean = false;
  private suppressSyncTracking: boolean = false;
  private healthStatus: StorageHealthStatus = 'initializing';
  private lastError: string | null = null;
  private lastWriteAt: string | null = null;
  private healthListeners = new Set<(snapshot: StorageHealthSnapshot) => void>();
  private syncQueueListeners = new Set<(queue: SyncChangeRecord[]) => void>();
  private legacyMigrationDone = false;

  public resetStorageCache(): void {
    this.memoryCache.clear();
    this.binaryAssetCache.clear();
    this.dbPromise = null;
    this.legacyMigrationDone = false;
    this.healthStatus = 'initializing';
    this.lastError = null;
  }

  public setReadOnlyMode(enabled: boolean): void {
    this.readOnlyMode = Boolean(enabled);
  }

  public isReadOnlyMode(): boolean {
    return this.readOnlyMode;
  }

  public setSuppressSyncTracking(suppress: boolean): void {
    this.suppressSyncTracking = Boolean(suppress);
  }

  private assertWritable(actionLabel = 'salvar alterações'): void {
    if (this.readOnlyMode) {
      throw new ReadOnlyAccessError(
        `Modo de leitura ativo: não é possível ${actionLabel} neste universo compartilhado.`
      );
    }
  }

  public subscribeStorageHealth(listener: (snapshot: StorageHealthSnapshot) => void): () => void {
    this.healthListeners.add(listener);
    return () => {
      this.healthListeners.delete(listener);
    };
  }

  public subscribeSyncQueue(listener: (queue: SyncChangeRecord[]) => void): () => void {
    this.syncQueueListeners.add(listener);
    return () => {
      this.syncQueueListeners.delete(listener);
    };
  }

  private emitStorageHealth(): void {
    if (this.healthListeners.size === 0) return;
    this.getStorageHealth()
      .then((snap) => {
        this.healthListeners.forEach((cb) => {
          try {
            cb(snap);
          } catch {
            // ignore listener error
          }
        });
      })
      .catch(() => {});
  }

  public async getStorageHealth(): Promise<StorageHealthSnapshot> {
    let estimatedUsageBytes: number | undefined;
    let estimatedQuotaBytes: number | undefined;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        estimatedUsageBytes = typeof est.usage === 'number' ? est.usage : undefined;
        estimatedQuotaBytes = typeof est.quota === 'number' ? est.quota : undefined;
      }
    } catch {
      // ignore
    }

    const queue = this.readSyncQueueFromLS();
    return {
      status: this.healthStatus,
      indexedDBAvailable: this.isIndexedDBAvailable,
      isPersistent: this.healthStatus === 'indexeddb_ok',
      lastError: this.lastError,
      lastWriteAt: this.lastWriteAt,
      pendingQueueCount: queue.length,
      estimatedUsageBytes,
      estimatedQuotaBytes,
    };
  }

  public async recoverDatabaseConnection(): Promise<StorageHealthSnapshot> {
    this.dbPromise = null;
    this.isIndexedDBAvailable = true;
    this.lastError = null;
    this.healthStatus = 'initializing';
    await this.openDB();
    this.emitStorageHealth();
    return this.getStorageHealth();
  }

  private resolveLocalStorage(): Storage | null {
    try {
      if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
        return (globalThis as any).localStorage as Storage;
      }
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage;
      }
    } catch {
      // ignore
    }
    return null;
  }

  private getFromLocalStorage<T>(storeName: string): T[] {
    try {
      const storage = this.resolveLocalStorage();
      if (!storage) return [];
      const raw = storage.getItem(LOCAL_STORAGE_PREFIX + storeName);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn(`LocalStorage read error for ${storeName}:`, e);
      return [];
    }
  }

  private saveToLocalStorage<T>(storeName: string, items: T[]): void {
    try {
      const storage = this.resolveLocalStorage();
      if (!storage) return;
      storage.setItem(LOCAL_STORAGE_PREFIX + storeName, JSON.stringify(items));
    } catch (e) {
      console.warn(`LocalStorage write error for ${storeName}:`, e);
    }
  }

  private getStoreDefaults<T>(storeName: string): T[] {
    switch (storeName) {
      case 'projects':
        return [INITIAL_PROJECT] as unknown as T[];
      case 'templates':
        return DEFAULT_TEMPLATES as unknown as T[];
      case 'categories':
        return DEFAULT_CATEGORIES as unknown as T[];
      default:
        return [];
    }
  }

  private cleanupLegacyStarterInLocalStorage(): void {
    const STARTER_CLEANUP_FLAG = 'story_codex_starter_cleaned_v1';
    try {
      const storage = this.resolveLocalStorage();
      if (!storage || storage.getItem(STARTER_CLEANUP_FLAG) === '1') return;

      const starterIdsByStore: Record<string, Set<string>> = {
        entities: new Set([
          'ent_starter_clara',
          'ent_starter_mateus',
          'ent_starter_helena',
          'ent_starter_porto',
          'ent_starter_ilha',
          'ent_starter_instituto',
        ]),
        relations: new Set(['rel_clara_mateus', 'rel_clara_helena', 'rel_clara_instituto']),
        timeline: new Set(['time_1', 'time_2', 'time_3']),
        arcs: new Set(['arc_clara']),
        motivations: new Set(['mot_clara']),
        conflicts: new Set(['conf_1']),
        beats: new Set(['beat_1', 'beat_2']),
        scenes: new Set(['scene_1', 'scene_2']),
        spines: new Set(['spine_starter']),
        clues: new Set(['clue_1', 'clue_2']),
        notes: new Set(['note_1', 'note_2']),
      };

      let touched = false;
      for (const [storeName, ids] of Object.entries(starterIdsByStore)) {
        const raw = storage.getItem(LOCAL_STORAGE_PREFIX + storeName);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((item: any) => !item || !ids.has(item.id));
          if (filtered.length !== parsed.length) {
            storage.setItem(LOCAL_STORAGE_PREFIX + storeName, JSON.stringify(filtered));
            this.memoryCache.delete(storeName);
            touched = true;
          }
        }
      }

      const rawProjects = storage.getItem(LOCAL_STORAGE_PREFIX + 'projects');
      if (rawProjects) {
        const parsedProjects = JSON.parse(rawProjects);
        if (Array.isArray(parsedProjects)) {
          let projChanged = false;
          const nextProjects = parsedProjects.map((p: any) => {
            if (p?.id === 'proj_default' && p?.name === 'Crônicas de Costa Branca') {
              projChanged = true;
              return { ...p, name: INITIAL_PROJECT.name, description: '' };
            }
            return p;
          });
          if (projChanged) {
            storage.setItem(LOCAL_STORAGE_PREFIX + 'projects', JSON.stringify(nextProjects));
            this.memoryCache.delete('projects');
            touched = true;
          }
        }
      }

      if (touched) {
        storage.setItem(STARTER_CLEANUP_FLAG, '1');
      }
    } catch {
      // ignore storage errors
    }
  }

  private readSyncQueueFromLS(): SyncChangeRecord[] {
    try {
      const storage = this.resolveLocalStorage();
      if (!storage) return [];
      const raw = storage.getItem(SYNC_QUEUE_LS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writeSyncQueueToLS(queue: SyncChangeRecord[]): void {
    try {
      const storage = this.resolveLocalStorage();
      if (!storage) return;
      storage.setItem(SYNC_QUEUE_LS_KEY, JSON.stringify(queue));
      storage.setItem(
        STORAGE_META_KEY,
        JSON.stringify({
          lastWriteAt: this.lastWriteAt,
          pendingQueueCount: queue.length,
        })
      );
    } catch {
      // ignore quota warning for tiny queue metadata
    }
  }

  private async enqueueSyncChange(
    storeName: string,
    recordId: string,
    projectId: string,
    op: SyncOperationType
  ): Promise<void> {
    if (this.suppressSyncTracking || this.readOnlyMode || INTERNAL_SYNC_STORES.has(storeName)) {
      return;
    }
    const id = `${storeName}:${recordId}`;
    const entry: SyncChangeRecord = {
      id,
      storeName,
      recordId,
      projectId: projectId || 'proj_default',
      op,
      updatedAt: new Date().toISOString(),
      attempts: 0,
    };

    const current = this.readSyncQueueFromLS();
    const idx = current.findIndex((c) => c.id === id);
    if (idx >= 0) {
      current[idx] = entry;
    } else {
      current.push(entry);
    }
    this.writeSyncQueueToLS(current);

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('syncQueue')) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction('syncQueue', 'readwrite');
            tx.objectStore('syncQueue').put(entry);
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    } catch {
      // ignore
    }

    this.syncQueueListeners.forEach((cb) => {
      try {
        cb(current);
      } catch {
        // ignore
      }
    });
    this.emitStorageHealth();
  }

  public async getSyncQueue(projectId?: string): Promise<SyncChangeRecord[]> {
    let items: SyncChangeRecord[] = [];
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('syncQueue')) {
        items = await new Promise<SyncChangeRecord[]>((resolve) => {
          try {
            const tx = db.transaction('syncQueue', 'readonly');
            const req = tx.objectStore('syncQueue').getAll();
            req.onsuccess = () => resolve((req.result as SyncChangeRecord[]) || []);
            req.onerror = () => resolve([]);
          } catch {
            resolve([]);
          }
        });
      }
    } catch {
      // ignore
    }

    const lsItems = this.readSyncQueueFromLS();
    const merged = new Map<string, SyncChangeRecord>();
    for (const item of items) merged.set(item.id, item);
    for (const item of lsItems) {
      const prev = merged.get(item.id);
      if (!prev || item.updatedAt > prev.updatedAt) {
        merged.set(item.id, item);
      }
    }
    const all = Array.from(merged.values());
    if (!projectId) return all;
    return all.filter((c) => c.projectId === projectId || c.storeName === 'projects');
  }

  public async clearSyncQueueItems(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const remaining = this.readSyncQueueFromLS().filter((item) => !idSet.has(item.id));
    this.writeSyncQueueToLS(remaining);

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('syncQueue')) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction('syncQueue', 'readwrite');
            const store = tx.objectStore('syncQueue');
            ids.forEach((id) => store.delete(id));
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    } catch {
      // ignore
    }

    this.syncQueueListeners.forEach((cb) => {
      try {
        cb(remaining);
      } catch {
        // ignore
      }
    });
    this.emitStorageHealth();
  }

  public async getSyncMeta(projectId: string): Promise<ProjectSyncMetadata> {
    const id = `syncmeta_${projectId}`;
    const found = await this.getOneFromStore<ProjectSyncMetadata>('syncMeta', id);
    if (found) return found;
    return {
      id,
      projectId,
      revision: 0,
      recordHashes: {},
      deletedTombstones: {},
    };
  }

  public async getAllSyncMeta(): Promise<ProjectSyncMetadata[]> {
    return this.getAllFromStore<ProjectSyncMetadata>('syncMeta');
  }

  public async saveSyncMeta(meta: ProjectSyncMetadata): Promise<void> {
    await this.putItemInternal('syncMeta', meta, true);
  }

  public async deleteSyncMeta(projectId: string): Promise<void> {
    await this.deleteItemInternal('syncMeta', `syncmeta_${projectId}`, true);
  }

  public async clearAllSyncQueue(): Promise<void> {
    const all = await this.getSyncQueue();
    if (all.length > 0) {
      await this.clearSyncQueueItems(all.map((i) => i.id));
    } else {
      this.writeSyncQueueToLS([]);
      this.syncQueueListeners.forEach((cb) => {
        try {
          cb([]);
        } catch {
          // ignore
        }
      });
      this.emitStorageHealth();
    }
  }

  public getSyncOwnerUid(): string | null {
    try {
      const val = this.resolveLocalStorage()?.getItem(SYNC_OWNER_UID_LS_KEY);
      return val && val.trim() ? val.trim() : null;
    } catch {
      return null;
    }
  }

  public setSyncOwnerUid(uid: string | null): void {
    try {
      const storage = this.resolveLocalStorage();
      if (!storage) return;
      if (uid && uid.trim()) {
        storage.setItem(SYNC_OWNER_UID_LS_KEY, uid.trim());
      } else {
        storage.removeItem(SYNC_OWNER_UID_LS_KEY);
      }
    } catch {
      // ignore
    }
  }

  public async saveVersionSnapshot(snapshot: VersionSnapshotRecord): Promise<void> {
    await this.putItemInternal('versionSnapshots', snapshot, true);
  }

  public async getVersionSnapshots(projectId: string): Promise<VersionSnapshotRecord[]> {
    const all = await this.getAllFromStore<VersionSnapshotRecord>('versionSnapshots');
    return all
      .filter((s) => s.projectId === projectId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getAllVersionSnapshots(): Promise<VersionSnapshotRecord[]> {
    const all = await this.getAllFromStore<VersionSnapshotRecord>('versionSnapshots');
    return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public async getOrphanProjectSummaries(): Promise<
    Array<{
      projectId: string;
      entitiesCount: number;
      chaptersCount: number;
      mapsCount: number;
      totalCount: number;
    }>
  > {
    const [entities, chapters, works, atlasMaps, relations, timeline, notes] = await Promise.all([
      this.getAllFromStore<{ id?: string; projectId?: string }>('entities'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('chapters'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('works'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('atlasMaps'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('relations'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('timeline'),
      this.getAllFromStore<{ id?: string; projectId?: string }>('notes'),
    ]);

    const summaryMap = new Map<
      string,
      {
        projectId: string;
        entitiesCount: number;
        chaptersCount: number;
        mapsCount: number;
        totalCount: number;
      }
    >();

    const touch = (pid?: string) => {
      const key = pid && pid.trim() ? pid.trim() : 'proj_default';
      let row = summaryMap.get(key);
      if (!row) {
        row = { projectId: key, entitiesCount: 0, chaptersCount: 0, mapsCount: 0, totalCount: 0 };
        summaryMap.set(key, row);
      }
      return row;
    };

    for (const item of entities) {
      const r = touch(item.projectId);
      r.entitiesCount += 1;
      r.totalCount += 1;
    }
    for (const item of chapters) {
      const r = touch(item.projectId);
      r.chaptersCount += 1;
      r.totalCount += 1;
    }
    for (const item of works) {
      touch(item.projectId).totalCount += 1;
    }
    for (const item of atlasMaps) {
      const r = touch(item.projectId);
      r.mapsCount += 1;
      r.totalCount += 1;
    }
    for (const item of relations) {
      touch(item.projectId).totalCount += 1;
    }
    for (const item of timeline) {
      touch(item.projectId).totalCount += 1;
    }
    for (const item of notes) {
      touch(item.projectId).totalCount += 1;
    }

    return Array.from(summaryMap.values()).sort((a, b) => b.totalCount - a.totalCount);
  }

  public async deleteVersionSnapshot(id: string): Promise<void> {
    await this.deleteItemInternal('versionSnapshots', id, true);
  }

  public async getSyncConflicts(projectId?: string): Promise<SyncConflictRecord[]> {
    const all = await this.getAllFromStore<SyncConflictRecord>('syncConflicts');
    return projectId ? all.filter((c) => c.projectId === projectId) : all;
  }

  public async saveSyncConflict(conflict: SyncConflictRecord): Promise<void> {
    await this.putItemInternal('syncConflicts', conflict, true);
  }

  public async deleteSyncConflict(id: string): Promise<void> {
    await this.deleteItemInternal('syncConflicts', id, true);
  }

  private openDB(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve) => {
      let resolved = false;
      const safeResolve = (val: IDBDatabase | null, resetPromiseOnNull = false) => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timer);
          if (val === null && resetPromiseOnNull) {
            this.dbPromise = null;
          }
          resolve(val);
        }
      };

      const timer = setTimeout(() => {
        console.warn('IndexedDB open timeout (6000ms), falling back temporarily and allowing recovery.');
        this.isIndexedDBAvailable = false;
        this.healthStatus = 'degraded_fallback';
        this.lastError = 'Tempo limite excedido ao abrir o banco local (IndexedDB).';
        this.emitStorageHealth();
        safeResolve(null, true);
      }, 6000);

      let isAvailable = false;
      try {
        isAvailable = typeof window !== 'undefined' && 'indexedDB' in window && !!window.indexedDB;
      } catch {
        isAvailable = false;
      }

      if (!isAvailable) {
        this.isIndexedDBAvailable = false;
        this.healthStatus = 'degraded_fallback';
        this.emitStorageHealth();
        safeResolve(null, false);
        return;
      }

      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;
          const upgradeTx = (event.target as IDBOpenDBRequest).transaction;

          const stores = [
            'projects',
            'entities',
            'relations',
            'timeline',
            'arcs',
            'motivations',
            'conflicts',
            'scenes',
            'beats',
            'spines',
            'clues',
            'notes',
            'templates',
            'tags',
            'categories',
            'folders',
            'works',
            'workParts',
            'chapters',
            'atlasMaps',
            'atlasLayers',
            'atlasRegions',
            'atlasMarkers',
            'atlasPaths',
            'atlasMapRelations',
            'atlasAssets',
            'syncQueue',
            'syncMeta',
            'versionSnapshots',
            'syncConflicts',
          ];

          stores.forEach((storeName) => {
            let store: IDBObjectStore | null = null;
            if (!db.objectStoreNames.contains(storeName)) {
              store = db.createObjectStore(storeName, { keyPath: 'id' });
            } else if (upgradeTx) {
              store = upgradeTx.objectStore(storeName);
            }

            if (store) {
              if (storeName === 'works') {
                if (!store.indexNames.contains('projectId')) {
                  store.createIndex('projectId', 'projectId', { unique: false });
                }
              } else if (storeName === 'workParts') {
                if (!store.indexNames.contains('projectId')) {
                  store.createIndex('projectId', 'projectId', { unique: false });
                }
                if (!store.indexNames.contains('workId')) {
                  store.createIndex('workId', 'workId', { unique: false });
                }
              } else if (storeName === 'chapters') {
                if (!store.indexNames.contains('projectId')) {
                  store.createIndex('projectId', 'projectId', { unique: false });
                }
                if (!store.indexNames.contains('workId')) {
                  store.createIndex('workId', 'workId', { unique: false });
                }
                if (!store.indexNames.contains('partId')) {
                  store.createIndex('partId', 'partId', { unique: false });
                }
              } else if (
                storeName === 'atlasMaps' ||
                storeName === 'atlasMapRelations' ||
                storeName === 'syncQueue' ||
                storeName === 'versionSnapshots' ||
                storeName === 'syncConflicts'
              ) {
                if (!store.indexNames.contains('projectId')) {
                  store.createIndex('projectId', 'projectId', { unique: false });
                }
              } else if (
                storeName === 'atlasLayers' ||
                storeName === 'atlasRegions' ||
                storeName === 'atlasMarkers' ||
                storeName === 'atlasPaths' ||
                storeName === 'atlasAssets'
              ) {
                if (!store.indexNames.contains('projectId')) {
                  store.createIndex('projectId', 'projectId', { unique: false });
                }
                if (!store.indexNames.contains('mapId')) {
                  store.createIndex('mapId', 'mapId', { unique: false });
                }
              }
            }
          });
        };

        request.onsuccess = async () => {
          const db = request.result;
          this.isIndexedDBAvailable = true;
          this.healthStatus = 'indexeddb_ok';
          this.lastError = null;

          db.onversionchange = () => {
            try {
              db.close();
            } catch {}
            this.dbPromise = null;
          };
          db.onclose = () => {
            this.dbPromise = null;
          };

          // Verify if initial seeding is needed & clean up untouched legacy starter records once
          try {
            const tx = db.transaction(['projects', 'entities'], 'readonly');
            const projectStore = tx.objectStore('projects');
            const countReq = projectStore.count();

            countReq.onsuccess = async () => {
              if (countReq.result === 0) {
                try {
                  await this.seedInitialData(db);
                } catch (_) {}
              } else {
                try {
                  await this.cleanupLegacyStarterInDB(db);
                } catch (_) {}
              }
              try {
                await this.migrateAndPruneLegacyLocalStorage(db);
              } catch (_) {}
              this.emitStorageHealth();
              safeResolve(db, false);
            };

            countReq.onerror = () => {
              this.emitStorageHealth();
              safeResolve(db, false);
            };
          } catch {
            this.emitStorageHealth();
            safeResolve(db, false);
          }
        };

        request.onerror = () => {
          console.warn('Failed to open IndexedDB, switching to fallback:', request.error);
          this.isIndexedDBAvailable = false;
          this.healthStatus = 'degraded_fallback';
          this.lastError = request.error?.message || 'Falha ao abrir IndexedDB.';
          this.cleanupLegacyStarterInLocalStorage();
          this.emitStorageHealth();
          safeResolve(null, true);
        };

        request.onblocked = () => {
          console.warn('IndexedDB blocked by another tab/connection.');
          this.healthStatus = 'blocked';
          this.lastError = 'O banco local está bloqueado por outra aba do navegador.';
          this.emitStorageHealth();
          safeResolve(null, true);
        };
      } catch (err: any) {
        console.warn('IndexedDB open threw exception, fallback to LocalStorage:', err);
        this.isIndexedDBAvailable = false;
        this.healthStatus = 'degraded_fallback';
        this.lastError = err?.message || 'IndexedDB indisponível.';
        this.cleanupLegacyStarterInLocalStorage();
        this.emitStorageHealth();
        safeResolve(null, true);
      }
    });

    return this.dbPromise;
  }

  private async migrateAndPruneLegacyLocalStorage(db: IDBDatabase): Promise<void> {
    if (this.legacyMigrationDone) return;
    this.legacyMigrationDone = true;

    const storage = this.resolveLocalStorage();
    if (!storage) return;
    if (storage.getItem(LEGACY_PRUNED_MARKER) === '1') return;

    for (const storeName of HEAVY_STORES) {
      const lsKey = LOCAL_STORAGE_PREFIX + storeName;
      const raw = storage.getItem(lsKey);
      if (!raw) continue;
      if (!db.objectStoreNames.contains(storeName)) continue;

      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          await new Promise<void>((resolve) => {
            try {
              const tx = db.transaction(storeName, 'readwrite');
              const store = tx.objectStore(storeName);
              const existingReq = store.getAllKeys();
              existingReq.onsuccess = () => {
                const existingKeys = new Set(existingReq.result || []);
                for (const item of parsed) {
                  if (item && item.id && !existingKeys.has(item.id)) {
                    store.put(item);
                  }
                }
              };
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            } catch {
              resolve();
            }
          });
        }
        // Once safely migrated to IndexedDB, remove heavy collection duplicate from LocalStorage
        storage.removeItem(lsKey);
      } catch {
        // ignore individual malformed LS store
      }
    }

    try {
      storage.setItem(LEGACY_PRUNED_MARKER, '1');
    } catch {
      // ignore
    }
  }

  private async cleanupLegacyStarterInDB(db: IDBDatabase): Promise<void> {
    const STARTER_CLEANUP_FLAG = 'story_codex_starter_cleaned_v1';
    try {
      const storage = this.resolveLocalStorage();
      if (storage?.getItem(STARTER_CLEANUP_FLAG) === '1') return;

      this.cleanupLegacyStarterInLocalStorage();

      const starterIdsByStore: Record<string, string[]> = {
        entities: [
          'ent_starter_clara',
          'ent_starter_mateus',
          'ent_starter_helena',
          'ent_starter_porto',
          'ent_starter_ilha',
          'ent_starter_instituto',
        ],
        relations: ['rel_clara_mateus', 'rel_clara_helena', 'rel_clara_instituto'],
        timeline: ['time_1', 'time_2', 'time_3'],
        arcs: ['arc_clara'],
        motivations: ['mot_clara'],
        conflicts: ['conf_1'],
        beats: ['beat_1', 'beat_2'],
        scenes: ['scene_1', 'scene_2'],
        spines: ['spine_starter'],
        clues: ['clue_1', 'clue_2'],
        notes: ['note_1', 'note_2'],
      };

      const availableStores = ['projects', ...Object.keys(starterIdsByStore)].filter((s) =>
        db.objectStoreNames.contains(s)
      );
      if (availableStores.length === 0) return;

      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(availableStores, 'readwrite');
          for (const [storeName, ids] of Object.entries(starterIdsByStore)) {
            if (!db.objectStoreNames.contains(storeName)) continue;
            const store = tx.objectStore(storeName);
            ids.forEach((id) => store.delete(id));
          }
          if (db.objectStoreNames.contains('projects')) {
            const pStore = tx.objectStore('projects');
            const pReq = pStore.get('proj_default');
            pReq.onsuccess = () => {
              const proj = pReq.result as Project | undefined;
              if (proj && proj.name === 'Crônicas de Costa Branca') {
                pStore.put({ ...proj, name: INITIAL_PROJECT.name, description: '' });
              }
            };
          }
          tx.oncomplete = () => {
            try {
              storage?.setItem(STARTER_CLEANUP_FLAG, '1');
            } catch {}
            resolve();
          };
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } catch {
      // ignore cleanup errors
    }
  }

  private async seedInitialData(db: IDBDatabase): Promise<void> {
    try {
      const stores = ['projects', 'templates', 'categories'];
      const tx = db.transaction(stores, 'readwrite');

      tx.objectStore('projects').put(INITIAL_PROJECT);
      DEFAULT_TEMPLATES.forEach((t) => tx.objectStore('templates').put(t));
      DEFAULT_CATEGORIES.forEach((cat) => tx.objectStore('categories').put(cat));

      // Keep only small projects metadata in LocalStorage for quick recovery
      this.saveToLocalStorage('projects', [INITIAL_PROJECT]);

      try {
        this.resolveLocalStorage()?.setItem('story_codex_starter_cleaned_v1', '1');
        this.resolveLocalStorage()?.setItem(LEGACY_PRUNED_MARKER, '1');
      } catch {}

      return new Promise((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      console.warn('Seed initial data caught error:', e);
    }
  }

  // Generic helpers with IndexedDB-first persistence & controlled fallback
  private async getAllFromStore<T extends { id?: string }>(storeName: string): Promise<T[]> {
    let idbResults: T[] | null = null;
    let dbHandle: IDBDatabase | null = null;

    try {
      dbHandle = await this.openDB();
      if (dbHandle && dbHandle.objectStoreNames.contains(storeName)) {
        idbResults = await new Promise<T[] | null>((resolve) => {
          try {
            const tx = dbHandle!.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const req = store.getAll();
            req.onsuccess = () => resolve((req.result as T[]) || []);
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        });
      }
    } catch (e) {
      console.warn(`IndexedDB read failed for ${storeName}:`, e);
    }

    if (idbResults !== null) {
      if (idbResults.length > 0) {
        this.memoryCache.set(storeName, idbResults);
        // Only mirror lightweight 'projects' metadata list to LocalStorage
        if (storeName === 'projects') {
          this.saveToLocalStorage(storeName, idbResults);
        }
        return idbResults;
      }

      // IDB store is empty: check legacy LocalStorage only if not already migrated, or defaults
      const local = this.getFromLocalStorage<T>(storeName);
      if (local && local.length > 0) {
        this.memoryCache.set(storeName, local);
        if (dbHandle && dbHandle.objectStoreNames.contains(storeName) && !this.readOnlyMode) {
          try {
            const tx = dbHandle.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            local.forEach((item) => store.put(item));
          } catch {}
        }
        return local;
      }

      const defaults = this.getStoreDefaults<T>(storeName);
      if (defaults && defaults.length > 0) {
        this.memoryCache.set(storeName, defaults);
        if (storeName === 'projects') {
          this.saveToLocalStorage(storeName, defaults);
        }
        if (dbHandle && dbHandle.objectStoreNames.contains(storeName) && !this.readOnlyMode) {
          try {
            const tx = dbHandle.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            defaults.forEach((item) => store.put(item));
          } catch {}
        }
        return defaults;
      }

      this.memoryCache.set(storeName, []);
      return [];
    }

    // Fallback path ONLY when IndexedDB is unavailable/failed
    const inMem = this.memoryCache.get(storeName) as T[] | undefined;
    if (inMem && inMem.length > 0) {
      return inMem;
    }

    const local = this.getFromLocalStorage<T>(storeName);
    if (local && local.length > 0) {
      this.memoryCache.set(storeName, local);
      return local;
    }

    const defaults = this.getStoreDefaults<T>(storeName);
    if (defaults && defaults.length > 0) {
      this.memoryCache.set(storeName, defaults);
      this.saveToLocalStorage(storeName, defaults);
      return defaults;
    }

    return [];
  }

  private async putItemInternal<T extends { id: string; projectId?: string }>(
    storeName: string,
    item: T,
    skipSyncTracking = false
  ): Promise<void> {
    if (!INTERNAL_SYNC_STORES.has(storeName)) {
      this.assertWritable('salvar registro');
    }

    // Update in-memory cache immediately
    const memItems = [...((this.memoryCache.get(storeName) || []) as T[])];
    const mIdx = memItems.findIndex((i: any) => i.id === item.id);
    if (mIdx >= 0) {
      memItems[mIdx] = item;
    } else {
      memItems.push(item);
    }
    this.memoryCache.set(storeName, memItems);

    let idbSucceeded = false;
    let idbAttempted = false;
    let idbError: unknown = null;

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains(storeName)) {
        idbAttempted = true;
        await new Promise<void>((resolve, reject) => {
          try {
            const tx = db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            const req = store.put(item);
            tx.oncomplete = () => {
              idbSucceeded = true;
              resolve();
            };
            req.onerror = () => reject(req.error || new Error(`Falha ao gravar em ${storeName}`));
            tx.onerror = () => reject(tx.error || new Error(`Falha de transação em ${storeName}`));
            tx.onabort = () => reject(tx.error || new Error(`Transação abortada em ${storeName}`));
          } catch (txErr) {
            reject(txErr);
          }
        });
      }
    } catch (dbErr) {
      idbError = dbErr;
    }

    // Only write to LocalStorage if:
    // 1) store is 'projects' (small recovery metadata), OR
    // 2) IndexedDB is unavailable / failed (emergency fallback), OR
    // 3) store is non-heavy
    const shouldMirrorLS =
      !idbSucceeded || storeName === 'projects' || !HEAVY_STORES.has(storeName);

    let lsSucceeded = false;
    let lsError: unknown = null;
    if (shouldMirrorLS && !INTERNAL_SYNC_STORES.has(storeName)) {
      try {
        const storage = this.resolveLocalStorage();
        if (storage) {
          const existing = this.getFromLocalStorage<T>(storeName);
          const idx = existing.findIndex((i: any) => i.id === item.id);
          if (idx >= 0) {
            existing[idx] = item;
          } else {
            existing.push(item);
          }
          storage.setItem(LOCAL_STORAGE_PREFIX + storeName, JSON.stringify(existing));
          lsSucceeded = true;
        }
      } catch (e) {
        lsError = e;
        console.warn(`LocalStorage write warning on ${storeName}:`, e);
      }
    }

    if (idbAttempted && !idbSucceeded && !lsSucceeded) {
      const msg =
        (idbError as any)?.message ||
        (lsError as any)?.message ||
        `Falha ao persistir item em ${storeName}.`;
      this.healthStatus = 'write_error';
      this.lastError = msg;
      this.emitStorageHealth();
      throw idbError instanceof Error
        ? idbError
        : lsError instanceof Error
        ? lsError
        : new Error(msg);
    }

    if (!idbAttempted && !lsSucceeded && !INTERNAL_SYNC_STORES.has(storeName)) {
      const msg =
        (lsError as any)?.message ||
        `Nenhum armazenamento persistente disponível para ${storeName}.`;
      this.healthStatus = 'write_error';
      this.lastError = msg;
      this.emitStorageHealth();
      throw lsError instanceof Error ? lsError : new Error(msg);
    }

    this.lastWriteAt = new Date().toISOString();
    if (idbSucceeded) {
      this.healthStatus = 'indexeddb_ok';
      this.lastError = null;
    }

    if (!skipSyncTracking) {
      const pid = item.projectId || (storeName === 'projects' ? item.id : 'proj_default');
      await this.enqueueSyncChange(storeName, item.id, pid, 'upsert');
    } else {
      this.emitStorageHealth();
    }
  }

  private async putItem<T extends { id: string; projectId?: string }>(
    storeName: string,
    item: T
  ): Promise<void> {
    return this.putItemInternal(storeName, item, false);
  }

  public async putItemsBatch<T extends { id: string; projectId?: string }>(
    storeName: string,
    items: T[],
    options: { skipSyncTracking?: boolean } = {}
  ): Promise<void> {
    if (!items.length) return;
    if (!INTERNAL_SYNC_STORES.has(storeName)) {
      this.assertWritable('salvar lote de registros');
    }

    const memItems = [...((this.memoryCache.get(storeName) || []) as T[])];
    const indexById = new Map<string, number>();
    memItems.forEach((m, idx) => indexById.set(m.id, idx));
    for (const item of items) {
      const existingIdx = indexById.get(item.id);
      if (existingIdx !== undefined) {
        memItems[existingIdx] = item;
      } else {
        indexById.set(item.id, memItems.length);
        memItems.push(item);
      }
    }
    this.memoryCache.set(storeName, memItems);

    let idbSucceeded = false;
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains(storeName)) {
        await new Promise<void>((resolve, reject) => {
          try {
            const tx = db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            for (const item of items) {
              store.put(item);
            }
            tx.oncomplete = () => {
              idbSucceeded = true;
              resolve();
            };
            tx.onerror = () => reject(tx.error || new Error(`Erro de lote em ${storeName}`));
            tx.onabort = () => reject(tx.error || new Error(`Lote abortado em ${storeName}`));
          } catch (err) {
            reject(err);
          }
        });
      }
    } catch (err: any) {
      if (!this.isIndexedDBAvailable) {
        // fallback handled below
      } else {
        this.healthStatus = 'write_error';
        this.lastError = err?.message || `Falha no salvamento em lote em ${storeName}.`;
        this.emitStorageHealth();
        throw err;
      }
    }

    if (!idbSucceeded || storeName === 'projects') {
      const storage = this.resolveLocalStorage();
      if (storage) {
        const existing = this.getFromLocalStorage<T>(storeName);
        const lsMap = new Map(existing.map((i) => [i.id, i]));
        items.forEach((i) => lsMap.set(i.id, i));
        storage.setItem(LOCAL_STORAGE_PREFIX + storeName, JSON.stringify(Array.from(lsMap.values())));
      }
    }

    this.lastWriteAt = new Date().toISOString();
    if (!options.skipSyncTracking && !this.suppressSyncTracking && !INTERNAL_SYNC_STORES.has(storeName)) {
      for (const item of items) {
        const pid = item.projectId || (storeName === 'projects' ? item.id : 'proj_default');
        await this.enqueueSyncChange(storeName, item.id, pid, 'upsert');
      }
    } else {
      this.emitStorageHealth();
    }
  }

  private async deleteItemInternal(
    storeName: string,
    id: string,
    skipSyncTracking = false
  ): Promise<void> {
    if (!INTERNAL_SYNC_STORES.has(storeName)) {
      this.assertWritable('excluir registro');
    }

    const memItems = (this.memoryCache.get(storeName) || []) as any[];
    const deletedRecord = memItems.find((i) => i.id === id);
    this.memoryCache.set(storeName, memItems.filter((i) => i.id !== id));

    const inferredPid =
      deletedRecord?.projectId || (storeName === 'projects' ? id : 'proj_default');

    if (!this.isIndexedDBAvailable || storeName === 'projects' || !HEAVY_STORES.has(storeName)) {
      try {
        const existing = this.getFromLocalStorage<any>(storeName);
        const next = existing.filter((i) => i.id !== id);
        this.saveToLocalStorage(storeName, next);
      } catch (e) {
        console.warn(`LocalStorage delete error on ${storeName}:`, e);
      }
    }

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains(storeName)) {
        await new Promise<void>((resolve, reject) => {
          try {
            const tx = db.transaction(storeName, 'readwrite');
            const store = tx.objectStore(storeName);
            const req = store.delete(id);
            tx.oncomplete = () => resolve();
            req.onerror = () => reject(req.error || new Error(`Falha ao excluir em ${storeName}`));
            tx.onerror = () => reject(tx.error || new Error(`Falha de transação ao excluir em ${storeName}`));
          } catch (txErr) {
            reject(txErr);
          }
        });
      }
    } catch (dbErr: any) {
      this.healthStatus = 'write_error';
      this.lastError = dbErr?.message || `Erro ao excluir em ${storeName}`;
      this.emitStorageHealth();
      console.warn(`IndexedDB delete error on ${storeName}:`, dbErr);
    }

    this.lastWriteAt = new Date().toISOString();
    if (!skipSyncTracking) {
      await this.enqueueSyncChange(storeName, id, inferredPid, 'delete');
    } else {
      this.emitStorageHealth();
    }
  }

  private async deleteItem(storeName: string, id: string): Promise<void> {
    return this.deleteItemInternal(storeName, id, false);
  }

  private async getByIndexFromStore<T extends Record<string, any>>(
    storeName: string,
    indexName: string,
    keyValue: string
  ): Promise<T[]> {
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains(storeName)) {
        const results = await new Promise<T[] | null>((resolve) => {
          try {
            const tx = db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            if (store.indexNames.contains(indexName)) {
              const index = store.index(indexName);
              const req = index.getAll(keyValue);
              req.onsuccess = () => resolve((req.result as T[]) || []);
              req.onerror = () => resolve(null);
            } else {
              const req = store.getAll();
              req.onsuccess = () =>
                resolve(((req.result as T[]) || []).filter((item) => item[indexName] === keyValue));
              req.onerror = () => resolve(null);
            }
          } catch {
            resolve(null);
          }
        });
        if (results !== null) {
          return results;
        }
      }
    } catch (e) {
      console.warn(`IndexedDB index read failed for ${storeName}.${indexName}:`, e);
    }

    const inMem = this.memoryCache.get(storeName) as T[] | undefined;
    if (inMem && inMem.length > 0) {
      return inMem.filter((item) => item[indexName] === keyValue);
    }

    const local = this.getFromLocalStorage<T>(storeName);
    if (local && local.length > 0) {
      this.memoryCache.set(storeName, local);
      return local.filter((item) => item[indexName] === keyValue);
    }

    return [];
  }

  private async getOneFromStore<T extends { id: string }>(
    storeName: string,
    id: string
  ): Promise<T | undefined> {
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains(storeName)) {
        const found = await new Promise<T | undefined>((resolve) => {
          try {
            const tx = db.transaction(storeName, 'readonly');
            const store = tx.objectStore(storeName);
            const req = store.get(id);
            req.onsuccess = () => resolve((req.result as T) || undefined);
            req.onerror = () => resolve(undefined);
          } catch {
            resolve(undefined);
          }
        });
        if (found) return found;
      }
    } catch (e) {
      console.warn(`IndexedDB get failed for ${storeName}/${id}:`, e);
    }

    const inMem = (this.memoryCache.get(storeName) as T[] | undefined) || [];
    const memHit = inMem.find((item) => item.id === id);
    if (memHit) return memHit;

    const local = this.getFromLocalStorage<T>(storeName);
    if (local.length > 0) {
      this.memoryCache.set(storeName, local);
      return local.find((item) => item.id === id);
    }
    return undefined;
  }

  private async putItemStrict<T extends { id: string; projectId?: string }>(
    storeName: string,
    item: T
  ): Promise<void> {
    return this.putItemInternal(storeName, item, false);
  }

  private filterByProject<T extends { projectId?: string }>(items: T[], projectId?: string): T[] {
    if (!projectId) return items;
    return items.filter((item) => {
      // Direct project match
      if (item.projectId === projectId) return true;
      // Backward compatibility alias ONLY for the default initial project
      if (
        (projectId === 'proj_default' || projectId === 'proj_fragmentos') &&
        (!item.projectId || item.projectId === 'proj_default' || item.projectId === 'proj_fragmentos')
      ) {
        return true;
      }
      return false;
    });
  }

  // PROJECTS
  async getStoredProjects(): Promise<Project[]> {
    return this.getAllFromStore<Project>('projects');
  }

  async getProjects(): Promise<Project[]> {
    const projects = await this.getAllFromStore<Project>('projects');
    if (projects.length === 0) {
      return [INITIAL_PROJECT];
    }
    return projects;
  }

  async saveProject(project: Project): Promise<void> {
    return this.putItem('projects', project);
  }

  async duplicateProject(projectId: string, newName?: string): Promise<Project> {
    this.assertWritable('duplicar universo');
    const bundle = await this.exportFullProjectBundle(projectId);
    const newPid = 'proj_' + Math.random().toString(36).substring(2, 9);
    const newProject: Project = {
      ...bundle.project,
      id: newPid,
      name: newName || `${bundle.project.name} (Cópia)`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const idMap = new Map<string, string>();
    (bundle.entities || []).forEach((e) => {
      idMap.set(e.id, 'ent_' + Math.random().toString(36).substring(2, 9));
    });

    const folderMap = new Map<string, string>();
    const duplicatedFolders = (bundle.folders || []).map((f) => {
      const newFid = 'fld_' + Math.random().toString(36).substring(2, 9);
      folderMap.set(f.id, newFid);
      return { ...f, id: newFid, projectId: newPid };
    });

    const duplicatedEntities = (bundle.entities || []).map((e) => ({
      ...e,
      id: idMap.get(e.id) || ('ent_' + Math.random().toString(36).substring(2, 9)),
      projectId: newPid,
      folderId: e.folderId ? folderMap.get(e.folderId) : undefined
    }));

    const duplicatedRelations = (bundle.relations || []).map((r) => ({
      ...r,
      id: 'rel_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      sourceEntityId: idMap.get(r.sourceEntityId) || r.sourceEntityId,
      targetEntityId: idMap.get(r.targetEntityId) || r.targetEntityId
    }));

    const duplicatedTimeline = (bundle.timeline || []).map((t) => ({
      ...t,
      id: 'tl_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      locationEntityId: t.locationEntityId ? idMap.get(t.locationEntityId) : undefined,
      entityIds: (t.entityIds || []).map((id) => idMap.get(id) || id)
    }));

    const duplicatedCategories = (bundle.categories || []).map((c) => ({
      ...c,
      projectId: newPid
    }));

    const duplicatedTags = (bundle.tags || []).map((t) => ({
      ...t,
      id: 'tag_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid
    }));

    // Story tools
    const st: any = bundle.storyTools || {};
    const duplicatedArcs = (st.arcs || []).map((a: any) => ({
      ...a,
      id: 'arc_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      characterEntityId: idMap.get(a.characterEntityId) || a.characterEntityId
    }));
    const duplicatedMots = (st.motivations || []).map((m: any) => ({
      ...m,
      id: 'mot_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      characterEntityId: idMap.get(m.characterEntityId) || m.characterEntityId
    }));
    const duplicatedConfs = (st.conflicts || []).map((c: any) => ({
      ...c,
      id: 'conf_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      sideAIds: (c.sideAIds || []).map((id: string) => idMap.get(id) || id),
      sideBIds: (c.sideBIds || []).map((id: string) => idMap.get(id) || id)
    }));
    const duplicatedScenes = (st.scenes || []).map((s: any) => ({
      ...s,
      id: 'sc_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      povCharacterId: s.povCharacterId ? idMap.get(s.povCharacterId) : undefined,
      povEntityId: s.povEntityId ? idMap.get(s.povEntityId) : undefined,
      locationEntityId: s.locationEntityId ? idMap.get(s.locationEntityId) : undefined,
      characterIds: (s.characterIds || []).map((id: string) => idMap.get(id) || id)
    }));
    const duplicatedBeats = (st.beats || []).map((b: any) => ({
      ...b,
      id: 'beat_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      characterIds: (b.characterIds || []).map((id: string) => idMap.get(id) || id),
      locationEntityId: b.locationEntityId ? idMap.get(b.locationEntityId) : undefined
    }));
    const duplicatedClues = (st.clues || []).map((cl: any) => ({
      ...cl,
      id: 'clue_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      whoKnowsIds: (cl.whoKnowsIds || []).map((id: string) => idMap.get(id) || id),
      relatedEntityIds: (cl.relatedEntityIds || []).map((id: string) => idMap.get(id) || id)
    }));
    const duplicatedSpine = st.spine ? { ...st.spine, id: 'spine_' + newPid, projectId: newPid } : undefined;

    const workIdMap = new Map<string, string>();
    const partIdMap = new Map<string, string>();

    const duplicatedWorks: LiteraryWork[] = (st.works || []).map((w: LiteraryWork) => {
      const newWid = 'work_' + Math.random().toString(36).substring(2, 9);
      workIdMap.set(w.id, newWid);
      return {
        ...w,
        id: newWid,
        projectId: newPid,
        linkedCharacterIds: (w.linkedCharacterIds || []).map((id) => idMap.get(id) || id),
        narrativePlanning: w.narrativePlanning
          ? {
              ...w.narrativePlanning,
              linkedArcIds: w.narrativePlanning.linkedArcIds || [],
              linkedConflictIds: w.narrativePlanning.linkedConflictIds || [],
            }
          : undefined,
      };
    });

    const duplicatedParts: WorkPart[] = (st.workParts || []).map((p: WorkPart) => {
      const newPartId = 'part_' + Math.random().toString(36).substring(2, 9);
      partIdMap.set(p.id, newPartId);
      return {
        ...p,
        id: newPartId,
        projectId: newPid,
        workId: workIdMap.get(p.workId) || p.workId,
      };
    });

    const sceneIdMap = new Map<string, string>();
    const duplicatedScenesWithMap = duplicatedScenes.map((s: any, idx: number) => {
      const orig = (st.scenes || [])[idx];
      if (orig?.id) sceneIdMap.set(orig.id, s.id);
      return s;
    });

    const tlIdMap = new Map<string, string>();
    const duplicatedTimelineWithMap = duplicatedTimeline.map((t: any, idx: number) => {
      const orig = (bundle.timeline || [])[idx];
      if (orig?.id) tlIdMap.set(orig.id, t.id);
      return t;
    });

    const duplicatedChapters: Chapter[] = (st.chapters || []).map((ch: Chapter) => ({
      ...ch,
      id: 'chap_' + Math.random().toString(36).substring(2, 9),
      projectId: newPid,
      workId: workIdMap.get(ch.workId) || ch.workId,
      partId: ch.partId ? partIdMap.get(ch.partId) : undefined,
      characterIds: (ch.characterIds || []).map((id) => idMap.get(id) || id),
      references: {
        sceneIds: (ch.references?.sceneIds || []).map((id) => sceneIdMap.get(id) || id),
        timelineEventIds: (ch.references?.timelineEventIds || []).map((id) => tlIdMap.get(id) || id),
        entityIds: (ch.references?.entityIds || []).map((id) => idMap.get(id) || id),
      },
    }));

    // Atlas Cartography duplication (maps, assets, layers, regions, paths, markers, mapRelations)
    const atlasData = (bundle as any).atlas as AtlasProjectBundleData | undefined;
    const atlasMapIdMap = new Map<string, string>();
    const atlasLayerIdMap = new Map<string, string>();
    const atlasRegionIdMap = new Map<string, string>();
    const atlasAssetIdMap = new Map<string, string>();

    if (atlasData) {
      for (const m of atlasData.maps || []) {
        atlasMapIdMap.set(m.id, 'amap_' + Math.random().toString(36).substring(2, 9));
        if (m.assetId) {
          atlasAssetIdMap.set(m.assetId, 'aasset_' + Math.random().toString(36).substring(2, 9));
        }
      }
      for (const l of atlasData.layers || []) {
        atlasLayerIdMap.set(l.id, 'alay_' + Math.random().toString(36).substring(2, 9));
      }
      for (const r of atlasData.regions || []) {
        atlasRegionIdMap.set(r.id, 'areg_' + Math.random().toString(36).substring(2, 9));
      }

      for (const asset of atlasData.assets || []) {
        const newAssetId = atlasAssetIdMap.get(asset.id) || ('aasset_' + Math.random().toString(36).substring(2, 9));
        const newMapId = atlasMapIdMap.get(asset.mapId) || asset.mapId;
        const origBlobRecord = await this.getAtlasAsset(asset.id);
        await this.saveAtlasAsset({
          ...asset,
          id: newAssetId,
          projectId: newPid,
          mapId: newMapId,
          blob: origBlobRecord?.blob || (asset.dataUrl ? atlasDataUrlToBlob(asset.dataUrl, asset.mimeType) : undefined),
          dataUrl: asset.dataUrl || origBlobRecord?.dataUrl,
          updatedAt: new Date().toISOString(),
        });
      }

      for (const m of atlasData.maps || []) {
        await this.saveAtlasMap({
          ...m,
          id: atlasMapIdMap.get(m.id) || m.id,
          projectId: newPid,
          parentMapId: m.parentMapId ? atlasMapIdMap.get(m.parentMapId) : undefined,
          assetId: m.assetId ? atlasAssetIdMap.get(m.assetId) : undefined,
        });
      }

      for (const l of atlasData.layers || []) {
        await this.saveAtlasLayer({
          ...l,
          id: atlasLayerIdMap.get(l.id) || l.id,
          projectId: newPid,
          mapId: atlasMapIdMap.get(l.mapId) || l.mapId,
        });
      }

      for (const r of atlasData.regions || []) {
        await this.saveAtlasRegion({
          ...r,
          id: atlasRegionIdMap.get(r.id) || r.id,
          projectId: newPid,
          mapId: atlasMapIdMap.get(r.mapId) || r.mapId,
          layerId: atlasLayerIdMap.get(r.layerId) || r.layerId,
          entityId: r.entityId ? idMap.get(r.entityId) || r.entityId : undefined,
          parentRegionId: r.parentRegionId ? atlasRegionIdMap.get(r.parentRegionId) : undefined,
          linkedMapId: r.linkedMapId ? atlasMapIdMap.get(r.linkedMapId) : undefined,
        });
      }

      for (const p of atlasData.paths || []) {
        await this.saveAtlasPath({
          ...p,
          id: 'apath_' + Math.random().toString(36).substring(2, 9),
          projectId: newPid,
          mapId: atlasMapIdMap.get(p.mapId) || p.mapId,
          layerId: atlasLayerIdMap.get(p.layerId) || p.layerId,
          entityId: p.entityId ? idMap.get(p.entityId) || p.entityId : undefined,
        });
      }

      for (const mk of atlasData.markers || []) {
        await this.saveAtlasMarker({
          ...mk,
          id: 'amrk_' + Math.random().toString(36).substring(2, 9),
          projectId: newPid,
          mapId: atlasMapIdMap.get(mk.mapId) || mk.mapId,
          layerId: atlasLayerIdMap.get(mk.layerId) || mk.layerId,
          entityId: mk.entityId ? idMap.get(mk.entityId) || mk.entityId : undefined,
          linkedMapId: mk.linkedMapId ? atlasMapIdMap.get(mk.linkedMapId) : undefined,
        });
      }

      for (const mr of atlasData.mapRelations || []) {
        await this.saveAtlasMapRelation({
          ...mr,
          id: 'amrel_' + Math.random().toString(36).substring(2, 9),
          projectId: newPid,
          sourceMapId: atlasMapIdMap.get(mr.sourceMapId) || mr.sourceMapId,
          targetMapId: atlasMapIdMap.get(mr.targetMapId) || mr.targetMapId,
        });
      }
    }

    // Persist all in storage
    await this.saveProject(newProject);
    for (const f of duplicatedFolders) await this.saveFolder(f);
    for (const e of duplicatedEntities) await this.saveEntity(e);
    for (const r of duplicatedRelations) await this.saveRelation(r);
    for (const t of duplicatedTimelineWithMap) await this.saveTimelineEvent(t);
    for (const c of duplicatedCategories) await this.saveCategory(c);
    for (const tg of duplicatedTags) await this.saveTag(tg);
    for (const a of duplicatedArcs) await this.saveCharacterArc(a);
    for (const m of duplicatedMots) await this.saveCharacterMotivation(m);
    for (const c of duplicatedConfs) await this.saveStoryConflict(c);
    for (const s of duplicatedScenesWithMap) await this.saveStoryScene(s);
    for (const b of duplicatedBeats) await this.saveStoryBeat(b);
    for (const cl of duplicatedClues) await this.saveForeshadowingClue(cl);
    if (duplicatedSpine) await this.saveStorySpine(duplicatedSpine);
    for (const w of duplicatedWorks) await this.saveWork(w);
    for (const p of duplicatedParts) await this.saveWorkPart(p);
    for (const ch of duplicatedChapters) await this.saveChapter(ch);

    return newProject;
  }

  async deleteProject(id: string): Promise<void> {
    this.assertWritable('excluir universo');
    const stores = [
      'projects',
      'entities',
      'relations',
      'timeline',
      'arcs',
      'motivations',
      'conflicts',
      'scenes',
      'beats',
      'spines',
      'clues',
      'notes',
      'folders',
      'works',
      'workParts',
      'chapters',
      'atlasMaps',
      'atlasLayers',
      'atlasRegions',
      'atlasMarkers',
      'atlasPaths',
      'atlasMapRelations'
    ];
    
    const prevSuppress = this.suppressSyncTracking;
    this.suppressSyncTracking = true;
    try {
      for (const s of stores) {
        if (s === 'projects') continue;
        const items = await this.getAllFromStore<{ id: string; projectId: string }>(s);
        const toDelete = items.filter((i) => i.projectId === id);
        for (const item of toDelete) {
          await this.deleteItemInternal(s, item.id, true);
        }
      }

      const projectAssets = await this.getAtlasAssetsByProject(id);
      for (const asset of projectAssets) {
        await this.deleteAtlasAsset(asset.id);
      }
    } finally {
      this.suppressSyncTracking = prevSuppress;
    }

    // Clear stale child queue items for this project so only the project-level delete propagates
    const existingQueue = await this.getSyncQueue(id);
    const childQueueIds = existingQueue
      .filter((q) => q.projectId === id && !(q.storeName === 'projects' && q.recordId === id))
      .map((q) => q.id);
    if (childQueueIds.length > 0) {
      await this.clearSyncQueueItems(childQueueIds);
    }

    await this.deleteItem('projects', id);
  }

  // ENTITIES
  async getEntities(projectId?: string): Promise<Entity[]> {
    const all = await this.getAllFromStore<Entity>('entities');
    return this.filterByProject(all, projectId);
  }

  async getEntity(id: string): Promise<Entity | undefined> {
    const all = await this.getAllFromStore<Entity>('entities');
    return all.find((e) => e.id === id);
  }

  async saveEntity(entity: Entity): Promise<void> {
    return this.putItem('entities', entity);
  }

  async deleteEntity(id: string): Promise<void> {
    const relations = await this.getAllFromStore<Relation>('relations');
    const toRemove = relations.filter((r) => r.sourceEntityId === id || r.targetEntityId === id);
    for (const rel of toRemove) {
      await this.deleteItem('relations', rel.id);
    }
    return this.deleteItem('entities', id);
  }

  // RELATIONS
  async getRelations(projectId?: string): Promise<Relation[]> {
    const all = await this.getAllFromStore<Relation>('relations');
    return this.filterByProject(all, projectId);
  }

  async saveRelation(relation: Relation): Promise<void> {
    return this.putItem('relations', relation);
  }

  async deleteRelation(id: string): Promise<void> {
    return this.deleteItem('relations', id);
  }

  // TIMELINE
  async getTimeline(projectId?: string): Promise<TimelineEvent[]> {
    const all = await this.getAllFromStore<TimelineEvent>('timeline');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  async saveTimelineEvent(event: TimelineEvent): Promise<void> {
    return this.putItem('timeline', event);
  }

  async deleteTimelineEvent(id: string): Promise<void> {
    return this.deleteItem('timeline', id);
  }

  // TEMPLATES
  async getTemplates(): Promise<EntityTemplate[]> {
    return this.getAllFromStore<EntityTemplate>('templates');
  }

  async saveTemplate(template: EntityTemplate): Promise<void> {
    return this.putItem('templates', template);
  }

  async deleteTemplate(id: string): Promise<void> {
    return this.deleteItem('templates', id);
  }

  // STORY TOOLS
  async getArcs(projectId?: string): Promise<CharacterArc[]> {
    const all = await this.getAllFromStore<CharacterArc>('arcs');
    return this.filterByProject(all, projectId);
  }

  async saveArc(arc: CharacterArc): Promise<void> {
    return this.putItem('arcs', arc);
  }

  async deleteArc(id: string): Promise<void> {
    return this.deleteItem('arcs', id);
  }

  async getMotivations(projectId?: string): Promise<CharacterMotivation[]> {
    const all = await this.getAllFromStore<CharacterMotivation>('motivations');
    return this.filterByProject(all, projectId);
  }

  async saveMotivation(motivation: CharacterMotivation): Promise<void> {
    return this.putItem('motivations', motivation);
  }

  async getConflicts(projectId?: string): Promise<StoryConflict[]> {
    const all = await this.getAllFromStore<StoryConflict>('conflicts');
    return this.filterByProject(all, projectId);
  }

  async saveConflict(conflict: StoryConflict): Promise<void> {
    return this.putItem('conflicts', conflict);
  }

  async deleteConflict(id: string): Promise<void> {
    return this.deleteItem('conflicts', id);
  }

  async getScenes(projectId?: string): Promise<StoryScene[]> {
    const all = await this.getAllFromStore<StoryScene>('scenes');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => a.sceneNumber - b.sceneNumber);
  }

  async saveScene(scene: StoryScene): Promise<void> {
    return this.putItem('scenes', scene);
  }

  async deleteScene(id: string): Promise<void> {
    return this.deleteItem('scenes', id);
  }

  async getBeats(projectId?: string): Promise<StoryBeat[]> {
    const all = await this.getAllFromStore<StoryBeat>('beats');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => a.order - b.order);
  }

  async saveBeat(beat: StoryBeat): Promise<void> {
    return this.putItem('beats', beat);
  }

  async deleteBeat(id: string): Promise<void> {
    return this.deleteItem('beats', id);
  }

  async getSpine(projectId?: string): Promise<StorySpine | undefined> {
    const all = await this.getAllFromStore<StorySpine>('spines');
    const filtered = this.filterByProject(all, projectId);
    return projectId ? filtered[0] : all[0];
  }

  async saveSpine(spine: StorySpine): Promise<void> {
    return this.putItem('spines', spine);
  }

  async getClues(projectId?: string): Promise<ForeshadowingClue[]> {
    const all = await this.getAllFromStore<ForeshadowingClue>('clues');
    return this.filterByProject(all, projectId);
  }

  async saveClue(clue: ForeshadowingClue): Promise<void> {
    return this.putItem('clues', clue);
  }

  async deleteClue(id: string): Promise<void> {
    return this.deleteItem('clues', id);
  }

  // NOTES & IDEAS
  async getNotes(projectId?: string): Promise<QuickNote[]> {
    const all = await this.getAllFromStore<QuickNote>('notes');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async saveNote(note: QuickNote): Promise<void> {
    return this.putItem('notes', note);
  }

  async deleteNote(id: string): Promise<void> {
    return this.deleteItem('notes', id);
  }

  // TAGS DEFINITIONS & COLORS
  async getTags(projectId?: string): Promise<TagDef[]> {
    const all = await this.getAllFromStore<TagDef>('tags');
    return this.filterByProject(all, projectId);
  }

  async saveTag(tag: TagDef): Promise<void> {
    return this.putItem('tags', tag);
  }

  async deleteTag(id: string): Promise<void> {
    return this.deleteItem('tags', id);
  }

  // CATEGORIES DEFINITIONS & CUSTOM ICONS
  async getCategories(projectId?: string): Promise<CategoryDefinition[]> {
    const pid = projectId || 'proj_default';
    const all = await this.getAllFromStore<CategoryDefinition & { deleted?: boolean }>('categories');

    // Build map starting with baseline defaults
    const categoryMap = new Map<string, CategoryDefinition>();
    DEFAULT_CATEGORIES.forEach((c, idx) => {
      categoryMap.set(c.id, {
        ...c,
        order: c.order ?? (idx + 1),
        projectId: pid
      });
    });

    // Layer stored categories:
    // First, global categories without projectId (or matching pid)
    all.forEach((item) => {
      if (item.deleted) {
        categoryMap.delete(item.id);
        return;
      }
      if (!item.projectId || item.projectId === pid || item.projectId === 'proj_default') {
        const existing = categoryMap.get(item.id);
        categoryMap.set(item.id, {
          ...item,
          order: typeof item.order === 'number' ? item.order : (existing?.order ?? (categoryMap.size + 1)),
          projectId: item.projectId || pid
        });
      }
    });

    // Specific to current project overrides all
    all.filter((item) => item.projectId === pid).forEach((item) => {
      if (item.deleted) {
        categoryMap.delete(item.id);
      } else {
        const existing = categoryMap.get(item.id);
        categoryMap.set(item.id, {
          ...item,
          order: typeof item.order === 'number' ? item.order : (existing?.order ?? (categoryMap.size + 1)),
          projectId: item.projectId || pid
        });
      }
    });

    const result = Array.from(categoryMap.values()).sort((a, b) => {
      const orderA = typeof a.order === 'number' ? a.order : 999;
      const orderB = typeof b.order === 'number' ? b.order : 999;
      return orderA - orderB;
    });

    // If store was completely empty, seed them into the store
    if (all.length === 0) {
      for (const cat of result) {
        await this.saveCategory(cat);
      }
    }

    return result;
  }

  async saveCategory(category: CategoryDefinition): Promise<void> {
    // Clear any deleted flag if previously tombstoned
    const cleanCat = { ...category };
    delete (cleanCat as any).deleted;
    return this.putItem('categories', cleanCat);
  }

  async saveCategoriesOrder(orderedCategories: CategoryDefinition[], projectId?: string): Promise<void> {
    const pid = projectId || 'proj_default';
    for (let idx = 0; idx < orderedCategories.length; idx++) {
      const cat = orderedCategories[idx];
      const updatedCat: CategoryDefinition = {
        ...cat,
        order: idx + 1,
        projectId: cat.projectId || pid
      };
      await this.saveCategory(updatedCat);
    }
  }

  async deleteCategory(id: string, projectId?: string): Promise<void> {
    const pid = projectId || 'proj_default';
    const isDefault = DEFAULT_CATEGORIES.some((d) => d.id === id);
    if (isDefault) {
      // Mark as deleted tombstone so it isn't resurrected by defaults
      await this.putItem('categories', { id, deleted: true, projectId: pid } as any);
    } else {
      await this.deleteItem('categories', id);
    }
  }

  async resetCategories(projectId?: string): Promise<CategoryDefinition[]> {
    const pid = projectId || 'proj_default';
    const existing = await this.getAllFromStore<CategoryDefinition>('categories');
    const projectExisting = this.filterByProject(existing, pid);
    for (const c of projectExisting) {
      await this.deleteItem('categories', c.id);
    }
    const defaults: CategoryDefinition[] = DEFAULT_CATEGORIES.map((c) => ({
      ...c,
      projectId: pid
    }));
    for (const d of defaults) {
      await this.saveCategory(d);
    }
    return defaults;
  }

  // FOLDERS
  async getFolders(projectId?: string): Promise<EntityFolder[]> {
    const all = await this.getAllFromStore<EntityFolder>('folders');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.name.localeCompare(b.name));
  }

  async getFolder(id: string): Promise<EntityFolder | undefined> {
    const all = await this.getAllFromStore<EntityFolder>('folders');
    return all.find((f) => f.id === id);
  }

  async saveFolder(folder: EntityFolder): Promise<void> {
    return this.putItem('folders', folder);
  }

  async deleteFolder(id: string, projectId?: string): Promise<void> {
    const pid = projectId || 'proj_default';
    // 1. Unassign all entities in this folder so their sheets are preserved safely in category root!
    const entities = await this.getEntities(pid);
    const affected = entities.filter((e) => e.folderId === id);
    for (const ent of affected) {
      await this.saveEntity({
        ...ent,
        folderId: undefined,
        updatedAt: new Date().toISOString()
      });
    }

    // 2. Delete the folder item itself
    await this.deleteItem('folders', id);
  }

  async moveEntityToFolder(entityId: string, folderId: string | undefined): Promise<void> {
    const entity = await this.getEntity(entityId);
    if (entity) {
      await this.saveEntity({
        ...entity,
        folderId: folderId || undefined,
        updatedAt: new Date().toISOString()
      });
    }
  }

  async moveEntitiesToFolder(entityIds: string[], folderId: string | undefined): Promise<void> {
    for (const id of entityIds) {
      await this.moveEntityToFolder(id, folderId);
    }
  }

  // ALIASES FOR COMPATIBILITY
  async getProject(id?: string): Promise<Project | undefined> {
    const projects = await this.getProjects();
    if (!id) return projects[0];
    return projects.find((p) => p.id === id) || projects[0];
  }

  async getAllEntities(projectId?: string): Promise<Entity[]> {
    return this.getEntities(projectId);
  }

  async getAllRelations(projectId?: string): Promise<Relation[]> {
    return this.getRelations(projectId);
  }

  async getAllTimelineEvents(projectId?: string): Promise<TimelineEvent[]> {
    return this.getTimeline(projectId);
  }

  async getAllCharacterArcs(projectId?: string): Promise<CharacterArc[]> {
    return this.getArcs(projectId);
  }

  async saveCharacterArc(arc: CharacterArc): Promise<void> {
    return this.saveArc(arc);
  }

  async deleteCharacterArc(id: string): Promise<void> {
    return this.deleteArc(id);
  }

  async getAllCharacterMotivations(projectId?: string): Promise<CharacterMotivation[]> {
    return this.getMotivations(projectId);
  }

  async saveCharacterMotivation(motivation: CharacterMotivation): Promise<void> {
    return this.saveMotivation(motivation);
  }

  async getAllStoryConflicts(projectId?: string): Promise<StoryConflict[]> {
    return this.getConflicts(projectId);
  }

  async saveStoryConflict(conflict: StoryConflict): Promise<void> {
    return this.saveConflict(conflict);
  }

  async deleteStoryConflict(id: string): Promise<void> {
    return this.deleteConflict(id);
  }

  async getAllStoryScenes(projectId?: string): Promise<StoryScene[]> {
    return this.getScenes(projectId);
  }

  async saveStoryScene(scene: StoryScene): Promise<void> {
    return this.saveScene(scene);
  }

  async deleteStoryScene(id: string): Promise<void> {
    return this.deleteScene(id);
  }

  async getAllStoryBeats(projectId?: string): Promise<StoryBeat[]> {
    return this.getBeats(projectId);
  }

  async saveStoryBeat(beat: StoryBeat): Promise<void> {
    return this.saveBeat(beat);
  }

  async deleteStoryBeat(id: string): Promise<void> {
    return this.deleteBeat(id);
  }

  async getStorySpine(projectId?: string): Promise<StorySpine | undefined> {
    return this.getSpine(projectId);
  }

  async saveStorySpine(spine: StorySpine): Promise<void> {
    return this.saveSpine(spine);
  }

  async getAllForeshadowingClues(projectId?: string): Promise<ForeshadowingClue[]> {
    return this.getClues(projectId);
  }

  async saveForeshadowingClue(clue: ForeshadowingClue): Promise<void> {
    return this.saveClue(clue);
  }

  async deleteForeshadowingClue(id: string): Promise<void> {
    return this.deleteClue(id);
  }

  // ============================================================================
  // BIBLIOTECA NARRATIVA — OBRAS, PARTES E CAPÍTULOS
  // ============================================================================

  async getWorks(projectId?: string): Promise<LiteraryWork[]> {
    const all = await this.getAllFromStore<LiteraryWork>('works');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => {
      if (Boolean(a.isPrimary) !== Boolean(b.isPrimary)) {
        return a.isPrimary ? -1 : 1;
      }
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    });
  }

  async getWork(workId: string): Promise<LiteraryWork | undefined> {
    return this.getOneFromStore<LiteraryWork>('works', workId);
  }

  async saveWork(work: LiteraryWork): Promise<void> {
    return this.putItemStrict('works', work);
  }

  async deleteWork(workId: string): Promise<void> {
    this.assertWritable('excluir obra');
    // Exclui exclusivamente os dados internos da obra (partes e capítulos), preservando enciclopédia e planejamento global
    const parts = await this.getWorkParts(workId);
    for (const part of parts) {
      await this.deleteItem('workParts', part.id);
    }
    const chapters = await this.getChaptersByWork(workId);
    for (const ch of chapters) {
      await this.deleteItem('chapters', ch.id);
    }
    await this.deleteItem('works', workId);
  }

  async duplicateWork(workId: string, newTitle?: string): Promise<LiteraryWork> {
    this.assertWritable('duplicar obra');
    const original = await this.getWork(workId);
    if (!original) {
      throw new Error('Obra não encontrada para duplicação.');
    }

    const now = new Date().toISOString();
    const newWorkId = `work_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const copyWork: LiteraryWork = {
      ...JSON.parse(JSON.stringify(original)),
      id: newWorkId,
      title: newTitle || `${original.title} (Cópia)`,
      isPrimary: false,
      createdAt: now,
      updatedAt: now,
    };

    const parts = await this.getWorkParts(workId);
    const partIdMap = new Map<string, string>();
    for (const part of parts) {
      const newPartId = `part_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      partIdMap.set(part.id, newPartId);
      await this.saveWorkPart({
        ...JSON.parse(JSON.stringify(part)),
        id: newPartId,
        workId: newWorkId,
        createdAt: now,
        updatedAt: now,
      });
    }

    const chapters = await this.getChaptersByWork(workId);
    for (const ch of chapters) {
      await this.saveChapter({
        ...JSON.parse(JSON.stringify(ch)),
        id: `chap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        workId: newWorkId,
        partId: ch.partId ? partIdMap.get(ch.partId) : undefined,
        createdAt: now,
        updatedAt: now,
      });
    }

    await this.saveWork(copyWork);
    return copyWork;
  }

  async getWorkParts(workId: string, projectId?: string): Promise<WorkPart[]> {
    const items = await this.getByIndexFromStore<WorkPart>('workParts', 'workId', workId);
    const filtered = projectId ? this.filterByProject(items, projectId) : items;
    return filtered.sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || '')
    );
  }

  async getAllWorkPartsByProject(projectId?: string): Promise<WorkPart[]> {
    const all = await this.getAllFromStore<WorkPart>('workParts');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  async saveWorkPart(part: WorkPart): Promise<void> {
    return this.putItemStrict('workParts', part);
  }

  async reorderWorkParts(workId: string, orderedPartIds: string[]): Promise<void> {
    const parts = await this.getWorkParts(workId);
    const partMap = new Map(parts.map((p) => [p.id, p]));
    const now = new Date().toISOString();
    for (let idx = 0; idx < orderedPartIds.length; idx++) {
      const part = partMap.get(orderedPartIds[idx]);
      if (part) {
        await this.saveWorkPart({ ...part, order: idx + 1, updatedAt: now });
      }
    }
  }

  async deleteWorkPart(partId: string): Promise<void> {
    // Move os capítulos da parte excluída para a raiz da obra para nunca perder texto literário
    const partChapters = await this.getByIndexFromStore<Chapter>('chapters', 'partId', partId);
    const now = new Date().toISOString();
    for (const ch of partChapters) {
      await this.saveChapter({
        ...ch,
        partId: undefined,
        updatedAt: now,
      });
    }
    await this.deleteItem('workParts', partId);
  }

  async getChaptersByWork(workId: string, projectId?: string): Promise<Chapter[]> {
    const items = await this.getByIndexFromStore<Chapter>('chapters', 'workId', workId);
    const filtered = projectId ? this.filterByProject(items, projectId) : items;
    return filtered.sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || '')
    );
  }

  async getChapterSummariesByWork(workId: string, projectId?: string): Promise<ChapterSummary[]> {
    const chapters = await this.getChaptersByWork(workId, projectId);
    return chapters.map(({ content: _content, ...summary }) => summary);
  }

  async getAllChaptersByProject(projectId?: string): Promise<Chapter[]> {
    const all = await this.getAllFromStore<Chapter>('chapters');
    const filtered = this.filterByProject(all, projectId);
    return filtered.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  async getChapter(chapterId: string): Promise<Chapter | undefined> {
    return this.getOneFromStore<Chapter>('chapters', chapterId);
  }

  async saveChapter(chapter: Chapter): Promise<void> {
    const cleanContent = sanitizeManuscriptHtml(chapter.content || '');
    const metrics = computeTextMetrics(cleanContent);
    const normalized: Chapter = {
      ...chapter,
      content: cleanContent,
      wordCount: metrics.words,
      charCount: metrics.characters,
      characterIds: Array.isArray(chapter.characterIds) ? chapter.characterIds : [],
      references: {
        sceneIds: Array.isArray(chapter.references?.sceneIds) ? chapter.references.sceneIds : [],
        timelineEventIds: Array.isArray(chapter.references?.timelineEventIds)
          ? chapter.references.timelineEventIds
          : [],
        entityIds: Array.isArray(chapter.references?.entityIds) ? chapter.references.entityIds : [],
      },
    };
    return this.putItemStrict('chapters', normalized);
  }

  async deleteChapter(chapterId: string): Promise<void> {
    return this.deleteItem('chapters', chapterId);
  }

  async reorderChapters(
    workId: string,
    partId: string | undefined,
    orderedChapterIds: string[]
  ): Promise<void> {
    const chapters = await this.getChaptersByWork(workId);
    const map = new Map(chapters.map((c) => [c.id, c]));
    const now = new Date().toISOString();
    for (let idx = 0; idx < orderedChapterIds.length; idx++) {
      const ch = map.get(orderedChapterIds[idx]);
      if (ch) {
        await this.saveChapter({
          ...ch,
          partId: partId || undefined,
          order: idx + 1,
          updatedAt: now,
        });
      }
    }
  }

  async moveChapterToPart(
    chapterId: string,
    targetPartId: string | undefined,
    targetOrder?: number
  ): Promise<void> {
    const ch = await this.getChapter(chapterId);
    if (!ch) return;
    const workChapters = await this.getChaptersByWork(ch.workId);
    const siblings = workChapters.filter(
      (c) => (c.partId || undefined) === (targetPartId || undefined) && c.id !== chapterId
    );
    const nextOrder =
      typeof targetOrder === 'number'
        ? targetOrder
        : siblings.length > 0
        ? Math.max(...siblings.map((s) => s.order || 0)) + 1
        : 1;
    await this.saveChapter({
      ...ch,
      partId: targetPartId || undefined,
      order: nextOrder,
      updatedAt: new Date().toISOString(),
    });
  }

  // ==========================================================================
  // ATLAS CARTOGRAPHY MODULE (BLOB ASSETS + MAPS + LAYERS + REGIONS + MARKERS)
  // ==========================================================================

  async saveAtlasAsset(asset: AtlasAssetRecord): Promise<void> {
    this.assertWritable('salvar imagem do Atlas');
    this.binaryAssetCache.set(asset.id, asset);
    let idbSucceeded = false;
    let idbAttempted = false;
    let idbError: unknown = null;

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('atlasAssets')) {
        idbAttempted = true;
        await new Promise<void>((resolve, reject) => {
          try {
            const tx = db.transaction('atlasAssets', 'readwrite');
            const store = tx.objectStore('atlasAssets');
            // Avoid keeping redundant huge dataUrl alongside Blob inside IDB when Blob is present
            const recordToStore: AtlasAssetRecord = asset.blob
              ? { ...asset, dataUrl: undefined }
              : asset;
            const req = store.put(recordToStore);
            tx.oncomplete = () => {
              idbSucceeded = true;
              resolve();
            };
            req.onerror = () => reject(req.error || new Error('Erro ao gravar imagem do Atlas.'));
            tx.onerror = () => reject(tx.error || new Error('Erro na transação de imagem do Atlas.'));
            tx.onabort = () => reject(tx.error || new Error('Transação de imagem do Atlas abortada.'));
          } catch (txErr) {
            reject(txErr);
          }
        });
      }
    } catch (err) {
      idbError = err;
      console.warn('IndexedDB saveAtlasAsset error:', err);
    }

    if (idbAttempted && !idbSucceeded) {
      const msg = (idbError as any)?.message || 'Falha ao persistir imagem do Atlas no IndexedDB.';
      this.healthStatus = 'write_error';
      this.lastError = msg;
      this.emitStorageHealth();
      throw idbError instanceof Error ? idbError : new Error(msg);
    }

    this.lastWriteAt = new Date().toISOString();
    if (idbSucceeded) {
      this.healthStatus = 'indexeddb_ok';
      this.lastError = null;
    }
    await this.enqueueSyncChange('atlasAssets', asset.id, asset.projectId || 'proj_default', 'upsert');
  }

  async getAtlasAsset(id: string): Promise<AtlasAssetRecord | undefined> {
    if (!id) return undefined;
    const cached = this.binaryAssetCache.get(id);
    if (cached) return cached;

    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('atlasAssets')) {
        const found = await new Promise<AtlasAssetRecord | undefined>((resolve) => {
          try {
            const tx = db.transaction('atlasAssets', 'readonly');
            const req = tx.objectStore('atlasAssets').get(id);
            req.onsuccess = () => resolve((req.result as AtlasAssetRecord) || undefined);
            req.onerror = () => resolve(undefined);
          } catch {
            resolve(undefined);
          }
        });
        if (found) {
          this.binaryAssetCache.set(id, found);
          return found;
        }
      }
    } catch (err) {
      console.warn('IndexedDB getAtlasAsset warning:', err);
    }
    return undefined;
  }

  async getAtlasAssetsByProject(projectId: string): Promise<AtlasAssetRecord[]> {
    const merged = new Map<string, AtlasAssetRecord>();
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('atlasAssets')) {
        const idbAssets = await new Promise<AtlasAssetRecord[]>((resolve) => {
          try {
            const tx = db.transaction('atlasAssets', 'readonly');
            const store = tx.objectStore('atlasAssets');
            if (store.indexNames.contains('projectId')) {
              const req = store.index('projectId').getAll(projectId);
              req.onsuccess = () => resolve((req.result as AtlasAssetRecord[]) || []);
              req.onerror = () => resolve([]);
            } else {
              const req = store.getAll();
              req.onsuccess = () =>
                resolve(
                  ((req.result as AtlasAssetRecord[]) || []).filter(
                    (a) => a.projectId === projectId
                  )
                );
              req.onerror = () => resolve([]);
            }
          } catch {
            resolve([]);
          }
        });
        for (const a of idbAssets) {
          merged.set(a.id, a);
          this.binaryAssetCache.set(a.id, a);
        }
      }
    } catch (err) {
      console.warn('IndexedDB getAtlasAssetsByProject warning:', err);
    }

    for (const a of this.binaryAssetCache.values()) {
      if (a.projectId === projectId) {
        merged.set(a.id, a);
      }
    }
    return Array.from(merged.values());
  }

  async deleteAtlasAsset(id: string): Promise<void> {
    this.assertWritable('excluir imagem do Atlas');
    const cached = this.binaryAssetCache.get(id) || (await this.getAtlasAsset(id));
    const pid = cached?.projectId || 'proj_default';
    this.binaryAssetCache.delete(id);
    try {
      const db = await this.openDB();
      if (db && db.objectStoreNames.contains('atlasAssets')) {
        await new Promise<void>((resolve, reject) => {
          try {
            const tx = db.transaction('atlasAssets', 'readwrite');
            const req = tx.objectStore('atlasAssets').delete(id);
            tx.oncomplete = () => resolve();
            req.onerror = () => reject(req.error || new Error('Falha ao excluir imagem do Atlas.'));
            tx.onerror = () => reject(tx.error || new Error('Falha na transação ao excluir imagem do Atlas.'));
          } catch (err) {
            reject(err);
          }
        });
      }
    } catch (err: any) {
      this.healthStatus = 'write_error';
      this.lastError = err?.message || 'Erro ao excluir imagem do Atlas.';
      this.emitStorageHealth();
      console.warn('IndexedDB deleteAtlasAsset warning:', err);
    }
    this.lastWriteAt = new Date().toISOString();
    await this.enqueueSyncChange('atlasAssets', id, pid, 'delete');
  }

  async getAtlasMaps(projectId?: string): Promise<AtlasMap[]> {
    const all = await this.getAllFromStore<AtlasMap>('atlasMaps');
    return this.filterByProject(all, projectId).sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.createdAt || '').localeCompare(b.createdAt || '')
    );
  }

  async getAtlasMap(id: string): Promise<AtlasMap | undefined> {
    return this.getOneFromStore<AtlasMap>('atlasMaps', id);
  }

  async saveAtlasMap(map: AtlasMap): Promise<void> {
    return this.putItemStrict('atlasMaps', map);
  }

  async deleteAtlasMap(mapId: string): Promise<void> {
    this.assertWritable('excluir mapa do Atlas');
    const target = await this.getAtlasMap(mapId);
    const projectId = target?.projectId;

    // 1. Delete map's asset blob
    if (target?.assetId) {
      await this.deleteAtlasAsset(target.assetId);
    }

    // 2. Delete layers, regions, markers, paths belonging to mapId
    const [layers, regions, markers, paths, rels, maps] = await Promise.all([
      this.getAtlasLayers(mapId, projectId),
      this.getAtlasRegions(mapId, projectId),
      this.getAtlasMarkers(mapId, projectId),
      this.getAtlasPaths(mapId, projectId),
      this.getAtlasMapRelations(projectId),
      this.getAtlasMaps(projectId),
    ]);

    for (const l of layers) await this.deleteItem('atlasLayers', l.id);
    for (const r of regions) await this.deleteItem('atlasRegions', r.id);
    for (const mk of markers) await this.deleteItem('atlasMarkers', mk.id);
    for (const p of paths) await this.deleteItem('atlasPaths', p.id);

    // 3. Clean map relations pointing to/from deleted map
    for (const rel of rels) {
      if (rel.sourceMapId === mapId || rel.targetMapId === mapId) {
        await this.deleteItem('atlasMapRelations', rel.id);
      }
    }

    // 4. Re-parent child maps to deleted map's parent (so submaps aren't orphaned!)
    for (const m of maps) {
      if (m.id !== mapId && m.parentMapId === mapId) {
        await this.saveAtlasMap({
          ...m,
          parentMapId: target?.parentMapId || undefined,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    // 5. Clear linkedMapId on regions & markers across project pointing to deleted map
    if (projectId) {
      const [allProjRegions, allProjMarkers] = await Promise.all([
        this.getAtlasRegions(undefined, projectId),
        this.getAtlasMarkers(undefined, projectId),
      ]);
      for (const r of allProjRegions) {
        if (r.linkedMapId === mapId) {
          await this.saveAtlasRegion({ ...r, linkedMapId: undefined });
        }
      }
      for (const mk of allProjMarkers) {
        if (mk.linkedMapId === mapId) {
          await this.saveAtlasMarker({ ...mk, linkedMapId: undefined });
        }
      }
    }

    await this.deleteItem('atlasMaps', mapId);
  }

  async duplicateAtlasMap(mapId: string, newName?: string): Promise<AtlasMap> {
    this.assertWritable('duplicar mapa do Atlas');
    const orig = await this.getAtlasMap(mapId);
    if (!orig) throw new Error('Mapa não encontrado para duplicação.');

    const now = new Date().toISOString();
    const newMapId = `amap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    let newAssetId: string | undefined;

    if (orig.assetId) {
      const origAsset = await this.getAtlasAsset(orig.assetId);
      if (origAsset) {
        newAssetId = `aasset_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await this.saveAtlasAsset({
          ...origAsset,
          id: newAssetId,
          mapId: newMapId,
          updatedAt: now,
        });
      }
    }

    const copyMap: AtlasMap = {
      ...JSON.parse(JSON.stringify(orig)),
      id: newMapId,
      name: newName || `${orig.name} (Cópia)`,
      assetId: newAssetId,
      createdAt: now,
      updatedAt: now,
    };

    const [layers, regions, markers, paths] = await Promise.all([
      this.getAtlasLayers(mapId, orig.projectId),
      this.getAtlasRegions(mapId, orig.projectId),
      this.getAtlasMarkers(mapId, orig.projectId),
      this.getAtlasPaths(mapId, orig.projectId),
    ]);

    const layerMap = new Map<string, string>();
    for (const l of layers) {
      const nlId = `alay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      layerMap.set(l.id, nlId);
      await this.saveAtlasLayer({ ...l, id: nlId, mapId: newMapId });
    }

    const regionMap = new Map<string, string>();
    for (const r of regions) {
      regionMap.set(r.id, `areg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);
    }
    for (const r of regions) {
      await this.saveAtlasRegion({
        ...JSON.parse(JSON.stringify(r)),
        id: regionMap.get(r.id)!,
        mapId: newMapId,
        layerId: layerMap.get(r.layerId) || r.layerId,
        parentRegionId: r.parentRegionId ? regionMap.get(r.parentRegionId) : undefined,
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const p of paths) {
      await this.saveAtlasPath({
        ...JSON.parse(JSON.stringify(p)),
        id: `apath_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        mapId: newMapId,
        layerId: layerMap.get(p.layerId) || p.layerId,
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const mk of markers) {
      await this.saveAtlasMarker({
        ...JSON.parse(JSON.stringify(mk)),
        id: `amrk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        mapId: newMapId,
        layerId: layerMap.get(mk.layerId) || mk.layerId,
        createdAt: now,
        updatedAt: now,
      });
    }

    await this.saveAtlasMap(copyMap);
    return copyMap;
  }

  async getAtlasLayers(mapId?: string, projectId?: string): Promise<AtlasLayer[]> {
    const base = mapId
      ? await this.getByIndexFromStore<AtlasLayer>('atlasLayers', 'mapId', mapId)
      : await this.getAllFromStore<AtlasLayer>('atlasLayers');
    return this.filterByProject(base, projectId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  async saveAtlasLayer(layer: AtlasLayer): Promise<void> {
    return this.putItemStrict('atlasLayers', layer);
  }

  async deleteAtlasLayer(layerId: string): Promise<void> {
    return this.deleteItem('atlasLayers', layerId);
  }

  async getAtlasRegions(mapId?: string, projectId?: string): Promise<AtlasRegion[]> {
    const base = mapId
      ? await this.getByIndexFromStore<AtlasRegion>('atlasRegions', 'mapId', mapId)
      : await this.getAllFromStore<AtlasRegion>('atlasRegions');
    return this.filterByProject(base, projectId);
  }

  async saveAtlasRegion(region: AtlasRegion): Promise<void> {
    return this.putItemStrict('atlasRegions', region);
  }

  async deleteAtlasRegion(regionId: string): Promise<void> {
    return this.deleteItem('atlasRegions', regionId);
  }

  async getAtlasMarkers(mapId?: string, projectId?: string): Promise<AtlasMarker[]> {
    const base = mapId
      ? await this.getByIndexFromStore<AtlasMarker>('atlasMarkers', 'mapId', mapId)
      : await this.getAllFromStore<AtlasMarker>('atlasMarkers');
    return this.filterByProject(base, projectId);
  }

  async saveAtlasMarker(marker: AtlasMarker): Promise<void> {
    return this.putItemStrict('atlasMarkers', marker);
  }

  async deleteAtlasMarker(markerId: string): Promise<void> {
    return this.deleteItem('atlasMarkers', markerId);
  }

  async getAtlasPaths(mapId?: string, projectId?: string): Promise<AtlasVectorPath[]> {
    const base = mapId
      ? await this.getByIndexFromStore<AtlasVectorPath>('atlasPaths', 'mapId', mapId)
      : await this.getAllFromStore<AtlasVectorPath>('atlasPaths');
    return this.filterByProject(base, projectId);
  }

  async saveAtlasPath(pathItem: AtlasVectorPath): Promise<void> {
    return this.putItemStrict('atlasPaths', pathItem);
  }

  async deleteAtlasPath(pathId: string): Promise<void> {
    return this.deleteItem('atlasPaths', pathId);
  }

  async getAtlasMapRelations(projectId?: string): Promise<AtlasMapRelation[]> {
    const all = await this.getAllFromStore<AtlasMapRelation>('atlasMapRelations');
    return this.filterByProject(all, projectId);
  }

  async saveAtlasMapRelation(relation: AtlasMapRelation): Promise<void> {
    return this.putItemStrict('atlasMapRelations', relation);
  }

  async deleteAtlasMapRelation(id: string): Promise<void> {
    return this.deleteItem('atlasMapRelations', id);
  }

  async getAtlasProjectData(projectId: string): Promise<Omit<AtlasProjectBundleData, 'assets'>> {
    const [maps, layers, regions, markers, paths, mapRelations] = await Promise.all([
      this.getAtlasMaps(projectId),
      this.getAtlasLayers(undefined, projectId),
      this.getAtlasRegions(undefined, projectId),
      this.getAtlasMarkers(undefined, projectId),
      this.getAtlasPaths(undefined, projectId),
      this.getAtlasMapRelations(projectId),
    ]);
    return { maps, layers, regions, markers, paths, mapRelations };
  }

  // FULL PROJECT EXPORT PACKAGE
  async exportFullProjectBundle(projectId: string) {
    const projects = await this.getProjects();
    const project = projects.find((p) => p.id === projectId) || projects[0];
    if (!project) throw new Error('Projeto não encontrado.');

    const pid = project.id;
    const entities = await this.getEntities(pid);
    const relations = await this.getRelations(pid);
    const timeline = await this.getTimeline(pid);
    const arcs = await this.getArcs(pid);
    const motivations = await this.getMotivations(pid);
    const conflicts = await this.getConflicts(pid);
    const scenes = await this.getScenes(pid);
    const beats = await this.getBeats(pid);
    const spine = await this.getSpine(pid);
    const clues = await this.getClues(pid);
    const works = await this.getWorks(pid);
    const workParts = await this.getAllWorkPartsByProject(pid);
    const chapters = await this.getAllChaptersByProject(pid);
    const notes = await this.getNotes(pid);
    const templates = await this.getTemplates();
    const categories = await this.getCategories(pid);
    const tags = await this.getTags(pid);
    const folders = await this.getFolders(pid);

    const atlasBase = await this.getAtlasProjectData(pid);
    const rawAssets = await this.getAtlasAssetsByProject(pid);
    const serializedAssets: AtlasProjectBundleData['assets'] = [];
    for (const a of rawAssets) {
      let dataUrl = a.dataUrl;
      if (!dataUrl && a.blob) {
        try {
          dataUrl = await atlasBlobToDataUrl(a.blob);
        } catch {
          dataUrl = undefined;
        }
      }
      const { blob: _ignoredBlob, ...rest } = a;
      serializedAssets.push({ ...rest, dataUrl });
    }

    const atlas: AtlasProjectBundleData = {
      ...atlasBase,
      assets: serializedAssets,
    };

    return {
      schemaVersion: 1,
      appName: 'Story Codex',
      exportedAt: new Date().toISOString(),
      project,
      entities,
      relations,
      timeline,
      categories,
      tags,
      folders,
      storyTools: {
        arcs,
        motivations,
        conflicts,
        scenes,
        beats,
        spine,
        clues,
        works,
        workParts,
        chapters
      },
      notes,
      templates,
      ...(atlas.maps.length > 0 ||
      atlas.layers.length > 0 ||
      atlas.assets.length > 0 ||
      atlas.regions.length > 0 ||
      atlas.markers.length > 0 ||
      atlas.paths.length > 0 ||
      atlas.mapRelations.length > 0
        ? { atlas }
        : {})
    };
  }

  // FULL RESTORE / IMPORT
  async importFullProjectBundle(bundle: any): Promise<Project> {
    this.assertWritable('importar pacote do universo');
    if (!bundle || !bundle.project) {
      throw new Error('Formato inválido. O arquivo não parece ser um projeto Story Codex legítimo.');
    }

    const { project, entities, relations, timeline, storyTools, notes, templates, categories, tags, folders, atlas } = bundle;

    await this.saveProject(project);

    if (Array.isArray(entities) && entities.length > 0) {
      await this.putItemsBatch('entities', entities);
    }
    if (Array.isArray(relations) && relations.length > 0) {
      await this.putItemsBatch('relations', relations);
    }
    if (Array.isArray(timeline) && timeline.length > 0) {
      await this.putItemsBatch('timeline', timeline);
    }
    if (Array.isArray(notes) && notes.length > 0) {
      await this.putItemsBatch('notes', notes);
    }
    if (Array.isArray(templates) && templates.length > 0) {
      await this.putItemsBatch('templates', templates);
    }
    if (Array.isArray(categories) && categories.length > 0) {
      for (const cat of categories) await this.saveCategory(cat);
    }
    if (Array.isArray(tags) && tags.length > 0) {
      await this.putItemsBatch('tags', tags);
    }
    if (Array.isArray(folders) && folders.length > 0) {
      await this.putItemsBatch('folders', folders);
    }

    if (storyTools) {
      if (Array.isArray(storyTools.arcs) && storyTools.arcs.length > 0) {
        await this.putItemsBatch('arcs', storyTools.arcs);
      }
      if (Array.isArray(storyTools.motivations) && storyTools.motivations.length > 0) {
        await this.putItemsBatch('motivations', storyTools.motivations);
      }
      if (Array.isArray(storyTools.conflicts) && storyTools.conflicts.length > 0) {
        await this.putItemsBatch('conflicts', storyTools.conflicts);
      }
      if (Array.isArray(storyTools.scenes) && storyTools.scenes.length > 0) {
        await this.putItemsBatch('scenes', storyTools.scenes);
      }
      if (Array.isArray(storyTools.beats) && storyTools.beats.length > 0) {
        await this.putItemsBatch('beats', storyTools.beats);
      }
      if (storyTools.spine) {
        await this.saveSpine(storyTools.spine);
      }
      if (Array.isArray(storyTools.clues) && storyTools.clues.length > 0) {
        await this.putItemsBatch('clues', storyTools.clues);
      }
      if (Array.isArray(storyTools.works) && storyTools.works.length > 0) {
        await this.putItemsBatch('works', storyTools.works);
      }
      if (Array.isArray(storyTools.workParts) && storyTools.workParts.length > 0) {
        await this.putItemsBatch('workParts', storyTools.workParts);
      }
      if (Array.isArray(storyTools.chapters)) {
        for (const ch of storyTools.chapters) await this.saveChapter(ch);
      }
    }

    // Backwards/top-level compatibility if works/parts/chapters appear outside storyTools
    if (Array.isArray(bundle.works) && bundle.works.length > 0) {
      await this.putItemsBatch('works', bundle.works);
    }
    if (Array.isArray(bundle.workParts) && bundle.workParts.length > 0) {
      await this.putItemsBatch('workParts', bundle.workParts);
    }
    if (Array.isArray(bundle.chapters)) {
      for (const ch of bundle.chapters) await this.saveChapter(ch);
    }

    // Restore Atlas Cartography records & binary image blobs if present
    // Supports canonical bundle.atlas, legacy bundle.atlasData, top-level atlas* arrays, and field aliases.
    const rawAtlasObj =
      (atlas && typeof atlas === 'object' ? atlas : undefined) ||
      (bundle.atlasData && typeof bundle.atlasData === 'object' ? bundle.atlasData : undefined);

    const resolveAtlasArray = (primary: any, fallback?: any, topLevel?: any) => {
      if (Array.isArray(primary)) return primary;
      if (Array.isArray(fallback)) return fallback;
      if (Array.isArray(topLevel)) return topLevel;
      return [];
    };

    const withProjectId = <T extends Record<string, any>>(items: T[]): T[] =>
      items
        .filter((item) => item && typeof item === 'object' && item.id)
        .map((item) => (item.projectId ? item : { ...item, projectId: project.id }));

    const atlasAssets = resolveAtlasArray(rawAtlasObj?.assets, undefined, bundle.atlasAssets);
    const atlasMaps = resolveAtlasArray(rawAtlasObj?.maps, undefined, bundle.atlasMaps);
    const atlasLayers = resolveAtlasArray(rawAtlasObj?.layers, undefined, bundle.atlasLayers);
    const atlasRegions = resolveAtlasArray(rawAtlasObj?.regions, undefined, bundle.atlasRegions);
    const atlasPaths = resolveAtlasArray(
      rawAtlasObj?.paths,
      rawAtlasObj?.vectorPaths,
      bundle.atlasPaths
    );
    const atlasMarkers = resolveAtlasArray(rawAtlasObj?.markers, undefined, bundle.atlasMarkers);
    const atlasMapRelations = resolveAtlasArray(
      rawAtlasObj?.mapRelations,
      rawAtlasObj?.relations,
      bundle.atlasMapRelations
    );

    if (atlasAssets.length > 0) {
      for (const a of withProjectId(atlasAssets)) {
        let blob: Blob | undefined = a.blob;
        if (!blob && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('data:')) {
          try {
            blob = atlasDataUrlToBlob(a.dataUrl, a.mimeType || 'image/png');
          } catch {
            blob = undefined;
          }
        }
        await this.saveAtlasAsset({
          ...a,
          blob,
        });
      }
    }
    if (atlasMaps.length > 0) {
      await this.putItemsBatch('atlasMaps', withProjectId(atlasMaps));
    }
    if (atlasLayers.length > 0) {
      await this.putItemsBatch('atlasLayers', withProjectId(atlasLayers));
    }
    if (atlasRegions.length > 0) {
      await this.putItemsBatch('atlasRegions', withProjectId(atlasRegions));
    }
    if (atlasPaths.length > 0) {
      await this.putItemsBatch('atlasPaths', withProjectId(atlasPaths));
    }
    if (atlasMarkers.length > 0) {
      await this.putItemsBatch('atlasMarkers', withProjectId(atlasMarkers));
    }
    if (atlasMapRelations.length > 0) {
      await this.putItemsBatch('atlasMapRelations', withProjectId(atlasMapRelations));
    }

    return project;
  }

  // GOOGLE DRIVE SYNC HELPERS (NON-TRACKED REMOTE WRITES & PROJECT SNAPSHOT ACCESSORS)
  async applyRemoteSyncRecord<T extends { id: string; projectId?: string }>(
    storeName: string,
    record: T
  ): Promise<void> {
    if (storeName === 'atlasAssets') {
      const prev = this.suppressSyncTracking;
      this.suppressSyncTracking = true;
      try {
        await this.saveAtlasAsset(record as unknown as AtlasAssetRecord);
      } finally {
        this.suppressSyncTracking = prev;
      }
      return;
    }
    await this.putItemInternal(storeName, record, true);
  }

  async deleteRemoteSyncRecord(storeName: string, id: string): Promise<void> {
    if (storeName === 'atlasAssets') {
      const prev = this.suppressSyncTracking;
      this.suppressSyncTracking = true;
      try {
        await this.deleteAtlasAsset(id);
      } finally {
        this.suppressSyncTracking = prev;
      }
      return;
    }
    await this.deleteItemInternal(storeName, id, true);
  }

  /**
   * Removes all local records belonging to a project without enqueuing sync deletions
   * (used for remote deletion propagation or account isolation).
   */
  async clearProjectLocalData(projectId: string): Promise<void> {
    const stores = [
      'entities',
      'relations',
      'timeline',
      'arcs',
      'motivations',
      'conflicts',
      'scenes',
      'beats',
      'spines',
      'clues',
      'notes',
      'categories',
      'tags',
      'folders',
      'works',
      'workParts',
      'chapters',
      'atlasMaps',
      'atlasLayers',
      'atlasRegions',
      'atlasMarkers',
      'atlasPaths',
      'atlasMapRelations',
    ];
    for (const s of stores) {
      const items = await this.getAllFromStore<{ id: string; projectId?: string }>(s);
      for (const item of items) {
        if (item.projectId === projectId) {
          await this.deleteItemInternal(s, item.id, true);
        }
      }
    }
    const assets = await this.getAtlasAssetsByProject(projectId);
    const prevSuppress = this.suppressSyncTracking;
    this.suppressSyncTracking = true;
    try {
      for (const a of assets) {
        await this.deleteAtlasAsset(a.id);
      }
    } finally {
      this.suppressSyncTracking = prevSuppress;
    }
    const snapshots = await this.getVersionSnapshots(projectId);
    for (const snap of snapshots) {
      await this.deleteVersionSnapshot(snap.id);
    }
    const conflicts = await this.getSyncConflicts(projectId);
    for (const conf of conflicts) {
      await this.deleteSyncConflict(conf.id);
    }
    await this.deleteSyncMeta(projectId);
    await this.deleteItemInternal('projects', projectId, true);

    const queue = await this.getSyncQueue(projectId);
    const projectQueueIds = queue
      .filter((q) => q.projectId === projectId || (q.storeName === 'projects' && q.recordId === projectId))
      .map((q) => q.id);
    if (projectQueueIds.length > 0) {
      await this.clearSyncQueueItems(projectQueueIds);
    }
  }

  async getProjectSyncDataset(projectId: string) {
    const [
      projects,
      entities,
      relations,
      timeline,
      notes,
      categories,
      tags,
      folders,
      arcs,
      motivations,
      conflicts,
      scenes,
      beats,
      spine,
      clues,
      works,
      workParts,
      chapters,
      atlasBase,
      atlasAssets,
    ] = await Promise.all([
      this.getProjects(),
      this.getEntities(projectId),
      this.getRelations(projectId),
      this.getTimeline(projectId),
      this.getNotes(projectId),
      this.getCategories(projectId),
      this.getTags(projectId),
      this.getFolders(projectId),
      this.getArcs(projectId),
      this.getMotivations(projectId),
      this.getConflicts(projectId),
      this.getScenes(projectId),
      this.getBeats(projectId),
      this.getSpine(projectId),
      this.getClues(projectId),
      this.getWorks(projectId),
      this.getAllWorkPartsByProject(projectId),
      this.getAllChaptersByProject(projectId),
      this.getAtlasProjectData(projectId),
      this.getAtlasAssetsByProject(projectId),
    ]);

    const project = projects.find((p) => p.id === projectId);
    return {
      project,
      entities,
      relations,
      timeline,
      notes,
      categories,
      tags,
      folders,
      arcs,
      motivations,
      conflicts,
      scenes,
      beats,
      spine,
      clues,
      works,
      workParts,
      chapters,
      atlasMaps: atlasBase.maps,
      atlasLayers: atlasBase.layers,
      atlasRegions: atlasBase.regions,
      atlasMarkers: atlasBase.markers,
      atlasPaths: atlasBase.paths,
      atlasMapRelations: atlasBase.mapRelations,
      atlasAssets,
    };
  }
}

export const codexDB = new CodexStorage();
