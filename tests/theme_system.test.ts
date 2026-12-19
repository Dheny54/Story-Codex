import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  ALL_THEME_CLASSES,
  CanonicalThemeId,
  STORY_CODEX_THEMES,
  getThemeDefinition,
  normalizeThemeId,
} from '../src/themes/themeConfig';

const ROOT_DIR = path.resolve(process.cwd());

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('Story Codex 3.1 — Theme Architecture & Skin System', () => {
  const expectedIds: CanonicalThemeId[] = [
    'preto',
    'branco',
    'steampunk',
    'neon',
    'vintage',
    'vitoriano',
    'cosmico',
  ];

  it('exposes exactly 7 canonical themes with accurate light/dark polarity flags', () => {
    assert.equal(STORY_CODEX_THEMES.length, 7);
    assert.deepEqual(
      STORY_CODEX_THEMES.map((t) => t.id),
      expectedIds
    );

    const lightIds = STORY_CODEX_THEMES.filter((t) => t.isLight).map((t) => t.id);
    const darkIds = STORY_CODEX_THEMES.filter((t) => !t.isLight).map((t) => t.id);

    assert.deepEqual(lightIds, ['branco', 'vintage']);
    assert.deepEqual(darkIds, ['preto', 'steampunk', 'neon', 'vitoriano', 'cosmico']);

    for (const theme of STORY_CODEX_THEMES) {
      assert.ok(theme.label.trim().length > 0, `label missing for ${theme.id}`);
      assert.ok(theme.identitySubtitle.trim().length > 0, `subtitle missing for ${theme.id}`);
      assert.ok(ALL_THEME_CLASSES.includes(`theme-${theme.id}`), `theme-${theme.id} missing in ALL_THEME_CLASSES`);
    }
  });

  it('normalizes canonical IDs, legacy aliases, whitespace/casing, and unknown fallbacks safely', () => {
    for (const id of expectedIds) {
      assert.equal(normalizeThemeId(id), id);
      assert.equal(normalizeThemeId(`  ${id.toUpperCase()}  `), id);
    }

    assert.equal(normalizeThemeId('dark'), 'preto');
    assert.equal(normalizeThemeId('light'), 'branco');
    assert.equal(normalizeThemeId('minimal'), 'branco');
    assert.equal(normalizeThemeId('cyberpunk'), 'neon');
    assert.equal(normalizeThemeId('encyclopedia'), 'vintage');
    assert.equal(normalizeThemeId('archive'), 'vintage');
    assert.equal(normalizeThemeId('dossier'), 'vintage');
    assert.equal(normalizeThemeId('fantasy'), 'vintage');
    assert.equal(normalizeThemeId('gothic'), 'vitoriano');

    assert.equal(normalizeThemeId(undefined), 'preto');
    assert.equal(normalizeThemeId(null), 'preto');
    assert.equal(normalizeThemeId(''), 'preto');
    assert.equal(normalizeThemeId('tema-inexistente'), 'preto');

    assert.equal(getThemeDefinition('encyclopedia').id, 'vintage');
    assert.equal(getThemeDefinition('unknown').id, 'preto');
  });

  it('defines two-layer tokens, shared component skins, and reduced-motion rules for all 7 themes in src/index.css', () => {
    const css = readWorkspaceFile('src/index.css');

    for (const id of expectedIds) {
      assert.ok(css.includes(`.theme-${id}`), `Missing CSS selector .theme-${id} in src/index.css`);
    }

    const requiredTokens = [
      '--theme-font-display',
      '--theme-font-ui',
      '--theme-font-mono',
      '--accent-contrast',
      '--graph-canvas-bg',
      '--semantic-success-fg',
      '--semantic-warn-fg',
      '--semantic-danger-fg',
      '--semantic-info-fg',
    ];
    for (const token of requiredTokens) {
      assert.ok(css.includes(token), `Missing token ${token} in src/index.css`);
    }

    const requiredSkins = [
      '.codex-stage-bg',
      '.codex-header',
      '.codex-sidebar',
      '.codex-panel',
      '.codex-card',
      '.codex-sheet',
      '.codex-modal',
      '.codex-btn-primary',
      '.codex-theme-heading',
      '.codex-divider-line',
    ];
    for (const skin of requiredSkins) {
      assert.ok(css.includes(skin), `Missing skin hook ${skin} in src/index.css`);
    }

    assert.ok(
      css.includes('@media (prefers-reduced-motion: reduce)'),
      'Missing prefers-reduced-motion: reduce safeguard in src/index.css'
    );
  });

  it('persists story_codex_theme and updates data-theme-mode in src/App.tsx', () => {
    const appSource = readWorkspaceFile('src/App.tsx');
    assert.ok(appSource.includes("localStorage.getItem('story_codex_theme')"));
    assert.ok(appSource.includes("localStorage.setItem('story_codex_theme'"));
    assert.ok(appSource.includes("setAttribute('data-theme-mode', themeDef.isLight ? 'light' : 'dark')"));
    assert.ok(appSource.includes('ThemeCanvasBackdrop'));
  });

  it('ensures decorative overlays in ThemeDecorations.tsx are strictly non-interactive and aria-hidden', () => {
    const decSource = readWorkspaceFile('src/components/ThemeDecorations.tsx');
    assert.ok(decSource.includes('export const ThemeEmblem'));
    assert.ok(decSource.includes('export const ThemeCanvasBackdrop'));
    assert.ok(decSource.includes('export const ThemeHeaderOrnament'));
    assert.ok(decSource.includes('export const ThemeDivider'));
    assert.ok(decSource.includes('pointer-events-none'));
    assert.ok(decSource.includes('aria-hidden="true"'));
  });

  it('integrates unified Create + Dropzone UniverseActionCard in HomeProjectsView with top-right Settings gear and discreet Backup/Export action', () => {
    const homeSource = readWorkspaceFile('src/components/HomeProjectsView.tsx');
    assert.equal(homeSource.includes('ThemeSelector'), false, 'HomeProjectsView must not render ThemeSelector');
    assert.ok(homeSource.includes('onOpenSettings'), 'HomeProjectsView must accept onOpenSettings');
    assert.ok(homeSource.includes('aria-label="Abrir configurações"'), 'HomeProjectsView must render gear Settings button');
    assert.ok(homeSource.includes('<UniverseActionCard'), 'HomeProjectsView must render unified UniverseActionCard');
    assert.equal(homeSource.includes('<span>Novo Universo</span>'), false, 'HomeProjectsView must not render standalone Novo Universo header button');
    assert.equal(homeSource.includes('<span>Backup e Exportação</span>'), false, 'HomeProjectsView must not render standalone Backup e Exportação button');
    assert.ok(homeSource.includes('onOpenExportBackup'), 'UniverseActionCard must still receive onOpenExportBackup fallback');

    const actionCard = readWorkspaceFile('src/components/UniverseActionCard.tsx');
    assert.ok(actionCard.includes('Criar Novo Universo'));
    assert.ok(actionCard.includes('Comece uma nova narrativa do zero'));
    assert.ok(actionCard.includes('Arraste um arquivo aqui ou'));
    assert.ok(actionCard.includes('abra do computador'));
    assert.ok(actionCard.includes('onDragEnter') && actionCard.includes('onDragOver') && actionCard.includes('onDrop'));
    assert.ok(actionCard.includes('isDragActive'));
    assert.ok(actionCard.includes('validateBackupFileExtensionAndSize'));
    assert.ok(actionCard.includes('codex-card') && actionCard.includes('codex-dropzone-active'));

    const css = readWorkspaceFile('src/index.css');
    assert.ok(css.includes('.codex-universe-hub-card'));
    assert.ok(css.includes('.codex-dropzone-active'));

    const settingsModal = readWorkspaceFile('src/components/AppSettingsModal.tsx');
    assert.ok(settingsModal.includes('STORY_CODEX_THEMES'));
    assert.ok(settingsModal.includes('onChangeTheme'));
    assert.ok(settingsModal.includes('codex-modal'));
    assert.ok(settingsModal.includes('codex-theme-heading'));

    const appSource = readWorkspaceFile('src/App.tsx');
    assert.ok(appSource.includes('AppSettingsModal'));
    assert.ok(appSource.includes('onOpenSettings={() => setAppSettingsOpen(true)}'));
    assert.ok(appSource.includes('onImportProjectFile={handleImportProjectFile}'));
  });

  it('applies Story Codex themes and shared skins consistently across NOMEN components', () => {
    const nomenLab = readWorkspaceFile('src/components/NomenLabView.tsx');
    assert.ok(nomenLab.includes('nomen-scope'));
    assert.ok(nomenLab.includes('bg-transparent'));

    const nomenApp = readWorkspaceFile('src/nomen/App.tsx');
    assert.ok(nomenApp.includes("localStorage.getItem('story_codex_theme')"));
    assert.ok(nomenApp.includes('ThemeCanvasBackdrop'));
    assert.ok(nomenApp.includes('nomen-scope'));

    const nomenFiles = [
      'src/nomen/components/layout/Header.tsx',
      'src/nomen/components/layout/Sidebar.tsx',
      'src/nomen/components/common/FilterPanel.tsx',
      'src/nomen/components/common/VariationsModal.tsx',
      'src/nomen/components/catalog/CatalogView.tsx',
      'src/nomen/components/catalog/CatalogItemModal.tsx',
      'src/nomen/components/families/FamiliesView.tsx',
      'src/nomen/components/profiles/ProfilesView.tsx',
      'src/nomen/components/profiles/ProfileEditorModal.tsx',
      'src/nomen/components/profiles/AiProfileRulesModal.tsx',
      'src/nomen/engine/profileRuleValidator.ts',
      'src/nomen/components/categories/CategoryGeneratorView.tsx',
      'src/nomen/components/categories/CreaturesView.tsx',
      'src/nomen/components/categories/AstronomySystemView.tsx',
      'src/nomen/components/settings/SettingsView.tsx',
      'src/nomen/components/generator/HubGenerator.tsx',
    ];

    for (const file of nomenFiles) {
      const src = readWorkspaceFile(file);
      assert.equal(src.includes('font-cinzel'), false, `${file} should use codex-theme-heading instead of font-cinzel`);
      assert.equal(src.includes('bg-red-950'), false, `${file} should use semantic tokens instead of bg-red-950`);
      assert.equal(src.includes('bg-amber-950'), false, `${file} should use semantic tokens instead of bg-amber-950`);
      assert.equal(src.includes('text-rose-300'), false, `${file} should use semantic tokens instead of text-rose-300`);
    }
  });

  it('adapts RelationGraph, GenealogicalCanvas, and FamilyTree to active theme while keeping minimalist themes free of ornaments', () => {
    const css = readWorkspaceFile('src/index.css');
    const requiredGraphTokensAndClasses = [
      '.codex-graph-stage',
      '.codex-genealogy-card',
      '.codex-family-stage',
      '--graph-spouse-color',
      '--graph-parent-color',
      '--graph-mother-color',
      '--graph-sibling-color',
      '--graph-ancestor-color',
      '.theme-preto .codex-graph-stage',
      '.theme-branco .codex-graph-stage',
    ];
    for (const item of requiredGraphTokensAndClasses) {
      assert.ok(css.includes(item), `Missing ${item} in src/index.css`);
    }

    const backdrop = readWorkspaceFile('src/components/GraphThemeBackdrop.tsx');
    assert.ok(backdrop.includes("theme === 'preto' || theme === 'branco'"));
    assert.ok(backdrop.includes('return null'));
    for (const theme of ['steampunk', 'vitoriano', 'neon', 'cosmico', 'vintage']) {
      assert.ok(backdrop.includes(theme), `Missing backdrop visuals for ${theme}`);
    }

    const relationGraph = readWorkspaceFile('src/components/RelationGraph.tsx');
    assert.ok(relationGraph.includes('codex-graph-stage'));
    assert.ok(relationGraph.includes('GraphThemeBackdrop'));

    const geneCanvas = readWorkspaceFile('src/components/GenealogicalCanvas.tsx');
    assert.ok(geneCanvas.includes('codex-graph-stage'));
    assert.ok(geneCanvas.includes('codex-genealogy-card'));
    assert.ok(geneCanvas.includes('GraphThemeBackdrop'));
    assert.ok(geneCanvas.includes('--graph-spouse-color'));

    const familyTree = readWorkspaceFile('src/components/FamilyTree.tsx');
    assert.ok(familyTree.includes('codex-family-stage'));
    assert.ok(familyTree.includes('codex-btn-primary'));
  });

  it('provides a theme-consistent FullscreenButton across workspace, home, and standalone NOMEN headers, and pins theme stage backgrounds during scroll', () => {
    const fsBtn = readWorkspaceFile('src/components/FullscreenButton.tsx');
    assert.ok(fsBtn.includes('Maximize2') && fsBtn.includes('Minimize2'));
    assert.ok(fsBtn.includes('fullscreenchange'));
    assert.ok(fsBtn.includes('requestFullscreen'));
    assert.ok(fsBtn.includes('exitFullscreen'));

    const mainHeader = readWorkspaceFile('src/components/Header.tsx');
    assert.ok(mainHeader.includes('<FullscreenButton'));

    const homeView = readWorkspaceFile('src/components/HomeProjectsView.tsx');
    assert.ok(homeView.includes('<FullscreenButton'));

    const nomenHeader = readWorkspaceFile('src/nomen/components/layout/Header.tsx');
    assert.ok(nomenHeader.includes('showFullscreenButton'));
    assert.ok(nomenHeader.includes('<FullscreenButton'));

    const nomenApp = readWorkspaceFile('src/nomen/App.tsx');
    assert.ok(nomenApp.includes('showFullscreenButton'));
    assert.ok(nomenApp.includes('overflow-hidden'));

    const appSource = readWorkspaceFile('src/App.tsx');
    assert.ok(appSource.includes('codex-stage-bg relative flex-1 h-full min-h-0 overflow-hidden'));

    const css = readWorkspaceFile('src/index.css');
    assert.ok(css.includes('.nomen-scope .codex-panel'));
    assert.ok(css.includes('.nomen-scope .codex-card'));
  });
});
