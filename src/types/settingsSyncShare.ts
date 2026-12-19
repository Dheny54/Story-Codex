import {
  CategoryDefinition,
  CharacterArc,
  CharacterMotivation,
  Entity,
  EntityFolder,
  ForeshadowingClue,
  LiteraryWork,
  Project,
  Relation,
  StoryBeat,
  StoryConflict,
  StoryScene,
  StorySpine,
  TagDef,
  TimelineEvent,
  WorkPart,
  Chapter,
} from './codex';
import { AtlasProjectBundleData } from './atlas';

export type PermissionRole = 'OWNER' | 'VIEWER';

export interface AppPreferences {
  // Aparência global (independente dos dados de projeto)
  compactDensity: boolean;
  showThemeDecorations: boolean;
  readingFontScale: 'normal' | 'large' | 'xlarge';

  // Preferências gerais de comportamento
  autoSaveDebounceMs: number;
  immediateLocalSave: boolean;
  autoSyncEnabled: boolean;
  confirmBeforeDelete: boolean;
  reopenLastProject: boolean;
  updatedAt?: string;
}

export type StorageHealthStatus =
  | 'initializing'
  | 'indexeddb_ok'
  | 'degraded_fallback'
  | 'blocked'
  | 'write_error';

export interface StorageHealthSnapshot {
  status: StorageHealthStatus;
  indexedDBAvailable: boolean;
  isPersistent: boolean;
  lastError: string | null;
  lastWriteAt: string | null;
  pendingQueueCount: number;
  estimatedUsageBytes?: number;
  estimatedQuotaBytes?: number;
}

export type SyncOperationType = 'upsert' | 'delete';

export interface SyncChangeRecord {
  id: string; // `${storeName}:${recordId}`
  storeName: string;
  recordId: string;
  projectId: string;
  op: SyncOperationType;
  updatedAt: string;
  attempts: number;
  lastError?: string;
}

export interface ProjectSyncMetadata {
  id: string; // `syncmeta_${projectId}`
  projectId: string;
  revision: number;
  ownerUid?: string;
  migratedAt?: string;
  lastSyncedAt?: string;
  lastSyncedByDeviceId?: string;
  recordHashes: Record<string, string>; // key = `${storeName}:${recordId}` -> hash
  deletedTombstones: Record<string, string>; // key = `${storeName}:${recordId}` -> deletedAt ISO
  mediaAssetHashes?: Record<string, string>; // assetId -> content hash
}

export type CloudSyncState =
  | 'disconnected'
  | 'needs_auth'
  | 'unconfigured'
  | 'permission_denied'
  | 'db_unavailable'
  | 'synced'
  | 'syncing'
  | 'pending'
  | 'offline'
  | 'error'
  | 'conflict';

export interface SyncConflictRecord {
  id: string;
  projectId: string;
  storeName: string;
  recordId: string;
  recordTitle: string;
  localRecord: any;
  remoteRecord: any;
  baseRecord?: any;
  detectedAt: string;
  reason: string;
}

export interface VersionSnapshotRecord {
  id: string;
  projectId: string;
  createdAt: string;
  reason: 'pre_sync' | 'conflict_backup' | 'manual_checkpoint' | 'pre_restore';
  summary: string;
  payload: any;
}

export interface GoogleUserSummary {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
}

export type ShareAccessMode = 'public_link' | 'private_google';
export type ShareSyncBehavior = 'frozen' | 'synced';

export interface ShareContentModules {
  overview: boolean;
  entities: boolean;
  relations: boolean;
  familyTree: boolean;
  timeline: boolean;
  atlas: boolean;
  library: boolean;
  storyTools: boolean;
  gallery: boolean;
}

export interface ShareContentSelection {
  modules: ShareContentModules;
  entityIds: string[] | 'all';
  workIds: string[] | 'all';
  chapterIds: string[] | 'all';
  mapIds: string[] | 'all';
  timelineEventIds: string[] | 'all';
}

export interface UniversePublication {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  description?: string;
  accessMode: ShareAccessMode;
  syncBehavior: ShareSyncBehavior;
  allowedEmails: string[];
  selection: ShareContentSelection;
  active: boolean;
  revoked: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt?: string;
  ownerUid?: string;
  ownerEmail?: string;
}

export interface PublishedUniverseSnapshot {
  schemaVersion: number;
  publication: Omit<UniversePublication, 'allowedEmails' | 'ownerUid' | 'ownerEmail'> & {
    ownerDisplayName?: string;
  };
  project: Project;
  categories: CategoryDefinition[];
  tags: TagDef[];
  folders: EntityFolder[];
  entities: Entity[];
  relations: Relation[];
  timeline: TimelineEvent[];
  works: LiteraryWork[];
  workParts: WorkPart[];
  chapters: Chapter[];
  arcs: CharacterArc[];
  motivations: CharacterMotivation[];
  conflicts: StoryConflict[];
  scenes: StoryScene[];
  beats: StoryBeat[];
  spine?: StorySpine;
  clues: ForeshadowingClue[];
  atlas?: AtlasProjectBundleData;
}
