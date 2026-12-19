import express, { Request, Response, Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  PublishedUniverseSnapshot,
  ShareAccessMode,
  ShareSyncBehavior,
  UniversePublication,
} from '../types/settingsSyncShare';

const FIREBASE_CERT_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const SAFE_SHARE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
}

export interface StoredShareRecord {
  publication: UniversePublication;
  snapshot: PublishedUniverseSnapshot;
}

export interface ShareRouterOptions {
  dataDir?: string;
  firebaseProjectId?: string;
  verifyToken?: (idToken: string) => Promise<VerifiedFirebaseUser | null>;
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

function resolveFirebaseProjectId(explicitId?: string): string {
  if (explicitId) return explicitId;
  if (process.env.FIREBASE_PROJECT_ID) return process.env.FIREBASE_PROJECT_ID;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (typeof parsed?.projectId === 'string' && parsed.projectId) {
        return parsed.projectId;
      }
    }
  } catch {
    // ignore
  }
  return '';
}

async function fetchGoogleX509Certs(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCertsExpiresAt > now && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }

  const res = await fetch(FIREBASE_CERT_URL);
  if (!res.ok) {
    throw new Error(`Falha ao carregar certificados públicos do Firebase (${res.status}).`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await res.json()) as Record<string, string>;

  cachedCerts = certs;
  cachedCertsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, 'base64');
}

export async function verifyFirebaseIdToken(
  idToken: string,
  firebaseProjectId: string
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || !firebaseProjectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
    const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));

    if (header?.alg !== 'RS256' || typeof header?.kid !== 'string') {
      return null;
    }

    const certs = await fetchGoogleX509Certs();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();

    const sigBuf = decodeBase64Url(sigB64);
    if (!verifier.verify(certPem, sigBuf)) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Defense-in-depth server sanitizer: even if a malicious client crafts a request containing
 * private author notes, secret sections/fields, or secret relations, strip them before persisting.
 */
export function enforceSanitizedPublishedSnapshot(
  rawSnapshot: PublishedUniverseSnapshot
): PublishedUniverseSnapshot {
  const entities = Array.isArray(rawSnapshot?.entities)
    ? rawSnapshot.entities.map((ent) => {
        const cleanSections = (ent.sections || [])
          .filter((sec) => sec.secrecy !== 'autor')
          .map((sec) => ({
            ...sec,
            fields: (sec.fields || []).filter((f) => f.secrecy !== 'autor'),
          }));
        const { authorNotes: _ignoredNotes, ...cleanEnt } = ent;
        return {
          ...cleanEnt,
          sections: cleanSections,
        };
      })
    : [];

  const publishedEntityIds = new Set(entities.map((e) => e.id));

  const relations = Array.isArray(rawSnapshot?.relations)
    ? rawSnapshot.relations
        .filter(
          (r) =>
            !r.isSecret &&
            r.status !== 'secreto' &&
            publishedEntityIds.has(r.sourceEntityId) &&
            publishedEntityIds.has(r.targetEntityId)
        )
        .map(({ notes: _ignoredRelNotes, ...rest }) => rest)
    : [];

  const works = Array.isArray(rawSnapshot?.works)
    ? rawSnapshot.works.map(({ workNotes: _ignoredWorkNotes, narrativePlanning, ...w }) => ({
        ...w,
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

  const chapters = Array.isArray(rawSnapshot?.chapters)
    ? rawSnapshot.chapters.map(({ authorNotes: _ignoredChapNotes, ...ch }) => ch)
    : [];

  const scenes = Array.isArray(rawSnapshot?.scenes)
    ? rawSnapshot.scenes.map(({ notes: _ignoredSceneNotes, ...sc }) => sc)
    : [];

  const sanitizedPub = rawSnapshot.publication
    ? {
        id: rawSnapshot.publication.id,
        projectId: rawSnapshot.publication.projectId,
        projectName: rawSnapshot.publication.projectName,
        title: rawSnapshot.publication.title,
        description: rawSnapshot.publication.description,
        accessMode: rawSnapshot.publication.accessMode,
        syncBehavior: rawSnapshot.publication.syncBehavior,
        selection: rawSnapshot.publication.selection,
        active: Boolean(rawSnapshot.publication.active),
        revoked: Boolean(rawSnapshot.publication.revoked),
        version: Number(rawSnapshot.publication.version || 1),
        createdAt: rawSnapshot.publication.createdAt,
        updatedAt: rawSnapshot.publication.updatedAt,
        lastSyncedAt: rawSnapshot.publication.lastSyncedAt,
        ownerDisplayName: rawSnapshot.publication.ownerDisplayName,
      }
    : rawSnapshot.publication;

  return {
    ...rawSnapshot,
    publication: sanitizedPub,
    entities,
    relations,
    works,
    chapters,
    scenes,
  };
}

function normalizeEmailsList(emails: unknown): string[] {
  if (!Array.isArray(emails)) return [];
  const cleaned = emails
    .map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : ''))
    .filter((e) => e.includes('@') && e.length <= 254);
  return Array.from(new Set(cleaned));
}

function getSafeShareFilePath(baseDir: string, shareId: string): string | null {
  if (!SAFE_SHARE_ID_REGEX.test(shareId)) return null;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, `${shareId}.json`);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function createShareApiRouter(options: ShareRouterOptions = {}): Router {
  const router = express.Router();
  const baseDir = path.resolve(
    options.dataDir || process.env.SHARE_DATA_DIR || path.join(process.cwd(), '.codex-data', 'shares')
  );
  const firebaseProjectId = resolveFirebaseProjectId(options.firebaseProjectId);

  const ensureDir = () => {
    if (!fs.existsSync(baseDir)) {
      fs.mkdirSync(baseDir, { recursive: true });
    }
  };

  const authenticateRequest = async (req: Request): Promise<VerifiedFirebaseUser | null> => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;
    if (options.verifyToken) {
      return options.verifyToken(token);
    }
    return verifyFirebaseIdToken(token, firebaseProjectId);
  };

  const readRecord = (shareId: string): StoredShareRecord | null => {
    const filePath = getSafeShareFilePath(baseDir, shareId);
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      return JSON.parse(fs.readFileSync(filePath, 'utf8')) as StoredShareRecord;
    } catch {
      return null;
    }
  };

  const writeRecord = (shareId: string, record: StoredShareRecord): void => {
    ensureDir();
    const filePath = getSafeShareFilePath(baseDir, shareId);
    if (!filePath) throw new Error('Identificador de publicação inválido.');
    fs.writeFileSync(filePath, JSON.stringify(record, null, 2), 'utf8');
  };

  // Apply no-store caching across sharing APIs so revocations apply immediately
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  // List owner's publications
  router.get('/shares/mine', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticação Google obrigatória para listar publicações.',
      });
      return;
    }

    ensureDir();
    const projectIdFilter = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const files = fs.readdirSync(baseDir).filter((f) => f.endsWith('.json'));
    const owned: UniversePublication[] = [];

    for (const f of files) {
      const shareId = f.slice(0, -5);
      const rec = readRecord(shareId);
      if (!rec) continue;
      if (rec.publication.ownerUid !== user.uid) continue;
      if (projectIdFilter && rec.publication.projectId !== projectIdFilter) continue;
      owned.push(rec.publication);
    }

    owned.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    res.json({ ok: true, publications: owned });
  });

  // Create a new publication (OWNER only)
  router.post('/shares', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Conecte sua conta Google para publicar e compartilhar universos.',
      });
      return;
    }

    const body = req.body || {};
    const snapshotInput = body.snapshot as PublishedUniverseSnapshot | undefined;
    const pubInput = body.publication as Partial<UniversePublication> | undefined;

    if (!snapshotInput || !snapshotInput.project || !pubInput || !pubInput.projectId) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'Dados da publicação ou snapshot incompletos.',
      });
      return;
    }

    const now = new Date().toISOString();
    const shareId = `sc_${crypto.randomBytes(8).toString('hex')}`;
    const accessMode: ShareAccessMode =
      pubInput.accessMode === 'private_google' ? 'private_google' : 'public_link';
    const syncBehavior: ShareSyncBehavior =
      pubInput.syncBehavior === 'synced' ? 'synced' : 'frozen';

    const publication: UniversePublication = {
      id: shareId,
      projectId: String(pubInput.projectId),
      projectName: String(pubInput.projectName || snapshotInput.project.name || 'Universo'),
      title: String(pubInput.title || snapshotInput.project.name || 'Universo Compartilhado').slice(0, 140),
      description: pubInput.description ? String(pubInput.description).slice(0, 500) : '',
      accessMode,
      syncBehavior,
      allowedEmails: normalizeEmailsList(pubInput.allowedEmails),
      selection: pubInput.selection!,
      active: pubInput.active !== false,
      revoked: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
      lastSyncedAt: now,
      ownerUid: user.uid,
      ownerEmail: (user.email || '').toLowerCase(),
    };

    const sanitizedSnapshot = enforceSanitizedPublishedSnapshot({
      ...snapshotInput,
      publication: {
        ...publication,
        ownerDisplayName: user.name || user.email || 'Autor',
      },
    });

    writeRecord(shareId, { publication, snapshot: sanitizedSnapshot });
    res.status(201).json({ ok: true, publication });
  });

  // Update publication config / content / revoke (OWNER only)
  router.put('/shares/:id', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({
        ok: false,
        code: 'AUTH_REQUIRED',
        error: 'Autenticação Google obrigatória.',
      });
      return;
    }

    const shareId = req.params.id;
    const existing = readRecord(shareId);
    if (!existing) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Publicação não encontrada.' });
      return;
    }

    if (existing.publication.ownerUid !== user.uid) {
      res.status(403).json({
        ok: false,
        code: 'FORBIDDEN',
        error: 'Apenas o proprietário da publicação pode alterá-la.',
      });
      return;
    }

    const body = req.body || {};
    const patch = (body.publication || {}) as Partial<UniversePublication>;
    const nextSnapshotInput = body.snapshot as PublishedUniverseSnapshot | undefined;
    const now = new Date().toISOString();

    const updatedPub: UniversePublication = {
      ...existing.publication,
      ...(typeof patch.title === 'string' ? { title: patch.title.slice(0, 140) } : {}),
      ...(typeof patch.description === 'string' ? { description: patch.description.slice(0, 500) } : {}),
      ...(patch.accessMode === 'private_google' || patch.accessMode === 'public_link'
        ? { accessMode: patch.accessMode }
        : {}),
      ...(patch.syncBehavior === 'frozen' || patch.syncBehavior === 'synced'
        ? { syncBehavior: patch.syncBehavior }
        : {}),
      ...(Array.isArray(patch.allowedEmails)
        ? { allowedEmails: normalizeEmailsList(patch.allowedEmails) }
        : {}),
      ...(patch.selection ? { selection: patch.selection } : {}),
      ...(typeof patch.active === 'boolean' ? { active: patch.active } : {}),
      ...(typeof patch.revoked === 'boolean' ? { revoked: patch.revoked } : {}),
      updatedAt: now,
      ...(nextSnapshotInput
        ? {
            version: existing.publication.version + 1,
            lastSyncedAt: now,
          }
        : {}),
    };

    const nextSnapshot = nextSnapshotInput
      ? enforceSanitizedPublishedSnapshot({
          ...nextSnapshotInput,
          publication: {
            ...updatedPub,
            ownerDisplayName: user.name || existing.snapshot.publication?.ownerDisplayName || 'Autor',
          },
        })
      : enforceSanitizedPublishedSnapshot({
          ...existing.snapshot,
          publication: {
            ...updatedPub,
            ownerDisplayName: existing.snapshot.publication?.ownerDisplayName || 'Autor',
          },
        });

    writeRecord(shareId, { publication: updatedPub, snapshot: nextSnapshot });
    res.json({ ok: true, publication: updatedPub });
  });

  // Delete publication permanently (OWNER only)
  router.delete('/shares/:id', async (req: Request, res: Response) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ ok: false, code: 'AUTH_REQUIRED', error: 'Autenticação obrigatória.' });
      return;
    }

    const shareId = req.params.id;
    const existing = readRecord(shareId);
    if (!existing) {
      res.status(404).json({ ok: false, code: 'NOT_FOUND', error: 'Publicação não encontrada.' });
      return;
    }

    if (existing.publication.ownerUid !== user.uid) {
      res.status(403).json({
        ok: false,
        code: 'FORBIDDEN',
        error: 'Apenas o proprietário pode excluir esta publicação.',
      });
      return;
    }

    const filePath = getSafeShareFilePath(baseDir, shareId);
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    res.json({ ok: true });
  });

  // Read-only VIEWER endpoint (public link or Google-authenticated allowlisted email)
  router.get('/shares/:id/view', async (req: Request, res: Response) => {
    const shareId = req.params.id;
    const existing = readRecord(shareId);
    if (!existing) {
      res.status(404).json({
        ok: false,
        code: 'NOT_FOUND',
        error: 'Este link de universo não existe ou foi removido.',
      });
      return;
    }

    const pub = existing.publication;
    if (!pub.active || pub.revoked) {
      res.status(403).json({
        ok: false,
        code: 'PUBLICATION_REVOKED',
        error: 'O acesso a este universo foi revogado ou pausado pelo autor.',
      });
      return;
    }

    if (pub.accessMode === 'private_google') {
      const user = await authenticateRequest(req);
      if (!user) {
        res.status(401).json({
          ok: false,
          code: 'AUTH_REQUIRED',
          error: 'Este é um universo privado. Entre com uma conta Google autorizada para visualizar.',
        });
        return;
      }

      const email = (user.email || '').toLowerCase();
      const isOwner = user.uid === pub.ownerUid;
      const isAllowedEmail =
        Boolean(email) && user.emailVerified !== false && pub.allowedEmails.includes(email);

      if (!isOwner && !isAllowedEmail) {
        res.status(403).json({
          ok: false,
          code: 'ACCESS_DENIED',
          error: `A conta ${email || 'autenticada'} não tem permissão para acessar este universo.`,
        });
        return;
      }
    }

    const sanitizedSnapshot = enforceSanitizedPublishedSnapshot(existing.snapshot);
    res.json({
      ok: true,
      role: 'VIEWER',
      snapshot: sanitizedSnapshot,
    });
  });

  return router;
}
