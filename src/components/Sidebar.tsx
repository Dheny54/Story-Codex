import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  MapPin,
  Globe,
  Compass,
  Fingerprint,
  Sun,
  Shield,
  Package,
  Calendar,
  Sparkles,
  GitBranch,
  Network,
  Star,
  Swords,
  Clapperboard,
  ListOrdered,
  BookMarked,
  KeyRound,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  PlusCircle,
  SlidersHorizontal,
  Tag,
  Layers,
  Folder,
  Library,
  X
} from 'lucide-react';
import { EntityCategory, CategoryDefinition, EntityFolder } from '../types/codex';
import { ShareContentModules } from '../types/settingsSyncShare';
import { CategoryIcon } from './CategoryIcon';
import { ALL_STORY_TOOL_TABS, StoryToolTab } from './StoryToolsView';

export const SIDEBAR_STORY_TOOLS: ReadonlyArray<{
  id: StoryToolTab;
  label: string;
  collapsedTitle: string;
}> = [
  { id: 'overview', label: 'Painel & Faíscas', collapsedTitle: 'Painel Narrativo & Faíscas' },
  { id: 'library', label: 'Biblioteca Narrativa', collapsedTitle: 'Biblioteca Narrativa' },
  { id: 'arcs', label: 'Arcos de Personagens', collapsedTitle: 'Arcos Narrativos' },
  { id: 'conflicts', label: 'Conflitos & Forças', collapsedTitle: 'Conflitos & Forças' },
  { id: 'scenes', label: 'Cenas do Enredo', collapsedTitle: 'Cenas do Enredo' },
  { id: 'beats', label: 'Story Beats', collapsedTitle: 'Story Beats' },
  { id: 'storySpine', label: 'Story Spine', collapsedTitle: 'Story Spine' },
  { id: 'clues', label: 'Pistas / Foreshadowing', collapsedTitle: 'Pistas & Foreshadowing' },
];

export type NavSection =
  | 'dashboard'
  | 'category'
  | 'timeline'
  | 'relations'
  | 'familyTree'
  | 'nomen-lab'
  | 'nomenLab'
  | 'atlas'
  | 'overview'
  | 'library'
  | 'arcs'
  | 'conflicts'
  | 'scenes'
  | 'beats'
  | 'storySpine'
  | 'clues'
  | 'continuity';

export interface SidebarProps {
  currentView?: string;
  currentSection?: any;
  selectedCategory?: string;
  categoriesList?: CategoryDefinition[];
  categoryCounts?: Record<string, number>;
  entityCounts?: Record<string, number>;
  totalEntities?: number;
  folders?: EntityFolder[];
  selectedFolderId?: string | null;
  onSelectFolder?: (folderId: string | null, categoryId?: string) => void;
  auditIssuesCount?: number;
  continuityIssueCount?: number;
  isCollapsed?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onToggleCollapse?: () => void;
  onSelectView?: (view: string, category?: string) => void;
  onSelectStoryTool?: (tool: string) => void;
  onNavigate?: (section: any, category?: string) => void;
  onCreateEntity?: (category: string) => void;
  onQuickCreateCategory?: (cat: string) => void;
  onOpenCategoryManager?: () => void;
  onOpenTagManager?: () => void;
  readOnly?: boolean;
  visibleModules?: ShareContentModules;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView = 'dashboard',
  currentSection,
  selectedCategory = 'personagem',
  categoriesList,
  categoryCounts,
  entityCounts,
  totalEntities,
  folders = [],
  selectedFolderId,
  onSelectFolder,
  auditIssuesCount,
  continuityIssueCount,
  isCollapsed: controlledCollapsed,
  mobileOpen = false,
  onCloseMobile,
  onToggleCollapse: controlledToggleCollapse,
  onSelectView,
  onSelectStoryTool,
  onNavigate,
  onCreateEntity,
  onQuickCreateCategory,
  onOpenCategoryManager,
  onOpenTagManager,
  readOnly = false,
  visibleModules,
}) => {
  const [internalCollapsed, setInternalCollapsed] = useState(false);
  const isCollapsed = mobileOpen ? false : (controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed);
  const toggleCollapse = controlledToggleCollapse || (() => setInternalCollapsed((prev) => !prev));

  const [encyclopediaOpen, setEncyclopediaOpen] = useState(true);
  const [organizationOpen, setOrganizationOpen] = useState(true);
  const [storyOpen, setStoryOpen] = useState(true);

  const activeSection = currentSection || currentView;
  const counts = categoryCounts || entityCounts || {};
  const totalEntitiesCount =
    totalEntities !== undefined
      ? totalEntities
      : Object.values(counts).reduce((acc: number, curr: unknown) => acc + (Number(curr) || 0), 0);
  const issuesCount = auditIssuesCount !== undefined ? auditIssuesCount : (continuityIssueCount || 0);

  const handleNavigate = (section: string, category?: string) => {
    const isStoryTool = (ALL_STORY_TOOL_TABS as readonly string[]).includes(section);

    if (isStoryTool) {
      if (onSelectStoryTool) {
        onSelectStoryTool(section);
        return;
      }
      if (onNavigate) {
        onNavigate('story-tools', section);
        return;
      }
      onSelectView?.('story-tools');
      return;
    }

    const normalized = section === 'familyTree' || section === 'family-tree' ? 'family-tree' : section;
    if (onNavigate) {
      onNavigate(normalized as any, category);
      return;
    }
    onSelectView?.(normalized, category);
  };

  const handleCreate = (catId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (onCreateEntity) {
      onCreateEntity(catId);
    } else if (onQuickCreateCategory) {
      onQuickCreateCategory(catId);
    }
  };

  const categories: { id: string; label: string; icon: React.ReactNode; color?: string }[] =
    categoriesList && categoriesList.length > 0
      ? categoriesList.map((c) => ({
          id: c.id,
          label: c.name,
          color: c.color,
          icon: <CategoryIcon category={c} size={16} />
        }))
      : [
          { id: 'personagem', label: 'Personagens', icon: <Users size={16} /> },
          { id: 'lugar', label: 'Lugares', icon: <MapPin size={16} /> },
          { id: 'pais', label: 'Países', icon: <Globe size={16} /> },
          { id: 'regiao', label: 'Regiões', icon: <Compass size={16} /> },
          { id: 'especie', label: 'Espécies', icon: <Fingerprint size={16} /> },
          { id: 'religiao', label: 'Religiões', icon: <Sun size={16} /> },
          { id: 'organizacao', label: 'Organizações', icon: <Shield size={16} /> },
          { id: 'objeto', label: 'Objetos', icon: <Package size={16} /> },
          { id: 'evento', label: 'Eventos', icon: <Calendar size={16} /> },
          { id: 'magia', label: 'Sistemas de Magia', icon: <Sparkles size={16} /> }
        ];

  return (
    <>
      {mobileOpen && (
        <div
          onClick={onCloseMobile}
          aria-hidden="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden"
        />
      )}
      <aside
        id="app-sidebar"
        className={`codex-sidebar border-r border-[var(--border-color)] flex-col transition-all duration-200 select-none shrink-0 overflow-hidden ${
          mobileOpen
            ? 'fixed inset-y-0 left-0 h-dvh z-50 flex w-[min(17.5rem,85vw)] shadow-2xl lg:static lg:h-full lg:z-20 lg:shadow-none'
            : 'hidden lg:flex lg:h-full z-20'
        } ${isCollapsed && !mobileOpen ? 'lg:w-14' : 'lg:w-64'}`}
      >
      {/* Top Sidebar Header */}
      <div className="p-3 border-b border-[var(--border-color)] flex items-center justify-between gap-1">
        {!isCollapsed ? (
          <button
            onClick={() => handleNavigate('dashboard')}
            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-semibold w-full transition-colors cursor-pointer ${
              activeSection === 'dashboard'
                ? 'codex-btn-primary'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
            }`}
          >
            <LayoutDashboard size={16} />
            <span>Painel do Universo</span>
          </button>
        ) : (
          <button
            onClick={() => handleNavigate('dashboard')}
            title="Painel do Universo"
            className="w-8 h-8 mx-auto flex items-center justify-center rounded-md hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] cursor-pointer"
          >
            <LayoutDashboard size={18} />
          </button>
        )}

        <button
          onClick={toggleCollapse}
          title={isCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          className="hidden lg:inline-flex p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] ml-1 cursor-pointer"
        >
          {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            title="Fechar menu lateral"
            className="lg:hidden p-1.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] ml-1 cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Navigation Scrollable Body */}
      <div
        style={{ touchAction: 'pan-y' }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 py-3 space-y-4 text-xs"
      >
        {/* GROUP 1: ENCICLOPÉDIA */}
        {(!visibleModules || visibleModules.entities) && (
        <div>
          {!isCollapsed ? (
            <div className="codex-sidebar-group-title px-2.5 py-1 text-[11px] uppercase text-[var(--text-muted)] flex items-center justify-between">
              <span
                onClick={() => setEncyclopediaOpen(!encyclopediaOpen)}
                className="cursor-pointer hover:text-[var(--text-primary)] select-none"
              >
                Enciclopédia
              </span>
              <div className="flex items-center gap-1">
                {!readOnly && onOpenCategoryManager && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenCategoryManager();
                    }}
                    title="Gerenciar e Criar Categorias"
                    className="p-1 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] text-[var(--text-muted)] transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal size={12} />
                  </button>
                )}
                <button
                  onClick={() => setEncyclopediaOpen(!encyclopediaOpen)}
                  className="p-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer leading-none"
                >
                  {encyclopediaOpen ? '−' : '+'}
                </button>
              </div>
            </div>
          ) : (
            !readOnly &&
            onOpenCategoryManager && (
              <div className="flex justify-center mb-1">
                <button
                  onClick={onOpenCategoryManager}
                  title="Gerenciar Categorias"
                  className="w-7 h-7 flex items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  <SlidersHorizontal size={14} />
                </button>
              </div>
            )
          )}

          {(!isCollapsed ? encyclopediaOpen : true) && (
            <div className="mt-1 space-y-0.5">
              {/* Item: Todas as Fichas */}
              <div className="flex items-center group mb-1 border-b border-[var(--border-color)]/60 pb-1">
                <button
                  onClick={() => handleNavigate('category', 'todas')}
                  title={isCollapsed ? `Todas as Fichas (${totalEntitiesCount})` : undefined}
                  className={`flex-1 flex items-center justify-between px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                    activeSection === 'category' && selectedCategory === 'todas'
                      ? 'codex-sidebar-item-active rounded-l-none'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <span className="text-[var(--accent)] font-bold">
                      <Layers size={16} />
                    </span>
                    {!isCollapsed && <span className="truncate font-semibold">Todas as Fichas</span>}
                  </div>
                  {!isCollapsed && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-bold">
                      {totalEntitiesCount}
                    </span>
                  )}
                </button>
              </div>

              {categories.map((cat) => {
                const count = counts[cat.id] || 0;
                const isActive = activeSection === 'category' && selectedCategory === cat.id;

                return (
                  <React.Fragment key={cat.id}>
                    <div className="flex items-center group">
                    <button
                      onClick={() => handleNavigate('category', cat.id)}
                      title={isCollapsed ? `${cat.label} (${count})` : undefined}
                      className={`flex-1 flex items-center justify-between px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                        isActive
                          ? 'codex-sidebar-item-active rounded-l-none'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <span
                          style={{ color: cat.color }}
                          className={isActive ? 'font-bold' : ''}
                        >
                          {cat.icon}
                        </span>
                        {!isCollapsed && <span className="truncate">{cat.label}</span>}
                      </div>
                      {!isCollapsed && (
                        <span className={`text-[10px] font-mono text-[var(--text-muted)] ${!readOnly ? 'codex-touch-hide group-hover:hidden' : ''}`}>
                          {count}
                        </span>
                      )}
                    </button>

                    {!readOnly && !isCollapsed && (
                      <button
                        onClick={(e) => handleCreate(cat.id, e)}
                        title={`Nova ficha em ${cat.label}`}
                        className="codex-touch-flex hidden group-hover:flex p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded hover:bg-[var(--bg-secondary)] cursor-pointer"
                      >
                        <PlusCircle size={14} />
                      </button>
                    )}
                  </div>

                  {/* Nested Category Folders */}
                  {!isCollapsed && isActive && folders.some((f) => f.categoryId === cat.id) && (
                    <div className="ml-7 pl-2 border-l border-[var(--border-color)]/70 space-y-0.5 my-1">
                      {folders
                        .filter((f) => f.categoryId === cat.id)
                        .map((f) => {
                          const isFolderSelected = selectedFolderId === f.id;
                          return (
                            <button
                              key={f.id}
                              onClick={() => onSelectFolder?.(f.id, cat.id)}
                              className={`w-full flex items-center justify-between px-2 py-1 rounded text-xs transition-colors cursor-pointer text-left ${
                                isFolderSelected
                                  ? 'bg-[var(--accent)]/15 text-[var(--accent)] font-bold'
                                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 truncate">
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: f.color || '#f59e0b' }}
                                />
                                <span className="truncate">{f.name}</span>
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  )}
                </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* GROUP 2: RELAÇÕES E VISUALIZAÇÕES */}
        {(!visibleModules || visibleModules.timeline || visibleModules.relations || visibleModules.familyTree) && (
        <div>
          {!isCollapsed && (
            <div
              onClick={() => setOrganizationOpen(!organizationOpen)}
              className="codex-sidebar-group-title px-2.5 py-1 text-[11px] uppercase text-[var(--text-muted)] flex items-center justify-between cursor-pointer hover:text-[var(--text-primary)]"
            >
              <span>Mapas & Conexões</span>
              <span className="text-[10px]">{organizationOpen ? '−' : '+'}</span>
            </div>
          )}

          {(!isCollapsed ? organizationOpen : true) && (
            <div className="mt-1 space-y-0.5">
              {(!visibleModules || visibleModules.timeline) && (
              <button
                onClick={() => handleNavigate('timeline')}
                title={isCollapsed ? 'Cronologia' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  activeSection === 'timeline'
                    ? 'codex-sidebar-item-active rounded-l-none'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <GitBranch size={16} className="text-[var(--text-muted)]" />
                {!isCollapsed && <span>Cronologia / Timeline</span>}
              </button>
              )}

              {(!visibleModules || visibleModules.relations) && (
              <button
                onClick={() => handleNavigate('relations')}
                title={isCollapsed ? 'Mapa de Relações' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  activeSection === 'relations'
                    ? 'codex-sidebar-item-active rounded-l-none'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <Network size={16} className="text-[var(--text-muted)]" />
                {!isCollapsed && <span>Mapa de Relações</span>}
              </button>
              )}

              {(!visibleModules || visibleModules.familyTree) && (
              <button
                onClick={() => handleNavigate('family-tree')}
                title={isCollapsed ? 'Árvore Genealógica' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  activeSection === 'familyTree' || activeSection === 'family-tree'
                    ? 'codex-sidebar-item-active rounded-l-none'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <Users size={16} className="text-[var(--text-muted)]" />
                {!isCollapsed && <span>Árvore Genealógica</span>}
              </button>
              )}

              {!readOnly && onOpenTagManager && (
                <button
                  onClick={onOpenTagManager}
                  title={isCollapsed ? 'Gerenciador de Tags' : undefined}
                  className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Tag size={16} className="text-[var(--text-muted)]" />
                  {!isCollapsed && <span>Gerenciador de Tags</span>}
                </button>
              )}
            </div>
          )}
        </div>
        )}

        {/* GROUP 3: STORYTELLING & ESCRITA */}
        {(!visibleModules || visibleModules.library || visibleModules.storyTools) && (
        <div>
          {!isCollapsed && (
            <div
              onClick={() => setStoryOpen(!storyOpen)}
              className="codex-sidebar-group-title px-2.5 py-1 text-[11px] uppercase text-[var(--text-muted)] flex items-center justify-between cursor-pointer hover:text-[var(--text-primary)]"
            >
              <span>Story Tools</span>
              <span className="text-[10px]">{storyOpen ? '−' : '+'}</span>
            </div>
          )}

          {(!isCollapsed ? storyOpen : true) && (
            <div className="mt-1 space-y-0.5">
              {(!visibleModules || visibleModules.storyTools) && (
              <button
                onClick={() => handleNavigate('overview')}
                title={isCollapsed ? 'Painel Narrativo & Faíscas' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  activeSection === 'overview'
                    ? 'codex-sidebar-item-active rounded-l-none'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <Sparkles size={16} className="text-[var(--text-muted)]" />
                {!isCollapsed && <span>Painel &amp; Faíscas</span>}
              </button>
              )}

              {(!visibleModules || visibleModules.library) && (
              <button
                onClick={() => handleNavigate('library')}
                title={isCollapsed ? 'Biblioteca Narrativa' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  activeSection === 'library'
                    ? 'codex-sidebar-item-active rounded-l-none'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <Library size={16} className="text-[var(--text-muted)]" />
                {!isCollapsed && <span>Biblioteca Narrativa</span>}
              </button>
              )}

              {(!visibleModules || visibleModules.storyTools) && (
                <>
                  <button
                    onClick={() => handleNavigate('arcs')}
                    title={isCollapsed ? 'Arcos Narrativos' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'arcs'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <GitBranch size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Arcos de Personagens</span>}
                  </button>

                  <button
                    onClick={() => handleNavigate('conflicts')}
                    title={isCollapsed ? 'Conflitos' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'conflicts'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <Swords size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Conflitos & Forças</span>}
                  </button>

                  <button
                    onClick={() => handleNavigate('scenes')}
                    title={isCollapsed ? 'Cenas' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'scenes'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <Clapperboard size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Cenas do Enredo</span>}
                  </button>

                  <button
                    onClick={() => handleNavigate('beats')}
                    title={isCollapsed ? 'Beats' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'beats'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <ListOrdered size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Story Beats</span>}
                  </button>

                  <button
                    onClick={() => handleNavigate('storySpine')}
                    title={isCollapsed ? 'Story Spine' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'storySpine'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <BookMarked size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Story Spine</span>}
                  </button>

                  <button
                    onClick={() => handleNavigate('clues')}
                    title={isCollapsed ? 'Pistas & Foreshadowing' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                      activeSection === 'clues'
                        ? 'codex-sidebar-item-active rounded-l-none'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <KeyRound size={16} className="text-[var(--text-muted)]" />
                    {!isCollapsed && <span>Pistas / Foreshadowing</span>}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        )}

        {/* GROUP 4: AUDITORIA */}
        {!readOnly && (
        <div className="pt-2 border-t border-[var(--border-color)]">
          <button
            onClick={() => handleNavigate('continuity')}
            title={isCollapsed ? `Consistência (${issuesCount} alertas)` : undefined}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeSection === 'continuity'
                ? 'codex-sidebar-item-active rounded-l-none'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <ShieldAlert size={16} className={issuesCount > 0 ? 'text-amber-600' : 'text-[var(--text-muted)]'} />
              {!isCollapsed && <span>Consistência</span>}
            </div>
            {!isCollapsed && issuesCount > 0 && (
              <span
                style={{
                  backgroundColor: 'var(--semantic-warn-bg)',
                  color: 'var(--semantic-warn-fg)',
                }}
                className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold"
              >
                {issuesCount}
              </span>
            )}
          </button>
        </div>
        )}
      </div>
    </aside>
    </>
  );
};
export default Sidebar;
