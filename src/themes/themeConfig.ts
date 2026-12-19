export type CanonicalThemeId =
  | 'preto'
  | 'branco'
  | 'steampunk'
  | 'neon'
  | 'vintage'
  | 'vitoriano'
  | 'cosmico';

export interface ThemePalettePreview {
  bg: string;
  secondary: string;
  surface: string;
  accent: string;
  secondaryAccent: string;
  text: string;
  border: string;
}

export interface ThemeDefinition {
  id: CanonicalThemeId;
  label: string;
  shortLabel: string;
  identitySubtitle: string;
  isLight: boolean;
  palette: ThemePalettePreview;
}

export const STORY_CODEX_THEMES: readonly ThemeDefinition[] = [
  {
    id: 'preto',
    label: 'Preto Absoluto',
    shortLabel: 'Preto Absoluto',
    identitySubtitle: 'Minimalismo escuro',
    isLight: false,
    palette: {
      bg: '#050507',
      secondary: '#0d0d11',
      surface: '#141419',
      accent: '#38bdf8',
      secondaryAccent: '#64748b',
      text: '#f4f4f5',
      border: '#27272e',
    },
  },
  {
    id: 'branco',
    label: 'Branco Minimalista',
    shortLabel: 'Branco Minimalista',
    identitySubtitle: 'Editorial claro',
    isLight: true,
    palette: {
      bg: '#f8fafc',
      secondary: '#f1f5f9',
      surface: '#ffffff',
      accent: '#2563eb',
      secondaryAccent: '#475569',
      text: '#0f172a',
      border: '#e2e8f0',
    },
  },
  {
    id: 'steampunk',
    label: 'Steampunk',
    shortLabel: 'Steampunk',
    identitySubtitle: 'Bronze e engrenagens',
    isLight: false,
    palette: {
      bg: '#14100c',
      secondary: '#1d1712',
      surface: '#261e17',
      accent: '#d98a2b',
      secondaryAccent: '#8c6239',
      text: '#f7e8cc',
      border: '#57412d',
    },
  },
  {
    id: 'neon',
    label: 'Neon Cyberpunk',
    shortLabel: 'Cyberpunk',
    identitySubtitle: 'HUD ciano e magenta',
    isLight: false,
    palette: {
      bg: '#05060f',
      secondary: '#0b0c1d',
      surface: '#10122a',
      accent: '#00e5ff',
      secondaryAccent: '#ec4899',
      text: '#f1f5f9',
      border: '#222652',
    },
  },
  {
    id: 'vintage',
    label: 'Vintage Pergaminho',
    shortLabel: 'Pergaminho',
    identitySubtitle: 'Arquivo histórico e sépia',
    isLight: true,
    palette: {
      bg: '#ded1b8',
      secondary: '#d1c1a3',
      surface: '#eadfc9',
      accent: '#7c3518',
      secondaryAccent: '#5e4b35',
      text: '#21160e',
      border: '#b49e7b',
    },
  },
  {
    id: 'vitoriano',
    label: 'Vitoriano Gótico',
    shortLabel: 'Vitoriano Gótico',
    identitySubtitle: 'Borgonha e ouro imperial',
    isLight: false,
    palette: {
      bg: '#0e0508',
      secondary: '#18090f',
      surface: '#220e15',
      accent: '#d4af37',
      secondaryAccent: '#9f1239',
      text: '#f8ede9',
      border: '#4d1f2b',
    },
  },
  {
    id: 'cosmico',
    label: 'Cósmico Arcano',
    shortLabel: 'Cósmico Arcano',
    identitySubtitle: 'Constelações e ametista',
    isLight: false,
    palette: {
      bg: '#060714',
      secondary: '#0d0e24',
      surface: '#151738',
      accent: '#a855f7',
      secondaryAccent: '#67e8f9',
      text: '#f1ecff',
      border: '#2c2d63',
    },
  },
] as const;

const LEGACY_THEME_MAP: Record<string, CanonicalThemeId> = {
  preto: 'preto',
  dark: 'preto',
  branco: 'branco',
  light: 'branco',
  minimal: 'branco',
  steampunk: 'steampunk',
  neon: 'neon',
  cyberpunk: 'neon',
  vintage: 'vintage',
  encyclopedia: 'vintage',
  archive: 'vintage',
  dossier: 'vintage',
  fantasy: 'vintage',
  vitoriano: 'vitoriano',
  gothic: 'vitoriano',
  cosmico: 'cosmico',
};

export const ALL_THEME_CLASSES: readonly string[] = [
  'theme-preto',
  'theme-branco',
  'theme-steampunk',
  'theme-neon',
  'theme-vintage',
  'theme-vitoriano',
  'theme-cosmico',
  'theme-encyclopedia',
  'theme-archive',
  'theme-minimal',
  'theme-cyberpunk',
  'theme-dark',
  'theme-gothic',
  'theme-light',
  'theme-dossier',
  'theme-fantasy',
];

export function normalizeThemeId(rawTheme?: string | null): CanonicalThemeId {
  if (!rawTheme) return 'preto';
  const normalized = rawTheme.trim().toLowerCase();
  return LEGACY_THEME_MAP[normalized] || 'preto';
}

export function getThemeDefinition(themeId?: string | null): ThemeDefinition {
  const canonical = normalizeThemeId(themeId);
  return STORY_CODEX_THEMES.find((t) => t.id === canonical) || STORY_CODEX_THEMES[0];
}
