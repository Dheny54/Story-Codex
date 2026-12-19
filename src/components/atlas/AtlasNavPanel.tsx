import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FolderTree,
  GitBranch,
  Map as MapIcon,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AtlasMap, AtlasMapRelation } from '../../types/atlas';
import { getMapTypeLabel, MAP_RELATION_TYPE_OPTIONS } from './atlasConstants';

interface AtlasNavPanelProps {
  maps: AtlasMap[];
  activeMapId: string | null;
  mapRelations: AtlasMapRelation[];
  onSelectMap: (mapId: string) => void;
  onCreateMap: (parentMapId?: string) => void;
  onEditMap: (map: AtlasMap) => void;
  onDuplicateMap: (mapId: string) => void;
  onDeleteMap: (mapId: string) => void;
  onCollapsePanel: () => void;
  readOnly?: boolean;
}

export const AtlasNavPanel: React.FC<AtlasNavPanelProps> = ({
  maps,
  activeMapId,
  mapRelations,
  onSelectMap,
  onCreateMap,
  onEditMap,
  onDuplicateMap,
  onDeleteMap,
  onCollapsePanel,
  readOnly = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const mapById = useMemo(() => new Map(maps.map((m) => [m.id, m])), [maps]);

  const childrenByParent = useMemo(() => {
    const grouped = new Map<string, AtlasMap[]>();
    for (const m of maps) {
      const key = m.parentMapId && mapById.has(m.parentMapId) ? m.parentMapId : '__root__';
      const arr = grouped.get(key) || [];
      arr.push(m);
      grouped.set(key, arr);
    }
    return grouped;
  }, [maps, mapById]);

  const matchingMapIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set<string>();
    for (const m of maps) {
      const hay = `${m.name} ${m.description} ${getMapTypeLabel(m.type)}`.toLowerCase();
      if (hay.includes(q)) {
        matched.add(m.id);
        // Include ancestors so tree hierarchy stays coherent when searching
        let currParent = m.parentMapId;
        let guard = 0;
        while (currParent && mapById.has(currParent) && guard++ < 20) {
          matched.add(currParent);
          currParent = mapById.get(currParent)?.parentMapId;
        }
      }
    }
    return matched;
  }, [maps, searchQuery, mapById]);

  const activeMapRelations = useMemo(() => {
    if (!activeMapId) return [];
    return mapRelations
      .filter((r) => r.sourceMapId === activeMapId || r.targetMapId === activeMapId)
      .map((r) => {
        const otherId = r.sourceMapId === activeMapId ? r.targetMapId : r.sourceMapId;
        const otherMap = mapById.get(otherId);
        return otherMap ? { relation: r, otherMap } : null;
      })
      .filter((item): item is { relation: AtlasMapRelation; otherMap: AtlasMap } => Boolean(item));
  }, [activeMapId, mapRelations, mapById]);

  const renderTreeNodes = (parentId: string, depth: number): React.ReactNode => {
    const siblings = (childrenByParent.get(parentId) || []).filter(
      (m) => !matchingMapIds || matchingMapIds.has(m.id)
    );
    if (siblings.length === 0) return null;

    return siblings.map((mapItem) => {
      const children = (childrenByParent.get(mapItem.id) || []).filter(
        (c) => !matchingMapIds || matchingMapIds.has(c.id)
      );
      const hasChildren = children.length > 0;
      const isExpanded = Boolean(matchingMapIds) || !expandedIds.has(`collapsed:${mapItem.id}`);
      const isActive = activeMapId === mapItem.id;
      const isConfirmingDelete = confirmDeleteId === mapItem.id;

      return (
        <div key={mapItem.id} className="select-none">
          <div
            onClick={() => onSelectMap(mapItem.id)}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
              isActive
                ? 'bg-[var(--accent)]/14 text-[var(--text-primary)] font-semibold border border-[var(--accent)]/35'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                if (!hasChildren) return;
                e.stopPropagation();
                setExpandedIds((prev) => {
                  const next = new Set(prev);
                  const key = `collapsed:${mapItem.id}`;
                  if (next.has(key)) next.delete(key);
                  else next.add(key);
                  return next;
                });
              }}
              className={`w-4 h-4 flex items-center justify-center rounded shrink-0 ${
                hasChildren ? 'hover:bg-[var(--bg-primary)] text-[var(--text-muted)]' : 'opacity-0 pointer-events-none'
              }`}
              title={isExpanded ? 'Recolher submapas' : 'Expandir submapas'}
            >
              {hasChildren && (isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />)}
            </button>

            <MapIcon
              size={13}
              className={isActive ? 'text-[var(--accent)] shrink-0' : 'text-[var(--text-muted)] shrink-0'}
            />

            <div className="flex-1 min-w-0">
              <div className="truncate">{mapItem.name}</div>
              <div className="text-[10px] text-[var(--text-muted)] truncate">
                {getMapTypeLabel(mapItem.type)}
              </div>
            </div>

            {/* Hover action icons */}
            {!readOnly && (
              <div
                className={`flex items-center gap-0.5 shrink-0 ${
                  isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 codex-touch-show'
                } transition-opacity`}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onCreateMap(mapItem.id)}
                  title="Criar submapa dentro deste mapa"
                  className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <Plus size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => onEditMap(mapItem)}
                  title="Editar mapa"
                  className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Edit3 size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateMap(mapItem.id)}
                  title="Duplicar mapa"
                  className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Copy size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : mapItem.id)}
                  title="Excluir mapa"
                  className="p-1 rounded hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            )}
          </div>

          {!readOnly && isConfirmingDelete && (
            <div
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
                marginLeft: `${12 + depth * 14}px`,
              }}
              className="my-1 mr-2 p-2 rounded-lg border text-[11px] space-y-1.5"
            >
              <div>Excluir "{mapItem.name}" e todas as suas camadas?</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteId(null);
                    onDeleteMap(mapItem.id);
                  }}
                  className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2 py-0.5 rounded border border-current opacity-80 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {hasChildren && isExpanded && (
            <div className="mt-0.5">{renderTreeNodes(mapItem.id, depth + 1)}</div>
          )}
        </div>
      );
    });
  };

  void toggleExpand;

  return (
    <aside
      data-atlas-overlay="true"
      data-spellcheck-ignore="true"
      className="codex-panel rounded-none absolute inset-y-0 left-0 z-30 w-[min(18rem,85vw)] shadow-2xl lg:static lg:shadow-none lg:w-72 shrink-0 h-full min-h-0 overflow-hidden border-r border-[var(--border-color)] flex flex-col bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/95 lg:z-20"
    >
      {/* Panel Header */}
      <div className="relative z-[2] shrink-0 px-3.5 py-3 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FolderTree size={15} className="text-[var(--accent)] shrink-0" />
          <h2 className="codex-theme-heading text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] truncate">
            Mapas do Universo
          </h2>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() => onCreateMap(undefined)}
              className="codex-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              title="Criar novo mapa"
            >
              <Plus size={12} />
              <span>Novo</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCollapsePanel}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            title="Recolher painel de mapas"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative z-[2] shrink-0 p-2.5 border-b border-[var(--border-color)]">
        <div className="relative flex items-center">
          <Search size={13} className="absolute left-2.5 text-[var(--text-muted)] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar mapa ou região..."
            className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Map Hierarchy Tree */}
      <div
        style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
        className="relative z-[2] flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 space-y-0.5"
      >
        {maps.length === 0 ? (
          <div className="p-4 text-center space-y-2">
            <p className="text-xs text-[var(--text-muted)]">
              {readOnly
                ? 'Nenhum mapa disponível neste universo compartilhado.'
                : 'Nenhum mapa cadastrado neste universo ainda.'}
            </p>
            {!readOnly && (
              <button
                type="button"
                onClick={() => onCreateMap(undefined)}
                className="codex-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={13} />
                <span>Criar Primeiro Mapa</span>
              </button>
            )}
          </div>
        ) : (
          renderTreeNodes('__root__', 0)
        )}
      </div>

      {/* Related Maps Quick Navigation */}
      {activeMapRelations.length > 0 && (
        <div className="relative z-[2] shrink-0 border-t border-[var(--border-color)] p-3 bg-[var(--bg-secondary)]/45 max-h-44 overflow-y-auto overscroll-contain">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] mb-2">
            <GitBranch size={12} className="text-[var(--accent)]" />
            <span>Mapas Relacionados</span>
          </div>
          <div className="space-y-1">
            {activeMapRelations.map(({ relation, otherMap }) => (
              <button
                key={relation.id}
                type="button"
                onClick={() => onSelectMap(otherMap.id)}
                className="w-full text-left px-2 py-1.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="truncate font-medium text-[var(--text-primary)]">
                  {otherMap.name}
                </span>
                <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                  {MAP_RELATION_TYPE_OPTIONS.find((t) => t.value === relation.relationType)?.label ||
                    relation.relationType}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
