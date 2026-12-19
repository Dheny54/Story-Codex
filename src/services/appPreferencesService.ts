import { AppPreferences } from '../types/settingsSyncShare';
import { CanonicalThemeId, normalizeThemeId } from '../themes/themeConfig';

const APP_PREFS_STORAGE_KEY = 'story_codex_app_settings_v1';
const VIEWER_THEME_STORAGE_KEY = 'story_codex_viewer_theme';

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  compactDensity: false,
  showThemeDecorations: true,
  readingFontScale: 'normal',
  autoSaveDebounceMs: 650,
  immediateLocalSave: true,
  autoSyncEnabled: true,
  confirmBeforeDelete: true,
  reopenLastProject: false,
};

const listeners = new Set<(prefs: AppPreferences, meta?: { source: 'local' | 'remote' }) => void>();

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage as Storage;
    }
  } catch {
    // ignore
  }
  return null;
}

export function loadAppPreferences(): AppPreferences {
  try {
    const storage = getSafeStorage();
    const raw = storage?.getItem(APP_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_APP_PREFERENCES };
    return {
      compactDensity: Boolean(parsed.compactDensity),
      showThemeDecorations:
        parsed.showThemeDecorations === undefined ? true : Boolean(parsed.showThemeDecorations),
      readingFontScale:
        parsed.readingFontScale === 'large' || parsed.readingFontScale === 'xlarge'
          ? parsed.readingFontScale
          : 'normal',
      autoSaveDebounceMs:
        typeof parsed.autoSaveDebounceMs === 'number' &&
        parsed.autoSaveDebounceMs >= 200 &&
        parsed.autoSaveDebounceMs <= 5000
          ? parsed.autoSaveDebounceMs
          : DEFAULT_APP_PREFERENCES.autoSaveDebounceMs,
      immediateLocalSave:
        parsed.immediateLocalSave === undefined ? true : Boolean(parsed.immediateLocalSave),
      autoSyncEnabled:
        parsed.autoSyncEnabled === undefined ? true : Boolean(parsed.autoSyncEnabled),
      confirmBeforeDelete:
        parsed.confirmBeforeDelete === undefined ? true : Boolean(parsed.confirmBeforeDelete),
      reopenLastProject: Boolean(parsed.reopenLastProject),
      ...(typeof parsed.updatedAt === 'string' && parsed.updatedAt
        ? { updatedAt: parsed.updatedAt }
        : {}),
    };
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(
  partial: Partial<AppPreferences>,
  options?: { source?: 'local' | 'remote' }
): AppPreferences {
  const source: 'local' | 'remote' = options?.source || 'local';
  const next: AppPreferences = {
    ...loadAppPreferences(),
    ...partial,
    updatedAt: partial.updatedAt || new Date().toISOString(),
  };
  try {
    getSafeStorage()?.setItem(APP_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  listeners.forEach((cb) => {
    try {
      cb(next, { source });
    } catch {
      // ignore
    }
  });
  return next;
}

export const getAppPreferences = loadAppPreferences;
export const updateAppPreferences = saveAppPreferences;

export function subscribeAppPreferences(
  cb: (prefs: AppPreferences, meta?: { source: 'local' | 'remote' }) => void
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function applyAppPreferencesToDocument(prefs: AppPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-codex-density', prefs.compactDensity ? 'compact' : 'normal');
  root.setAttribute('data-codex-decorations', prefs.showThemeDecorations ? 'on' : 'off');
  root.setAttribute('data-codex-reading-scale', prefs.readingFontScale);
}

export function loadViewerTheme(fallbackTheme: string): CanonicalThemeId {
  try {
    const saved = getSafeStorage()?.getItem(VIEWER_THEME_STORAGE_KEY);
    if (saved) return normalizeThemeId(saved);
  } catch {
    // ignore
  }
  return normalizeThemeId(fallbackTheme);
}

export function saveViewerTheme(themeId: string): CanonicalThemeId {
  const normalized = normalizeThemeId(themeId);
  try {
    getSafeStorage()?.setItem(VIEWER_THEME_STORAGE_KEY, normalized);
  } catch {
    // ignore
  }
  return normalized;
}
