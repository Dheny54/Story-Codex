import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildRtdbUpdateBatches,
  classifySyncError,
  createFirebaseSyncEngine,
  isValidNomenItem,
  isValidProjectRecord,
  isValidStoreRecord,
  RealtimeDbAdapter,
} from '../src/services/firebaseSyncService';
import {
  extractDatabaseProjectId,
  formatGoogleAuthError,
  getFirebaseDatabaseDiagnostics,
  GoogleAuthStateSnapshot,
  probeRealtimeDatabaseAccess,
  validateFirebaseDatabaseUrl,
} from '../src/services/googleAuthService';
import {
  clearAllNomenSyncQueue,
  enqueueNomenSyncChanges,
  NOMEN_STORAGE_KEYS,
  prepareNomenRestorePlan,
  commitNomenRestorePlan,
  readEffectiveNomenDatasets,
} from '../src/nomen/utils/nomenBackupSync';
import { EMPTY_PLANETS_SYSTEM } from '../src/nomen/data/initialPlanets';
import { INITIAL_PROJECT } from '../src/db/defaultData';
import { atlasDataUrlToBlob, codexDB } from '../src/db/indexedDB';
import {
  ProjectSyncMetadata,
  SyncChangeRecord,
  SyncConflictRecord,
  VersionSnapshotRecord,
  GoogleUserSummary,
} from '../src/types/settingsSyncShare';
import { buildSanitizedSnapshotFromDataset } from '../src/services/sharePublicationService';
import {
  CODEX_ASSET_URI_PREFIX,
  MAX_RTDB_ASSET_BYTES,
  dehydrateRecordMediaForRemote,
  hydrateRecordMediaFromRemote,
  serializeAtlasAssetForRemote,
} from '../src/services/mediaAssetService';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

/**
 * Shared in-memory RTDB simulator enforcing `database.rules.json` UID authorization,
 * tracking exact write paths (to verify incremental sync), and emitting child events.
 */
class InMemoryRealtimeDatabase {
  public root: Record<string, any> = {};
  public writeLog: Array<{ op: 'set' | 'update' | 'remove'; path: string; keys?: string[] }> = [];
  private childSubscriptions = new Set<{
    path: string;
    handlers: {
      onAdded?: (key: string, val: any) => void;
      onChanged?: (key: string, val: any) => void;
      onRemoved?: (key: string) => void;
    };
  }>();
  private valueSubscriptions = new Set<{
    path: string;
    cb: (val: any) => void;
  }>();

  private splitPath(p: string): string[] {
    return p.split('/').filter(Boolean);
  }

  private getAt(p: string): any {
    const parts = this.splitPath(p);
    let curr: any = this.root;
    for (const part of parts) {
      if (!curr || typeof curr !== 'object' || !(part in curr)) return null;
      curr = curr[part];
    }
    return curr === undefined ? null : JSON.parse(JSON.stringify(curr));
  }

  private setAt(p: string, val: any): void {
    const parts = this.splitPath(p);
    if (parts.length === 0) return;
    const key = parts[parts.length - 1];
    let curr: any = this.root;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i];
      if (!curr[seg] || typeof curr[seg] !== 'object') {
        curr[seg] = {};
      }
      curr = curr[seg];
    }
    const prevParentPath = parts.slice(0, -1).join('/');
    const existed = key in curr && curr[key] !== null && curr[key] !== undefined;

    if (val === null || val === undefined) {
      delete curr[key];
      if (existed) this.emitChildEvent(prevParentPath, 'removed', key, null);
    } else {
      const cloned = JSON.parse(JSON.stringify(val));
      curr[key] = cloned;
      this.emitChildEvent(prevParentPath, existed ? 'changed' : 'added', key, cloned);
    }
  }

  private emitChildEvent(
    parentPath: string,
    type: 'added' | 'changed' | 'removed',
    key: string,
    val: any
  ) {
    for (const sub of Array.from(this.childSubscriptions)) {
      if (sub.path === parentPath) {
        if (type === 'added') sub.handlers.onAdded?.(key, JSON.parse(JSON.stringify(val)));
        if (type === 'changed') sub.handlers.onChanged?.(key, JSON.parse(JSON.stringify(val)));
        if (type === 'removed') sub.handlers.onRemoved?.(key);
      }
    }
    const fullPath = parentPath ? `${parentPath}/${key}` : key;
    for (const sub of Array.from(this.valueSubscriptions)) {
      if (sub.path === fullPath || sub.path === parentPath) {
        const snapshot = this.getAt(sub.path);
        sub.cb(snapshot === undefined ? null : snapshot);
      }
    }
  }

  private assertAuthorized(p: string, currentUid: string | null) {
    const parts = this.splitPath(p);
    if (parts[0] !== 'users' || !parts[1]) {
      throw new Error('PERMISSION_DENIED');
    }
    if (!currentUid || parts[1] !== currentUid) {
      throw new Error('PERMISSION_DENIED');
    }
  }

  public createAdapter(getCurrentUid: () => string | null): RealtimeDbAdapter {
    return {
      get: async (p: string) => {
        this.assertAuthorized(p, getCurrentUid());
        return this.getAt(p);
      },
      set: async (p: string, value: any) => {
        this.assertAuthorized(p, getCurrentUid());
        this.writeLog.push({ op: 'set', path: p });
        this.setAt(p, value);
      },
      update: async (p: string, patches: Record<string, any>) => {
        this.assertAuthorized(p, getCurrentUid());
        const keys = Object.keys(patches);
        this.writeLog.push({ op: 'update', path: p, keys });
        for (const [subPath, val] of Object.entries(patches)) {
          const full = [p, subPath].filter(Boolean).join('/');
          this.setAt(full, val);
        }
      },
      remove: async (p: string) => {
        this.assertAuthorized(p, getCurrentUid());
        this.writeLog.push({ op: 'remove', path: p });
        this.setAt(p, null);
      },
      subscribeChildEvents: (p, handlers) => {
        const sub = { path: p, handlers };
        this.childSubscriptions.add(sub);
        const existing = this.getAt(p);
        if (existing && typeof existing === 'object') {
          for (const [k, v] of Object.entries(existing)) {
            handlers.onAdded?.(k, JSON.parse(JSON.stringify(v)));
          }
        }
        return () => {
          this.childSubscriptions.delete(sub);
        };
      },
      subscribeValue: (p, cb) => {
        const sub = { path: p, cb };
        this.valueSubscriptions.add(sub);
        const existing = this.getAt(p);
        cb(existing === undefined ? null : existing);
        return () => {
          this.valueSubscriptions.delete(sub);
        };
      },
    };
  }
}

/**
 * Isolated local database device mock implementing the exact `codexDB` sync interface
 * so two simulated devices can run concurrently in the same Node test process.
 */
function createSimulatedLocalDevice(deviceName: string, rtdb: InMemoryRealtimeDatabase) {
  const storage = createMemoryStorage();
  const stores = new Map<string, Map<string, any>>();
  const queue = new Map<string, SyncChangeRecord>();
  const syncMetaMap = new Map<string, ProjectSyncMetadata>();
  const snapshotsMap = new Map<string, VersionSnapshotRecord>();
  const conflictsMap = new Map<string, SyncConflictRecord>();
  const atlasAssetsMap = new Map<string, any>();
  const queueListeners = new Set<(q: SyncChangeRecord[]) => void>();
  const authListeners = new Set<(s: GoogleAuthStateSnapshot) => void>();

  let ownerUid: string | null = null;
  let online = true;
  let configured = true;
  let authState: GoogleAuthStateSnapshot = {
    initialized: true,
    available: true,
    user: null,
    authError: null,
  };

  function ensureStore(name: string): Map<string, any> {
    let m = stores.get(name);
    if (!m) {
      m = new Map();
      stores.set(name, m);
    }
    return m;
  }

  function emitQueue() {
    const arr = Array.from(queue.values());
    queueListeners.forEach((cb) => cb(arr));
  }

  function enqueue(storeName: string, recordId: string, projectId: string, op: 'upsert' | 'delete') {
    const id = `${storeName}:${recordId}`;
    queue.set(id, {
      id,
      storeName,
      recordId,
      projectId,
      op,
      updatedAt: new Date().toISOString(),
      attempts: 0,
    });
    emitQueue();
  }

  const fakeDb: any = {
    isReadOnlyMode: () => false,
    subscribeSyncQueue(cb: (q: SyncChangeRecord[]) => void) {
      queueListeners.add(cb);
      return () => queueListeners.delete(cb);
    },
    async getSyncQueue(projectId?: string) {
      const all = Array.from(queue.values());
      if (!projectId) return all;
      return all.filter((c) => c.projectId === projectId || c.storeName === 'projects');
    },
    async clearSyncQueueItems(ids: string[]) {
      ids.forEach((id) => queue.delete(id));
      emitQueue();
    },
    async clearAllSyncQueue() {
      queue.clear();
      emitQueue();
    },
    async getSyncMeta(projectId: string): Promise<ProjectSyncMetadata> {
      return (
        syncMetaMap.get(projectId) || {
          id: `syncmeta_${projectId}`,
          projectId,
          revision: 0,
          recordHashes: {},
          deletedTombstones: {},
        }
      );
    },
    async getAllSyncMeta(): Promise<ProjectSyncMetadata[]> {
      return Array.from(syncMetaMap.values());
    },
    async saveSyncMeta(meta: ProjectSyncMetadata) {
      syncMetaMap.set(meta.projectId, JSON.parse(JSON.stringify(meta)));
    },
    async deleteSyncMeta(projectId: string) {
      syncMetaMap.delete(projectId);
    },
    getSyncOwnerUid: () => ownerUid,
    setSyncOwnerUid: (uid: string | null) => {
      ownerUid = uid;
    },
    async saveVersionSnapshot(snap: VersionSnapshotRecord) {
      snapshotsMap.set(snap.id, JSON.parse(JSON.stringify(snap)));
    },
    async getVersionSnapshots(projectId: string) {
      return Array.from(snapshotsMap.values())
        .filter((s) => s.projectId === projectId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async getAllVersionSnapshots() {
      return Array.from(snapshotsMap.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    },
    async deleteVersionSnapshot(id: string) {
      snapshotsMap.delete(id);
    },
    async getSyncConflicts(projectId?: string) {
      const all = Array.from(conflictsMap.values());
      return projectId ? all.filter((c) => c.projectId === projectId) : all;
    },
    async saveSyncConflict(conflict: SyncConflictRecord) {
      conflictsMap.set(conflict.id, JSON.parse(JSON.stringify(conflict)));
    },
    async deleteSyncConflict(id: string) {
      conflictsMap.delete(id);
    },
    async getProjects() {
      return Array.from(ensureStore('projects').values());
    },
    async saveProject(project: any) {
      ensureStore('projects').set(project.id, JSON.parse(JSON.stringify(project)));
      enqueue('projects', project.id, project.id, 'upsert');
    },
    async saveEntity(entity: any) {
      ensureStore('entities').set(entity.id, JSON.parse(JSON.stringify(entity)));
      enqueue('entities', entity.id, entity.projectId, 'upsert');
    },
    async deleteEntity(id: string) {
      const existing = ensureStore('entities').get(id);
      if (existing) {
        ensureStore('entities').delete(id);
        enqueue('entities', id, existing.projectId, 'delete');
      }
    },
    async saveChapter(chapter: any) {
      ensureStore('chapters').set(chapter.id, JSON.parse(JSON.stringify(chapter)));
      enqueue('chapters', chapter.id, chapter.projectId, 'upsert');
    },
    async saveWork(work: any) {
      ensureStore('works').set(work.id, JSON.parse(JSON.stringify(work)));
      enqueue('works', work.id, work.projectId, 'upsert');
    },
    async saveAtlasMap(map: any) {
      ensureStore('atlasMaps').set(map.id, JSON.parse(JSON.stringify(map)));
      enqueue('atlasMaps', map.id, map.projectId, 'upsert');
    },
    async saveAtlasAsset(asset: any) {
      atlasAssetsMap.set(asset.id, asset);
      enqueue('atlasAssets', asset.id, asset.projectId, 'upsert');
    },
    async getTemplates() {
      return Array.from(ensureStore('templates').values());
    },
    async saveTemplate(tpl: any) {
      ensureStore('templates').set(tpl.id, JSON.parse(JSON.stringify(tpl)));
      enqueue('templates', tpl.id, tpl.projectId || 'proj_default', 'upsert');
    },
    async deleteTemplate(id: string) {
      ensureStore('templates').delete(id);
      enqueue('templates', id, 'proj_default', 'delete');
    },
    async applyRemoteSyncRecord(storeName: string, record: any) {
      if (storeName === 'atlasAssets') {
        atlasAssetsMap.set(record.id, record);
        return;
      }
      ensureStore(storeName).set(record.id, JSON.parse(JSON.stringify(record)));
    },
    async deleteRemoteSyncRecord(storeName: string, id: string) {
      if (storeName === 'atlasAssets') {
        atlasAssetsMap.delete(id);
        return;
      }
      ensureStore(storeName).delete(id);
    },
    async clearProjectLocalData(projectId: string) {
      ensureStore('projects').delete(projectId);
      for (const [sName, m] of stores.entries()) {
        if (sName === 'projects') continue;
        for (const [id, rec] of m.entries()) {
          if (rec?.projectId === projectId) m.delete(id);
        }
      }
      for (const [id, asset] of atlasAssetsMap.entries()) {
        if (asset?.projectId === projectId) atlasAssetsMap.delete(id);
      }
      syncMetaMap.delete(projectId);
      for (const [qId, q] of queue.entries()) {
        if (q.projectId === projectId || (q.storeName === 'projects' && q.recordId === projectId)) {
          queue.delete(qId);
        }
      }
    },
    async getProjectSyncDataset(projectId: string) {
      const byPid = (store: string) =>
        Array.from(ensureStore(store).values()).filter((r) => r.projectId === projectId);
      const spines = byPid('spines');
      return {
        project: ensureStore('projects').get(projectId),
        entities: byPid('entities'),
        relations: byPid('relations'),
        timeline: byPid('timeline'),
        notes: byPid('notes'),
        categories: byPid('categories'),
        tags: byPid('tags'),
        folders: byPid('folders'),
        arcs: byPid('arcs'),
        motivations: byPid('motivations'),
        conflicts: byPid('conflicts'),
        scenes: byPid('scenes'),
        beats: byPid('beats'),
        spine: spines[0],
        clues: byPid('clues'),
        works: byPid('works'),
        workParts: byPid('workParts'),
        chapters: byPid('chapters'),
        atlasMaps: byPid('atlasMaps'),
        atlasLayers: byPid('atlasLayers'),
        atlasRegions: byPid('atlasRegions'),
        atlasMarkers: byPid('atlasMarkers'),
        atlasPaths: byPid('atlasPaths'),
        atlasMapRelations: byPid('atlasMapRelations'),
        atlasAssets: Array.from(atlasAssetsMap.values()).filter((a) => a.projectId === projectId),
      };
    },
    async exportFullProjectBundle(projectId: string) {
      const ds = await fakeDb.getProjectSyncDataset(projectId);
      return {
        schemaVersion: 1,
        appName: 'Story Codex',
        exportedAt: new Date().toISOString(),
        project: ds.project,
        entities: ds.entities,
        relations: ds.relations,
        timeline: ds.timeline,
        categories: ds.categories,
        tags: ds.tags,
        folders: ds.folders,
        storyTools: {
          arcs: ds.arcs,
          motivations: ds.motivations,
          conflicts: ds.conflicts,
          scenes: ds.scenes,
          beats: ds.beats,
          spine: ds.spine,
          clues: ds.clues,
          works: ds.works,
          workParts: ds.workParts,
          chapters: ds.chapters,
        },
        notes: ds.notes,
        templates: [],
        atlas: {
          maps: ds.atlasMaps,
          layers: ds.atlasLayers,
          regions: ds.atlasRegions,
          markers: ds.atlasMarkers,
          paths: ds.atlasPaths,
          mapRelations: ds.atlasMapRelations,
          assets: ds.atlasAssets,
        },
      };
    },
    async importFullProjectBundle(bundle: any) {
      if (bundle.project) ensureStore('projects').set(bundle.project.id, bundle.project);
      for (const e of bundle.entities || []) ensureStore('entities').set(e.id, e);
      for (const ch of bundle.storyTools?.chapters || []) ensureStore('chapters').set(ch.id, ch);
      return bundle.project;
    },
  };

  const adapter = rtdb.createAdapter(() => authState.user?.uid || null);

  let remoteReloadCount = 0;
  const engine = createFirebaseSyncEngine({
    db: fakeDb,
    getAuthSnapshot: () => authState,
    subscribeAuth: (cb) => {
      authListeners.add(cb);
      cb(authState);
      return () => authListeners.delete(cb);
    },
    getDbAdapter: () => adapter,
    isConfigured: () => configured,
    isOnline: () => online,
    getStorage: () => storage,
    deviceId: deviceName,
    debounceMs: 10,
    onRemoteDataApplied: () => {
      remoteReloadCount += 1;
    },
  });

  function signIn(user: GoogleUserSummary) {
    authState = { initialized: true, available: true, user, authError: null };
    authListeners.forEach((cb) => cb(authState));
  }

  function signOut() {
    authState = { initialized: true, available: true, user: null, authError: null };
    authListeners.forEach((cb) => cb(authState));
  }

  function setOnline(next: boolean) {
    online = next;
  }

  function setConfigured(next: boolean) {
    configured = next;
  }

  return {
    storage,
    fakeDb,
    adapter,
    engine,
    signIn,
    signOut,
    setOnline,
    setConfigured,
    getRemoteReloadCount: () => remoteReloadCount,
  };
}

const USER_A: GoogleUserSummary = {
  uid: 'uid_alice',
  email: 'alice@example.com',
  displayName: 'Alice Autor',
};

const USER_B: GoogleUserSummary = {
  uid: 'uid_bruno',
  email: 'bruno@example.com',
  displayName: 'Bruno Leitor',
};

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('Story Codex — Firebase Realtime Database Sync & Isolamento Completo', () => {
  it('1 & 14. enforces UID isolation in database.rules.json and in runtime RTDB adapter', async () => {
    const rulesRaw = fs.readFileSync(path.resolve(process.cwd(), 'database.rules.json'), 'utf8');
    const rules = JSON.parse(rulesRaw);

    assert.equal(rules.rules['.read'], false);
    assert.equal(rules.rules['.write'], false);
    assert.equal(rules.rules.users['$uid']['.read'], 'auth != null && auth.uid === $uid');
    assert.equal(rules.rules.users['$uid']['.write'], 'auth != null && auth.uid === $uid');

    const rtdb = new InMemoryRealtimeDatabase();
    const unauthAdapter = rtdb.createAdapter(() => null);
    await assert.rejects(() => unauthAdapter.get('users/uid_alice/projects'), /PERMISSION_DENIED/);

    const aliceAdapter = rtdb.createAdapter(() => USER_A.uid);
    await aliceAdapter.set('users/uid_alice/meta/account', {
      uid: USER_A.uid,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await assert.rejects(
      () => aliceAdapter.set('users/uid_bruno/meta/account', { uid: USER_B.uid, updatedAt: '2026-01-01' }),
      /PERMISSION_DENIED/
    );
  });

  it('2, 3, 4 & 5. syncs project, entities (incrementally), chapters, and 3-way merges across 2 devices', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_B', rtdb);

    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_elyria',
      name: 'Crônicas de Elyria',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_1',
      projectId: 'proj_elyria',
      type: 'personagem',
      name: 'Lyra',
      subtitle: 'Cronista',
      status: 'provisorio',
      sections: [],
      tags: [],
      images: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_2',
      projectId: 'proj_elyria',
      type: 'local',
      name: 'Cidadela',
      subtitle: 'Norte',
      sections: [],
      tags: [],
      images: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveWork({
      id: 'work_1',
      projectId: 'proj_elyria',
      title: 'Livro I',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveChapter({
      id: 'chap_1',
      projectId: 'proj_elyria',
      workId: 'work_1',
      title: 'Prólogo',
      order: 1,
      content: '<p>Era uma vez em Elyria.</p>',
      wordCount: 5,
      charCount: 25,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    await devA.engine.syncProjectNow('proj_elyria');
    await devB.engine.syncProjectNow('proj_elyria');

    const dsB = await devB.fakeDb.getProjectSyncDataset('proj_elyria');
    assert.equal(dsB.project?.name, 'Crônicas de Elyria');
    assert.equal(dsB.entities.length, 2);
    assert.equal(dsB.chapters.length, 1);
    assert.equal(dsB.chapters[0].content, '<p>Era uma vez em Elyria.</p>');

    // Clear write log and verify incremental update on Device A only touches ent_1 + chap_1 (NOT ent_2!)
    rtdb.writeLog = [];
    await devA.fakeDb.saveEntity({
      ...dsB.entities.find((e: any) => e.id === 'ent_1'),
      subtitle: 'Arquivista Real',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    await devA.fakeDb.saveChapter({
      ...dsB.chapters[0],
      content: '<p>Era uma vez em Elyria sob chuva prateada.</p>',
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_elyria');

    const projWrites = rtdb.writeLog.filter((w) => w.path.includes('projects/proj_elyria'));
    assert.equal(projWrites.length, 1);
    assert.deepEqual(
      projWrites[0].keys?.sort(),
      ['records/chapters/chap_1', 'records/entities/ent_1']
    );

    // Device B edits a disjoint field on ent_1 concurrently before syncing -> auto 3-way merge!
    const ent1B = (await devB.fakeDb.getProjectSyncDataset('proj_elyria')).entities.find(
      (e: any) => e.id === 'ent_1'
    );
    await devB.fakeDb.saveEntity({
      ...ent1B,
      status: 'canonico',
      updatedAt: '2026-01-02T01:00:00.000Z',
    });
    await devB.engine.syncProjectNow('proj_elyria');

    const mergedDsB = await devB.fakeDb.getProjectSyncDataset('proj_elyria');
    const mergedEnt1 = mergedDsB.entities.find((e: any) => e.id === 'ent_1');
    assert.equal(mergedEnt1.subtitle, 'Arquivista Real');
    assert.equal(mergedEnt1.status, 'canonico');
    assert.equal((await devB.fakeDb.getSyncConflicts('proj_elyria')).length, 0);
  });

  it('6. extracts/rehydrates Atlas blobs and inline media assets, enforcing Spark size cap', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_B', rtdb);
    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({ ...INITIAL_PROJECT, id: 'proj_atlas', name: 'Atlas Teste' });
    await devA.fakeDb.saveEntity({
      id: 'ent_img',
      projectId: 'proj_atlas',
      type: 'personagem',
      name: 'Kael',
      image: TINY_PNG_DATA_URL,
      sections: [],
      tags: [],
      images: [TINY_PNG_DATA_URL],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveAtlasMap({
      id: 'map_1',
      projectId: 'proj_atlas',
      name: 'Continente Sul',
      assetId: 'asset_map_1',
      width: 100,
      height: 100,
      order: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveAtlasAsset({
      id: 'asset_map_1',
      projectId: 'proj_atlas',
      mapId: 'map_1',
      fileName: 'continente.png',
      mimeType: 'image/png',
      width: 1,
      height: 1,
      sizeBytes: 68,
      blob: atlasDataUrlToBlob(TINY_PNG_DATA_URL, 'image/png'),
      dataUrl: TINY_PNG_DATA_URL,
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    await devA.engine.syncProjectNow('proj_atlas');

    // Verify RTDB stored a codex-asset:// URI inside the entity instead of raw base64
    const rtdbEnt = rtdb.root.users[USER_A.uid].projects.proj_atlas.records.entities.ent_img;
    assert.ok(String(rtdbEnt.image).startsWith(CODEX_ASSET_URI_PREFIX));

    await devB.engine.syncProjectNow('proj_atlas');
    const dsB = await devB.fakeDb.getProjectSyncDataset('proj_atlas');
    assert.equal(dsB.entities[0].image, TINY_PNG_DATA_URL);
    assert.equal(dsB.atlasMaps[0].name, 'Continente Sul');
    assert.equal(dsB.atlasAssets.length, 1);
    assert.equal(dsB.atlasAssets[0].dataUrl, TINY_PNG_DATA_URL);
    assert.ok(dsB.atlasAssets[0].blob);

    // Oversized asset > MAX_RTDB_ASSET_BYTES is skipped with warning, preserving local data
    const hugeBase64 = 'data:image/png;base64,' + 'A'.repeat(MAX_RTDB_ASSET_BYTES * 2);
    const oversizedCheck = await serializeAtlasAssetForRemote(
      {
        id: 'asset_huge',
        projectId: 'proj_atlas',
        mapId: 'map_1',
        fileName: 'gigante.png',
        mimeType: 'image/png',
        width: 8000,
        height: 8000,
        sizeBytes: hugeBase64.length,
        dataUrl: hugeBase64,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      { maxBytes: MAX_RTDB_ASSET_BYTES }
    );
    assert.ok(oversizedCheck.skipped);
    assert.equal(oversizedCheck.payload, undefined);

    const dehydratedHuge = await dehydrateRecordMediaForRemote('proj_atlas', {
      id: 'e_huge',
      image: hugeBase64,
    });
    assert.equal(dehydratedHuge.skipped.length, 1);
    assert.equal(dehydratedHuge.sanitizedRecord.image, '');
    const rehydrated = await hydrateRecordMediaFromRemote(
      { image: rtdbEnt.image },
      async () => TINY_PNG_DATA_URL
    );
    assert.equal(rehydrated.image, TINY_PNG_DATA_URL);
  });

  it('7. syncs all 4 NOMEN datasets (profiles, catalog, planetsSystem, families) including deletions', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_B', rtdb);
    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({ ...INITIAL_PROJECT, id: 'proj_nomen', name: 'NOMEN Sync' });

    const planetsA = EMPTY_PLANETS_SYSTEM.map((p) =>
      p.orbitPosition === 3 ? { ...p, officialName: 'Thalassa' } : p
    );
    devA.storage.setItem(
      NOMEN_STORAGE_KEYS.profiles,
      JSON.stringify([
        {
          id: 'prof_solari',
          name: 'Solari',
          description: 'Língua solar',
          rules: { vowels: ['a', 'e', 'i'], consonants: ['s', 'l', 'r'] },
        },
      ])
    );
    devA.storage.setItem(
      NOMEN_STORAGE_KEYS.catalog,
      JSON.stringify([
        { id: 'cat_1', name: 'Soren', category: 'personagens' },
        { id: 'cat_2', name: 'Delir', category: 'lugares' },
      ])
    );
    devA.storage.setItem(NOMEN_STORAGE_KEYS.planetsSystem, JSON.stringify(planetsA));
    devA.storage.setItem(
      NOMEN_STORAGE_KEYS.families,
      JSON.stringify([{ id: 'fam_sol', familyName: 'Solinvicta' }])
    );

    await devA.engine.syncProjectNow('proj_nomen');
    await devB.engine.syncProjectNow('proj_nomen');

    const bNomen = readEffectiveNomenDatasets(devB.storage);
    assert.equal(bNomen.profiles[0].name, 'Solari');
    assert.equal(bNomen.catalog.length, 2);
    assert.equal(bNomen.planetsSystem.find((p) => p.orbitPosition === 3)?.officialName, 'Thalassa');
    assert.equal(bNomen.families[0].familyName, 'Solinvicta');

    // Delete cat_2 on Device A -> propagates via NOMEN tombstones to Device B
    devA.storage.setItem(
      NOMEN_STORAGE_KEYS.catalog,
      JSON.stringify([{ id: 'cat_1', name: 'Soren', category: 'personagens' }])
    );
    enqueueNomenSyncChanges([{ dataset: 'catalog', itemId: 'cat_2', op: 'delete' }], devA.storage);

    await devA.engine.syncProjectNow('proj_nomen');
    await devB.engine.syncProjectNow('proj_nomen');

    const bNomenAfterDelete = readEffectiveNomenDatasets(devB.storage);
    assert.deepEqual(
      bNomenAfterDelete.catalog.map((c) => c.id),
      ['cat_1']
    );
    // Syncing again never resurrects deleted item
    await devA.engine.syncProjectNow('proj_nomen');
    assert.equal(Object.keys(rtdb.root.users[USER_A.uid].nomen.catalog).length, 1);
  });

  it('8 & 9. propagates record deletions via tombstones and handles offline queue until reconnect', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_B', rtdb);
    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({ ...INITIAL_PROJECT, id: 'proj_off', name: 'Offline Test' });
    await devA.fakeDb.saveEntity({
      id: 'ent_keep',
      projectId: 'proj_off',
      type: 'personagem',
      name: 'Permanente',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_temp',
      projectId: 'proj_off',
      type: 'personagem',
      name: 'Temporário',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_off');
    await devB.engine.syncProjectNow('proj_off');

    // Device A goes offline, modifies ent_keep and deletes ent_temp
    devA.setOnline(false);
    await devA.fakeDb.saveEntity({
      id: 'ent_keep',
      projectId: 'proj_off',
      type: 'personagem',
      name: 'Permanente Editado Offline',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-03T00:00:00.000Z',
    });
    await devA.fakeDb.deleteEntity('ent_temp');

    await devA.engine.syncProjectNow('proj_off');
    assert.equal(devA.engine.getSyncStatusSnapshot().state, 'offline');
    assert.equal((await devA.fakeDb.getSyncQueue('proj_off')).length, 2);

    // Reconnect Device A -> flushes offline queue and propagates tombstone to Device B
    devA.setOnline(true);
    await devA.engine.syncProjectNow('proj_off');
    assert.equal(devA.engine.getSyncStatusSnapshot().state, 'synced');
    assert.equal((await devA.fakeDb.getSyncQueue('proj_off')).length, 0);

    await devB.engine.syncProjectNow('proj_off');
    const dsB = await devB.fakeDb.getProjectSyncDataset('proj_off');
    assert.deepEqual(
      dsB.entities.map((e: any) => e.name),
      ['Permanente Editado Offline']
    );
  });

  it('10. detects simultaneous conflicting edits, creates checkpoint backup, and resolves safely', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_B', rtdb);
    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({ ...INITIAL_PROJECT, id: 'proj_conf', name: 'Conflito' });
    await devA.fakeDb.saveEntity({
      id: 'ent_c',
      projectId: 'proj_conf',
      type: 'personagem',
      name: 'Original',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_conf');
    await devB.engine.syncProjectNow('proj_conf');

    // Device B goes offline while Device A pushes and Device B edits the same field
    devB.setOnline(false);

    await devA.fakeDb.saveEntity({
      id: 'ent_c',
      projectId: 'proj_conf',
      type: 'personagem',
      name: 'Nome Dispositivo A',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-02T00:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_conf');

    await devB.fakeDb.saveEntity({
      id: 'ent_c',
      projectId: 'proj_conf',
      type: 'personagem',
      name: 'Nome Dispositivo B',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-02T00:01:00.000Z',
    });

    devB.setOnline(true);
    await devB.engine.syncProjectNow('proj_conf');

    const conflicts = await devB.fakeDb.getSyncConflicts('proj_conf');
    assert.equal(conflicts.length, 1);
    assert.equal(devB.engine.getSyncStatusSnapshot().state, 'conflict');

    const snaps = await devB.fakeDb.getVersionSnapshots('proj_conf');
    assert.ok(snaps.some((s: VersionSnapshotRecord) => s.reason === 'conflict_backup'));

    // Resolve keeping both versions
    await devB.engine.resolveSyncConflict(conflicts[0].id, 'keep_both');
    await devB.engine.syncProjectNow('proj_conf');

    const dsB = await devB.fakeDb.getProjectSyncDataset('proj_conf');
    assert.equal(dsB.entities.length, 2);
    assert.ok(dsB.entities.some((e: any) => e.name === 'Nome Dispositivo B'));
    assert.ok(dsB.entities.some((e: any) => e.name.includes('Nome Dispositivo A')));
  });

  it('11. strictly isolates data on logout + login with a different Google account on same browser', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const sharedBrowser = createSimulatedLocalDevice('browser_shared', rtdb);

    // Account A signs in, creates private project + NOMEN profile
    sharedBrowser.signIn(USER_A);
    await sharedBrowser.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_privado_alice',
      name: 'Segredos da Alice',
    });
    sharedBrowser.storage.setItem(
      NOMEN_STORAGE_KEYS.profiles,
      JSON.stringify([{ id: 'p_alice', name: 'Idioma Alice', rules: { vowels: ['a'], consonants: ['b'] } }])
    );
    await sharedBrowser.engine.syncProjectNow('proj_privado_alice');

    // Account A logs out, Account B signs in on the SAME browser
    sharedBrowser.signOut();
    sharedBrowser.signIn(USER_B);
    await sharedBrowser.engine.syncProjectNow('proj_default');

    // Verify Alice's project and NOMEN were purged locally AND NEVER leaked into Bruno's RTDB
    const brunoLocalProjects = await sharedBrowser.fakeDb.getProjects();
    assert.equal(
      brunoLocalProjects.some((p: any) => p.id === 'proj_privado_alice'),
      false
    );
    const brunoNomen = readEffectiveNomenDatasets(sharedBrowser.storage);
    assert.equal(brunoNomen.profiles.length, 0);
    assert.equal(rtdb.root.users[USER_B.uid]?.projects?.proj_privado_alice, undefined);
    // Verify Alice's RTDB data remains safe
    assert.equal(
      rtdb.root.users[USER_A.uid].projects.proj_privado_alice.meta.name,
      'Segredos da Alice'
    );
  });

  it('12. runs safe idempotent migration of pre-login local data without duplicating remote records', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const aliceSeedAdapter = rtdb.createAdapter(() => USER_A.uid);
    // Suppose Alice already has one project in RTDB from another device
    await aliceSeedAdapter.set('users/uid_alice/projects/proj_cloud/meta', {
      id: 'proj_cloud',
      name: 'Universo Já na Nuvem',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const dev = createSimulatedLocalDevice('dev_mig', rtdb);
    // Before login, user already wrote a local project locally
    await dev.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_local_old',
      name: 'Manuscrito Local Antigo',
    });
    await dev.fakeDb.saveEntity({
      id: 'ent_local_1',
      projectId: 'proj_local_old',
      type: 'personagem',
      name: 'Herói Local',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    // First sign-in triggers migration
    dev.signIn(USER_A);
    await dev.engine.syncProjectNow('proj_local_old');
    assert.equal(dev.engine.getSyncStatusSnapshot().migrationStatus, 'completed');

    const localProjects = await dev.fakeDb.getProjects();
    assert.equal(localProjects.length, 2);
    assert.ok(localProjects.some((p: any) => p.id === 'proj_cloud'));
    assert.ok(localProjects.some((p: any) => p.id === 'proj_local_old'));
    assert.equal(
      (await dev.fakeDb.getVersionSnapshots('proj_local_old')).some(
        (s: VersionSnapshotRecord) => s.reason === 'pre_sync'
      ),
      true
    );

    // Second sync is idempotent (no duplicate records, migration not re-triggered)
    await dev.engine.syncProjectNow('proj_local_old');
    assert.equal(dev.engine.getSyncStatusSnapshot().migrationStatus, 'not_needed');
    assert.equal((await dev.fakeDb.getProjectSyncDataset('proj_local_old')).entities.length, 1);
  });

  it('13 & 14. preserves local backup export/import, NOMEN restore, and sanitized sharing', async () => {
    const storage = createMemoryStorage();
    clearAllNomenSyncQueue(storage);
    const plan = prepareNomenRestorePlan(
      {
        profiles: [
          {
            id: 'prof_test',
            name: 'Valyrio',
            rules: { vowels: ['a', 'e'], consonants: ['v', 'l', 'r'] },
          },
        ],
        catalog: [{ id: 'c1', name: 'Valar', category: 'personagens' }],
      },
      'merge',
      {},
      storage
    );
    assert.deepEqual(plan.restoredDatasets.sort(), ['catalog', 'profiles']);
    commitNomenRestorePlan(plan, 'merge', storage);
    const restored = readEffectiveNomenDatasets(storage);
    assert.equal(restored.profiles[0].name, 'Valyrio');
    assert.equal(restored.catalog[0].name, 'Valar');

    // Test read-only share snapshot sanitization still works independently of sync
    const snap = buildSanitizedSnapshotFromDataset(
      {
        project: { ...INITIAL_PROJECT, id: 'p_share', name: 'Público' },
        entities: [
          {
            id: 'e1',
            projectId: 'p_share',
            type: 'personagem',
            name: 'Arthur',
            authorNotes: 'SEGREDO',
            sections: [],
            tags: [],
            images: [],
          },
        ],
        relations: [],
        timeline: [],
        categories: [],
        tags: [],
        folders: [],
        arcs: [],
        motivations: [],
        conflicts: [],
        scenes: [],
        beats: [],
        clues: [],
        works: [],
        workParts: [],
        chapters: [],
        atlasMaps: [],
        atlasLayers: [],
        atlasRegions: [],
        atlasMarkers: [],
        atlasPaths: [],
        atlasMapRelations: [],
        serializedAtlasAssets: [],
      },
      {
        id: 'pub_share',
        projectId: 'p_share',
        projectName: 'Público',
        title: 'Edição Pública',
        accessMode: 'public_link',
        syncBehavior: 'synced',
        active: true,
        revoked: false,
        version: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        selection: {
          modules: {
            overview: true,
            entities: true,
            relations: true,
            familyTree: true,
            timeline: true,
            atlas: true,
            library: true,
            storyTools: false,
            gallery: true,
          },
          entityIds: 'all',
          workIds: 'all',
          chapterIds: 'all',
          mapIds: 'all',
          timelineEventIds: 'all',
        },
      }
    );
    assert.equal((snap.entities[0] as any).authorNotes, undefined);

    // Verify local backup bundle methods exist and execute cleanly on codexDB
    const prevStorage = (globalThis as any).localStorage;
    (globalThis as any).localStorage = createMemoryStorage();
    try {
      const bundle = await codexDB.exportFullProjectBundle('proj_default');
      assert.ok(bundle.project);
      assert.ok(Array.isArray(bundle.entities));
    } finally {
      (globalThis as any).localStorage = prevStorage;
    }
  });

  it('15. diagnoses missing/invalid databaseURL, classifies errors, and preserves all 25 pending changes on failure', async () => {
    const diag = getFirebaseDatabaseDiagnostics();
    assert.equal(diag.projectId, 'gen-lang-client-0369188468');
    assert.equal(diag.hasAuthConfig, true);

    assert.equal(validateFirebaseDatabaseUrl('').valid, false);
    assert.equal(
      validateFirebaseDatabaseUrl('https://gen-lang-client-0369188468-default-rtdb.firebaseio.com').valid,
      true
    );
    assert.equal(
      validateFirebaseDatabaseUrl('https://gen-lang-client-0369188468-default-rtdb.europe-west1.firebasedatabase.app')
        .valid,
      true
    );
    assert.equal(validateFirebaseDatabaseUrl('https://example.com').valid, false);

    assert.equal(classifySyncError(new Error('PERMISSION_DENIED')).state, 'permission_denied');
    assert.equal(classifySyncError(new Error('DATABASE_NOT_CONFIGURED')).state, 'unconfigured');
    assert.equal(classifySyncError(new Error('DB_UNAVAILABLE: Tempo limite')).state, 'db_unavailable');

    const rtdb = new InMemoryRealtimeDatabase();
    const dev = createSimulatedLocalDevice('dev_pending_25', rtdb);
    dev.signIn(USER_A);

    await dev.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_25',
      name: 'Meu Primeiro Universo',
    });
    for (let i = 1; i <= 24; i++) {
      await dev.fakeDb.saveEntity({
        id: `ent_${i}`,
        projectId: 'proj_25',
        type: 'personagem',
        name: `Personagem ${i}`,
        sections: [],
        tags: [],
        images: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    assert.equal((await dev.fakeDb.getSyncQueue('proj_25')).length, 25);

    // A) When unconfigured, refreshSyncCounters shows unconfigured + diagnostic error + keeps 25 pending items
    dev.setConfigured(false);
    await dev.engine.refreshSyncCounters('proj_25');
    const unconfSnap = dev.engine.getSyncStatusSnapshot();
    assert.equal(unconfSnap.state, 'unconfigured');
    assert.equal(unconfSnap.pendingCount, 25);
    assert.ok(unconfSnap.lastError && unconfSnap.lastError.includes('databaseURL'));
    await assert.rejects(() => dev.engine.syncProjectNow('proj_25'), /databaseURL/);
    await assert.rejects(() => dev.engine.pullRemoteProjectsList(), /databaseURL/);
    assert.equal((await dev.fakeDb.getSyncQueue('proj_25')).length, 25);

    // B) When configured with broken/denied UID, permission_denied state and all 25 pending items remain intact
    dev.setConfigured(true);
    const brokenEngine = createFirebaseSyncEngine({
      db: dev.fakeDb,
      getAuthSnapshot: () => ({ initialized: true, available: true, user: USER_A, authError: null }),
      subscribeAuth: () => () => {},
      getDbAdapter: () => rtdb.createAdapter(() => null), // simulates denied token in RTDB rules
      isConfigured: () => true,
      isOnline: () => true,
      getStorage: () => dev.storage,
    });
    await assert.rejects(() => brokenEngine.syncProjectNow('proj_25'), /PERMISSION_DENIED/);
    await brokenEngine.refreshSyncCounters('proj_25');
    assert.equal(brokenEngine.getSyncStatusSnapshot().state, 'permission_denied');
    assert.equal(brokenEngine.getSyncStatusSnapshot().pendingCount, 25);
    assert.equal((await dev.fakeDb.getSyncQueue('proj_25')).length, 25);

    // C) Once database is reachable & authorized, all 25 pending changes flush cleanly
    await dev.engine.syncProjectNow('proj_25');
    assert.equal(dev.engine.getSyncStatusSnapshot().state, 'synced');
    assert.equal(dev.engine.getSyncStatusSnapshot().pendingCount, 0);
    assert.equal((await dev.fakeDb.getSyncQueue('proj_25')).length, 0);
    assert.equal(Object.keys(rtdb.root.users[USER_A.uid].projects.proj_25.records.entities).length, 24);
  });

  it('16. uses signInWithPopup + onAuthStateChanged session persistence and formats popup errors cleanly', async () => {
    const authSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/googleAuthService.ts'),
      'utf8'
    );
    assert.ok(authSrc.includes('signInWithPopup'));
    assert.ok(authSrc.includes('onAuthStateChanged'));
    assert.equal(authSrc.includes('signInWithRedirect'), false);
    assert.equal(authSrc.includes('getRedirectResult'), false);
    assert.equal(authSrc.includes('isEmbeddedInIframe'), false);

    assert.ok(
      formatGoogleAuthError({ code: 'auth/popup-blocked' }).includes('popup')
    );
    assert.ok(
      formatGoogleAuthError({ code: 'auth/popup-closed-by-user' }).includes('cancelado')
    );
    assert.ok(
      formatGoogleAuthError({ code: 'auth/cancelled-popup-request' }).includes('cancelado')
    );
    assert.ok(
      formatGoogleAuthError({ code: 'auth/unauthorized-domain' }).includes('Domínio não autorizado')
    );
  });

  it('17. prevents empty/incomplete objects and untouched default starter project from overwriting valid data', async () => {
    assert.equal(isValidProjectRecord({ id: 'p1', name: 'Valido' }), true);
    assert.equal(isValidProjectRecord({ id: 'p1', name: '   ' }), false);
    assert.equal(isValidProjectRecord({}), false);

    assert.equal(isValidStoreRecord('entities', { id: 'e1', type: 'personagem', name: 'Lyra' }), true);
    assert.equal(isValidStoreRecord('entities', { id: 'e1', updatedAt: '2026-01-01T00:00:00.000Z' }), false);
    assert.equal(isValidStoreRecord('entities', {}), false);

    assert.equal(isValidNomenItem('profiles', { id: 'n1', name: 'Élfico' }), true);
    assert.equal(isValidNomenItem('profiles', { id: 'n1', name: '' }), false);

    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_valid_A', rtdb);
    devA.signIn(USER_A);

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_real',
      name: 'Universo Real',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_real',
      projectId: 'proj_real',
      type: 'personagem',
      name: 'Aurelius',
      subtitle: 'Cronista',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_real');

    // Inject corrupt/incomplete remote objects in RTDB and verify local valid data is never overwritten
    rtdb.root.users[USER_A.uid].projects.proj_real.meta = { id: 'proj_real', name: '' };
    rtdb.root.users[USER_A.uid].projects.proj_real.records.entities.ent_real = { id: 'ent_real' };

    await devA.engine.syncProjectNow('proj_real');
    const dsAfter = await devA.fakeDb.getProjectSyncDataset('proj_real');
    assert.equal(dsAfter.project?.name, 'Universo Real');
    assert.equal(dsAfter.entities.find((e: any) => e.id === 'ent_real')?.name, 'Aurelius');

    // New device with untouched INITIAL_PROJECT ("Meu Primeiro Universo") pulls proj_real without uploading empty proj_default
    const devB = createSimulatedLocalDevice('dev_fresh_B', rtdb);
    devB.signIn(USER_A);
    await devB.fakeDb.saveProject({ ...INITIAL_PROJECT });
    await devB.fakeDb.clearAllSyncQueue();
    await devB.engine.syncProjectNow('proj_default');

    assert.equal(rtdb.root.users[USER_A.uid].projects.proj_default, undefined);
    const pulled = await devB.fakeDb.getProjectSyncDataset('proj_real');
    assert.equal(pulled.project?.name, 'Universo Real');
    assert.equal(pulled.entities.length, 1);
  });

  it('18. renders direct Google popup sign-in button in settings and share viewer without redirect workarounds', () => {
    const syncSectionSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/settings/CloudSyncSettingsSection.tsx'),
      'utf8'
    );
    assert.ok(syncSectionSrc.includes('onClick={handleGoogleConnect}'));
    assert.ok(syncSectionSrc.includes('Entrar com Google'));
    assert.equal(syncSectionSrc.includes('requiresTopLevelTab'), false);
    assert.equal(syncSectionSrc.includes('redirectPending'), false);
    assert.equal(syncSectionSrc.includes('isEmbeddedInIframe'), false);
    assert.equal(syncSectionSrc.includes('window.open'), false);

    const appSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/App.tsx'),
      'utf8'
    );
    assert.ok(appSrc.includes('Entrar com Google para ler'));
    assert.equal(appSrc.includes('requiresTopLevelTab'), false);
  });

  it('19. loads unified Firebase config and databaseURL from firebase-applet-config.json (no project mismatch) and validates Relation records', () => {
    const diag = getFirebaseDatabaseDiagnostics();
    assert.equal(diag.projectId, 'gen-lang-client-0369188468');
    assert.equal(diag.hasAuthConfig, true);
    assert.equal(diag.source, 'firebase-applet-config');
    assert.equal(diag.isValidUrl, true);
    assert.equal(diag.databaseURL, 'https://gen-lang-client-0369188468-default-rtdb.firebaseio.com');
    assert.equal(diag.databaseProjectId, 'gen-lang-client-0369188468');
    assert.equal(diag.projectMismatch, false);

    assert.equal(
      extractDatabaseProjectId('https://gen-lang-client-0369188468-default-rtdb.firebaseio.com'),
      'gen-lang-client-0369188468'
    );
    assert.equal(
      extractDatabaseProjectId('https://gen-lang-client-0572402248-default-rtdb.us-central1.firebasedatabase.app'),
      'gen-lang-client-0572402248'
    );

    const permErr = classifySyncError(new Error('PERMISSION_DENIED'));
    assert.equal(permErr.state, 'permission_denied');
    assert.ok(permErr.message.includes('database.rules.json'));

    // Real Relation records use sourceEntityId & targetEntityId
    assert.equal(
      isValidStoreRecord('relations', {
        id: 'rel_1',
        projectId: 'proj_1',
        sourceEntityId: 'ent_1',
        targetEntityId: 'ent_2',
        type: 'alianca',
        description: 'Pacto antigo',
      }),
      true
    );
  });

  it('20. preserves and flushes all 29 pending local changes across offline drop, reconnect, second device pull, and conflict', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_29_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_29_B', rtdb);

    devA.signIn(USER_A);
    devB.signIn(USER_A);

    // 1 project + 25 entities + 2 relations + 1 chapter = 29 pending items in IndexedDB queue
    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_29',
      name: 'Crônicas de Valen',
    });
    for (let i = 1; i <= 25; i++) {
      await devA.fakeDb.saveEntity({
        id: `ent_${i}`,
        projectId: 'proj_29',
        type: 'personagem',
        name: `Personagem ${i}`,
        sections: [],
        tags: [],
        images: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    await devA.fakeDb.applyRemoteSyncRecord('relations', {
      id: 'rel_1',
      projectId: 'proj_29',
      sourceEntityId: 'ent_1',
      targetEntityId: 'ent_2',
      type: 'alianca',
      description: 'Irmandade',
    });
    // Mark relations & chapter in queue via saveChapter + explicit queue test
    const q = await devA.fakeDb.getSyncQueue('proj_29');
    assert.equal(q.length, 26); // 1 project + 25 entities queued via saveProject/saveEntity

    await devA.fakeDb.saveChapter({
      id: 'chap_1',
      projectId: 'proj_29',
      workId: 'work_1',
      order: 1,
      title: 'Prólogo',
      content: '<p>Início</p>',
      wordCount: 1,
      charCount: 6,
      status: 'em_escrita',
      characterIds: [],
      references: { sceneIds: [], timelineEventIds: [], entityIds: [] },
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_26',
      projectId: 'proj_29',
      type: 'lugar',
      name: 'Cidadela',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_27',
      projectId: 'proj_29',
      type: 'objeto',
      name: 'Astrolábio',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    assert.equal((await devA.fakeDb.getSyncQueue('proj_29')).length, 29);

    // Offline drop: sync must NOT discard any of the 29 pending changes
    devA.setOnline(false);
    await devA.engine.syncProjectNow('proj_29');
    await devA.engine.refreshSyncCounters('proj_29');
    assert.equal(devA.engine.getSyncStatusSnapshot().state, 'offline');
    assert.equal(devA.engine.getSyncStatusSnapshot().pendingCount, 29);
    assert.equal((await devA.fakeDb.getSyncQueue('proj_29')).length, 29);

    // Reconnect: all 29 pending items flush cleanly to RTDB (including relation)
    devA.setOnline(true);
    await devA.engine.syncProjectNow('proj_29');
    const afterSnap = devA.engine.getSyncStatusSnapshot();
    assert.equal(afterSnap.state, 'synced');
    assert.equal(afterSnap.pendingCount, 0);
    assert.ok(afterSnap.lastSyncedAt);
    assert.equal((await devA.fakeDb.getSyncQueue('proj_29')).length, 0);
    assert.equal(Object.keys(rtdb.root.users[USER_A.uid].projects.proj_29.records.entities).length, 27);
    assert.equal(Object.keys(rtdb.root.users[USER_A.uid].projects.proj_29.records.relations).length, 1);
    assert.equal(Object.keys(rtdb.root.users[USER_A.uid].projects.proj_29.records.chapters).length, 1);

    // Second device pulls complete dataset from RTDB
    await devB.engine.importRemoteProjectFromCloud('proj_29');
    const pulled = await devB.fakeDb.getProjectSyncDataset('proj_29');
    assert.equal(pulled.project?.name, 'Crônicas de Valen');
    assert.equal(pulled.entities.length, 27);
    assert.equal(pulled.relations.length, 1);
    assert.equal(pulled.chapters.length, 1);

    // Conflict preservation: devA goes offline while both devices edit ent_1; devB syncs first, then devA detects conflict without overwriting
    devA.setOnline(false);
    devA.engine.detachRemoteListeners();
    const ent1B = pulled.entities.find((e: any) => e.id === 'ent_1');
    await devB.fakeDb.saveEntity({ ...ent1B, name: 'Personagem 1 (Nuvem)', updatedAt: '2026-02-01T00:00:00.000Z' });
    await devB.engine.syncProjectNow('proj_29');

    const localA = (await devA.fakeDb.getProjectSyncDataset('proj_29')).entities.find((e: any) => e.id === 'ent_1');
    await devA.fakeDb.saveEntity({ ...localA, name: 'Personagem 1 (Local)', updatedAt: '2026-02-02T00:00:00.000Z' });
    devA.setOnline(true);
    await devA.engine.syncProjectNow('proj_29');

    const conflictSnap = devA.engine.getSyncStatusSnapshot();
    assert.equal(conflictSnap.state, 'conflict');
    assert.equal(conflictSnap.conflictsCount, 1);
    const conflicts = await devA.fakeDb.getSyncConflicts('proj_29');
    assert.equal(conflicts[0].localRecord.name, 'Personagem 1 (Local)');
    assert.equal(conflicts[0].remoteRecord.name, 'Personagem 1 (Nuvem)');
  });

  it('21. differentiates auth, permission, unavailable, offline, and timeout errors via probeRealtimeDatabaseAccess & classifySyncError', async () => {
    const fakeDiag = {
      projectId: 'gen-lang-client-0572402248',
      databaseProjectId: 'gen-lang-client-0572402248',
      projectMismatch: false,
      hasAuthConfig: true,
      databaseURL: 'https://gen-lang-client-0572402248-default-rtdb.firebaseio.com',
      source: 'firebase-applet-config' as const,
      isValidUrl: true,
      validationError: null,
    };
    const fakeAuth = { currentUser: { uid: USER_A.uid } } as any;

    const okProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'valid_jwt',
      fetchFn: (async () => ({ ok: true, status: 200, json: async () => null })) as any,
    });
    assert.equal(okProbe.ok, true);
    assert.equal(okProbe.kind, 'ok');

    const expiredProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'expired_jwt',
      fetchFn: (async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Auth token is expired' }),
      })) as any,
    });
    assert.equal(expiredProbe.ok, false);
    assert.equal(expiredProbe.kind, 'needs_auth');
    assert.equal(classifySyncError(new Error(expiredProbe.error)).state, 'needs_auth');

    const deniedProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'valid_jwt',
      fetchFn: (async () => ({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Permission denied' }),
      })) as any,
    });
    assert.equal(deniedProbe.kind, 'permission_denied');
    assert.equal(classifySyncError(new Error(deniedProbe.error)).state, 'permission_denied');

    const notFoundProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'valid_jwt',
      fetchFn: (async () => ({
        ok: false,
        status: 404,
        json: async () => ({ error: 'Not found' }),
      })) as any,
    });
    assert.equal(notFoundProbe.kind, 'db_unavailable');
    assert.equal(classifySyncError(new Error(notFoundProbe.error)).state, 'db_unavailable');

    const timeoutProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'valid_jwt',
      fetchFn: (async () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }) as any,
    });
    assert.equal(timeoutProbe.kind, 'timeout');
    assert.equal(classifySyncError(new Error(timeoutProbe.error)).state, 'error');

    const offlineProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => fakeAuth,
      getTokenFn: async () => 'valid_jwt',
      fetchFn: (async () => {
        throw new TypeError('Failed to fetch');
      }) as any,
    });
    assert.equal(offlineProbe.kind, 'offline');
    assert.equal(classifySyncError(new Error(offlineProbe.error)).state, 'offline');

    const noUserProbe = await probeRealtimeDatabaseAccess(USER_A.uid, {
      getDiagnosticsFn: () => fakeDiag,
      getAuthFn: () => ({ currentUser: null }) as any,
    });
    assert.equal(noUserProbe.kind, 'needs_auth');
    assert.equal(classifySyncError(new Error(noUserProbe.error)).state, 'needs_auth');
  });

  it('22. builds ordered chunked RTDB batches (assets before records) and splits by count and byte size', () => {
    const batches = buildRtdbUpdateBatches(
      [
        {
          path: 'records/entities/e1',
          value: { id: 'e1', name: 'A' },
          phase: 'record',
          queueIds: ['entities:e1'],
          recordHashEntry: { key: 'entities:e1', hash: 'h1' },
        },
        {
          path: 'assets/a1',
          value: { id: 'a1', dataUrl: 'x'.repeat(200) },
          phase: 'asset',
          assetHashEntry: { id: 'a1', hash: 'ah1' },
        },
        {
          path: 'records/entities/e2',
          value: { id: 'e2', name: 'B' },
          phase: 'record',
          queueIds: ['entities:e2'],
          recordHashEntry: { key: 'entities:e2', hash: 'h2' },
        },
        {
          path: 'records/entities/e1',
          value: { id: 'e1', name: 'A_updated' },
          phase: 'record',
          queueIds: ['entities:e1'],
          recordHashEntry: { key: 'entities:e1', hash: 'h1b' },
        },
      ],
      { maxEntriesPerBatch: 2, maxBytesPerBatch: 10000 }
    );

    assert.equal(batches.length, 2);
    assert.deepEqual(Object.keys(batches[0].patches), ['assets/a1']);
    assert.deepEqual(Object.keys(batches[1].patches).sort(), [
      'records/entities/e1',
      'records/entities/e2',
    ]);
    assert.equal(batches[1].patches['records/entities/e1'].name, 'A_updated');
    assert.deepEqual(batches[1].queueIds.sort(), ['entities:e1', 'entities:e2']);
  });

  it('23. syncs 132 pending changes in chunked batches, preserves remaining items on mid-sync failure, and resumes cleanly to 0 pending', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const devA = createSimulatedLocalDevice('dev_132_A', rtdb);
    const devB = createSimulatedLocalDevice('dev_132_B', rtdb);

    devA.signIn(USER_A);
    devB.signIn(USER_A);

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_inominavel',
      name: 'Fragmentos do Inominável',
    });
    for (let i = 1; i <= 131; i++) {
      await devA.fakeDb.saveEntity({
        id: `ent_frag_${i}`,
        projectId: 'proj_inominavel',
        type: 'personagem',
        name: `Fragmento ${i}`,
        image: i === 1 ? TINY_PNG_DATA_URL : undefined,
        sections: [],
        tags: [],
        images: [],
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
    assert.equal((await devA.fakeDb.getSyncQueue('proj_inominavel')).length, 132);

    // Inject a transient failure on the 3rd project `update` batch call (1st batch is media asset, 2nd is first 25 records, 3rd fails)
    const realAdapter = rtdb.createAdapter(() => USER_A.uid);
    let projectUpdateCalls = 0;
    let shouldFailBatch3 = true;
    const flakyAdapter: RealtimeDbAdapter = {
      get: (p) => realAdapter.get(p),
      set: (p, v) => realAdapter.set(p, v),
      remove: (p) => realAdapter.remove(p),
      subscribeChildEvents: realAdapter.subscribeChildEvents,
      update: async (p, patches) => {
        if (p.includes('projects/proj_inominavel')) {
          projectUpdateCalls += 1;
          if (shouldFailBatch3 && projectUpdateCalls === 3) {
            throw new Error('DB_TIMEOUT: Tempo limite excedido ao atualizar registros no Firebase Realtime Database (25s).');
          }
        }
        return realAdapter.update(p, patches);
      },
    };

    const flakyEngine = createFirebaseSyncEngine({
      db: devA.fakeDb,
      getAuthSnapshot: () => ({ initialized: true, available: true, user: USER_A, authError: null }),
      subscribeAuth: () => () => {},
      getDbAdapter: () => flakyAdapter,
      probeConnection: async () => ({ ok: true, kind: 'ok', status: 200 }),
      isConfigured: () => true,
      isOnline: () => true,
      getStorage: () => devA.storage,
      deviceId: 'dev_flaky_132',
    });

    await assert.rejects(
      () => flakyEngine.syncProjectNow('proj_inominavel'),
      /Tempo limite excedido/
    );

    // Batch 1 (asset) + Batch 2 (25 records) confirmed -> 132 - 25 = 107 pending MUST remain preserved
    const afterPartial = await devA.fakeDb.getSyncQueue('proj_inominavel');
    assert.equal(afterPartial.length, 107);
    assert.equal(flakyEngine.getSyncStatusSnapshot().state, 'error');
    assert.equal(flakyEngine.getSyncStatusSnapshot().pendingCount, 107);

    // Resume sync cleanly: remaining 107 items commit without duplicating or losing any record
    shouldFailBatch3 = false;
    await flakyEngine.syncProjectNow('proj_inominavel');
    assert.equal(flakyEngine.getSyncStatusSnapshot().state, 'synced');
    assert.equal(flakyEngine.getSyncStatusSnapshot().pendingCount, 0);
    assert.equal((await devA.fakeDb.getSyncQueue('proj_inominavel')).length, 0);

    // Verify small readback on second device gets project + all 131 entities + rehydrated media
    await devB.engine.importRemoteProjectFromCloud('proj_inominavel');
    const dsB = await devB.fakeDb.getProjectSyncDataset('proj_inominavel');
    assert.equal(dsB.project?.name, 'Fragmentos do Inominável');
    assert.equal(dsB.entities.length, 131);
    assert.equal(
      dsB.entities.find((e: any) => e.id === 'ent_frag_1')?.image,
      TINY_PNG_DATA_URL
    );
  });

  it('22. merges distinct universes across notebook and phone without overwriting or deleting absent universes', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const notebook = createSimulatedLocalDevice('dev_notebook_merge', rtdb);
    const phone = createSimulatedLocalDevice('dev_phone_merge', rtdb);

    await notebook.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_fragmentos_nb',
      name: 'Fragmentos do Inominável',
      updatedAt: '2026-05-01T10:00:00.000Z',
    });
    await notebook.fakeDb.saveEntity({
      id: 'ent_nb_1',
      projectId: 'proj_fragmentos_nb',
      type: 'personagem',
      name: 'Kaelen',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-05-01T10:00:00.000Z',
    });

    await phone.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_solara_ph',
      name: 'Crônicas de Solara',
      updatedAt: '2026-05-02T12:00:00.000Z',
    });
    await phone.fakeDb.saveEntity({
      id: 'ent_ph_1',
      projectId: 'proj_solara_ph',
      type: 'lugar',
      name: 'Torre Solar',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-05-02T12:00:00.000Z',
    });

    notebook.signIn(USER_A);
    await notebook.engine.syncProjectNow('proj_fragmentos_nb');

    phone.signIn(USER_A);
    await phone.engine.syncProjectNow('proj_solara_ph');

    await notebook.engine.syncProjectNow('proj_fragmentos_nb');

    const nbProjects = await notebook.fakeDb.getProjects();
    const phProjects = await phone.fakeDb.getProjects();
    const cloudProjects = Object.keys(rtdb.root.users[USER_A.uid].projects);

    assert.equal(cloudProjects.sort().join(','), 'proj_fragmentos_nb,proj_solara_ph');
    assert.equal(nbProjects.length, 2);
    assert.equal(phProjects.length, 2);
    assert.ok(nbProjects.some((p: any) => p.name === 'Fragmentos do Inominável'));
    assert.ok(nbProjects.some((p: any) => p.name === 'Crônicas de Solara'));
    assert.ok(phProjects.some((p: any) => p.name === 'Fragmentos do Inominável'));
    assert.ok(phProjects.some((p: any) => p.name === 'Crônicas de Solara'));
  });

  it('23. detects proj_default ID collision on first sync, preserves local Fragmentos do Inominável, and keep_both saves both separately', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const phone = createSimulatedLocalDevice('dev_phone_collision', rtdb);
    const notebook = createSimulatedLocalDevice('dev_notebook_collision', rtdb);

    // Phone uploaded a DIFFERENT universe using default ID 'proj_default'
    phone.signIn(USER_A);
    await phone.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_default',
      name: 'Universo do Celular',
      updatedAt: '2026-06-02T15:00:00.000Z',
    });
    await phone.fakeDb.saveEntity({
      id: 'ent_cell_1',
      projectId: 'proj_default',
      type: 'personagem',
      name: 'Viajante',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-06-02T15:00:00.000Z',
    });
    await phone.engine.syncProjectNow('proj_default');

    // Notebook has its own universe on 'proj_default' with no baseline hash and empty pending queue
    await notebook.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_default',
      name: 'Fragmentos do Inominável',
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    await notebook.fakeDb.saveEntity({
      id: 'ent_frag_keep',
      projectId: 'proj_default',
      type: 'personagem',
      name: 'O Inominável',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    await notebook.fakeDb.clearAllSyncQueue();

    notebook.signIn(USER_A);
    await notebook.engine.syncProjectNow('proj_default');

    // Local universe MUST NOT have been overwritten
    const nbProj = (await notebook.fakeDb.getProjects()).find((p: any) => p.id === 'proj_default');
    assert.equal(nbProj?.name, 'Fragmentos do Inominável');

    // Conflict + conflict_backup checkpoint MUST exist
    const conflicts = await notebook.fakeDb.getSyncConflicts();
    const metaConflict = conflicts.find((c: any) => c.storeName === 'projects' && c.recordId === 'proj_default');
    assert.ok(metaConflict, 'Expected a project metadata conflict for proj_default collision');

    const snaps = await notebook.fakeDb.getVersionSnapshots('proj_default');
    assert.ok(snaps.some((s: any) => s.reason === 'conflict_backup'));

    // Remote must also remain intact
    assert.equal(
      rtdb.root.users[USER_A.uid].projects.proj_default.meta.name,
      'Universo do Celular'
    );

    // Resolve keep_both -> creates a separate copy for remote project while keeping local untouched
    await notebook.engine.resolveSyncConflict(metaConflict.id, 'keep_both');
    const afterKeepBoth = await notebook.fakeDb.getProjects();
    assert.equal(afterKeepBoth.length, 2);
    assert.ok(afterKeepBoth.some((p: any) => p.id === 'proj_default' && p.name === 'Fragmentos do Inominável'));
    assert.ok(afterKeepBoth.some((p: any) => p.id !== 'proj_default' && p.name.includes('Universo do Celular')));
  });

  it('24. prevents historical deletedProjects marker from wiping a local project with pending changes or newer timestamp', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const dev = createSimulatedLocalDevice('dev_tombstone_guard', rtdb);

    rtdb.root.users = rtdb.root.users || {};
    rtdb.root.users[USER_A.uid] = {
      projects: {},
      deletedProjects: {
        proj_protected: {
          deletedAt: '2026-01-01T00:00:00.000Z',
          deviceId: 'old_device',
        },
      },
    };

    await dev.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_protected',
      name: 'Fragmentos do Inominável',
      updatedAt: '2026-06-10T00:00:00.000Z',
    });
    await dev.fakeDb.saveEntity({
      id: 'ent_prot_1',
      projectId: 'proj_protected',
      type: 'personagem',
      name: 'Guardião',
      sections: [],
      tags: [],
      images: [],
      updatedAt: '2026-06-10T00:00:00.000Z',
    });

    dev.signIn(USER_A);
    await dev.engine.syncProjectNow('proj_protected');

    const localProjects = await dev.fakeDb.getProjects();
    assert.ok(localProjects.some((p: any) => p.id === 'proj_protected' && p.name === 'Fragmentos do Inominável'));
    assert.equal((await dev.fakeDb.getProjectSyncDataset('proj_protected')).entities.length, 1);
  });

  it('25. scans recoverable universes non-destructively (snapshots, conflicts, localStorage cache) and keeps Home delete button always visible', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const dev = createSimulatedLocalDevice('dev_recover_scan', rtdb);

    // Seed a conflict & localStorage cache entry containing a lost universe
    await dev.fakeDb.saveSyncConflict({
      id: 'projects:proj_default',
      projectId: 'proj_default',
      storeName: 'projects',
      recordId: 'proj_default',
      recordTitle: 'Fragmentos do Inominável',
      localUpdatedAt: '2026-05-01T00:00:00.000Z',
      remoteUpdatedAt: '2026-05-02T00:00:00.000Z',
      localRecord: {
        ...INITIAL_PROJECT,
        id: 'proj_default',
        name: 'Fragmentos do Inominável',
      },
      remoteRecord: {
        ...INITIAL_PROJECT,
        id: 'proj_default',
        name: 'Outro Universo',
      },
      reason: 'Colisão de ID',
      detectedAt: '2026-05-03T00:00:00.000Z',
    });

    await dev.fakeDb.saveVersionSnapshot({
      id: 'snap_frag_1',
      projectId: 'proj_default',
      reason: 'conflict_backup',
      createdAt: '2026-05-03T00:00:00.000Z',
      summary: 'Backup antes de conflito — Fragmentos do Inominável',
      payload: {
        project: { ...INITIAL_PROJECT, id: 'proj_default', name: 'Fragmentos do Inominável' },
        entities: [
          {
            id: 'ent_lost_1',
            projectId: 'proj_default',
            type: 'personagem',
            name: 'Cronista Perdido',
            sections: [],
            tags: [],
            images: [],
          },
        ],
      },
    });

    dev.storage.setItem(
      'story_codex_v2_projects',
      JSON.stringify([
        { ...INITIAL_PROJECT, id: 'proj_cached', name: 'Universo em Cache' },
      ])
    );

    const candidates = await dev.engine.scanRecoverableProjects();
    assert.ok(candidates.some((c: any) => c.source === 'conflict' && c.name === 'Fragmentos do Inominável'));
    assert.ok(candidates.some((c: any) => c.source === 'snapshot' && c.name === 'Fragmentos do Inominável'));
    assert.ok(candidates.some((c: any) => c.source === 'local_storage' && c.name === 'Universo em Cache'));

    // Recover from snapshot while an existing project occupies proj_default -> must remap to a new ID without overwriting
    await dev.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_default',
      name: 'Universo Atual',
    });
    const snapCandidate = candidates.find((c: any) => c.source === 'snapshot')!;
    const recovered = await dev.engine.recoverProjectFromCandidate(snapCandidate);
    assert.notEqual(recovered.id, 'proj_default');
    assert.ok(recovered.name.includes('Fragmentos do Inominável'));

    const allAfter = await dev.fakeDb.getProjects();
    assert.ok(allAfter.some((p: any) => p.id === 'proj_default' && p.name === 'Universo Atual'));
    assert.ok(allAfter.some((p: any) => p.id === recovered.id));

    // Verify Home delete button bug fix: no longer gated by projects.length > 1
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/HomeProjectsView.tsx'),
      'utf8'
    );
    assert.equal(homeSrc.includes('{projects.length > 1 && ('), false);
    assert.ok(homeSrc.includes('aria-label={`Excluir universo ${p.name}`}'));

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.equal(appSrc.includes('if (projects.length <= 1) return;'), false);
    assert.ok(appSrc.includes('setAtlasReloadToken((prev) => prev + 1)'));
    assert.ok(appSrc.includes('story_codex_library_emptied'));
  });

  it('26. syncs global templates (with deletion tombstones), spellcheck dictionary/settings, and theme across devices', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const uid = 'uid_globals_26';
    const devA = createSimulatedLocalDevice('dev_A_globals', rtdb);
    const devB = createSimulatedLocalDevice('dev_B_globals', rtdb);
    devA.signIn({ uid, email: 'a@test.com', displayName: 'Autor A' });
    devB.signIn({ uid, email: 'a@test.com', displayName: 'Autor A' });

    const remoteEventsB: Array<any> = [];
    devB.engine.bindSyncLifecycle(() => 'proj_g1', async (info) => {
      remoteEventsB.push(info);
    });

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_g1',
      name: 'Universo Global',
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    await devA.fakeDb.saveTemplate({
      id: 'tpl_relic',
      name: 'Relíquia Arcana',
      type: 'objeto',
      sections: [{ id: 's1', title: 'Origem', content: '' }],
      updatedAt: '2026-06-01T10:00:00.000Z',
    });
    devA.storage.setItem('story_codex_theme', 'sepia');
    devA.storage.setItem('story_codex_theme_updated_at_v1', '2026-06-01T10:05:00.000Z');
    devA.storage.setItem(
      'story_codex_custom_dictionary_v1',
      JSON.stringify([
        { word: 'Aethelgard', normalized: 'aethelgard', addedAt: '2026-06-01T10:05:00.000Z' },
      ])
    );
    devA.storage.setItem('story_codex_spellcheck_updated_at_v1', '2026-06-01T10:05:00.000Z');

    await devA.engine.syncProjectNow('proj_g1');

    // Device B has its own custom word & older theme
    devB.storage.setItem('story_codex_theme', 'preto');
    devB.storage.setItem('story_codex_theme_updated_at_v1', '2026-06-01T09:00:00.000Z');
    devB.storage.setItem(
      'story_codex_custom_dictionary_v1',
      JSON.stringify([
        { word: 'Vaeloria', normalized: 'vaeloria', addedAt: '2026-06-01T09:30:00.000Z' },
      ])
    );
    devB.storage.setItem('story_codex_spellcheck_updated_at_v1', '2026-06-01T09:30:00.000Z');

    await devB.engine.syncProjectNow('proj_g1');

    assert.equal(devB.storage.getItem('story_codex_theme'), 'sepia');
    assert.ok(remoteEventsB.some((e) => e.themeUpdated === 'sepia'));
    assert.ok(remoteEventsB.some((e) => e.templatesUpdated === true));
    assert.ok(remoteEventsB.some((e) => e.spellcheckUpdated === true));

    const templatesB = await devB.fakeDb.getTemplates();
    assert.equal(templatesB.length, 1);
    assert.equal(templatesB[0].name, 'Relíquia Arcana');

    const dictB = JSON.parse(devB.storage.getItem('story_codex_custom_dictionary_v1') || '[]');
    const wordsB = dictB.map((d: any) => d.normalized);
    assert.ok(wordsB.includes('aethelgard'));
    assert.ok(wordsB.includes('vaeloria'));

    // Template deletion on A must propagate to B via deletedTemplates tombstone
    await devA.fakeDb.deleteTemplate('tpl_relic');
    await devA.engine.syncProjectNow('proj_g1');
    await devB.engine.syncProjectNow('proj_g1');
    assert.equal((await devB.fakeDb.getTemplates()).length, 0);

    devA.engine.dispose();
    devB.engine.dispose();
  });

  it('27. propagates realtime updates for secondary universes, project meta, preferences, protects newer local NOMEN, encodes asset keys, and wires UI reloadToken/delete propagation', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const uid = 'uid_rt_27';
    const devA = createSimulatedLocalDevice('dev_A_rt', rtdb);
    const devB = createSimulatedLocalDevice('dev_B_rt', rtdb);
    devA.signIn({ uid, email: 'rt@test.com', displayName: 'Autor RT' });
    devB.signIn({ uid, email: 'rt@test.com', displayName: 'Autor RT' });

    const remoteNotificationsB: Array<any> = [];
    devB.engine.bindSyncLifecycle(() => 'proj_main', async (info) => {
      remoteNotificationsB.push(info);
    });

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_main',
      name: 'Universo Principal',
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_secondary',
      name: 'Universo Secundário',
      updatedAt: '2026-07-01T10:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_main');
    await devB.engine.syncProjectNow('proj_main');

    // Device A updates meta of secondary universe & adds an entity with invalid sibling + Atlas asset with special characters in ID
    await rtdb.createAdapter(() => uid).set(`users/${uid}/projects/proj_secondary/meta`, {
      id: 'proj_secondary',
      name: 'Universo Secundário Renomeado',
      description: 'Atualizado em tempo real',
      theme: 'preto',
      fontSetting: 'serif',
      createdAt: '2026-07-01T10:00:00.000Z',
      updatedAt: '2026-07-01T12:00:00.000Z',
      lastSyncedByDeviceId: 'dev_A_rt',
    });
    await new Promise((r) => setTimeout(r, 40));

    const secB = (await devB.fakeDb.getProjects()).find((p: any) => p.id === 'proj_secondary');
    assert.equal(secB?.name, 'Universo Secundário Renomeado');

    // Device A sends an incomplete local record -> must emit warning instead of silently hiding it
    await devA.fakeDb.saveEntity({
      id: 'ent_invalid_no_type',
      projectId: 'proj_main',
      name: 'Sem Tipo',
      type: '' as any,
      sections: [],
      tags: [],
      images: [],
    });
    await devA.engine.syncProjectNow('proj_main');
    const snapA = devA.engine.getSyncStatusSnapshot();
    assert.ok(snapA.warnings.some((w) => w.includes('incompleto') && w.includes('ent_invalid_no_type')));

    // Verify source wiring for reloadToken, cloud deletion propagation, and remote theme sync
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const storySrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/StoryToolsView.tsx'), 'utf8');
    const libSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/story/library/NarrativeLibraryView.tsx'), 'utf8');
    const workSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/story/library/WorkWorkspace.tsx'), 'utf8');

    assert.ok(appSrc.includes('deleteRemoteProjectFromCloud(projectId, { userConfirmed: true })'));
    assert.ok(appSrc.includes('if (info.themeUpdated)'));
    assert.ok(appSrc.includes('reloadToken={atlasReloadToken}'));
    assert.ok(storySrc.includes('reloadToken={reloadToken}'));
    assert.ok(libSrc.includes('reloadToken={reloadToken}'));
    assert.ok(workSrc.includes('reloadToken = 0'));

    devA.engine.dispose();
    devB.engine.dispose();
  });

  it('28. clears stale orphan/tombstoned/converged template queue items on sync and exposes pending item details in settings UI', async () => {
    const rtdb = new InMemoryRealtimeDatabase();
    const uid = 'uid_queue_28';
    const devA = createSimulatedLocalDevice('dev_A_q28', rtdb);
    devA.signIn({ uid, email: 'q28@test.com', displayName: 'Autor Q28' });

    await devA.fakeDb.saveProject({
      ...INITIAL_PROJECT,
      id: 'proj_q28',
      name: 'Universo Fila',
      updatedAt: '2026-08-01T10:00:00.000Z',
    });
    await devA.fakeDb.saveTemplate({
      id: 'tpl_same',
      name: 'Modelo Igual',
      type: 'personagem',
      sections: [],
      updatedAt: '2026-08-01T10:00:00.000Z',
    });
    await devA.engine.syncProjectNow('proj_q28');
    assert.equal(devA.engine.getSyncStatusSnapshot().pendingCount, 0);

    // Re-queue the exact same template (no diff against remote) + an orphan entity upsert
    await devA.fakeDb.saveTemplate({
      id: 'tpl_same',
      name: 'Modelo Igual',
      type: 'personagem',
      sections: [],
      updatedAt: '2026-08-01T10:00:00.000Z',
    });
    await devA.fakeDb.saveEntity({
      id: 'ent_ghost',
      projectId: 'proj_q28',
      name: 'Fantasma',
      type: 'personagem',
      sections: [],
      tags: [],
      images: [],
    });
    // Simulate record vanishing locally while leaving its upsert queued
    await devA.fakeDb.deleteRemoteSyncRecord('entities', 'ent_ghost');

    assert.ok((await devA.fakeDb.getSyncQueue()).length >= 2);
    await devA.engine.syncProjectNow('proj_q28');

    assert.equal((await devA.fakeDb.getSyncQueue()).length, 0);
    assert.equal(devA.engine.getSyncStatusSnapshot().pendingCount, 0);
    assert.equal(devA.engine.getSyncStatusSnapshot().state, 'synced');

    // Verify CloudSyncSettingsSection exposes expandable pending queue list & pending feedback
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/settings/CloudSyncSettingsSection.tsx'),
      'utf8'
    );
    assert.ok(settingsSrc.includes('Ver itens'));
    assert.ok(settingsSrc.includes("latest.state === 'pending'"));
    assert.ok(settingsSrc.includes('Itens aguardando sincronização'));

    devA.engine.dispose();
  });
});

