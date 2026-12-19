import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { Database, getDatabase } from 'firebase/database';
import firebaseConfig from '../../firebase-applet-config.json';
import { GoogleUserSummary } from '../types/settingsSyncShare';

export interface GoogleAuthStateSnapshot {
  initialized: boolean;
  available: boolean;
  user: GoogleUserSummary | null;
  authError: string | null;
}

export interface FirebaseDatabaseDiagnostics {
  projectId: string | null;
  hasAuthConfig: boolean;
  databaseURL: string | null;
  databaseProjectId: string | null;
  projectMismatch: boolean;
  source: 'firebase-applet-config' | 'vite-env' | 'process-env' | 'none';
  isValidUrl: boolean;
  validationError: string | null;
}

let cachedFirebaseApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDatabase: Database | null = null;
let cachedDatabaseUrl: string | null = null;
let authUnsubscribe: (() => void) | null = null;

let currentState: GoogleAuthStateSnapshot = {
  initialized: false,
  available: true,
  user: null,
  authError: null,
};

const listeners = new Set<(snapshot: GoogleAuthStateSnapshot) => void>();

function notifyListeners() {
  const snapshot: GoogleAuthStateSnapshot = { ...currentState };
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function mapUserSummary(user: User | null): GoogleUserSummary | null {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    displayName: user.displayName || user.email || 'Conta Google',
    photoURL: user.photoURL || undefined,
  };
}


export function validateFirebaseDatabaseUrl(rawUrl: string | null | undefined): {
  valid: boolean;
  normalized: string | null;
  error: string | null;
} {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return {
      valid: false,
      normalized: null,
      error:
        'A URL do Firebase Realtime Database (databaseURL) não está definida em firebase-applet-config.json nem em VITE_FIREBASE_DATABASE_URL.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        normalized: null,
        error: `Protocolo inválido para databaseURL (${parsed.protocol}). Use https://.`,
      };
    }
    const host = parsed.hostname.toLowerCase();
    const isRtdbHost =
      host.endsWith('.firebaseio.com') ||
      host.endsWith('.firebasedatabase.app') ||
      host === 'localhost' ||
      host === '127.0.0.1';
    if (!isRtdbHost) {
      return {
        valid: false,
        normalized: null,
        error: `O host "${parsed.hostname}" não corresponde a uma instância válida do Firebase Realtime Database.`,
      };
    }
    return {
      valid: true,
      normalized: `${parsed.protocol}//${parsed.host}`,
      error: null,
    };
  } catch {
    return {
      valid: false,
      normalized: null,
      error: `Formato inválido de databaseURL: "${trimmed}".`,
    };
  }
}

export function extractDatabaseProjectId(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    const firstLabel = host.split('.')[0] || '';
    if (!firstLabel || firstLabel === 'localhost' || firstLabel === '127') {
      return null;
    }
    return firstLabel.replace(/-default-rtdb$/, '') || null;
  } catch {
    return null;
  }
}

export function getFirebaseDatabaseDiagnostics(): FirebaseDatabaseDiagnostics {
  const cfg = firebaseConfig as Record<string, any> | undefined;
  const projectId = typeof cfg?.projectId === 'string' && cfg.projectId.trim() ? cfg.projectId.trim() : null;
  const hasAuthConfig = Boolean(cfg?.apiKey && projectId);

  let rawUrl = '';
  let source: FirebaseDatabaseDiagnostics['source'] = 'none';

  const fromConfig = typeof cfg?.databaseURL === 'string' ? cfg.databaseURL.trim() : '';
  if (fromConfig) {
    rawUrl = fromConfig;
    source = 'firebase-applet-config';
  }

  if (!rawUrl) {
    try {
      const viteUrl = import.meta.env?.VITE_FIREBASE_DATABASE_URL;
      if (typeof viteUrl === 'string' && viteUrl.trim()) {
        rawUrl = viteUrl.trim();
        source = 'vite-env';
      }
    } catch {
      // ignore in non-ESM/Node environments
    }
  }

  if (!rawUrl) {
    try {
      const procUrl = typeof process !== 'undefined' ? process.env?.VITE_FIREBASE_DATABASE_URL : undefined;
      if (typeof procUrl === 'string' && procUrl.trim()) {
        rawUrl = procUrl.trim();
        source = 'process-env';
      }
    } catch {
      // ignore
    }
  }

  const check = validateFirebaseDatabaseUrl(rawUrl);
  const databaseProjectId = check.valid ? extractDatabaseProjectId(check.normalized) : null;
  const projectMismatch = Boolean(
    projectId &&
      databaseProjectId &&
      databaseProjectId !== projectId
  );

  return {
    projectId,
    hasAuthConfig,
    databaseURL: check.normalized,
    databaseProjectId,
    projectMismatch,
    source,
    isValidUrl: check.valid,
    validationError: check.error,
  };
}

export function getFirebaseDatabaseUrl(): string | null {
  const diag = getFirebaseDatabaseDiagnostics();
  return diag.isValidUrl ? diag.databaseURL : null;
}

export function getFirebaseApp(): FirebaseApp | null {
  if (typeof window === 'undefined' || window.location?.protocol === 'file:') {
    return null;
  }
  if (cachedFirebaseApp) return cachedFirebaseApp;

  try {
    if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
      return null;
    }
    const apps = getApps();
    const databaseURL = getFirebaseDatabaseUrl();
    const appConfig = databaseURL ? { ...firebaseConfig, databaseURL } : { ...firebaseConfig };
    cachedFirebaseApp = apps.length > 0 ? apps[0] : initializeApp(appConfig);
    return cachedFirebaseApp;
  } catch {
    return null;
  }
}

export function getFirebaseAuth(): Auth | null {
  return ensureFirebaseAuth();
}

export function getFirebaseDatabase(): Database | null {
  const diag = getFirebaseDatabaseDiagnostics();
  if (!diag.isValidUrl || !diag.databaseURL) {
    return null;
  }
  const app = getFirebaseApp();
  if (!app) return null;
  if (cachedDatabase && cachedDatabaseUrl === diag.databaseURL) {
    return cachedDatabase;
  }
  try {
    cachedDatabase = getDatabase(app, diag.databaseURL);
    cachedDatabaseUrl = diag.databaseURL;
    return cachedDatabase;
  } catch {
    return null;
  }
}

function ensureFirebaseAuth(): Auth | null {
  if (typeof window === 'undefined' || window.location?.protocol === 'file:') {
    const isFileProtocol = typeof window !== 'undefined' && window.location?.protocol === 'file:';
    currentState = {
      ...currentState,
      initialized: true,
      available: false,
      authError: isFileProtocol
        ? 'Autenticação Google requer execução via servidor HTTP/HTTPS.'
        : null,
    };
    return null;
  }

  if (cachedAuth) return cachedAuth;

  try {
    if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId) {
      currentState = {
        ...currentState,
        initialized: true,
        available: false,
        authError: 'Configuração de autenticação Firebase não encontrada.',
      };
      return null;
    }

    const app = getFirebaseApp();
    if (!app) {
      throw new Error('Não foi possível inicializar o aplicativo Firebase.');
    }
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch (err: any) {
    currentState = {
      ...currentState,
      initialized: true,
      available: false,
      authError: err?.message || 'Não foi possível inicializar a autenticação Google.',
    };
    return null;
  }
}

export function formatGoogleAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela popup de login do Google. Permita popups para este site e tente novamente.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'O login com a conta Google foi cancelado antes da conclusão.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domínio não autorizado no Google Cloud / Firebase Auth. Adicione este domínio em Authorized JavaScript Origins e Domínios Autorizados.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O provedor Google não está habilitado no Firebase Authentication deste projeto.';
  }
  if (code === 'auth/invalid-api-key') {
    return 'A chave de configuração do Firebase (apiKey) é inválida.';
  }
  if (code === 'auth/user-disabled') {
    return 'Esta conta Google está desativada para acesso neste projeto Firebase.';
  }
  if (code === 'auth/internal-error') {
    return 'Erro interno no fluxo de autenticação Google. Verifique o Client ID e os domínios autorizados no Firebase Console.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Sem conexão com a internet para autenticar com o Google.';
  }
  return err?.message || 'Não foi possível concluir a autenticação Google.';
}

export function initGoogleAuth(): () => void {
  const auth = ensureFirebaseAuth();
  if (!auth) {
    notifyListeners();
    return () => {};
  }

  if (!authUnsubscribe) {
    authUnsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        const summary = mapUserSummary(user);
        currentState = {
          initialized: true,
          available: true,
          user: summary,
          authError: summary ? null : currentState.authError,
        };
        notifyListeners();
      },
      (err) => {
        currentState = {
          ...currentState,
          initialized: true,
          authError: err?.message || 'Erro ao acompanhar sessão Google.',
        };
        notifyListeners();
      }
    );
  }

  return () => {};
}

export function subscribeGoogleAuth(
  listener: (snapshot: GoogleAuthStateSnapshot) => void
): () => void {
  listeners.add(listener);
  listener({ ...currentState });
  return () => {
    listeners.delete(listener);
  };
}

export function getGoogleAuthStateSnapshot(): GoogleAuthStateSnapshot {
  return { ...currentState };
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const auth = ensureFirebaseAuth();
  if (!auth || !auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export interface RtdbAccessProbeResult {
  ok: boolean;
  kind: 'ok' | 'unconfigured' | 'needs_auth' | 'permission_denied' | 'db_unavailable' | 'offline' | 'timeout';
  status?: number;
  error?: string;
}

export async function probeRealtimeDatabaseAccess(
  uid: string,
  options?: {
    fetchFn?: typeof fetch;
    getDiagnosticsFn?: () => FirebaseDatabaseDiagnostics;
    getAuthFn?: () => Auth | null;
    getTokenFn?: (forceRefresh?: boolean) => Promise<string | null>;
    timeoutMs?: number;
  }
): Promise<RtdbAccessProbeResult> {
  const diag = (options?.getDiagnosticsFn || getFirebaseDatabaseDiagnostics)();
  if (!diag.isValidUrl || !diag.databaseURL) {
    return {
      ok: false,
      kind: 'unconfigured',
      error: diag.validationError || 'DATABASE_NOT_CONFIGURED',
    };
  }

  const auth = (options?.getAuthFn || getFirebaseAuth)();
  if (!auth || !auth.currentUser) {
    return {
      ok: false,
      kind: 'needs_auth',
      error: 'AUTH_REQUIRED: Sessão Google não autenticada no Firebase Authentication.',
    };
  }

  if (auth.currentUser.uid !== uid) {
    return {
      ok: false,
      kind: 'needs_auth',
      error: 'AUTH_UID_MISMATCH: A sessão Google ativa no Firebase Auth diverge do usuário exibido. Saia e entre novamente.',
    };
  }

  const token = await (options?.getTokenFn || getFirebaseIdToken)(false);
  if (!token) {
    return {
      ok: false,
      kind: 'needs_auth',
      error: 'AUTH_TOKEN_UNAVAILABLE: Não foi possível obter o token da conta Google.',
    };
  }

  const fetchImpl = options?.fetchFn || (typeof fetch === 'function' ? fetch : null);
  if (!fetchImpl) {
    return { ok: true, kind: 'ok' };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 6000;
  const timer = controller
    ? setTimeout(() => {
        try {
          controller.abort();
        } catch {
          // ignore
        }
      }, timeoutMs)
    : null;

  try {
    const endpoint = `${diag.databaseURL}/users/${encodeURIComponent(uid)}/meta/account.json?auth=${encodeURIComponent(token)}`;
    const res = await fetchImpl(endpoint, {
      method: 'GET',
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (res.ok) {
      return { ok: true, kind: 'ok', status: res.status };
    }

    let detail = '';
    try {
      const json = await res.json();
      detail = typeof json?.error === 'string' ? json.error : '';
    } catch {
      // ignore non-json response
    }

    if (res.status === 401 || res.status === 403) {
      const lower = detail.toLowerCase();
      if (!diag.projectMismatch && (lower.includes('expired') || lower.includes('invalid auth token'))) {
        return {
          ok: false,
          kind: 'needs_auth',
          status: res.status,
          error: `AUTH_TOKEN_INVALID: Token da sessão Google inválido ou expirado (${detail}). Entre novamente com sua conta Google.`,
        };
      }
      return {
        ok: false,
        kind: 'permission_denied',
        status: res.status,
        error: detail ? `PERMISSION_DENIED (${detail})` : 'PERMISSION_DENIED',
      };
    }

    if (res.status === 404) {
      return {
        ok: false,
        kind: 'db_unavailable',
        status: 404,
        error: `DB_UNAVAILABLE: Instância do Firebase Realtime Database não encontrada em ${diag.databaseURL} (HTTP 404).`,
      };
    }

    return {
      ok: false,
      kind: 'db_unavailable',
      status: res.status,
      error: `DB_UNAVAILABLE: O Realtime Database respondeu com HTTP ${res.status}${detail ? ` (${detail})` : ''}.`,
    };
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return {
        ok: false,
        kind: 'timeout',
        error: 'DB_TIMEOUT: Tempo limite excedido ao verificar conexão com o Firebase Realtime Database.',
      };
    }
    return {
      ok: false,
      kind: 'offline',
      error: 'NETWORK_OFFLINE: Não foi possível alcançar o Firebase Realtime Database pela rede.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function signInWithGoogle(): Promise<GoogleUserSummary | null> {
  const auth = ensureFirebaseAuth();
  if (!auth) {
    throw new Error(
      currentState.authError ||
        'Autenticação Google indisponível no modo arquivo local (file://).'
    );
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  try {
    currentState = {
      ...currentState,
      authError: null,
    };
    notifyListeners();

    const credential = await signInWithPopup(auth, provider);
    const summary = mapUserSummary(credential.user);
    currentState = {
      initialized: true,
      available: true,
      user: summary,
      authError: null,
    };
    notifyListeners();
    return summary;
  } catch (err: any) {
    const message = formatGoogleAuthError(err);
    currentState = {
      ...currentState,
      authError: message,
    };
    notifyListeners();
    throw new Error(message);
  }
}

export async function signInWithGoogleIdentityOnly(): Promise<GoogleUserSummary | null> {
  return signInWithGoogle();
}

export async function signOutGoogle(): Promise<void> {
  const auth = ensureFirebaseAuth();
  if (auth) {
    await signOut(auth);
  }
  currentState = {
    initialized: true,
    available: Boolean(auth),
    user: null,
    authError: null,
  };
  notifyListeners();
}
