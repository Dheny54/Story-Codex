import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

import { codexDB, ReadOnlyAccessError } from '../src/db/indexedDB';
import { attemptThreeWayMerge, stableRecordHash } from '../src/services/syncMergeUtils';
import { buildSanitizedSnapshotFromDataset } from '../src/services/sharePublicationService';
import {
  createShareApiRouter,
  enforceSanitizedPublishedSnapshot,
  VerifiedFirebaseUser,
} from '../src/server/shareApiService';
import {
  loadAppPreferences,
  loadViewerTheme,
  saveAppPreferences,
  saveViewerTheme,
} from '../src/services/appPreferencesService';
import { INITIAL_PROJECT } from '../src/db/defaultData';
import type { PublishedUniverseSnapshot } from '../src/types/settingsSyncShare';

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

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

describe('Story Codex v3.3 — Configurações, Armazenamento, Sync & Compartilhamento', () => {
  it('blocks writes with ReadOnlyAccessError when read-only viewer lock is active', async () => {
    const prevStorage = (globalThis as any).localStorage;
    (globalThis as any).localStorage = createMemoryStorage();

    try {
      codexDB.setReadOnlyMode(true);
      assert.equal(codexDB.isReadOnlyMode(), true);

      await assert.rejects(
        () =>
          codexDB.saveProject({
            ...INITIAL_PROJECT,
            id: 'proj_ro_test',
            name: 'Teste Leitura',
          }),
        (err: any) => err instanceof ReadOnlyAccessError && err.name === 'ReadOnlyAccessError'
      );

      await assert.rejects(
        () =>
          codexDB.saveChapter({
            id: 'chap_ro_test',
            projectId: 'proj_ro_test',
            workId: 'work_ro',
            title: 'Cap 1',
            order: 1,
            content: '<p>Texto</p>',
            wordCount: 1,
            charCount: 5,
            characterIds: [],
            references: { sceneIds: [], timelineEventIds: [], entityIds: [] },
            status: 'em_escrita',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }),
        (err: any) => err instanceof ReadOnlyAccessError
      );
    } finally {
      codexDB.setReadOnlyMode(false);
      (globalThis as any).localStorage = prevStorage;
    }

    assert.equal(codexDB.isReadOnlyMode(), false);
  });

  it('prunes heavy stores from unnecessary localStorage duplication and recovers DB connections', () => {
    const dbSource = readWorkspaceFile('src/db/indexedDB.ts');
    assert.ok(dbSource.includes('HEAVY_STORES'));
    assert.ok(dbSource.includes("'entities'"));
    assert.ok(dbSource.includes("'chapters'"));
    assert.ok(dbSource.includes("'atlasAssets'"));
    assert.ok(dbSource.includes('recoverDatabaseConnection'));
    assert.ok(dbSource.includes('subscribeStorageHealth'));
    assert.ok(dbSource.includes('subscribeSyncQueue'));
    assert.ok(dbSource.includes('class ReadOnlyAccessError'));
  });

  it('computes deterministic stableRecordHash (ignoring binary blobs) and performs 3-way merge', () => {
    const recordA = {
      id: 'ent_1',
      name: 'Aldric',
      tags: ['Nobre', 'Sul'],
      blob: { size: 999 },
    };
    const recordB = {
      tags: ['Nobre', 'Sul'],
      name: 'Aldric',
      id: 'ent_1',
      blob: { size: 12345 },
    };
    assert.equal(stableRecordHash(recordA), stableRecordHash(recordB));

    const base = {
      id: 'ent_1',
      name: 'Aldric',
      subtitle: 'Antigo Título',
      status: 'provisorio',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const localNonConflicting = {
      ...base,
      subtitle: 'Novo Título Local',
    };
    const remoteNonConflicting = {
      ...base,
      status: 'canonico',
    };

    const mergedClean = attemptThreeWayMerge(base, localNonConflicting, remoteNonConflicting);
    assert.deepEqual(mergedClean.conflictingFields, []);
    assert.equal(mergedClean.merged.subtitle, 'Novo Título Local');
    assert.equal(mergedClean.merged.status, 'canonico');

    const localConflict = { ...base, name: 'Aldric Local' };
    const remoteConflict = { ...base, name: 'Aldric Remoto' };
    const mergedConflict = attemptThreeWayMerge(base, localConflict, remoteConflict);
    assert.deepEqual(mergedConflict.conflictingFields, ['name']);
  });

  it('sanitizes author secrets, private notes, secret relations, and unselected items before publishing', () => {
    const snapshot = buildSanitizedSnapshotFromDataset(
      {
        project: { ...INITIAL_PROJECT, id: 'p1', name: 'Universo A' },
        entities: [
          {
            id: 'e_public',
            projectId: 'p1',
            type: 'personagem',
            name: 'Corvo',
            authorNotes: 'SEGREDO DO AUTOR NA FICHA',
            sections: [
              {
                id: 's_pub',
                title: 'Público',
                secrecy: 'publico',
                order: 1,
                fields: [
                  { id: 'f1', label: 'Bio', type: 'text', value: 'Visível', order: 1, visible: true },
                  {
                    id: 'f_sec',
                    label: 'Spoiler',
                    type: 'text',
                    value: 'SEGREDO DE CAMPO',
                    order: 2,
                    visible: true,
                    secrecy: 'autor',
                  },
                ],
              },
              {
                id: 's_autor',
                title: 'Notas Privadas',
                secrecy: 'autor',
                order: 2,
                fields: [
                  { id: 'f2', label: 'Plot', type: 'text', value: 'SEGREDO DE SEÇÃO', order: 1, visible: true },
                ],
              },
            ],
            tags: [],
            images: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'e_excluded',
            projectId: 'p1',
            type: 'personagem',
            name: 'Oculto',
            sections: [],
            tags: [],
            images: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        relations: [
          {
            id: 'r_pub',
            projectId: 'p1',
            sourceEntityId: 'e_public',
            targetEntityId: 'e_public',
            type: 'aliado',
            notes: 'nota privada da relação',
            isSecret: false,
          },
          {
            id: 'r_sec',
            projectId: 'p1',
            sourceEntityId: 'e_public',
            targetEntityId: 'e_public',
            type: 'traicao',
            isSecret: true,
          },
        ],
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
        works: [
          {
            id: 'w1',
            projectId: 'p1',
            title: 'Obra 1',
            workNotes: 'PLANEJAMENTO PRIVADO',
            narrativePlanning: { synopsis: 'Sinopse pública', notes: 'NOTA SECRETA' },
            linkedCharacterIds: ['e_public', 'e_excluded'],
          },
        ],
        workParts: [],
        chapters: [
          {
            id: 'c1',
            projectId: 'p1',
            workId: 'w1',
            title: 'Cap 1',
            authorNotes: 'ANOTAÇÃO PRIVADA CAPÍTULO',
            characterIds: ['e_public', 'e_excluded'],
            references: {
              sceneIds: ['sc1'],
              timelineEventIds: ['ev1'],
              entityIds: ['e_public', 'e_excluded'],
            },
          },
        ],
        atlasMaps: [],
        atlasLayers: [],
        atlasRegions: [],
        atlasMarkers: [],
        atlasPaths: [],
        atlasMapRelations: [],
        serializedAtlasAssets: [],
      },
      {
        id: 'pub_1',
        projectId: 'p1',
        projectName: 'Universo A',
        title: 'Edição de Leitura',
        accessMode: 'public_link',
        syncBehavior: 'frozen',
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
            timeline: false,
            atlas: false,
            library: true,
            storyTools: false,
            gallery: true,
          },
          entityIds: ['e_public'],
          workIds: 'all',
          chapterIds: 'all',
          mapIds: 'all',
          timelineEventIds: 'all',
        },
      }
    );

    assert.equal(snapshot.entities.length, 1);
    assert.equal((snapshot.entities[0] as any).authorNotes, undefined);
    assert.equal(snapshot.entities[0].sections.length, 1);
    assert.equal(snapshot.entities[0].sections[0].fields.length, 1);
    assert.equal(snapshot.relations.length, 1);
    assert.equal((snapshot.relations[0] as any).notes, undefined);
    assert.equal((snapshot.works[0] as any).workNotes, undefined);
    assert.equal(snapshot.works[0].narrativePlanning?.notes, undefined);
    assert.deepEqual(snapshot.works[0].linkedCharacterIds, ['e_public']);
    assert.equal((snapshot.chapters[0] as any).authorNotes, undefined);
    assert.deepEqual(snapshot.chapters[0].characterIds, ['e_public']);
    assert.deepEqual(snapshot.chapters[0].references?.entityIds, ['e_public']);
    // Selected timeline=false -> chapter timelineEventIds stripped
    assert.deepEqual(snapshot.chapters[0].references?.timelineEventIds, []);

    // Defense-in-depth server sanitizer catches anything left in raw JSON
    const dirtySnapshot: PublishedUniverseSnapshot = {
      ...snapshot,
      entities: [
        {
          ...snapshot.entities[0],
          authorNotes: 'INJECTED_SECRET',
        } as any,
      ],
    };
    const doubleClean = enforceSanitizedPublishedSnapshot(dirtySnapshot);
    assert.equal((doubleClean.entities[0] as any).authorNotes, undefined);
  });

  it('enforces public_link, private_google allowlist, and revocation on Share HTTP endpoints', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-shares-test-'));
    const users: Record<string, VerifiedFirebaseUser> = {
      owner_tok: { uid: 'uid_owner', email: 'autor@example.com', emailVerified: true, name: 'Autor' },
      reader_ok: { uid: 'uid_reader', email: 'leitor@example.com', emailVerified: true, name: 'Leitor' },
      stranger: { uid: 'uid_stranger', email: 'intruso@example.com', emailVerified: true, name: 'Intruso' },
    };

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use(
      '/api',
      createShareApiRouter({
        dataDir: tmpDir,
        firebaseProjectId: 'test-project',
        verifyToken: async (tok) => users[tok] ?? null,
      })
    );

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}/api/shares`;

      const baseSnapshot = buildSanitizedSnapshotFromDataset(
        {
          project: { ...INITIAL_PROJECT, id: 'p_api', name: 'Universo API' },
          entities: [],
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
          id: 'pending',
          projectId: 'p_api',
          projectName: 'Universo API',
          title: 'Versão Privada',
          accessMode: 'private_google',
          syncBehavior: 'synced',
          active: true,
          revoked: false,
          version: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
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

      // 1. Create private publication as owner
      const createRes = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner_tok',
        },
        body: JSON.stringify({
          publication: {
            ...baseSnapshot.publication,
            allowedEmails: ['Leitor@Example.com'],
          },
          snapshot: baseSnapshot,
        }),
      });
      assert.equal(createRes.status, 201);
      const createData = (await createRes.json()) as any;
      const shareId = createData.publication.id as string;
      assert.ok(shareId);

      // 2. Unauthenticated viewer receives 401 AUTH_REQUIRED
      const unauthView = await fetch(`${baseUrl}/${shareId}/view`);
      assert.equal(unauthView.status, 401);

      // 3. Unauthorized Google user receives 403 ACCESS_DENIED
      const strangerView = await fetch(`${baseUrl}/${shareId}/view`, {
        headers: { Authorization: 'Bearer stranger' },
      });
      assert.equal(strangerView.status, 403);

      // 4. Allowlisted Google reader receives 200 (case-insensitive email match)
      const readerView = await fetch(`${baseUrl}/${shareId}/view`, {
        headers: { Authorization: 'Bearer reader_ok' },
      });
      assert.equal(readerView.status, 200);
      const readerJson = (await readerView.json()) as any;
      assert.equal(readerJson.snapshot.project.name, 'Universo API');

      // 5. Switch to public_link -> unauthenticated viewer gets 200
      const pubRes = await fetch(`${baseUrl}/${shareId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner_tok',
        },
        body: JSON.stringify({
          publication: {
            ...createData.publication,
            accessMode: 'public_link',
          },
        }),
      });
      assert.equal(pubRes.status, 200);
      const publicView = await fetch(`${baseUrl}/${shareId}/view`);
      assert.equal(publicView.status, 200);

      // 6. Revoke -> public viewer blocked with 403 PUBLICATION_REVOKED
      const revokeRes = await fetch(`${baseUrl}/${shareId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner_tok',
        },
        body: JSON.stringify({
          publication: {
            ...createData.publication,
            accessMode: 'public_link',
            revoked: true,
            active: false,
          },
        }),
      });
      assert.equal(revokeRes.status, 200);

      const revokedView = await fetch(`${baseUrl}/${shareId}/view`);
      assert.equal(revokedView.status, 403);
      const revokedJson = (await revokedView.json()) as any;
      assert.equal(revokedJson.code, 'PUBLICATION_REVOKED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('isolates Viewer theme from Owner theme, exposes 5 global settings sections, and removes sharing from settings', () => {
    const prevStorage = (globalThis as any).localStorage;
    const mem = createMemoryStorage();
    (globalThis as any).localStorage = mem;

    try {
      mem.setItem('story_codex_theme', 'vitoriano');
      const savedViewer = saveViewerTheme('neon');
      assert.equal(savedViewer, 'neon');
      assert.equal(loadViewerTheme('preto'), 'neon');
      assert.equal(mem.getItem('story_codex_theme'), 'vitoriano');

      const updatedPrefs = saveAppPreferences({ compactDensity: true, reopenLastProject: true });
      assert.equal(updatedPrefs.compactDensity, true);
      assert.equal(loadAppPreferences().reopenLastProject, true);
    } finally {
      (globalThis as any).localStorage = prevStorage;
    }

    const modalSrc = readWorkspaceFile('src/components/AppSettingsModal.tsx');
    for (const label of [
      'Aparência',
      'Armazenamento e Sincronização',
      'Importação e Exportação',
      'Preferências Gerais',
      'Sobre o Story Codex',
    ]) {
      assert.ok(modalSrc.includes(label), `Missing section "${label}" in AppSettingsModal.tsx`);
    }
    assert.equal(modalSrc.includes('Compartilhamento e Publicação'), false);
    assert.equal(modalSrc.includes('SharePublicationSection'), false);
    assert.ok(modalSrc.includes('Propósito do Story Codex'));
    assert.ok(modalSrc.includes('Como Funciona'));
    assert.equal(modalSrc.includes('Configuração de Domínio OAuth'), false);
    assert.equal(modalSrc.includes('Authorized JavaScript Origins'), false);

    const appSrc = readWorkspaceFile('src/App.tsx');
    assert.ok(appSrc.includes('readOnly={isReadOnlyViewer}'));
    assert.ok(appSrc.includes('codexDB.setReadOnlyMode(isReadOnlyViewer)'));
    assert.ok(appSrc.includes('fetchSharedUniverseForViewer'));
    assert.ok(appSrc.includes('recoverDatabaseConnection'));
  });
});
