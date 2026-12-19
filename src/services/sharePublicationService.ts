import { atlasBlobToDataUrl, codexDB } from '../db/indexedDB';
import {
  PublishedUniverseSnapshot,
  ShareContentSelection,
  UniversePublication,
} from '../types/settingsSyncShare';
import { getFirebaseIdToken } from './googleAuthService';

export function createDefaultShareSelection(): ShareContentSelection {
  return {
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
  };
}

/**
 * Pure client/shared sanitizer that filters out unselected modules, unselected items,
 * author-only notes, secrecy === 'autor' sections/fields, and secret relations.
 */
export function buildSanitizedSnapshotFromDataset(
  dataset: {
    project: any;
    entities: any[];
    relations: any[];
    timeline: any[];
    categories: any[];
    tags: any[];
    folders: any[];
    arcs: any[];
    motivations: any[];
    conflicts: any[];
    scenes: any[];
    beats: any[];
    spine?: any;
    clues: any[];
    works: any[];
    workParts: any[];
    chapters: any[];
    atlasMaps: any[];
    atlasLayers: any[];
    atlasRegions: any[];
    atlasMarkers: any[];
    atlasPaths: any[];
    atlasMapRelations: any[];
    serializedAtlasAssets: any[];
  },
  publication: Omit<UniversePublication, 'allowedEmails' | 'ownerUid' | 'ownerEmail'> & {
    ownerDisplayName?: string;
  }
): PublishedUniverseSnapshot {
  const sel = publication.selection;
  const mod = sel.modules;

  // 1. Entities: strip authorNotes and secrecy === 'autor' sections/fields
  const rawEntities = mod.entities ? dataset.entities : [];
  const allowedEntitySet =
    sel.entityIds === 'all' ? null : new Set<string>(sel.entityIds || []);

  const entities = rawEntities
    .filter((ent) => !allowedEntitySet || allowedEntitySet.has(ent.id))
    .map((ent) => {
      const { authorNotes: _ignoredAuthorNotes, ...cleanEnt } = ent;
      const cleanSections = (ent.sections || [])
        .filter((sec: any) => sec.secrecy !== 'autor')
        .map((sec: any) => ({
          ...sec,
          fields: (sec.fields || []).filter((f: any) => f.secrecy !== 'autor'),
        }));

      return {
        ...cleanEnt,
        sections: cleanSections,
      };
    });

  const publishedEntityIds = new Set(entities.map((e) => e.id));

  // 2. Relations: never include secret relations; require both endpoints to be published
  const relations =
    mod.relations || mod.familyTree
      ? dataset.relations
          .filter(
            (rel) =>
              !rel.isSecret &&
              rel.status !== 'secreto' &&
              publishedEntityIds.has(rel.sourceEntityId) &&
              publishedEntityIds.has(rel.targetEntityId)
          )
          .map(({ notes: _ignoredNotes, ...cleanRel }) => cleanRel)
      : [];

  // 3. Timeline
  const timelineFilterSet =
    sel.timelineEventIds === 'all' ? null : new Set<string>(sel.timelineEventIds || []);
  const timeline = mod.timeline
    ? dataset.timeline
        .filter((ev) => !timelineFilterSet || timelineFilterSet.has(ev.id))
        .map((ev) => ({
          ...ev,
          entityIds: (ev.entityIds || []).filter((id: string) => publishedEntityIds.has(id)),
          locationEntityId:
            ev.locationEntityId && publishedEntityIds.has(ev.locationEntityId)
              ? ev.locationEntityId
              : undefined,
        }))
    : [];

  // 4. Narrative Library (Works, Parts, Chapters) — strip workNotes & authorNotes
  const workFilterSet = sel.workIds === 'all' ? null : new Set<string>(sel.workIds || []);
  const chapterFilterSet =
    sel.chapterIds === 'all' ? null : new Set<string>(sel.chapterIds || []);

  const works = mod.library
    ? dataset.works
        .filter((w) => !workFilterSet || workFilterSet.has(w.id))
        .map(({ workNotes: _ignoredWorkNotes, narrativePlanning, ...cleanWork }) => ({
          ...cleanWork,
          linkedCharacterIds: (cleanWork.linkedCharacterIds || []).filter((id: string) =>
            publishedEntityIds.has(id)
          ),
          ...(narrativePlanning
            ? {
                narrativePlanning: {
                  ...narrativePlanning,
                  notes: undefined,
                },
              }
            : {}),
        }))
    : [];
  const publishedWorkIds = new Set(works.map((w) => w.id));

  const workParts = mod.library
    ? dataset.workParts.filter((p) => publishedWorkIds.has(p.workId))
    : [];

  const chapters = mod.library
    ? dataset.chapters
        .filter(
          (ch) =>
            publishedWorkIds.has(ch.workId) &&
            (!chapterFilterSet || chapterFilterSet.has(ch.id))
        )
        .map(({ authorNotes: _ignoredChapNotes, ...cleanChap }) => ({
          ...cleanChap,
          characterIds: (cleanChap.characterIds || []).filter((id: string) =>
            publishedEntityIds.has(id)
          ),
          references: {
            sceneIds: mod.storyTools ? cleanChap.references?.sceneIds || [] : [],
            timelineEventIds: mod.timeline ? cleanChap.references?.timelineEventIds || [] : [],
            entityIds: (cleanChap.references?.entityIds || []).filter((id: string) =>
              publishedEntityIds.has(id)
            ),
          },
        }))
    : [];

  // 5. Story Tools
  const arcs = mod.storyTools
    ? dataset.arcs.filter((a) => publishedEntityIds.has(a.characterEntityId))
    : [];
  const motivations = mod.storyTools
    ? dataset.motivations.filter((m) => publishedEntityIds.has(m.characterEntityId))
    : [];
  const conflicts = mod.storyTools ? dataset.conflicts : [];
  const scenes = mod.storyTools
    ? dataset.scenes.map(({ notes: _ignoredSceneNotes, ...sc }) => sc)
    : [];
  const beats = mod.storyTools ? dataset.beats : [];
  const spine = mod.storyTools ? dataset.spine : undefined;
  const clues = mod.storyTools ? dataset.clues : [];

  // 6. Atlas Cartography (Maps, Layers, Regions, Markers, Paths, Relations & serialized image assets)
  let atlas: PublishedUniverseSnapshot['atlas'] = undefined;
  if (mod.atlas && dataset.atlasMaps.length > 0) {
    const mapFilterSet = sel.mapIds === 'all' ? null : new Set<string>(sel.mapIds || []);
    const maps = dataset.atlasMaps.filter((m) => !mapFilterSet || mapFilterSet.has(m.id));
    const publishedMapIds = new Set(maps.map((m) => m.id));
    const publishedAssetIds = new Set(maps.map((m) => m.assetId).filter(Boolean));

    atlas = {
      maps,
      layers: dataset.atlasLayers.filter((l) => publishedMapIds.has(l.mapId)),
      regions: dataset.atlasRegions
        .filter((r) => publishedMapIds.has(r.mapId))
        .map((r) => ({
          ...r,
          entityId: r.entityId && publishedEntityIds.has(r.entityId) ? r.entityId : undefined,
          linkedMapId:
            r.linkedMapId && publishedMapIds.has(r.linkedMapId) ? r.linkedMapId : undefined,
        })),
      markers: dataset.atlasMarkers
        .filter((mk) => publishedMapIds.has(mk.mapId))
        .map((mk) => ({
          ...mk,
          entityId: mk.entityId && publishedEntityIds.has(mk.entityId) ? mk.entityId : undefined,
          linkedMapId:
            mk.linkedMapId && publishedMapIds.has(mk.linkedMapId) ? mk.linkedMapId : undefined,
        })),
      paths: dataset.atlasPaths
        .filter((p) => publishedMapIds.has(p.mapId))
        .map((p) => ({
          ...p,
          entityId: p.entityId && publishedEntityIds.has(p.entityId) ? p.entityId : undefined,
        })),
      mapRelations: dataset.atlasMapRelations.filter(
        (mr) => publishedMapIds.has(mr.sourceMapId) && publishedMapIds.has(mr.targetMapId)
      ),
      assets: dataset.serializedAtlasAssets.filter(
        (a) => publishedAssetIds.has(a.id) || publishedMapIds.has(a.mapId)
      ),
    };
  }

  return {
    schemaVersion: 1,
    publication,
    project: dataset.project,
    categories: dataset.categories,
    tags: dataset.tags,
    folders: mod.entities ? dataset.folders : [],
    entities,
    relations,
    timeline,
    works,
    workParts,
    chapters,
    arcs,
    motivations,
    conflicts,
    scenes,
    beats,
    spine,
    clues,
    ...(atlas ? { atlas } : {}),
  };
}

export async function buildSanitizedPublicationSnapshot(
  projectId: string,
  publication: Omit<UniversePublication, 'allowedEmails' | 'ownerUid' | 'ownerEmail'> & {
    ownerDisplayName?: string;
  }
): Promise<PublishedUniverseSnapshot> {
  const dataset = await codexDB.getProjectSyncDataset(projectId);
  if (!dataset.project) {
    throw new Error('Projeto não encontrado para publicação.');
  }

  const serializedAssets: any[] = [];
  if (publication.selection.modules.atlas) {
    for (const a of dataset.atlasAssets) {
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
  }

  return buildSanitizedSnapshotFromDataset(
    {
      ...dataset,
      project: dataset.project,
      serializedAtlasAssets: serializedAssets,
    },
    publication
  );
}

async function authHeaders(): Promise<Record<string, string>> {
  const idToken = await getFirebaseIdToken();
  if (!idToken) {
    throw new Error('Conecte uma conta Google para administrar publicações.');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export async function listMyPublications(projectId?: string): Promise<UniversePublication[]> {
  const headers = await authHeaders();
  const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
  const res = await fetch(`/api/shares/mine${qs}`, { headers });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Erro ao carregar publicações.');
  }
  return data.publications || [];
}

export async function createPublication(params: {
  projectId: string;
  projectName: string;
  title: string;
  description?: string;
  accessMode: UniversePublication['accessMode'];
  syncBehavior: UniversePublication['syncBehavior'];
  allowedEmails: string[];
  selection: ShareContentSelection;
  ownerDisplayName?: string;
}): Promise<UniversePublication> {
  const headers = await authHeaders();
  const now = new Date().toISOString();
  const draftPubMeta = {
    id: 'pending',
    projectId: params.projectId,
    projectName: params.projectName,
    title: params.title,
    description: params.description,
    accessMode: params.accessMode,
    syncBehavior: params.syncBehavior,
    selection: params.selection,
    active: true,
    revoked: false,
    version: 1,
    createdAt: now,
    updatedAt: now,
    lastSyncedAt: now,
    ownerDisplayName: params.ownerDisplayName,
  };

  const snapshot = await buildSanitizedPublicationSnapshot(params.projectId, draftPubMeta);
  const res = await fetch('/api/shares', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      publication: {
        ...draftPubMeta,
        allowedEmails: params.allowedEmails,
      },
      snapshot,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Falha ao publicar universo.');
  }
  return data.publication;
}

export async function updatePublication(
  pub: UniversePublication,
  options: { republishContent?: boolean; ownerDisplayName?: string } = {}
): Promise<UniversePublication> {
  const headers = await authHeaders();
  let snapshot: PublishedUniverseSnapshot | undefined;
  if (options.republishContent) {
    snapshot = await buildSanitizedPublicationSnapshot(pub.projectId, {
      id: pub.id,
      projectId: pub.projectId,
      projectName: pub.projectName,
      title: pub.title,
      description: pub.description,
      accessMode: pub.accessMode,
      syncBehavior: pub.syncBehavior,
      selection: pub.selection,
      active: pub.active,
      revoked: pub.revoked,
      version: pub.version + 1,
      createdAt: pub.createdAt,
      updatedAt: new Date().toISOString(),
      lastSyncedAt: new Date().toISOString(),
      ownerDisplayName: options.ownerDisplayName,
    });
  }

  const res = await fetch(`/api/shares/${encodeURIComponent(pub.id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      publication: pub,
      ...(snapshot ? { snapshot } : {}),
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Falha ao atualizar publicação.');
  }
  return data.publication;
}

export async function deletePublication(shareId: string): Promise<void> {
  const headers = await authHeaders();
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Falha ao excluir publicação.');
  }
}

export interface ViewerFetchResult {
  status: 'ok' | 'auth_required' | 'access_denied' | 'revoked' | 'not_found' | 'error';
  snapshot?: PublishedUniverseSnapshot;
  error?: string;
}

export async function fetchSharedUniverseForViewer(shareId: string): Promise<ViewerFetchResult> {
  const idToken = await getFirebaseIdToken();
  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  try {
    const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}/view`, {
      headers,
      cache: 'no-store',
    });
    const data = await res.json();
    if (res.ok && data.ok && data.snapshot) {
      return { status: 'ok', snapshot: data.snapshot };
    }
    if (res.status === 401 || data.code === 'AUTH_REQUIRED') {
      return { status: 'auth_required', error: data.error };
    }
    if (data.code === 'PUBLICATION_REVOKED') {
      return { status: 'revoked', error: data.error };
    }
    if (res.status === 403 || data.code === 'ACCESS_DENIED') {
      return { status: 'access_denied', error: data.error };
    }
    if (res.status === 404 || data.code === 'NOT_FOUND') {
      return { status: 'not_found', error: data.error };
    }
    return { status: 'error', error: data.error || 'Erro ao carregar universo compartilhado.' };
  } catch (err: any) {
    return {
      status: 'error',
      error: err?.message || 'Não foi possível conectar ao servidor para abrir o universo.',
    };
  }
}

export function buildShareUrl(shareId: string): string {
  if (typeof window === 'undefined') return `?share=${shareId}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('share', shareId);
  return url.toString();
}
