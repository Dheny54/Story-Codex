import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Plus,
  LayoutGrid,
  List as ListIcon,
  Table as TableIcon,
  Star,
  Copy,
  Trash2,
  ArrowUpDown,
  Tag,
  CheckSquare,
  Square,
  SlidersHorizontal,
  Folder,
  FolderPlus,
  FolderInput,
  Edit2,
  Layers
} from 'lucide-react';
import { Entity, TagDef, EntityFolder, CategoryDefinition } from '../types/codex';
import { FolderModal } from './FolderModal';
import { MoveToFolderModal } from './MoveToFolderModal';

export interface EntityListProps {
  category: string;
  categoryLabel: string;
  entities: Entity[];
  tagDefs?: TagDef[];
  folders?: EntityFolder[];
  categories?: CategoryDefinition[];
  selectedFolderId?: string | null;
  onSelectFolder?: (folderId: string | null) => void;
  onCreateFolder?: (folderData: { name: string; categoryId: string; description?: string; color?: string }) => void;
  onUpdateFolder?: (folder: EntityFolder) => void;
  onDeleteFolder?: (folderId: string) => void;
  onMoveEntityToFolder?: (entityId: string, folderId: string | undefined) => void;
  onMoveEntitiesToFolder?: (entityIds: string[], folderId: string | undefined) => void;
  onOpenEntity: (id: string) => void;
  onCreateEntity: (category: string, folderId?: string) => void;
  onDuplicateEntity: (id: string) => void;
  onDeleteEntity: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onExportSelected: (selectedIds: string[], format: 'html' | 'json' | 'print') => void;
  onOpenTagManager?: () => void;
  onOpenCategoryManager?: () => void;
  readOnly?: boolean;
}

export const EntityList: React.FC<EntityListProps> = ({
  category,
  categoryLabel,
  entities,
  tagDefs,
  folders = [],
  categories = [],
  selectedFolderId,
  onSelectFolder,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onMoveEntityToFolder,
  onMoveEntitiesToFolder,
  onOpenEntity,
  onCreateEntity,
  onDuplicateEntity,
  onDeleteEntity,
  onToggleFavorite,
  onExportSelected,
  onOpenTagManager,
  onOpenCategoryManager,
  readOnly = false,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'table'>('grid');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [tagFilter, setTagFilter] = useState<string>('todas');
  const [sortBy, setSortBy] = useState<'name' | 'updated' | 'created'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Folder states
  const [internalActiveFolderId, setInternalActiveFolderId] = useState<string | null>(selectedFolderId ?? null);
  const activeFolderId = selectedFolderId !== undefined ? selectedFolderId : internalActiveFolderId;

  const setActiveFolderId = (fId: string | null) => {
    setInternalActiveFolderId(fId);
    onSelectFolder?.(fId);
  };

  useEffect(() => {
    if (selectedFolderId !== undefined) {
      setInternalActiveFolderId(selectedFolderId);
    }
  }, [selectedFolderId]);

  // When category changes, reset folder filter if not present in new category
  useEffect(() => {
    if (activeFolderId && activeFolderId !== 'sem_pasta') {
      const existsInCat = folders.some(
        (f) => f.id === activeFolderId && (category === 'todas' || f.categoryId === category)
      );
      if (!existsInCat) {
        setActiveFolderId(null);
      }
    }
  }, [category, folders]);

  // Modals
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<EntityFolder | null>(null);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [entitiesToMove, setEntitiesToMove] = useState<Entity[]>([]);

  // Folder Map for instant lookup
  const folderMap = useMemo(() => {
    const map = new Map<string, EntityFolder>();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  // Category folders
  const categoryFolders = useMemo(() => {
    if (category === 'todas') return folders;
    return folders.filter((f) => f.categoryId === category);
  }, [folders, category]);

  // Folder count calculation
  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const inCategory = (entities || []).filter((e) => category === 'todas' || e.type === category);

    let unassigned = 0;
    inCategory.forEach((e) => {
      if (e.folderId && folderMap.has(e.folderId)) {
        counts[e.folderId] = (counts[e.folderId] || 0) + 1;
      } else {
        unassigned++;
      }
    });

    counts['sem_pasta'] = unassigned;
    counts['todas'] = inCategory.length;
    return counts;
  }, [entities, category, folderMap]);

  const activeFolder = activeFolderId && activeFolderId !== 'sem_pasta' ? folderMap.get(activeFolderId) : null;

  const getTagColor = (tagName: string) => {
    if (!tagDefs || tagDefs.length === 0) return undefined;
    const match = tagDefs.find((td) => td.name.toLowerCase().trim() === tagName.toLowerCase().trim());
    return match?.color;
  };

  // Collect all available tags in this category
  const allTags = useMemo(() => {
    const tagsSet = new Set<string>();
    (entities || []).forEach((e) => (e.tags || []).forEach((t) => tagsSet.add(t)));
    return Array.from(tagsSet);
  }, [entities]);

  // Filter and sort
  const filteredEntities = useMemo(() => {
    return (entities || [])
      .filter((e) => {
        if (category !== 'todas' && e.type !== category) return false;

        // Folder filter
        if (activeFolderId === 'sem_pasta') {
          if (e.folderId && folderMap.has(e.folderId)) return false;
        } else if (activeFolderId) {
          if (e.folderId !== activeFolderId) return false;
        }

        if (statusFilter !== 'todos' && e.status !== statusFilter) return false;
        if (tagFilter !== 'todas' && !(e.tags || []).includes(tagFilter)) return false;

        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          const matchName = (e.name || '').toLowerCase().includes(term);
          const matchSubtitle = e.subtitle?.toLowerCase().includes(term);
          const matchTags = (e.tags || []).some((t) => t.toLowerCase().includes(term));
          return matchName || matchSubtitle || matchTags;
        }

        return true;
      })
      .sort((a, b) => {
        let diff = 0;
        if (sortBy === 'name') {
          diff = a.name.localeCompare(b.name);
        } else if (sortBy === 'updated') {
          diff = new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        } else if (sortBy === 'created') {
          diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return sortOrder === 'asc' ? diff : -diff;
      });
  }, [entities, category, activeFolderId, folderMap, statusFilter, tagFilter, searchTerm, sortBy, sortOrder]);

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredEntities.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredEntities.map((e) => e.id)));
    }
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleSaveFolderModal = (folderData: {
    name: string;
    categoryId: string;
    description?: string;
    color?: string;
  }) => {
    if (editingFolder && onUpdateFolder) {
      onUpdateFolder({
        ...editingFolder,
        ...folderData,
        updatedAt: new Date().toISOString()
      });
    } else if (onCreateFolder) {
      onCreateFolder(folderData);
    }
    setEditingFolder(null);
  };

  const handleDeleteFolderAction = (folderId: string) => {
    if (onDeleteFolder) {
      onDeleteFolder(folderId);
      if (activeFolderId === folderId) {
        setActiveFolderId(null);
      }
    }
  };

  const handleCreateAndMove = (entityIds: string[], newFolderName: string, targetCatId: string) => {
    if (onCreateFolder) {
      const newFolderId = `fld_${Date.now()}`;
      onCreateFolder({
        name: newFolderName,
        categoryId: targetCatId,
        color: '#f59e0b'
      });
      // Also trigger move
      if (onMoveEntitiesToFolder) {
        onMoveEntitiesToFolder(entityIds, newFolderId);
      }
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Category Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
        <div>
          <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
            Enciclopédia do Universo
          </div>
          <h1 className="codex-theme-heading text-2xl font-bold text-[var(--text-primary)] flex items-center gap-3">
            <span>{categoryLabel}</span>
            <span className="text-xs font-normal font-mono px-2 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
              {filteredEntities.length} registros
            </span>
          </h1>
        </div>

        {/* Action button */}
        {!readOnly && (
        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-2 bg-[var(--bg-secondary)] px-2.5 py-1 rounded border border-[var(--border-color)] text-xs">
              <span className="font-semibold text-[var(--text-primary)]">{selectedIds.size} selecionados:</span>
              <button
                onClick={() => {
                  const selectedList = entities.filter((e) => selectedIds.has(e.id));
                  setEntitiesToMove(selectedList);
                  setMoveModalOpen(true);
                }}
                className="text-[var(--accent)] hover:underline font-semibold cursor-pointer flex items-center gap-1"
                title="Mover fichas selecionadas para uma pasta"
              >
                <FolderInput size={12} />
                <span>Mover p/ Pasta</span>
              </button>
              <span>•</span>
              <button
                onClick={() => onExportSelected(Array.from(selectedIds), 'json')}
                className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
              >
                JSON
              </button>
              <span>•</span>
              <button
                onClick={() => onExportSelected(Array.from(selectedIds), 'html')}
                className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
              >
                HTML
              </button>
            </div>
          )}

          {onOpenCategoryManager && (
            <button
              onClick={onOpenCategoryManager}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer shadow-2xs"
              title="Gerenciar, editar e criar novas categorias de fichas"
            >
              <SlidersHorizontal size={13} />
              <span>Categorias</span>
            </button>
          )}

          <button
            onClick={() => {
              setEditingFolder(null);
              setFolderModalOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-semibold hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer shadow-2xs"
            title="Criar nova pasta para organizar as fichas desta categoria"
          >
            <FolderPlus size={14} className="text-[var(--accent)]" />
            <span>Nova Pasta</span>
          </button>

          <button
            onClick={() =>
              onCreateEntity(
                category === 'todas' ? 'personagem' : category,
                activeFolderId && activeFolderId !== 'sem_pasta' ? activeFolderId : undefined
              )
            }
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
          >
            <Plus size={14} />
            <span>Novo Registro</span>
          </button>
        </div>
        )}
      </div>

      {/* Folders Management Bar */}
      <div className="codex-panel space-y-2.5 bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl p-3.5 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono flex items-center gap-1.5">
              <Folder size={14} className="text-[var(--accent)]" />
              <span>Pastas {category !== 'todas' ? `de ${categoryLabel}` : 'das Fichas'}</span>
            </span>
            {categoryFolders.length > 0 && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
                {categoryFolders.length} {categoryFolders.length === 1 ? 'pasta' : 'pastas'}
              </span>
            )}
          </div>

          {!readOnly && (
          <button
            onClick={() => {
              setEditingFolder(null);
              setFolderModalOpen(true);
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
          >
            <FolderPlus size={13} />
            <span>+ Criar Pasta</span>
          </button>
          )}
        </div>

        {/* Folder Chips / Navigation list */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 scrollbar-thin">
          {/* Tab: Todas as Fichas */}
          <button
            type="button"
            onClick={() => setActiveFolderId(null)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all shrink-0 cursor-pointer ${
              !activeFolderId
                ? 'bg-[var(--text-primary)] text-[var(--bg-surface)] font-bold shadow-xs'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent hover:border-[var(--border-color)]'
            }`}
          >
            <Layers size={13} />
            <span>Todas as Fichas</span>
            <span
              className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                !activeFolderId ? 'bg-black/20 text-inherit' : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
              }`}
            >
              {folderCounts['todas'] || 0}
            </span>
          </button>

          {/* Tab: Sem Pasta (if folders exist) */}
          {categoryFolders.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveFolderId('sem_pasta')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-all shrink-0 cursor-pointer ${
                activeFolderId === 'sem_pasta'
                  ? 'bg-[var(--text-primary)] text-[var(--bg-surface)] font-bold shadow-xs'
                  : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent hover:border-[var(--border-color)]'
              }`}
            >
              <span>Sem pasta</span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                  activeFolderId === 'sem_pasta'
                    ? 'bg-black/20 text-inherit'
                    : 'bg-[var(--bg-surface)] text-[var(--text-muted)]'
                }`}
              >
                {folderCounts['sem_pasta'] || 0}
              </span>
            </button>
          )}

          {/* Specific Folders */}
          {categoryFolders.map((folder) => {
            const isSelected = activeFolderId === folder.id;
            const count = folderCounts[folder.id] || 0;
            const folderColor = folder.color || '#f59e0b';

            return (
              <div
                key={folder.id}
                className={`group flex items-center rounded-lg border transition-all shrink-0 overflow-hidden ${
                  isSelected
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/70 hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveFolderId(folder.id)}
                  className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer text-left"
                >
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: folderColor }} />
                  <span
                    className={`font-semibold ${
                      isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {folder.name}
                  </span>
                  <span
                    className="text-[10px] font-mono px-1.5 py-0.2 rounded-full"
                    style={{
                      backgroundColor: `${folderColor}20`,
                      color: folderColor
                    }}
                  >
                    {count}
                  </span>
                </button>

                {/* Edit & Options trigger */}
                {!readOnly && (
                <div className="flex items-center pr-1.5 gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditingFolder(folder);
                      setFolderModalOpen(true);
                    }}
                    title="Editar nome, cor ou excluir pasta"
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    <Edit2 size={11} />
                  </button>
                </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Active Folder Highlight Header */}
        {activeFolder && (
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent)]/5 mt-2">
            <div className="flex items-center gap-2.5">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0 shadow-2xs"
                style={{ backgroundColor: activeFolder.color || '#f59e0b' }}
              >
                <Folder size={16} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[var(--text-primary)]">{activeFolder.name}</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">
                    {filteredEntities.length} {filteredEntities.length === 1 ? 'ficha' : 'fichas'}
                  </span>
                </div>
                {activeFolder.description && (
                  <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">{activeFolder.description}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setEditingFolder(activeFolder);
                  setFolderModalOpen(true);
                }}
                className="px-2.5 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer flex items-center gap-1 font-medium transition-colors"
              >
                <Edit2 size={12} />
                <span>Editar Pasta</span>
              </button>
              )}
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                className="px-2.5 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                Ver Todas as Fichas
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Filter and View Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filtrar por nome, apelido, tag..."
            className="w-full pl-9 pr-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--text-muted)]"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Status select */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] focus:outline-none"
          >
            <option value="todos">Status: Todos</option>
            <option value="canonico">Canônico</option>
            <option value="provisorio">Provisório</option>
            <option value="alternativo">Alternativo</option>
            <option value="descartado">Descartado</option>
          </select>

          {/* Tag filter */}
          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] focus:outline-none"
            >
              <option value="todas">Tags: Todas</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          )}

          {!readOnly && onOpenTagManager && (
            <button
              onClick={onOpenTagManager}
              title="Gerenciar cores e etiquetas de tags"
              className="p-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--text-muted)] transition-colors cursor-pointer flex items-center gap-1"
            >
              <Tag size={13} />
              <span className="hidden sm:inline">Tags</span>
            </button>
          )}

          {/* Sort order */}
          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            title={`Ordem ${sortOrder === 'asc' ? 'Crescente' : 'Decrescente'}`}
            className="p-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ArrowUpDown size={14} />
          </button>

          {/* View mode toggle */}
          <div className="flex items-center rounded border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              title="Grade"
              className={`p-1 rounded cursor-pointer ${
                viewMode === 'grid' ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <LayoutGrid size={14} />
            </button>
            <button
              onClick={() => setViewMode('list')}
              title="Lista"
              className={`p-1 rounded cursor-pointer ${
                viewMode === 'list' ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <ListIcon size={14} />
            </button>
            <button
              onClick={() => setViewMode('table')}
              title="Tabela"
              className={`p-1 rounded cursor-pointer ${
                viewMode === 'table' ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <TableIcon size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Select All Toggle Bar */}
      {!readOnly && filteredEntities.length > 0 && (
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
          <button
            onClick={toggleSelectAll}
            className="flex items-center gap-1.5 hover:text-[var(--text-primary)] cursor-pointer"
          >
            {selectedIds.size === filteredEntities.length ? (
              <CheckSquare size={14} className="text-[var(--text-primary)]" />
            ) : (
              <Square size={14} />
            )}
            <span>Selecionar todos ({filteredEntities.length})</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {filteredEntities.length === 0 && (
        <div className="codex-panel p-12 text-center border border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] space-y-3">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center mx-auto text-[var(--text-muted)]">
            <Folder size={24} />
          </div>
          <h3 className="codex-theme-heading text-sm font-semibold text-[var(--text-primary)]">
            {activeFolder ? `A pasta "${activeFolder.name}" está vazia` : 'Nenhum registro encontrado'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            {activeFolder
              ? 'Não há fichas disponíveis nesta pasta no momento.'
              : 'Não há fichas nesta categoria ou os filtros atuais não correspondem a nenhum item.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {!readOnly && (
            <button
              onClick={() =>
                onCreateEntity(
                  category === 'todas' ? 'personagem' : category,
                  activeFolderId && activeFolderId !== 'sem_pasta' ? activeFolderId : undefined
                )
              }
              className="codex-btn-primary px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer shadow-xs"
            >
              + Criar Ficha {activeFolder ? 'Nesta Pasta' : ''}
            </button>
            )}
            {activeFolder && (
              <button
                onClick={() => setActiveFolderId(null)}
                className="px-3 py-1.5 rounded-md border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Ver Todas as Fichas
              </button>
            )}
          </div>
        </div>
      )}

      {/* VIEW: GRID */}
      {viewMode === 'grid' && filteredEntities.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEntities.map((entity) => {
            const isSelected = selectedIds.has(entity.id);
            const entityFolder = entity.folderId ? folderMap.get(entity.folderId) : undefined;

            return (
              <div
                key={entity.id}
                onClick={() => onOpenEntity(entity.id)}
                className={`codex-card group relative border rounded-xl bg-[var(--bg-surface)] p-4 flex flex-col justify-between transition-all cursor-pointer hover:shadow-md hover:border-[var(--text-muted)] ${
                  isSelected ? 'border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]' : 'border-[var(--border-color)]'
                }`}
              >
                <div>
                  {/* Top Bar: Checkbox + Status Badge + Favorite */}
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      {!readOnly && (
                      <button
                        onClick={(e) => toggleSelectOne(entity.id, e)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare size={15} className="text-[var(--text-primary)]" />
                        ) : (
                          <Square size={15} />
                        )}
                      </button>
                      )}
                      <span className="text-[10px] uppercase font-mono tracking-wider px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)]">
                        {entity.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      {!readOnly ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(entity.id);
                        }}
                        className={`p-1 cursor-pointer transition-colors ${
                          entity.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-[var(--text-muted)] hover:text-amber-500'
                        }`}
                      >
                        <Star size={15} className={entity.isFavorite ? 'fill-amber-500' : ''} />
                      </button>
                      ) : entity.isFavorite ? (
                        <Star size={14} className="text-amber-500 fill-amber-500" />
                      ) : null}
                    </div>
                  </div>

                  {/* Identity Box: Portrait + Title */}
                  <div className="flex gap-3 items-start mb-3">
                    {entity.image ? (
                      <img
                        src={entity.image}
                        alt={entity.name}
                        className="w-14 h-18 object-cover rounded-lg border border-[var(--border-color)] shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-18 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-center text-sm font-bold uppercase text-[var(--text-muted)] shrink-0">
                        {entity.name.slice(0, 2)}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <h3 className="text-base font-bold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] transition-colors">
                        {entity.name}
                      </h3>
                      {entity.subtitle && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-1 italic mt-0.5">
                          {entity.subtitle}
                        </p>
                      )}
                      <div className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-mono mt-1">
                        {entity.type}
                      </div>

                      {/* Folder Pill */}
                      {entityFolder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveFolderId(entityFolder.id);
                          }}
                          style={{
                            borderColor: `${entityFolder.color || '#f59e0b'}50`,
                            backgroundColor: `${entityFolder.color || '#f59e0b'}15`,
                            color: entityFolder.color || '#f59e0b'
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border mt-1.5 hover:opacity-85 transition-opacity cursor-pointer shadow-2xs"
                          title={`Pasta: ${entityFolder.name} (Clique para filtrar)`}
                        >
                          <Folder size={10} />
                          <span className="truncate max-w-[120px]">{entityFolder.name}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Tags */}
                  {(entity.tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(entity.tags || []).slice(0, 3).map((t) => {
                        const tagColor = getTagColor(t);
                        return (
                          <span
                            key={t}
                            style={
                              tagColor
                                ? {
                                    borderColor: `${tagColor}60`,
                                    color: tagColor,
                                    backgroundColor: `${tagColor}15`
                                  }
                                : undefined
                            }
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]"
                          >
                            #{t}
                          </span>
                        );
                      })}
                      {(entity.tags || []).length > 3 && (
                        <span className="text-[9px] text-[var(--text-muted)] self-center">
                          +{(entity.tags || []).length - 3}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Footer */}
                <div className="mt-4 pt-3 border-t border-[var(--border-color)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono">{new Date(entity.updatedAt).toLocaleDateString('pt-BR')}</span>

                  {!readOnly && (
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 codex-touch-show transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEntitiesToMove([entity]);
                        setMoveModalOpen(true);
                      }}
                      title="Mover para pasta..."
                      className="p-1 hover:text-[var(--accent)] cursor-pointer text-[var(--text-muted)]"
                    >
                      <FolderInput size={13} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateEntity(entity.id);
                      }}
                      title="Duplicar ficha"
                      className="p-1 hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEntity(entity.id);
                      }}
                      title="Excluir ficha"
                      className="p-1 hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW: LIST */}
      {viewMode === 'list' && filteredEntities.length > 0 && (
        <div className="codex-panel border border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] divide-y divide-[var(--border-color)] overflow-hidden">
          {filteredEntities.map((entity) => {
            const entityFolder = entity.folderId ? folderMap.get(entity.folderId) : undefined;

            return (
              <div
                key={entity.id}
                onClick={() => onOpenEntity(entity.id)}
                className="p-3 flex items-center justify-between hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 truncate">
                  {!readOnly && (
                  <button
                    onClick={(e) => toggleSelectOne(entity.id, e)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {selectedIds.has(entity.id) ? (
                      <CheckSquare size={15} className="text-[var(--text-primary)]" />
                    ) : (
                      <Square size={15} />
                    )}
                  </button>
                  )}

                  {!readOnly ? (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(entity.id);
                    }}
                    className={`cursor-pointer ${entity.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-[var(--text-muted)]'}`}
                  >
                    <Star size={15} className={entity.isFavorite ? 'fill-amber-500' : ''} />
                  </button>
                  ) : (
                    <Star size={14} className={entity.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-[var(--text-muted)] opacity-35'} />
                  )}

                  <div className="truncate flex items-center gap-2">
                    <span className="font-semibold text-sm text-[var(--text-primary)]">{entity.name}</span>
                    {entity.subtitle && (
                      <span className="text-xs text-[var(--text-muted)] hidden sm:inline">— {entity.subtitle}</span>
                    )}

                    {entityFolder && (
                      <span
                        style={{
                          borderColor: `${entityFolder.color || '#f59e0b'}50`,
                          backgroundColor: `${entityFolder.color || '#f59e0b'}15`,
                          color: entityFolder.color || '#f59e0b'
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border"
                      >
                        <Folder size={10} />
                        <span>{entityFolder.name}</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs text-[var(--text-muted)] shrink-0">
                  {!readOnly && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEntitiesToMove([entity]);
                      setMoveModalOpen(true);
                    }}
                    title="Mover para pasta..."
                    className="p-1 hover:text-[var(--accent)] text-[var(--text-muted)] cursor-pointer"
                  >
                    <FolderInput size={13} />
                  </button>
                  )}
                  <span className="font-mono uppercase text-[10px] px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                    {entity.status}
                  </span>
                  <span className="font-mono text-[11px] hidden sm:inline">
                    {new Date(entity.updatedAt).toLocaleDateString('pt-BR')}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW: TABLE */}
      {viewMode === 'table' && filteredEntities.length > 0 && (
        <div className="codex-panel border border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
                <tr className="border-b border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-muted)] uppercase tracking-wider font-mono text-[10px]">
                {!readOnly && <th className="p-3 w-8"></th>}
                <th className="p-3 w-8"></th>
                <th className="p-3">Nome</th>
                <th className="p-3">Pasta</th>
                <th className="p-3">Categoria</th>
                <th className="p-3">Subtítulo</th>
                <th className="p-3">Tags</th>
                <th className="p-3">Status</th>
                {!readOnly && <th className="p-3">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {filteredEntities.map((entity) => {
                const entityFolder = entity.folderId ? folderMap.get(entity.folderId) : undefined;

                return (
                  <tr
                    key={entity.id}
                    onClick={() => onOpenEntity(entity.id)}
                    className="hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
                  >
                    {!readOnly && (
                    <td className="p-3">
                      <button
                        onClick={(e) => toggleSelectOne(entity.id, e)}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {selectedIds.has(entity.id) ? (
                          <CheckSquare size={14} className="text-[var(--text-primary)]" />
                        ) : (
                          <Square size={14} />
                        )}
                      </button>
                    </td>
                    )}
                    <td className="p-3">
                      {!readOnly ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(entity.id);
                        }}
                        className={entity.isFavorite ? 'text-amber-500' : 'text-[var(--text-muted)]'}
                      >
                        <Star size={14} className={entity.isFavorite ? 'fill-amber-500' : ''} />
                      </button>
                      ) : (
                        <Star size={14} className={entity.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-[var(--text-muted)] opacity-35'} />
                      )}
                    </td>
                    <td className="p-3 font-semibold text-[var(--text-primary)]">
                      <span>{entity.name}</span>
                    </td>
                    <td className="p-3">
                      {entityFolder ? (
                        <span
                          style={{
                            borderColor: `${entityFolder.color || '#f59e0b'}50`,
                            backgroundColor: `${entityFolder.color || '#f59e0b'}15`,
                            color: entityFolder.color || '#f59e0b'
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border"
                        >
                          <Folder size={10} />
                          <span>{entityFolder.name}</span>
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)] text-[11px]">—</span>
                      )}
                    </td>
                    <td className="p-3 uppercase font-mono text-[10px] text-[var(--text-muted)]">{entity.type}</td>
                    <td className="p-3 text-[var(--text-secondary)]">{entity.subtitle || '—'}</td>
                    <td className="p-3 font-mono text-[10px] text-[var(--text-muted)]">
                      {(entity.tags || []).map((t) => `#${t}`).join(' ') || '—'}
                    </td>
                    <td className="p-3">
                      <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                        {entity.status}
                      </span>
                    </td>
                    {!readOnly && (
                    <td className="p-3">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEntitiesToMove([entity]);
                          setMoveModalOpen(true);
                        }}
                        title="Mover para pasta..."
                        className="p-1 hover:text-[var(--accent)] text-[var(--text-muted)] cursor-pointer"
                      >
                        <FolderInput size={13} />
                      </button>
                    </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <FolderModal
        isOpen={folderModalOpen}
        onClose={() => {
          setFolderModalOpen(false);
          setEditingFolder(null);
        }}
        folder={editingFolder}
        categoryId={category === 'todas' ? 'personagem' : category}
        categoryName={categoryLabel}
        categories={categories}
        onSave={handleSaveFolderModal}
        onDelete={handleDeleteFolderAction}
        entityCountInFolder={editingFolder ? folderCounts[editingFolder.id] || 0 : 0}
      />

      <MoveToFolderModal
        isOpen={moveModalOpen}
        onClose={() => {
          setMoveModalOpen(false);
          setEntitiesToMove([]);
        }}
        entities={entitiesToMove}
        folders={folders}
        categoryId={category}
        categoryLabel={categoryLabel}
        onMoveToFolder={(ids, targetFolderId) => {
          if (onMoveEntitiesToFolder) {
            onMoveEntitiesToFolder(ids, targetFolderId);
          }
        }}
        onCreateAndMove={handleCreateAndMove}
      />
    </div>
  );
};
