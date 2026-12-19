import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Plus,
  Eye,
  EyeOff,
  Settings,
  CheckCircle2,
  RefreshCw,
  Download,
  X,
  BookOpen,
  Sparkles,
  Map,
  ChevronRight,
  Home,
  SpellCheck,
  Menu,
  MoreHorizontal
} from 'lucide-react';
import { Project, Entity } from '../types/codex';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import { ThemeSelector } from './ThemeSelector';
import { ThemeEmblem, ThemeHeaderOrnament } from './ThemeDecorations';
import { FullscreenButton } from './FullscreenButton';
import { normalizeThemeId } from '../themes/themeConfig';
import { ModalPortal } from './ModalPortal';

export type WorkspaceType = 'codex' | 'nomen' | 'atlas';

export interface HeaderProps {
  currentProject?: Project | null;
  project?: Project | null;
  projects?: Project[];
  allEntities?: Entity[];
  isAuthorMode?: boolean;
  theme?: string;
  saveStatus?: 'saved' | 'saving' | 'idle';
  activeWorkspace?: WorkspaceType;
  currentSectionLabel?: string;
  mobileSidebarOpen?: boolean;
  onToggleMobileSidebar?: () => void;
  onSelectWorkspace?: (workspace: WorkspaceType) => void;
  onReturnToHome?: () => void;
  onSelectProject?: (projectId: string) => void;
  onOpenNewProjectModal?: () => void;
  onOpenEditProjectModal?: () => void;
  onOpenSearch?: () => void;
  onOpenNewEntityModal?: () => void;
  onOpenSettings?: () => void;
  onToggleAuthorMode?: () => void;
  onChangeTheme?: (theme: any) => void;
  onOpenExport?: () => void;
  onOpenEntity?: (id: string) => void;
  onOpenDashboard?: () => void;
  readOnly?: boolean;
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentProject,
  project,
  projects,
  allEntities = [],
  isAuthorMode = true,
  theme = 'preto',
  saveStatus = 'saved',
  activeWorkspace = 'codex',
  currentSectionLabel,
  mobileSidebarOpen = false,
  onToggleMobileSidebar,
  onSelectWorkspace,
  onReturnToHome,
  onSelectProject,
  onOpenNewProjectModal,
  onOpenEditProjectModal,
  onOpenSearch,
  onOpenNewEntityModal,
  onOpenSettings,
  onToggleAuthorMode,
  onChangeTheme,
  onOpenExport,
  onOpenEntity,
  onOpenDashboard,
  readOnly = false,
  isPreviewMode = false,
  onExitPreview,
}) => {
  const { settings: spellSettings, customDictionary, openSpellcheckModal } = useSpellcheck();
  const activeProj = currentProject || project || { id: 'proj_default', name: 'Meu Universo' };
  const projectList: Project[] = (projects && projects.length > 0) ? projects : [activeProj as Project];

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // Keyboard shortcut Ctrl+K & Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        if (moreMenuOpen) setMoreMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen, moreMenuOpen]);

  // Close mobile overflow menu on outside pointerdown
  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [moreMenuOpen]);

  const searchResults = searchQuery.trim()
    ? (allEntities || [])
        .filter((ent) => {
          const q = searchQuery.toLowerCase();
          const matchesName = ent.name.toLowerCase().includes(q);
          const matchesSub = (ent.subtitle || '').toLowerCase().includes(q);
          const matchesTags = (ent.tags || []).some((t) => t.toLowerCase().includes(q));
          return matchesName || matchesSub || matchesTags;
        })
        .slice(0, 8)
    : [];

  const handleSelectSearchResult = (id: string) => {
    if (onOpenEntity) {
      onOpenEntity(id);
    }
    setSearchOpen(false);
    setSearchQuery('');
  };

  const activeThemeId = normalizeThemeId(theme);

  const renderWorkspaceButtons = (compactMobile = false) => (
    <div
      className={`flex items-center gap-1 bg-[var(--bg-primary)] p-1 rounded-lg border border-[var(--border-color)] ${
        compactMobile ? 'w-full justify-between' : ''
      }`}
    >
      <button
        type="button"
        onClick={() => onSelectWorkspace && onSelectWorkspace('codex')}
        className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
          compactMobile ? 'flex-1' : ''
        } ${
          activeWorkspace === 'codex'
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-color)] font-semibold'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <BookOpen size={13} className={activeWorkspace === 'codex' ? 'text-[var(--accent)]' : ''} />
        <span>Codex</span>
      </button>

      {!readOnly && (
        <button
          type="button"
          onClick={() => onSelectWorkspace && onSelectWorkspace('nomen')}
          className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
            compactMobile ? 'flex-1' : ''
          } ${
            activeWorkspace === 'nomen'
              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-color)] font-semibold'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sparkles size={13} className={activeWorkspace === 'nomen' ? 'text-[var(--accent)]' : ''} />
          <span>NOMEN</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onSelectWorkspace && onSelectWorkspace('atlas')}
        className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
          compactMobile ? 'flex-1' : ''
        } ${
          activeWorkspace === 'atlas'
            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-color)] font-semibold'
            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Map size={13} className={activeWorkspace === 'atlas' ? 'text-[var(--accent)]' : ''} />
        <span>Atlas</span>
      </button>
    </div>
  );

  return (
    <div className="codex-header flex flex-col sticky top-0 z-30 border-b border-[var(--border-color)] shadow-xs">
      {/* Primary Top Bar */}
      <header id="app-header" className="relative h-14 px-2.5 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Mobile Sidebar Toggle + Home Return + Project Dropdown */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink">
          {/* Mobile / Tablet Codex Sidebar Drawer Toggle */}
          {activeWorkspace === 'codex' && onToggleMobileSidebar && (
            <button
              type="button"
              onClick={onToggleMobileSidebar}
              aria-label={mobileSidebarOpen ? 'Fechar menu lateral' : 'Abrir menu lateral'}
              aria-expanded={mobileSidebarOpen}
              className={`lg:hidden flex items-center justify-center p-1.5 rounded-md border transition-colors cursor-pointer shrink-0 ${
                mobileSidebarOpen
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
              }`}
              title="Menu do Universo"
            >
              {mobileSidebarOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          )}

          {/* Back to Home / Library button */}
          {!readOnly && onReturnToHome && (
            <button
              type="button"
              onClick={onReturnToHome}
              className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-medium transition-colors cursor-pointer shrink-0"
              title="Voltar à Página Inicial / Biblioteca de Projetos"
            >
              <Home size={13} />
              <span className="hidden lg:inline">Universos</span>
            </button>
          )}

          {/* Brand & Project Selector */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              onClick={onOpenDashboard}
              className="w-7 h-7 rounded-sm bg-[var(--bg-secondary)] border border-[var(--border-strong)] text-[var(--accent)] flex items-center justify-center font-bold tracking-wider text-xs cursor-pointer hover:opacity-90 codex-theme-heading shrink-0"
              title="Ir para o Painel do Universo"
            >
              <ThemeEmblem themeId={activeThemeId} size={15} />
            </button>

            {readOnly ? (
              <span className="font-semibold text-xs sm:text-sm text-[var(--text-primary)] max-w-[140px] sm:max-w-[220px] truncate">
                {activeProj?.name || 'Universo'}
              </span>
            ) : (
              <div className="relative min-w-0">
                <select
                  value={activeProj?.id || ''}
                  onChange={(e) => {
                    if (e.target.value === '__new__') {
                      if (onOpenNewProjectModal) onOpenNewProjectModal();
                    } else if (e.target.value === '__edit__') {
                      if (onOpenEditProjectModal) onOpenEditProjectModal();
                    } else if (onSelectProject) {
                      onSelectProject(e.target.value);
                    }
                  }}
                  className="bg-transparent font-semibold text-xs sm:text-sm text-[var(--text-primary)] cursor-pointer pr-3 py-0.5 hover:underline focus:outline-none max-w-[115px] sm:max-w-[165px] lg:max-w-[190px] truncate"
                  title="Alternar universo / projeto"
                >
                  {(projectList || []).map((p) => (
                    <option key={p.id} value={p.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      {p.name}
                    </option>
                  ))}
                  {onOpenEditProjectModal && (
                    <option value="__edit__" className="bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                      ✏️ Renomear este universo...
                    </option>
                  )}
                  {onOpenNewProjectModal && (
                    <option value="__new__" className="bg-[var(--bg-surface)] text-[var(--accent)] font-semibold">
                      + Criar Novo Universo...
                    </option>
                  )}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Center: Workspaces Switcher (Tablet & Desktop md+) */}
        <div className="hidden md:flex items-center shrink-0">
          {renderWorkspaceButtons(false)}
        </div>

        {/* Right Controls: Search, Author Mode, Theme, Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Search Button */}
          <button
            type="button"
            onClick={() => {
              if (onOpenSearch) onOpenSearch();
              else setSearchOpen(true);
            }}
            className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-muted)] hover:border-[var(--text-muted)] transition-colors cursor-pointer"
            title="Buscar fichas (Ctrl+K)"
          >
            <Search size={13} />
            <span className="hidden xl:inline">Buscar...</span>
            <kbd className="hidden lg:inline-block text-[10px] font-mono text-[var(--text-muted)]">
              Ctrl+K
            </kbd>
          </button>

          {/* Inline Quick Search Dropdown Modal */}
          {searchOpen && (
            <ModalPortal>
              <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-start justify-center pt-14 sm:pt-20 px-3 sm:px-4">
                <div className="codex-modal w-full max-w-lg border border-[var(--border-color)] rounded-xl p-4 animate-in fade-in duration-150">
                  <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
                    <Search size={16} className="text-[var(--accent)] shrink-0" />
                    <input
                      autoFocus
                      type="text"
                      data-spellcheck-ignore="true"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Digite o nome, subtítulo ou tag da ficha..."
                      className="flex-1 min-w-0 bg-transparent text-sm text-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      onClick={() => setSearchOpen(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer p-1"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="mt-3 max-h-[60dvh] overflow-y-auto space-y-1">
                    {searchQuery.trim() === '' ? (
                      <p className="text-xs text-[var(--text-muted)] p-3 text-center">
                        Digite para buscar em todas as fichas da enciclopédia deste universo.
                      </p>
                    ) : searchResults.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] p-3 text-center">
                        Nenhum registro encontrado para "{searchQuery}".
                      </p>
                    ) : (
                      searchResults.map((res) => (
                        <button
                          key={res.id}
                          onClick={() => handleSelectSearchResult(res.id)}
                          className="w-full text-left p-2.5 rounded-lg hover:bg-[var(--bg-secondary)] flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--text-primary)] truncate">{res.name}</div>
                            {res.subtitle && <div className="text-[11px] text-[var(--text-muted)] truncate">{res.subtitle}</div>}
                          </div>
                          <span className="text-[10px] font-mono uppercase text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] shrink-0">
                            {res.type}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </ModalPortal>
          )}

          {/* Discreet Read-Only / Autosave status indicator */}
          {readOnly ? (
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-[var(--accent)] bg-[var(--bg-secondary)] border border-[var(--border-strong)]">
                <Eye size={11} />
                <span>Modo de leitura</span>
              </span>
              {isPreviewMode && onExitPreview && (
                <button
                  type="button"
                  onClick={onExitPreview}
                  className="px-2.5 py-1 rounded-md border border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)] text-xs font-semibold hover:bg-[var(--accent)]/20 cursor-pointer"
                >
                  Sair da pré-visualização
                </button>
              )}
            </div>
          ) : (
            <div className="hidden lg:flex items-center gap-1 px-2 py-0.5 rounded text-[11px] text-[var(--text-muted)] bg-[var(--bg-secondary)] border border-[var(--border-color)]">
              {saveStatus === 'saving' ? (
                <>
                  <RefreshCw size={11} className="animate-spin text-[var(--accent)]" />
                  <span>Salvando</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={11} className="text-emerald-500" />
                  <span>Salvo</span>
                </>
              )}
            </div>
          )}

          {/* Theme selector (Tablet & Desktop md+) */}
          {onChangeTheme && (
            <div className="hidden md:flex items-center">
              <ThemeSelector activeTheme={theme} onChangeTheme={onChangeTheme} />
            </div>
          )}

          {/* Author Mode toggle (Tablet & Desktop md+) */}
          {!readOnly && onToggleAuthorMode && (
            <button
              onClick={onToggleAuthorMode}
              title={isAuthorMode ? 'Modo Autor: Segredos e notas confidenciais visíveis' : 'Modo Leitor: Ocultar segredos do autor'}
              style={
                isAuthorMode
                  ? {
                      backgroundColor: 'var(--semantic-warn-bg)',
                      borderColor: 'var(--semantic-warn-border)',
                      color: 'var(--semantic-warn-fg)',
                    }
                  : undefined
              }
              className={`hidden md:flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded-md border transition-all cursor-pointer ${
                isAuthorMode
                  ? ''
                  : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              {isAuthorMode ? <Eye size={12} /> : <EyeOff size={12} />}
              <span className="hidden xl:inline">{isAuthorMode ? 'Autor' : 'Leitor'}</span>
            </button>
          )}

          {/* Quick New Entity Button (when in Codex) */}
          {!readOnly && activeWorkspace === 'codex' && onOpenNewEntityModal && (
            <button
              onClick={onOpenNewEntityModal}
              className="flex items-center gap-1 px-2.5 py-1.5 sm:py-1 rounded-md bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-medium hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
              title="Criar nova ficha no Codex"
            >
              <Plus size={13} />
              <span className="hidden sm:inline">Nova Ficha</span>
            </button>
          )}

          {/* Spellcheck, Export, Fullscreen, Settings inline on md+ */}
          <div className="hidden md:flex items-center gap-1.5">
            {!readOnly && (
              <button
                type="button"
                onClick={() => openSpellcheckModal('dictionary')}
                title={`Ortografia (${spellSettings.language}) & Dicionário Personalizado (${customDictionary.length} termos)`}
                className={`flex items-center gap-1 p-1.5 rounded-md border transition-colors cursor-pointer ${
                  spellSettings.enabled
                    ? 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--bg-secondary)]'
                    : 'border-[var(--border-color)] text-[var(--text-muted)] opacity-60 hover:opacity-100 hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <SpellCheck size={14} className={spellSettings.enabled ? 'text-[var(--accent)]' : ''} />
                <span className="hidden 2xl:inline text-xs font-medium">Dicionário</span>
              </button>
            )}

            {!readOnly && onOpenExport && (
              <button
                onClick={onOpenExport}
                title="Exportar HTML, Backup JSON ou Imprimir"
                className="p-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
              >
                <Download size={14} />
              </button>
            )}

            <FullscreenButton variant="header" />

            {!readOnly && onOpenSettings && (
              <button
                onClick={onOpenSettings}
                aria-label="Configurações gerais"
                title="Configurações Gerais do Story Codex"
                className="p-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
              >
                <Settings size={14} />
              </button>
            )}
          </div>

          {/* Mobile (< md) Overflow Actions Popover */}
          <div ref={moreMenuRef} className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-label="Mais opções do cabeçalho"
              aria-expanded={moreMenuOpen}
              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                moreMenuOpen
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
              }`}
              title="Temas, Backup, Dicionário e Opções"
            >
              <MoreHorizontal size={16} />
            </button>

            {moreMenuOpen && (
              <div className="codex-modal absolute right-0 top-full mt-2 w-[min(18rem,calc(100vw-1rem))] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl p-3 z-50 space-y-2.5 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border-color)]">
                  <span className="font-semibold text-[var(--text-primary)]">Opções do Universo</span>
                  <span className="flex items-center gap-1 text-[10px] font-mono text-[var(--text-muted)]">
                    {saveStatus === 'saving' ? (
                      <>
                        <RefreshCw size={10} className="animate-spin text-[var(--accent)]" />
                        <span>Salvando</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={10} className="text-emerald-500" />
                        <span>Salvo</span>
                      </>
                    )}
                  </span>
                </div>

                {onChangeTheme && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--text-secondary)]">Tema</span>
                    <ThemeSelector activeTheme={theme} onChangeTheme={onChangeTheme} />
                  </div>
                )}

                {!readOnly && onToggleAuthorMode && (
                  <button
                    type="button"
                    onClick={() => {
                      onToggleAuthorMode();
                      setMoreMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/60 text-[var(--text-primary)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      {isAuthorMode ? <Eye size={14} className="text-amber-500" /> : <EyeOff size={14} />}
                      <span>Modo {isAuthorMode ? 'Autor' : 'Leitor'}</span>
                    </span>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">Alternar</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        openSpellcheckModal('dictionary');
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <SpellCheck size={14} className={spellSettings.enabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
                      <span>Dicionário</span>
                    </button>
                  )}

                  {!readOnly && onOpenExport && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenExport();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <Download size={14} />
                      <span>Exportar</span>
                    </button>
                  )}

                  {!readOnly && onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] cursor-pointer"
                    >
                      <Settings size={14} />
                      <span>Configurações</span>
                    </button>
                  )}

                  <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-[var(--border-color)]">
                    <span className="text-[11px] text-[var(--text-secondary)]">Tela cheia</span>
                    <FullscreenButton variant="header" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
        <ThemeHeaderOrnament theme={theme} />
      </header>

      {/* Mobile Compact Workspace Switcher Bar (< 768px) */}
      <div className="md:hidden px-2.5 py-1.5 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/80">
        {renderWorkspaceButtons(true)}
      </div>

      {/* Breadcrumb Navigation Bar */}
      <div className="h-8 px-2.5 sm:px-4 bg-[var(--bg-primary)]/80 border-t border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-muted)] overflow-x-auto whitespace-nowrap scrollbar-none">
        <div className="flex items-center gap-1.5 min-w-0">
          {/* Breadcrumb Level 1: Página inicial */}
          {!readOnly && onReturnToHome && (
            <>
              <button
                type="button"
                onClick={onReturnToHome}
                className="flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
                title="Voltar à Página Inicial"
              >
                <Home size={11} />
                <span className="hidden sm:inline">Página inicial</span>
              </button>
              <ChevronRight size={11} className="text-[var(--border-color)] shrink-0" />
            </>
          )}

          {/* Breadcrumb Level 2: Nome do projeto */}
          <button
            type="button"
            onClick={onOpenDashboard}
            className="font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer max-w-[110px] sm:max-w-[160px] truncate"
            title="Painel geral deste universo"
          >
            {activeProj.name}
          </button>

          <ChevronRight size={11} className="text-[var(--border-color)] shrink-0" />

          {/* Breadcrumb Level 3: Espaço de trabalho */}
          <button
            type="button"
            onClick={() => onSelectWorkspace && onSelectWorkspace(activeWorkspace)}
            className="font-semibold text-[var(--text-primary)] hover:underline transition-all cursor-pointer capitalize shrink-0"
          >
            {activeWorkspace === 'codex'
              ? 'Codex'
              : activeWorkspace === 'nomen'
              ? 'NOMEN Lab'
              : 'Atlas'}
          </button>

          {/* Breadcrumb Level 4: Seção atual */}
          {currentSectionLabel && (
            <>
              <ChevronRight size={11} className="text-[var(--border-color)] shrink-0" />
              <span className="text-[var(--text-muted)] truncate max-w-[140px] sm:max-w-[220px]">
                {currentSectionLabel}
              </span>
            </>
          )}
        </div>

        {/* Right indicator of current workspace */}
        <div className="hidden sm:flex items-center gap-2 text-[10px] font-mono text-[var(--text-muted)] shrink-0 pl-3">
          <span>Espaço ativo:</span>
          <span className="uppercase font-bold text-[var(--accent)]">
            {activeWorkspace}
          </span>
        </div>
      </div>
    </div>
  );
};
export default Header;
