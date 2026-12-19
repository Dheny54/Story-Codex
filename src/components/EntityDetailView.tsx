import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Edit3,
  Printer,
  FileCode,
  Image as ImageIcon,
  Copy,
  Trash2,
  Star,
  ExternalLink,
  Lock,
  Eye,
  Tag,
  ArrowLeft,
  Share2,
  Calendar,
  Layers,
  Download,
  AlertCircle,
  BookOpen,
  LayoutGrid,
  ChevronDown,
  ChevronUp,
  Bookmark,
  Info,
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Compass,
  SlidersHorizontal,
  FileDown,
  Folder,
  FolderInput,
  Map as MapIcon
} from 'lucide-react';
import { ModalPortal } from './ModalPortal';
import { Entity, Relation, TagDef, EntityInfoboxConfig, TextAlignment, CategoryDefinition, EntityFolder, FieldVisibility } from '../types/codex';
import { AtlasNavigationTarget } from '../types/atlas';
import { NavigationHistoryItem } from '../types/navigation';
import { exportEntityToHTML, exportEntityToPNG, printEntitySheet, exportEntityToJSON } from '../services/exportService';
import { renderWikiText } from '../utils/wikiLinks';
import { resolveInfoboxConfig, getAllSectionFields } from '../utils/infoboxHelper';
import { InfoboxConfigModal } from './InfoboxConfigModal';
import { WikipediaInlineEditor } from './WikipediaInlineEditor';
import { EntityExportMenu } from './EntityExportMenu';
import { MoveToFolderModal } from './MoveToFolderModal';
import { getEntityAllImages } from '../utils/entityImages';
import { generateObsidianMarkdown, downloadMarkdownFile } from '../utils/markdownExport';
import { ThemeDivider } from './ThemeDecorations';

export interface AtlasEntityReference {
  mapId: string;
  mapName: string;
  elementKind: 'region' | 'marker' | 'path';
  elementId: string;
  elementName: string;
  color?: string;
}

interface EntityDetailViewProps {
  entity: Entity;
  allEntities: Entity[];
  relations: Relation[];
  tagDefs?: TagDef[];
  categories?: CategoryDefinition[];
  folders?: EntityFolder[];
  atlasReferences?: AtlasEntityReference[];
  isAuthorMode: boolean;
  navigationPath?: NavigationHistoryItem[];
  onNavigateToHistoryIndex?: (index: number) => void;
  onResetPathToEncyclopedia?: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggleFavorite: () => void;
  onNavigateToEntity: (entityId: string) => void;
  onOpenAtlasTarget?: (target: AtlasNavigationTarget) => void;
  onBack: () => void;
  onUpdateEntity?: (entity: Entity) => void;
  onMoveEntityToFolder?: (entityId: string, folderId: string | undefined) => void;
  onCreateFolder?: (data: { name: string; categoryId: string; description?: string; color?: string }) => void;
  readOnly?: boolean;
}

export const EntityDetailView: React.FC<EntityDetailViewProps> = ({
  entity,
  allEntities,
  relations,
  tagDefs = [],
  categories = [],
  folders = [],
  atlasReferences = [],
  isAuthorMode,
  navigationPath = [],
  onNavigateToHistoryIndex,
  onResetPathToEncyclopedia,
  onEdit,
  onDuplicate,
  onDelete,
  onToggleFavorite,
  onNavigateToEntity,
  onOpenAtlasTarget,
  onBack,
  onUpdateEntity,
  onMoveEntityToFolder,
  onCreateFolder,
  readOnly = false
}) => {
  const effectiveAuthorMode = isAuthorMode && !readOnly;
  const [isExportingPNG, setIsExportingPNG] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'wikipedia' | 'ficha'>('wikipedia');
  const [isEditingInlineWiki, setIsEditingInlineWiki] = useState(false);
  const [tocCollapsed, setTocCollapsed] = useState(false);
  const [infoboxModalOpen, setInfoboxModalOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [localInfoboxConfig, setLocalInfoboxConfig] = useState<EntityInfoboxConfig | null>(null);
  const [currentImageIdx, setCurrentImageIdx] = useState(0);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const infoboxRef = useRef<HTMLElement>(null);
  const [sectionsBelowInfobox, setSectionsBelowInfobox] = useState<Record<string, boolean>>({});

  const entityFolder = useMemo(() => {
    if (!entity.folderId || !folders || folders.length === 0) return undefined;
    return folders.find((f) => f.id === entity.folderId);
  }, [entity.folderId, folders]);

  const allImages = useMemo(() => getEntityAllImages(entity), [entity]);

  // Layout expansion calculation for reading mode:
  // Detects whether each section is below the bottom line of the Infobox.
  // When an element crosses below the infobox line, it automatically expands to 100% full width!
  // When an element is alongside the infobox, it fills the available space ("preenche o buraco").
  useEffect(() => {
    const updatePositions = () => {
      if (!infoboxRef.current) return;
      const infoRect = infoboxRef.current.getBoundingClientRect();
      const infoBottom = infoRect.bottom;

      const nextSecs: Record<string, boolean> = {};

      entity.sections.forEach((sec) => {
        const secEl = document.getElementById(`wiki-sec-${sec.id}`);
        if (secEl) {
          const secRect = secEl.getBoundingClientRect();
          if (secRect.top >= infoBottom - 12) {
            nextSecs[sec.id] = true;
          }
        }
      });

      setSectionsBelowInfobox(nextSecs);
    };

    updatePositions();
    const timer = setTimeout(updatePositions, 100);

    const observer = new ResizeObserver(() => {
      updatePositions();
    });

    if (infoboxRef.current) observer.observe(infoboxRef.current);
    window.addEventListener('resize', updatePositions);

    return () => {
      clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', updatePositions);
    };
  }, [entity, allImages, collapsedSections, viewMode]);

  const handleExportObsidian = () => {
    const md = generateObsidianMarkdown(entity, relations);
    const cleanName = (entity.name || 'ficha').replace(/[/\\?%*:|"<>]/g, '-');
    downloadMarkdownFile(`${cleanName}.md`, md);
  };

  const toggleSection = (secId: string) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [secId]: !prev[secId]
    }));
  };

  const handleExpandAllSections = () => {
    setCollapsedSections({});
  };

  const handleCollapseAllSections = () => {
    const next: Record<string, boolean> = {};
    entity.sections.forEach((s) => {
      next[s.id] = true;
    });
    setCollapsedSections(next);
  };

  const handleSaveInlineWiki = (updatedEntity: Entity) => {
    if (onUpdateEntity) {
      onUpdateEntity(updatedEntity);
    }
    setIsEditingInlineWiki(false);
  };

  const activeInfoboxConfig = localInfoboxConfig || resolveInfoboxConfig(entity);
  const allSectionFields = getAllSectionFields(entity);
  const fieldLookup = new Map<string, { label: string; value: any; type?: string; align?: TextAlignment; secrecy?: FieldVisibility }>();
  allSectionFields.forEach((f) => {
    fieldLookup.set(`${f.sectionId}_${f.fieldId}`, { label: f.label, value: f.value, type: f.type, align: f.align, secrecy: f.secrecy });
    fieldLookup.set(f.fieldId, { label: f.label, value: f.value, type: f.type, align: f.align, secrecy: f.secrecy });
  });

  const handleSaveInfoboxConfig = (newConfig: EntityInfoboxConfig) => {
    setLocalInfoboxConfig(newConfig);
    if (onUpdateEntity) {
      onUpdateEntity({
        ...entity,
        infoboxConfig: newConfig
      });
    }
  };

  const entityMap = new Map<string, Entity>();
  allEntities.forEach((e) => entityMap.set(e.id, e));

  // Tag color mapping
  const tagColorMap = new Map<string, string>();
  tagDefs.forEach((t) => tagColorMap.set(t.name.toLowerCase().trim(), t.color));

  // Find relations involving this entity, filtering secrets in reader mode
  const relevantRelations = useMemo(() => {
    return relations.filter(
      (r) =>
        (r.sourceEntityId === entity.id || r.targetEntityId === entity.id) &&
        (effectiveAuthorMode || (!r.isSecret && r.status !== 'secreto' && r.status !== 'oculto'))
    );
  }, [relations, entity.id, effectiveAuthorMode]);

  const sanitizedExportEntity = useMemo<Entity>(() => {
    if (effectiveAuthorMode) return entity;
    const { authorNotes: _ignored, ...rest } = entity;
    return {
      ...rest,
      sections: entity.sections
        .filter((sec) => sec.secrecy !== 'autor')
        .map((sec) => ({
          ...sec,
          fields: sec.fields.filter((f) => f.secrecy !== 'autor'),
        })),
    };
  }, [entity, effectiveAuthorMode]);

  // Visible sections calculated according to effectiveAuthorMode
  const visibleSections = useMemo(() => {
    return entity.sections.filter((sec) => {
      // If the section is explicitly secret and we're in Reader Mode, hide the entire section!
      if (!effectiveAuthorMode && sec.secrecy === 'autor') {
        return false;
      }

      // Check if there are visible fields for the current mode
      const hasVisibleFields = sec.fields.some((f) => {
        if (f.visible === false) return false;
        if (!effectiveAuthorMode && f.secrecy === 'autor') return false;
        if (f.type === 'image') {
          if (typeof f.value === 'string') return f.value.trim() !== '';
          if (typeof f.value === 'object' && f.value !== null) return Boolean(f.value.url?.trim());
          return false;
        }
        return f.value !== '' && f.value !== null && f.value !== undefined;
      });

      // In author mode, author sees all sections; in reader mode, only sections that have visible fields
      return effectiveAuthorMode || hasVisibleFields;
    });
  }, [entity.sections, effectiveAuthorMode]);

  const handleExportPNG = async () => {
    try {
      setIsExportingPNG(true);
      await exportEntityToPNG('printable-sheet', `${entity.name}_ficha`);
    } catch (err) {
      console.error('Erro ao exportar ficha PNG:', err);
    } finally {
      setIsExportingPNG(false);
    }
  };

  const handleExportHTML = async () => {
    await exportEntityToHTML(sanitizedExportEntity, allEntities);
  };

  const handleExportJSON = () => {
    exportEntityToJSON(sanitizedExportEntity);
  };

  const handlePrint = () => {
    printEntitySheet(sanitizedExportEntity, allEntities);
  };

  // Quick metadata fields for Infobox
  const infoboxCandidateKeys = ['espécie', 'idade', 'origem', 'afiliação', 'ocupação', 'facção', 'título', 'status', 'alcunha'];
  const infoboxAttributes: { label: string; value: any; isSecret?: boolean }[] = [];

  entity.sections.forEach((sec) => {
    if (!effectiveAuthorMode && sec.secrecy === 'autor') return;
    sec.fields.forEach((f) => {
      if (!effectiveAuthorMode && f.secrecy === 'autor') return;
      if (
        f.visible &&
        f.value !== '' &&
        f.value !== null &&
        f.value !== undefined &&
        infoboxCandidateKeys.some((k) => f.label.toLowerCase().includes(k))
      ) {
        infoboxAttributes.push({
          label: f.label,
          value: f.value,
          isSecret: f.secrecy === 'autor'
        });
      }
    });
  });

  const previousItem = navigationPath && navigationPath.length > 1 ? navigationPath[navigationPath.length - 2] : null;
  const backLabel = previousItem ? `Voltar para: ${previousItem.label}` : 'Voltar à Enciclopédia';

  if (!readOnly && isEditingInlineWiki) {
    return (
      <WikipediaInlineEditor
        entity={entity}
        allEntities={allEntities}
        relations={relations}
        tagDefs={tagDefs}
        categories={categories}
        onSave={handleSaveInlineWiki}
        onCancel={() => setIsEditingInlineWiki(false)}
        onSwitchToFichaEditor={onEdit}
        onNavigateToEntity={onNavigateToEntity}
      />
    );
  }

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-4">
      {/* Navigation Hierarchy Trail (Breadcrumb) */}
      {navigationPath && navigationPath.length > 0 && (
        <nav
          aria-label="Caminho percorrido"
          className="no-print codex-panel flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-muted)] shadow-2xs overflow-x-auto"
        >
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1 shrink-0 mr-1">
              <Compass size={13} className="text-[var(--accent)]" />
              <span>Hierarquia:</span>
            </span>

            {navigationPath.map((crumb, idx) => {
              const isCurrent = idx === navigationPath.length - 1;
              return (
                <React.Fragment key={crumb.id || idx}>
                  {idx > 0 && (
                    <ChevronRight size={13} className="text-[var(--text-muted)] opacity-60 shrink-0" />
                  )}
                  {isCurrent ? (
                    <span
                      className="font-semibold text-[var(--text-primary)] px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] truncate max-w-[220px]"
                      title={`Ficha atual: ${crumb.label}`}
                    >
                      {crumb.label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => (onNavigateToHistoryIndex ? onNavigateToHistoryIndex(idx) : onBack())}
                      className="hover:text-[var(--accent)] hover:underline truncate max-w-[180px] cursor-pointer transition-colors"
                      title={`Voltar para ${crumb.label}`}
                    >
                      {crumb.label}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {onResetPathToEncyclopedia && (
            <button
              type="button"
              onClick={onResetPathToEncyclopedia}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded border border-transparent hover:border-[var(--border-color)] transition-colors shrink-0 cursor-pointer ml-auto"
              title="Voltar ao início da Enciclopédia (reseta o caminho percorrido)"
            >
              <RotateCcw size={11} />
              <span>Início da Enciclopédia</span>
            </button>
          )}
        </nav>
      )}

      {/* Top Action Bar (hidden on print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors cursor-pointer group"
          title={backLabel}
        >
          <ArrowLeft size={16} className="group-hover:-translate-x-0.5 transition-transform" />
          <span className="truncate max-w-[280px]">{backLabel}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode switch (Wikipedia vs Classic) */}
          <div className="flex items-center bg-[var(--bg-secondary)] p-0.5 rounded-lg border border-[var(--border-color)] text-xs mr-1">
            <button
              onClick={() => setViewMode('wikipedia')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                viewMode === 'wikipedia'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="Interface formatada no estilo Wikipédia enciclopédico"
            >
              <BookOpen size={13} />
              <span>Wikipédia</span>
            </button>
            <button
              onClick={() => setViewMode('ficha')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium ${
                viewMode === 'ficha'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs font-semibold'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="Visualização em cards e fichas modulares"
            >
              <LayoutGrid size={13} />
              <span>Ficha Técnica</span>
            </button>
          </div>

          {/* Favorite toggle */}
          {!readOnly && (
            <button
              onClick={onToggleFavorite}
              className={`p-2 rounded-md border border-[var(--border-color)] transition-colors cursor-pointer ${
                entity.isFavorite
                  ? 'text-amber-500 fill-amber-500 bg-amber-500/10'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
              }`}
              title="Marcar como favorito"
            >
              <Star size={16} className={entity.isFavorite ? 'fill-amber-500' : ''} />
            </button>
          )}

          {/* Edit */}
          {!readOnly && (
            viewMode === 'wikipedia' ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setIsEditingInlineWiki(true)}
                  className="codex-btn-primary flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer shadow-xs"
                  title="Editar diretamente no modelo e layout da Wikipédia com arrasto de campos e seções"
                >
                  <Edit3 size={14} />
                  <span>Editar no Formato Wikipédia</span>
                </button>
                <button
                  onClick={onEdit}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-medium hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                  title="Abrir editor padrão de fichas técnicas"
                >
                  <span>Ficha</span>
                </button>
              </div>
            ) : (
              <button
                onClick={onEdit}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--border-strong)] text-[var(--bg-surface)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
              >
                <Edit3 size={14} />
                <span>Editar Ficha</span>
              </button>
            )
          )}

          {/* Move to folder */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => setMoveModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] text-xs font-semibold cursor-pointer transition-colors shadow-2xs"
              title="Mover esta ficha para uma pasta"
            >
              <FolderInput size={14} className="text-[var(--accent)]" />
              <span className="hidden sm:inline">{entityFolder ? `Pasta: ${entityFolder.name}` : 'Mover p/ Pasta'}</span>
            </button>
          )}

          {/* Consolidated Export Button & Menu */}
          <EntityExportMenu
            entity={sanitizedExportEntity}
            allEntities={allEntities}
            relations={relevantRelations}
            printableElementId="printable-sheet"
          />

          {/* Duplicate */}
          {!readOnly && (
            <button
              onClick={onDuplicate}
              className="p-2 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
              title="Duplicar esta ficha"
            >
              <Copy size={16} />
            </button>
          )}

          {/* Delete */}
          {!readOnly && (
            <button
              onClick={() => setDeleteConfirmOpen(true)}
              className="p-2 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] hover:bg-[var(--semantic-danger-bg)] transition-colors cursor-pointer"
              title="Excluir ficha"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {!readOnly && deleteConfirmOpen && (
        <ModalPortal>
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-6 max-w-sm w-full space-y-4 shadow-xl">
              <div className="flex items-center gap-3" style={{ color: 'var(--semantic-danger-fg)' }}>
                <AlertCircle size={24} />
                <h3 className="codex-theme-heading text-base font-bold text-[var(--text-primary)]">Excluir Ficha?</h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Você tem certeza que deseja excluir <strong>{entity.name}</strong>? Esta ação é irreversível e removerá também as conexões associadas.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="px-3.5 py-1.5 rounded text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => {
                    setDeleteConfirmOpen(false);
                    onDelete();
                  }}
                  className="px-3.5 py-1.5 rounded text-xs font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                >
                  Excluir Definitivamente
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}

      {/* ========================================================================= */}
      {/* WIKIPEDIA-STYLE INTERFACE                                                 */}
      {/* ========================================================================= */}
      {viewMode === 'wikipedia' ? (
        <article
          id="printable-sheet"
          className="codex-sheet bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-6 sm:p-10 shadow-sm transition-all"
        >
          {/* Wikipedia Subtitle / Meta Bar */}
          <div className="text-[11px] font-sans text-[var(--text-muted)] uppercase tracking-wider mb-1 flex items-center gap-2 flex-wrap">
            <span>De Story Codex, a enciclopédia narrativa livre do seu universo</span>
            <span>•</span>
            <span className="font-semibold text-[var(--accent)]">{((entity.type || 'entidade')).toUpperCase()}</span>
            {entityFolder && (
              <>
                <span>•</span>
                <span
                  style={{
                    borderColor: `${entityFolder.color || '#f59e0b'}50`,
                    backgroundColor: `${entityFolder.color || '#f59e0b'}15`,
                    color: entityFolder.color || '#f59e0b'
                  }}
                  className="font-bold text-[10px] px-2 py-0.5 rounded border inline-flex items-center gap-1"
                >
                  <Folder size={10} />
                  <span>PASTA: {entityFolder.name.toUpperCase()}</span>
                </span>
              </>
            )}
          </div>

          {/* Article Title */}
          <div className="border-b border-[var(--border-color)] pb-3 mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="codex-theme-heading text-3xl sm:text-4xl font-serif font-bold text-[var(--text-primary)]">
              {entity.name}
            </h1>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border border-[var(--border-color)] text-[var(--text-muted)]">
                Status: {entity.status}
              </span>
              {!readOnly && (
                <>
                  <button
                    onClick={() => setIsEditingInlineWiki(true)}
                    className="text-xs font-sans text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                    title="Editar diretamente no modelo e formatação da Wikipédia"
                  >
                    [editar artigo]
                  </button>
                  <button
                    onClick={onEdit}
                    className="text-xs font-sans text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline flex items-center gap-1 cursor-pointer"
                    title="Abrir formulário clássico de ficha"
                  >
                    [editor de ficha]
                  </button>
                  <button
                    onClick={() => setInfoboxModalOpen(true)}
                    className="text-xs font-sans text-[var(--text-muted)] hover:text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
                    title="Personalizar quais campos aparecem e em que ordem na ficha lateral"
                  >
                    [personalizar infobox]
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Main Body with Floating Wikipedia Infobox */}
          <div className="flow-root">
            {/* WIKIPEDIA INFOBOX (Floated Right on Desktop) */}
            <aside ref={infoboxRef} className="w-full sm:w-72 sm:float-right sm:ml-6 mb-6 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden shadow-xs text-xs">
              {/* Infobox Header */}
              <div className="p-2.5 bg-[var(--border-color)]/30 border-b border-[var(--border-color)] flex items-center justify-between">
                <span className="font-bold font-serif text-sm text-[var(--text-primary)] truncate flex-1 text-center">
                  {activeInfoboxConfig.title || entity.name}
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => setInfoboxModalOpen(true)}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer shrink-0 ml-1"
                    title="Personalizar itens e ordem da Ficha Wikipédia"
                  >
                    <SlidersHorizontal size={13} />
                  </button>
                )}
              </div>

              {/* Dynamic Infobox Content from Configuration */}
              <div className="divide-y divide-[var(--border-color)]">
                {activeInfoboxConfig.items
                  .filter((item) => item.visible)
                  .map((item) => {
                    if (item.type === 'image') {
                      if (allImages.length === 0) return null;
                      const activeImg = allImages[currentImageIdx % allImages.length] || allImages[0];
                      return (
                        <div
                          key={item.id}
                          className="p-2.5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] text-center space-y-2"
                        >
                          <div className="relative group mx-auto inline-block w-full">
                            <div className="relative overflow-hidden rounded border border-[var(--border-color)] shadow-xs bg-black/5">
                              <img
                                src={activeImg.url}
                                alt={activeImg.caption || entity.name}
                                className="w-full h-auto max-h-72 object-cover mx-auto transition-opacity duration-200"
                              />

                              {/* Navigation Arrows for Multiple Photos */}
                              {allImages.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCurrentImageIdx((prev) => (prev > 0 ? prev - 1 : allImages.length - 1));
                                    }}
                                    className="absolute left-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                                    title="Foto anterior"
                                  >
                                    <ChevronLeft size={16} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCurrentImageIdx((prev) => (prev < allImages.length - 1 ? prev + 1 : 0));
                                    }}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                                    title="Próxima foto"
                                  >
                                    <ChevronRight size={16} />
                                  </button>

                                  {/* Counter badge */}
                                  <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] z-10">
                                    {(currentImageIdx % allImages.length) + 1} / {allImages.length}
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Caption */}
                            {activeImg.caption && (
                              <div className="text-[11px] font-serif italic text-[var(--text-muted)] mt-1.5 px-1">
                                {activeImg.caption}
                              </div>
                            )}

                            {/* Thumbnail strip for fast jumping between photos */}
                            {allImages.length > 1 && (
                              <div className="flex items-center justify-center gap-1.5 mt-2 overflow-x-auto py-1">
                                {allImages.map((img, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setCurrentImageIdx(idx)}
                                    className={`w-8 h-8 rounded overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                                      idx === (currentImageIdx % allImages.length)
                                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)] scale-105'
                                        : 'border-[var(--border-color)] opacity-60 hover:opacity-100'
                                    }`}
                                    title={`Foto ${idx + 1}`}
                                  >
                                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    }

                    if (item.type === 'subtitle') {
                      if (!entity.subtitle) return null;
                      return (
                        <div
                          key={item.id}
                          className="px-3 py-1.5 text-center text-[11px] font-serif italic text-[var(--text-muted)] bg-[var(--bg-surface)]"
                        >
                          {entity.subtitle}
                        </div>
                      );
                    }

                    if (item.type === 'category') {
                      return (
                        <div key={item.id} className="flex justify-between px-3 py-2 text-[11px] gap-2">
                          <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                          <span className="font-medium text-[var(--text-primary)] capitalize">
                            {entity.type}
                          </span>
                        </div>
                      );
                    }

                    if (item.type === 'status') {
                      return (
                        <div key={item.id} className="flex justify-between px-3 py-2 text-[11px] gap-2">
                          <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                          <span className="font-medium text-[var(--text-primary)] uppercase">
                            {entity.status}
                          </span>
                        </div>
                      );
                    }

                    if (item.type === 'custom') {
                      return (
                        <div key={item.id} className="flex justify-between px-3 py-2 text-[11px] gap-2">
                          <span className="font-semibold text-[var(--text-muted)]">{item.label}:</span>
                          <span className="font-medium text-[var(--text-primary)] text-right">
                            {renderWikiText(String(item.customValue || ''), {
                              allEntities,
                              onNavigateToEntity
                            })}
                          </span>
                        </div>
                      );
                    }

                    if (item.type === 'field') {
                      const key =
                        item.sectionId && item.fieldId
                          ? `${item.sectionId}_${item.fieldId}`
                          : item.fieldId || '';
                      const fieldData =
                        fieldLookup.get(key) ||
                        (item.fieldId ? fieldLookup.get(item.fieldId) : undefined);

                      if (
                        !fieldData ||
                        fieldData.value === '' ||
                        fieldData.value === null ||
                        fieldData.value === undefined
                      ) {
                        return null;
                      }

                      // IN READER MODE: Omit field if marked as author secret!
                      if (!effectiveAuthorMode && fieldData.secrecy === 'autor') {
                        return null;
                      }

                      if (fieldData.type === 'image') {
                        const imgUrl =
                          typeof fieldData.value === 'string'
                            ? fieldData.value
                            : fieldData.value?.url || '';
                        const imgCap =
                          typeof fieldData.value === 'object'
                            ? fieldData.value?.caption || ''
                            : '';
                        if (!imgUrl) return null;

                        return (
                          <div key={item.id} className="p-3 bg-[var(--bg-surface)] border-b border-[var(--border-color)]">
                            {item.label && (
                              <span className="font-semibold text-[10px] uppercase text-[var(--text-muted)] block mb-1.5">
                                {item.label}:
                              </span>
                            )}
                            <img
                              src={imgUrl}
                              alt={imgCap || item.label || 'Imagem'}
                              className="w-full max-h-48 object-cover rounded border border-[var(--border-color)]"
                            />
                            {imgCap && (
                              <p className={`text-[10px] font-serif italic text-[var(--text-muted)] mt-1 ${
                                (typeof fieldData.value === 'object' && fieldData.value?.captionAlign === 'center') || fieldData.align === 'center'
                                  ? 'text-center'
                                  : (typeof fieldData.value === 'object' && fieldData.value?.captionAlign === 'right') || fieldData.align === 'right'
                                  ? 'text-right'
                                  : 'text-left'
                              }`}>
                                {renderWikiText(imgCap, { allEntities, onNavigateToEntity })}
                              </p>
                            )}
                          </div>
                        );
                      }

                      // Check if value is an entity ID or reference
                      let renderedFieldValue: React.ReactNode = null;
                      const isRef = fieldData.type === 'reference';
                      const isMultiRef = fieldData.type === 'multi-reference';
                      const strVal = typeof fieldData.value === 'string' ? fieldData.value.trim() : '';

                      if (isRef || (strVal && allEntities.some((e) => e.id === strVal))) {
                        const targetEntity = allEntities.find((e) => e.id === strVal);
                        if (targetEntity) {
                          renderedFieldValue = (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onNavigateToEntity?.(targetEntity.id);
                              }}
                              className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                              title={`${targetEntity.name} (${targetEntity.type}) — Ver Ficha`}
                            >
                              <span>{targetEntity.name}</span>
                              <ExternalLink size={10} className="shrink-0 opacity-70" />
                            </button>
                          );
                        } else {
                          renderedFieldValue = renderWikiText(strVal, {
                            allEntities,
                            onNavigateToEntity
                          });
                        }
                      } else if (isMultiRef || (Array.isArray(fieldData.value) && fieldData.value.length > 0)) {
                        const arr = Array.isArray(fieldData.value) ? fieldData.value : [fieldData.value];
                        renderedFieldValue = (
                          <div className="flex flex-wrap justify-end gap-1">
                            {arr.map((itemVal: any, i: number) => {
                              const itemStr = typeof itemVal === 'string' ? itemVal.trim() : String(itemVal);
                              const targetEntity = allEntities.find((e) => e.id === itemStr);
                              if (targetEntity) {
                                return (
                                  <button
                                    key={`infobox-multi-${i}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onNavigateToEntity?.(targetEntity.id);
                                    }}
                                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[var(--accent)]/10 text-[var(--accent)] text-[10px] font-semibold hover:underline cursor-pointer"
                                  >
                                    <span>{targetEntity.name}</span>
                                    <ExternalLink size={9} className="opacity-60" />
                                  </button>
                                );
                              }
                              return (
                                <span key={`infobox-multi-str-${i}`} className="text-[10px]">
                                  {itemStr}
                                </span>
                              );
                            })}
                          </div>
                        );
                      } else {
                        renderedFieldValue = typeof fieldData.value === 'string'
                          ? renderWikiText(fieldData.value, {
                              allEntities,
                              onNavigateToEntity
                            })
                          : String(fieldData.value);
                      }

                      return (
                        <div key={item.id} className="flex justify-between px-3 py-2 text-[11px] gap-2">
                          <span className="font-semibold text-[var(--text-muted)]">
                            {item.label}:
                          </span>
                          <span className="font-medium text-[var(--text-primary)] text-right">
                            {renderedFieldValue}
                          </span>
                        </div>
                      );
                    }

                    if (item.type === 'relations') {
                      if (relevantRelations.length === 0) return null;
                      return (
                        <div key={item.id} className="p-3 bg-[var(--bg-surface)]">
                          <span className="font-semibold text-[11px] text-[var(--text-muted)] block mb-1.5">
                            {item.label} ({relevantRelations.length}):
                          </span>
                          <div className="space-y-1">
                            {relevantRelations.slice(0, 5).map((r) => {
                              const targetId =
                                r.sourceEntityId === entity.id
                                  ? r.targetEntityId
                                  : r.sourceEntityId;
                              const target = entityMap.get(targetId);
                              if (!target) return null;
                              return (
                                <div
                                  key={r.id}
                                  onClick={() => onNavigateToEntity(target.id)}
                                  className="flex items-center justify-between text-[11px] p-1 rounded hover:bg-[var(--bg-secondary)] cursor-pointer text-[var(--text-primary)]"
                                >
                                  <span className="font-medium text-[var(--accent)] hover:underline truncate">
                                    {target.name}
                                  </span>
                                  <span className="text-[10px] text-[var(--text-muted)] capitalize shrink-0 ml-1">
                                    ({r.type})
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    if (item.type === 'tags') {
                      if (entity.tags.length === 0) return null;
                      return (
                        <div key={item.id} className="p-3 bg-[var(--bg-secondary)]">
                          <span className="font-semibold text-[11px] text-[var(--text-muted)] block mb-1.5">
                            {item.label}:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {entity.tags.map((t) => {
                              const color =
                                tagColorMap.get(t.toLowerCase().trim()) || 'var(--border-strong)';
                              return (
                                <span
                                  key={t}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium text-white shadow-xs"
                                  style={{ backgroundColor: color }}
                                >
                                  #{t}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    return null;
                  })}
              </div>
            </aside>

            {/* Wikipedia Lead Paragraph */}
            <div className="w-full sm:max-w-[calc(100%-20rem)] text-base font-serif leading-relaxed text-[var(--text-primary)] mb-6">
              <strong>{entity.name}</strong>
              {entity.subtitle ? ` (${entity.subtitle})` : ''} é {['a', 'e', 'i', 'o', 'u'].includes(entity.type.charAt(0)) ? 'uma' : 'um'}{' '}
              <span className="font-semibold text-[var(--accent)]">{entity.type}</span> registrado no universo narrativo.
            </div>

            {/* WIKIPEDIA TABLE OF CONTENTS */}
            {visibleSections.length > 0 && (
              <nav className="block sm:inline-block border border-[var(--border-color)] bg-[var(--bg-secondary)] rounded-md p-3.5 mb-8 text-xs w-full sm:w-auto sm:min-w-[260px] max-w-full sm:max-w-sm">
                <div className="flex items-center justify-between font-bold text-[var(--text-primary)] border-b border-[var(--border-color)] pb-2 mb-2">
                  <span className="flex items-center gap-1.5">
                    <Bookmark size={14} className="text-[var(--accent)]" />
                    <span>Conteúdo</span>
                  </span>
                  <button
                    onClick={() => setTocCollapsed(!tocCollapsed)}
                    className="text-[11px] text-[var(--accent)] hover:underline font-normal cursor-pointer"
                  >
                    [{tocCollapsed ? 'mostrar' : 'ocultar'}]
                  </button>
                </div>

                {!tocCollapsed && (
                  <>
                    <ol className="space-y-1.5 text-[var(--text-secondary)] font-sans">
                      {visibleSections.map((sec, idx) => (
                        <li key={sec.id}>
                          <a
                            href={`#wiki-sec-${sec.id}`}
                            onClick={() =>
                              setCollapsedSections((prev) => ({
                                ...prev,
                                [sec.id]: false
                              }))
                            }
                            className="hover:text-[var(--accent)] hover:underline flex items-baseline gap-1"
                          >
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">{idx + 1}.</span>
                            <span>{sec.title}</span>
                            {effectiveAuthorMode && sec.secrecy === 'autor' && (
                              <span className="ml-1 text-[9px] text-amber-500 font-mono">(Segredo)</span>
                            )}
                          </a>
                        </li>
                      ))}
                      {relevantRelations.length > 0 && (
                        <li>
                          <a
                            href="#wiki-sec-relacoes"
                            className="hover:text-[var(--accent)] hover:underline flex items-baseline gap-1"
                          >
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">{visibleSections.length + 1}.</span>
                            <span>Relações & Alianças</span>
                          </a>
                        </li>
                      )}
                      {entity.authorNotes && effectiveAuthorMode && (
                        <li>
                          <a
                            href="#wiki-sec-notas"
                            className="hover:text-[var(--accent)] hover:underline flex items-baseline gap-1"
                          >
                            <span className="font-mono text-[10px] text-[var(--text-muted)]">{visibleSections.length + (relevantRelations.length > 0 ? 2 : 1)}.</span>
                            <span>Notas do Autor & Referências</span>
                          </a>
                        </li>
                      )}
                    </ol>
                  </>
                )}
              </nav>
            )}

            {/* SECTIONS IN USER'S CUSTOM ORDER */}
            <div className="space-y-8">
              {visibleSections.map((sec, idx) => {
                const isSectionCollapsed = Boolean(collapsedSections[sec.id]);
                const filledFields = sec.fields.filter((f) => {
                  if (f.visible === false) return false;
                  if (!effectiveAuthorMode && f.secrecy === 'autor') return false;
                  if (f.type === 'image') {
                    if (typeof f.value === 'string') return f.value.trim() !== '';
                    if (typeof f.value === 'object' && f.value !== null) return Boolean(f.value.url?.trim());
                    return false;
                  }
                  return f.value !== '' && f.value !== null && f.value !== undefined;
                });

                if (!effectiveAuthorMode && filledFields.length === 0) {
                  return null;
                }

                const isBelow =
                  sec.layout === 'below'
                    ? true
                    : sec.layout === 'side'
                    ? false
                    : Boolean(sectionsBelowInfobox[sec.id]);

                return (
                  <section
                    key={sec.id}
                    id={`wiki-sec-${sec.id}`}
                    className={`scroll-mt-20 ${
                      isBelow ? 'w-full clear-both' : 'w-full sm:max-w-[calc(100%-20rem)]'
                    }`}
                  >
                    <div className={`flex items-baseline justify-between border-b border-[var(--border-color)] pb-1 ${isSectionCollapsed ? 'mb-1' : 'mb-4'} group/secTitle`}>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleSection(sec.id)}
                          className="p-1 -ml-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                          title={isSectionCollapsed ? 'Expandir seção' : 'Recolher seção'}
                        >
                          <ChevronDown
                            size={16}
                            className={`transition-transform duration-200 ${
                              isSectionCollapsed ? '-rotate-90' : ''
                            }`}
                          />
                        </button>
                        <h2 className="codex-theme-heading text-xl font-serif font-bold text-[var(--text-primary)] flex items-center gap-1.5 select-none">
                          <span>{sec.title}</span>
                          {effectiveAuthorMode && sec.secrecy === 'autor' && (
                            <span
                              style={{
                                backgroundColor: 'var(--semantic-warn-bg)',
                                color: 'var(--semantic-warn-fg)',
                                borderColor: 'var(--semantic-warn-border)',
                              }}
                              className="text-[10px] font-mono px-2 py-0.5 rounded border flex items-center gap-1 font-normal"
                            >
                              <Lock size={10} /> Seção Secreta [Autor]
                            </span>
                          )}
                        </h2>
                      </div>
                      {!readOnly && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setIsEditingInlineWiki(true)}
                            className="text-xs font-sans text-[var(--accent)] hover:underline cursor-pointer"
                            title="Editar esta seção diretamente no formato Wikipédia"
                          >
                            [editar]
                          </button>
                        </div>
                      )}
                    </div>

                    {!isSectionCollapsed && (
                      filledFields.length === 0 ? (
                        <p className="text-xs italic text-[var(--text-muted)]">
                          Nenhum detalhe adicional preenchido nesta seção.
                        </p>
                      ) : (
                        <div className="space-y-4 text-xs font-sans">
                        {filledFields.map((f) => {
                          const isSecret = f.secrecy === 'autor';
                          const isNameless = !f.label || !f.label.trim();

                          if (f.type === 'image') {
                            const imgUrl =
                              typeof f.value === 'string'
                                ? f.value
                                : typeof f.value === 'object' && f.value !== null
                                ? f.value.url || ''
                                : '';
                            const imgCaption =
                              typeof f.value === 'object' && f.value !== null
                                ? f.value.caption || ''
                                : '';
                            if (!imgUrl) return null;

                            const isImgCentered = f.align === 'center';
                            const isImgRight = f.align === 'right';
                            const rawCapAlign = typeof f.value === 'object' && f.value !== null ? f.value.captionAlign : undefined;
                            const isCapCentered = rawCapAlign === 'center' || (!rawCapAlign && isImgCentered);
                            const isCapRight = rawCapAlign === 'right' || (!rawCapAlign && isImgRight);

                            return (
                              <div
                                key={f.id}
                                className={
                                  isNameless
                                    ? `my-3 max-w-2xl ${isImgCentered ? 'mx-auto text-center' : isImgRight ? 'ml-auto text-right' : ''}`
                                    : `py-2 ${isImgCentered ? 'text-center' : isImgRight ? 'text-right' : ''}`
                                }
                              >
                                {!isNameless && (
                                  <div className={`flex items-center gap-1.5 mb-2 ${isImgCentered ? 'justify-center' : isImgRight ? 'justify-end' : ''}`}>
                                    <span className="font-bold text-[var(--text-primary)] text-xs uppercase tracking-wide">
                                      {f.label}
                                    </span>
                                    {isSecret && (
                                      <span
                                        style={{
                                          backgroundColor: 'var(--semantic-warn-bg)',
                                          color: 'var(--semantic-warn-fg)',
                                          borderColor: 'var(--semantic-warn-border)',
                                        }}
                                        className="px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1"
                                      >
                                        <Lock size={10} /> SEGREDO DO AUTOR (OCULTO PARA LEITORES)
                                      </span>
                                    )}
                                  </div>
                                )}
                                <figure className={`rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden shadow-2xs inline-block max-w-full ${
                                  isImgCentered ? 'mx-auto' : ''
                                }`}>
                                  <img
                                    src={imgUrl}
                                    alt={imgCaption || f.label || 'Imagem'}
                                    className="w-full max-h-96 object-contain rounded-t bg-black/5"
                                  />
                                  {imgCaption && (
                                    <figcaption className={`p-2.5 text-xs text-[var(--text-secondary)] font-serif italic border-t border-[var(--border-color)] bg-[var(--bg-surface)] ${
                                      isCapCentered ? 'text-center' : isCapRight ? 'text-right' : 'text-left'
                                    }`}>
                                      {renderWikiText(imgCaption, { allEntities, onNavigateToEntity })}
                                    </figcaption>
                                  )}
                                </figure>
                              </div>
                            );
                          }

                          let displayValue: React.ReactNode = String(f.value);

                          if (f.type === 'reference') {
                            const refEntity = entityMap.get(String(f.value));
                            displayValue = refEntity ? (
                              <button
                                onClick={() => onNavigateToEntity(refEntity.id)}
                                className="font-semibold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                              >
                                <span>{refEntity.name}</span>
                                <ExternalLink size={10} />
                              </button>
                            ) : (
                              String(f.value)
                            );
                          } else if (f.type === 'multi-reference' && Array.isArray(f.value)) {
                            displayValue = (
                              <div className="flex flex-wrap gap-1.5">
                                {f.value.map((id: string) => {
                                  const ref = entityMap.get(id);
                                  return (
                                    <button
                                      key={id}
                                      onClick={() => onNavigateToEntity(id)}
                                      className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer text-xs"
                                    >
                                      {ref?.name || id}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          } else if (f.type === 'checkbox') {
                            displayValue = f.value ? 'Sim, confirmado.' : 'Não.';
                          } else if (typeof f.value === 'string') {
                            displayValue = renderWikiText(f.value, { allEntities, onNavigateToEntity });
                          }

                          const alignClass =
                            f.align === 'center'
                              ? 'text-center'
                              : f.align === 'right'
                              ? 'text-right'
                              : f.align === 'justify'
                              ? 'text-justify'
                              : 'text-left';

                          if (isNameless) {
                            return (
                              <div
                                key={f.id}
                                className={`py-1 text-sm font-serif leading-relaxed text-[var(--text-secondary)] ${alignClass}`}
                              >
                                {isSecret && (
                                  <span
                                    style={{
                                      backgroundColor: 'var(--semantic-warn-bg)',
                                      color: 'var(--semantic-warn-fg)',
                                      borderColor: 'var(--semantic-warn-border)',
                                    }}
                                    className="inline-flex mr-2 px-1.5 py-0.5 rounded text-[9px] font-bold border items-center gap-1 align-middle"
                                  >
                                    <Lock size={9} /> SEGREDO DO AUTOR
                                  </span>
                                )}
                                {displayValue}
                              </div>
                            );
                          }

                          return (
                            <div key={f.id} className="py-1">
                              <div className={`flex items-center gap-1.5 mb-1 ${f.align === 'center' ? 'justify-center' : f.align === 'right' ? 'justify-end' : ''}`}>
                                <span className="font-bold text-[var(--text-primary)] text-xs uppercase tracking-wide">
                                  {f.label}
                                </span>
                                {isSecret && (
                                  <span
                                    style={{
                                      backgroundColor: 'var(--semantic-warn-bg)',
                                      color: 'var(--semantic-warn-fg)',
                                      borderColor: 'var(--semantic-warn-border)',
                                    }}
                                    className="px-2 py-0.5 rounded text-[10px] font-bold border flex items-center gap-1"
                                  >
                                    <Lock size={10} /> SEGREDO DO AUTOR (OCULTO PARA LEITORES)
                                  </span>
                                )}
                              </div>
                              <div className={`text-sm font-serif leading-relaxed text-[var(--text-secondary)] ${alignClass}`}>
                                {displayValue}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </section>
                );
              })}

              {/* Wikipedia Relations Section */}
              {relevantRelations.length > 0 && (
                <section id="wiki-sec-relacoes" className="scroll-mt-20">
                  <ThemeDivider className="mb-4" />
                  <div className="flex items-baseline justify-between border-b border-[var(--border-color)] pb-1 mb-4">
                    <h2 className="codex-theme-heading text-xl font-serif font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--text-muted)] font-normal">
                        {entity.sections.length + 1}.
                      </span>
                      <span>Relações & Alianças Registradas</span>
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {relevantRelations.map((r) => {
                      const otherId = r.sourceEntityId === entity.id ? r.targetEntityId : r.sourceEntityId;
                      const other = entityMap.get(otherId);
                      if (!other) return null;

                      return (
                        <div
                          key={r.id}
                          onClick={() => onNavigateToEntity(other.id)}
                          className="codex-card p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] transition-all cursor-pointer flex items-start gap-3"
                        >
                          {other.image ? (
                            <img
                              src={other.image}
                              alt={other.name}
                              className="w-10 h-12 object-cover rounded border border-[var(--border-color)] shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-12 rounded bg-[var(--border-color)]/30 flex items-center justify-center text-xs font-bold text-[var(--text-muted)] shrink-0">
                              {other.name.charAt(0)}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <h4 className="font-bold text-xs text-[var(--text-primary)] hover:text-[var(--accent)] truncate">
                                {other.name}
                              </h4>
                              <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] capitalize">
                                {r.type}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--text-secondary)] mt-1 line-clamp-2">
                              {r.description || 'Vínculo canônico estabelecido.'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Wikipedia Atlas Cartographic References */}
              {atlasReferences.length > 0 && (
                <section id="wiki-sec-atlas" className="scroll-mt-20">
                  <ThemeDivider className="mb-4" />
                  <div className="flex items-baseline justify-between border-b border-[var(--border-color)] pb-1 mb-4">
                    <h2 className="codex-theme-heading text-xl font-serif font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <MapIcon size={17} className="text-[var(--accent)]" />
                      <span>Localização no Atlas</span>
                    </h2>
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      {atlasReferences.length} {atlasReferences.length === 1 ? 'ocorrência' : 'ocorrências'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {atlasReferences.map((ref) => {
                      const kindLabel =
                        ref.elementKind === 'region'
                          ? 'Região'
                          : ref.elementKind === 'marker'
                          ? 'Marcador'
                          : 'Rota / Fronteira';
                      return (
                        <div
                          key={`${ref.mapId}-${ref.elementKind}-${ref.elementId}`}
                          className="codex-card p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className="w-8 h-8 rounded border border-[var(--border-color)] flex items-center justify-center shrink-0 bg-[var(--bg-surface)]"
                              style={ref.color ? { borderColor: ref.color } : undefined}
                            >
                              <MapIcon size={14} style={ref.color ? { color: ref.color } : undefined} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                                {ref.elementName}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] truncate">
                                {kindLabel} em <span className="font-semibold">{ref.mapName}</span>
                              </div>
                            </div>
                          </div>
                          {onOpenAtlasTarget && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenAtlasTarget({
                                  mapId: ref.mapId,
                                  selection: { kind: ref.elementKind, id: ref.elementId },
                                })
                              }
                              className="codex-btn-primary px-2.5 py-1.5 rounded-md text-[11px] font-medium shrink-0 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <MapIcon size={12} />
                              <span>Abrir no Atlas</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Author Notes & References */}
              {entity.authorNotes && effectiveAuthorMode && (
                <section id="wiki-sec-notas" className="scroll-mt-20 pt-4 border-t border-[var(--border-color)]">
                  <div className="flex items-center gap-2 mb-3">
                    <h2 className="codex-theme-heading text-xl font-serif font-bold text-[var(--text-primary)]">
                      Notas do Autor & Referências
                    </h2>
                    <span
                      style={{
                        backgroundColor: 'var(--semantic-warn-bg)',
                        color: 'var(--semantic-warn-fg)',
                        borderColor: 'var(--semantic-warn-border)',
                      }}
                      className="text-[10px] font-mono px-2 py-0.5 rounded border flex items-center gap-1"
                    >
                      <Lock size={10} /> Oculto no Modo Leitor
                    </span>
                  </div>
                  <div
                    style={{
                      backgroundColor: 'var(--semantic-warn-bg)',
                      borderColor: 'var(--semantic-warn-border)',
                    }}
                    className="p-4 rounded-lg border text-xs font-serif leading-relaxed text-[var(--text-secondary)] italic"
                  >
                    {renderWikiText(entity.authorNotes, { allEntities, onNavigateToEntity })}
                  </div>
                </section>
              )}
            </div>
          </div>
        </article>
      ) : (
        /* ========================================================================= */
        /* CLASSIC MODULAR CARDS INTERFACE                                          */
        /* ========================================================================= */
        <div id="printable-sheet" className="space-y-6">
          {/* Header Card */}
          <div className="codex-sheet bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-6 shadow-sm">
            <div className="flex flex-col md:flex-row gap-6 items-start">
              {allImages.length > 0 && (
                <div className="w-full md:w-48 h-60 shrink-0 overflow-hidden rounded-lg border border-[var(--border-color)] shadow-xs relative group bg-black/5">
                  <img
                    src={(allImages[currentImageIdx % allImages.length] || allImages[0]).url}
                    alt={entity.name}
                    className="w-full h-full object-cover"
                  />
                  {allImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentImageIdx((prev) => (prev > 0 ? prev - 1 : allImages.length - 1));
                        }}
                        className="absolute left-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                        title="Foto anterior"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentImageIdx((prev) => (prev < allImages.length - 1 ? prev + 1 : 0));
                        }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-all cursor-pointer shadow-md z-10"
                        title="Próxima foto"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <div className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white font-mono text-[9px] z-10">
                        {(currentImageIdx % allImages.length) + 1} / {allImages.length}
                      </div>
                    </>
                  )}
                </div>
              )}
              <div className="flex-1 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[var(--border-strong)] text-[var(--bg-surface)]">
                    {entity.type}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] font-mono uppercase">
                    Status: {entity.status}
                  </span>
                </div>
                <h1 className="codex-theme-heading text-3xl font-serif font-bold text-[var(--text-primary)]">
                  {entity.name}
                </h1>
                {entity.subtitle && (
                  <p className="text-sm font-serif italic text-[var(--text-secondary)]">
                    {entity.subtitle}
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {entity.tags.map((t) => {
                    const color = tagColorMap.get(t.toLowerCase().trim()) || 'var(--border-strong)';
                    return (
                      <span
                        key={t}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium text-white shadow-xs"
                        style={{ backgroundColor: color }}
                      >
                        #{t}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {visibleSections.map((sec) => {
              const filledFields = sec.fields
                .filter((f) => {
                  if (f.visible === false) return false;
                  if (!effectiveAuthorMode && f.secrecy === 'autor') return false;
                  if (f.type === 'image') {
                    if (typeof f.value === 'string') return f.value.trim() !== '';
                    if (typeof f.value === 'object' && f.value !== null) return Boolean(f.value.url?.trim());
                    return false;
                  }
                  return f.value !== '' && f.value !== null && f.value !== undefined;
                });

              if (!effectiveAuthorMode && filledFields.length === 0) return null;

              return (
              <div
                key={sec.id}
                className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 space-y-4 shadow-sm"
              >
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                  <h3 className="codex-theme-heading font-bold text-sm text-[var(--text-primary)] font-serif flex items-center gap-1.5">
                    <span>{sec.title}</span>
                    {effectiveAuthorMode && sec.secrecy === 'autor' && (
                      <span
                        style={{
                          backgroundColor: 'var(--semantic-warn-bg)',
                          color: 'var(--semantic-warn-fg)',
                          borderColor: 'var(--semantic-warn-border)',
                        }}
                        className="text-[9px] font-mono px-1.5 py-0.2 rounded border flex items-center gap-0.5"
                      >
                        <Lock size={9} /> Segredo
                      </span>
                    )}
                  </h3>
                  {!readOnly && (
                    <button onClick={onEdit} className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer">
                      Editar
                    </button>
                  )}
                </div>
                <div className="space-y-3">
                  {filledFields.map((f) => {
                    const isSecret = f.secrecy === 'autor';
                    if (f.type === 'image') {
                      const imgUrl =
                        typeof f.value === 'string'
                          ? f.value
                          : typeof f.value === 'object' && f.value !== null
                          ? f.value.url || ''
                          : '';
                      const imgCaption =
                        typeof f.value === 'object' && f.value !== null
                          ? f.value.caption || ''
                          : '';
                      return (
                        <div key={f.id} className="text-xs space-y-1">
                          {f.label && (
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span className="font-semibold text-[var(--text-muted)] uppercase tracking-wider block text-[10px]">
                                {f.label}
                              </span>
                              {isSecret && (
                                <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/30 flex items-center gap-0.5">
                                  <Lock size={9} /> Segredo
                                </span>
                              )}
                            </div>
                          )}
                          <img src={imgUrl} alt={imgCaption || f.label || 'Imagem'} className="w-full max-h-48 object-cover rounded border border-[var(--border-color)]" />
                          {imgCaption && (
                            <p className="text-[11px] font-serif italic text-[var(--text-secondary)]">
                              {renderWikiText(imgCaption, { allEntities, onNavigateToEntity })}
                            </p>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div key={f.id} className="text-xs">
                        {f.label && (
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span className="font-semibold text-[var(--text-muted)] uppercase tracking-wider block text-[10px]">
                              {f.label}
                            </span>
                            {isSecret && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/10 text-amber-600 border border-amber-500/30 flex items-center gap-0.5">
                                <Lock size={9} /> Segredo
                              </span>
                            )}
                          </div>
                        )}
                        <div className="text-[var(--text-primary)] font-medium">
                          {typeof f.value === 'string'
                            ? renderWikiText(f.value, { allEntities, onNavigateToEntity })
                            : String(f.value)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {atlasReferences.length > 0 && (
            <div className="md:col-span-2 codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                <h3 className="codex-theme-heading font-bold text-sm text-[var(--text-primary)] font-serif flex items-center gap-1.5">
                  <MapIcon size={15} className="text-[var(--accent)]" />
                  <span>Localização no Atlas</span>
                </h3>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {atlasReferences.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {atlasReferences.map((ref) => {
                  const kindLabel =
                    ref.elementKind === 'region'
                      ? 'Região'
                      : ref.elementKind === 'marker'
                      ? 'Marcador'
                      : 'Rota / Fronteira';
                  return (
                    <div
                      key={`${ref.mapId}-${ref.elementKind}-${ref.elementId}`}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {ref.elementName}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {kindLabel} • {ref.mapName}
                        </div>
                      </div>
                      {onOpenAtlasTarget && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAtlasTarget({
                              mapId: ref.mapId,
                              selection: { kind: ref.elementKind, id: ref.elementId },
                            })
                          }
                          className="codex-btn-primary px-2.5 py-1 rounded text-[11px] font-medium shrink-0 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <MapIcon size={11} />
                          <span>Abrir no Atlas</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {entity.authorNotes && effectiveAuthorMode && (
            <div
              style={{
                backgroundColor: 'var(--semantic-warn-bg)',
                borderColor: 'var(--semantic-warn-border)',
              }}
              className="md:col-span-2 border rounded-xl p-5 space-y-2"
            >
              <div
                style={{ color: 'var(--semantic-warn-fg)' }}
                className="flex items-center gap-1.5 font-bold text-xs font-serif"
              >
                <Lock size={12} />
                <span>Notas do Autor & Referências (Oculto no Modo Leitor)</span>
              </div>
              <div className="text-xs font-serif leading-relaxed text-[var(--text-secondary)] italic">
                {renderWikiText(entity.authorNotes, { allEntities, onNavigateToEntity })}
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Infobox Configuration Modal */}
      {!readOnly && infoboxModalOpen && (
        <InfoboxConfigModal
          entity={entity}
          allEntities={allEntities}
          relations={relations}
          isOpen={infoboxModalOpen}
          onClose={() => setInfoboxModalOpen(false)}
          onSave={handleSaveInfoboxConfig}
        />
      )}

      {/* Move to Folder Modal */}
      {!readOnly && moveModalOpen && (
        <MoveToFolderModal
          isOpen={moveModalOpen}
          onClose={() => setMoveModalOpen(false)}
          entities={[entity]}
          folders={folders}
          categoryId={entity.type}
          categoryLabel={categories?.find((c) => c.id === entity.type)?.name || entity.type}
          onMoveToFolder={(entityIds, targetFolderId) => {
            if (onMoveEntityToFolder) {
              onMoveEntityToFolder(entityIds[0], targetFolderId);
            }
          }}
          onCreateAndMove={(entityIds, newFolderName, targetCatId) => {
            if (onCreateFolder) {
              onCreateFolder({
                name: newFolderName,
                categoryId: targetCatId,
                color: '#f59e0b'
              });
            }
          }}
        />
      )}
    </div>
  );
};
