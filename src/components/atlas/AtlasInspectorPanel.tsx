import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Combine,
  ExternalLink,
  Eye,
  EyeOff,
  Filter,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Link2,
  Lock,
  Map as MapIcon,
  MapPin,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Unlink,
  X,
} from 'lucide-react';
import {
  AtlasLayer,
  AtlasLayerKind,
  AtlasMap,
  AtlasMapRelation,
  AtlasMapRelationType,
  AtlasMarker,
  AtlasRegion,
  AtlasSelection,
  AtlasStrokeStyle,
  AtlasVectorPath,
} from '../../types/atlas';
import { CategoryDefinition, Entity } from '../../types/codex';
import {
  ATLAS_COLOR_SWATCHES,
  ATLAS_ICON_OPTIONS,
  BUILTIN_MARKER_CATEGORIES,
  getMapTypeLabel,
  LAYER_KIND_OPTIONS,
  MAP_RELATION_TYPE_OPTIONS,
  renderAtlasMarkerIcon,
} from './atlasConstants';

interface AtlasInspectorPanelProps {
  map: AtlasMap | null;
  allMaps: AtlasMap[];
  layers: AtlasLayer[];
  regions: AtlasRegion[];
  paths: AtlasVectorPath[];
  markers: AtlasMarker[];
  mapRelations: AtlasMapRelation[];
  entities: Entity[];
  categories: CategoryDefinition[];
  selection: AtlasSelection;
  hiddenMarkerCategories: Set<string>;
  onSelect: (selection: AtlasSelection) => void;
  onSelectMap: (mapId: string) => void;
  onEditMapMetadata: (map: AtlasMap) => void;
  onReplaceMapImage: () => void;
  onUpdateViewSettings: (patch: Partial<AtlasMap['viewSettings']>) => void;
  onAddCustomMarkerCategory: (label: string, icon: string, color: string) => void;
  onToggleMarkerCategoryFilter: (categoryId: string) => void;
  onAddMapRelation: (targetMapId: string, relationType: AtlasMapRelationType, description?: string) => void;
  onDeleteMapRelation: (relationId: string) => void;
  onCreateLayer: (name: string, kind: AtlasLayerKind) => void;
  onUpdateLayer: (layerId: string, patch: Partial<AtlasLayer>) => void;
  onMoveLayer: (layerId: string, direction: 'up' | 'down') => void;
  onDeleteLayer: (layerId: string) => void;
  onUpdateRegion: (regionId: string, patch: Partial<AtlasRegion>) => void;
  onSimplifyRegion: (regionId: string) => void;
  onDeleteRegion: (regionId: string) => void;
  onMergeSelectedRegions: (regionIds: string[]) => void;
  onEnterSplitMode: () => void;
  onUpdatePath: (pathId: string, patch: Partial<AtlasVectorPath>) => void;
  onConvertPathToRegion: (pathId: string) => void;
  onDeletePath: (pathId: string) => void;
  onUpdateMarker: (markerId: string, patch: Partial<AtlasMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onOpenEntityInCodex: (entityId: string) => void;
  onRequestCreateEntity: (target: {
    kind: 'region' | 'marker' | 'path';
    id: string;
    name: string;
    description?: string;
    defaultCategory?: string;
  }) => void;
  onCollapsePanel: () => void;
  readOnly?: boolean;
}

export const AtlasInspectorPanel: React.FC<AtlasInspectorPanelProps> = ({
  map,
  allMaps,
  layers,
  regions,
  paths,
  markers,
  mapRelations,
  entities,
  categories,
  selection,
  hiddenMarkerCategories,
  onSelect,
  onSelectMap,
  onEditMapMetadata,
  onReplaceMapImage,
  onUpdateViewSettings,
  onAddCustomMarkerCategory,
  onToggleMarkerCategoryFilter,
  onAddMapRelation,
  onDeleteMapRelation,
  onCreateLayer,
  onUpdateLayer,
  onMoveLayer,
  onDeleteLayer,
  onUpdateRegion,
  onSimplifyRegion,
  onDeleteRegion,
  onMergeSelectedRegions,
  onEnterSplitMode,
  onUpdatePath,
  onConvertPathToRegion,
  onDeletePath,
  onUpdateMarker,
  onDeleteMarker,
  onOpenEntityInCodex,
  onRequestCreateEntity,
  onCollapsePanel,
  readOnly = false,
}) => {
  const [tab, setTab] = useState<'context' | 'layers' | 'filters'>('context');
  const [newLayerName, setNewLayerName] = useState('');
  const [newLayerKind, setNewLayerKind] = useState<AtlasLayerKind>('personalizado');
  const [confirmDeleteLayerId, setConfirmDeleteLayerId] = useState<string | null>(null);
  const [confirmDeleteItemKey, setConfirmDeleteItemKey] = useState<string | null>(null);
  const [confirmMergeOpen, setConfirmMergeOpen] = useState(false);

  // Map relation creator
  const [relTargetMapId, setRelTargetMapId] = useState('');
  const [relType, setRelType] = useState<AtlasMapRelationType>('geografico');
  const [relNotes, setRelNotes] = useState('');

  // Custom marker category creator
  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatColor, setNewCatColor] = useState('#3b82f6');
  const [newCatIcon, setNewCatIcon] = useState('MapPin');

  const entityById = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const mapById = useMemo(() => new Map(allMaps.map((m) => [m.id, m])), [allMaps]);
  const categoryLabelMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.singularName || c.name])),
    [categories]
  );

  const orderedLayers = useMemo(
    () => [...layers].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [layers]
  );

  const allMarkerCategories = useMemo(() => {
    const custom = (map?.customMarkerCategories || []).map((c) => ({
      id: c.id,
      label: c.label,
      defaultIcon: c.icon,
      defaultColor: c.color,
    }));
    return [...BUILTIN_MARKER_CATEGORIES, ...custom];
  }, [map?.customMarkerCategories]);

  if (!map) {
    return (
      <aside
        data-atlas-overlay="true"
        className="codex-panel rounded-none absolute inset-y-0 right-0 z-30 w-[min(20rem,88vw)] shadow-2xl lg:static lg:shadow-none lg:w-80 shrink-0 h-full min-h-0 overflow-y-auto overscroll-contain border-l border-[var(--border-color)] bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/95 lg:z-20 p-4 text-xs text-[var(--text-muted)]"
      >
        Selecione ou crie um mapa para visualizar suas propriedades e camadas.
      </aside>
    );
  }

  const selectedRegion =
    selection?.kind === 'region' ? regions.find((r) => r.id === selection.id) : undefined;
  const selectedMultiRegions =
    selection?.kind === 'multi-region'
      ? regions.filter((r) => selection.ids.includes(r.id))
      : [];
  const selectedPath =
    selection?.kind === 'path' ? paths.find((p) => p.id === selection.id) : undefined;
  const selectedMarker =
    selection?.kind === 'marker' ? markers.find((m) => m.id === selection.id) : undefined;

  const hasElementSelected = Boolean(
    selectedRegion || selectedMultiRegions.length > 0 || selectedPath || selectedMarker
  );

  const relatedMapsForActive = mapRelations
    .filter((r) => r.sourceMapId === map.id || r.targetMapId === map.id)
    .map((r) => {
      const otherId = r.sourceMapId === map.id ? r.targetMapId : r.sourceMapId;
      return { rel: r, otherMap: mapById.get(otherId) };
    })
    .filter((item): item is { rel: AtlasMapRelation; otherMap: AtlasMap } => Boolean(item.otherMap));

  const otherAvailableMaps = allMaps.filter((m) => m.id !== map.id);

  return (
    <aside
      data-atlas-overlay="true"
      data-spellcheck-ignore="true"
      className="codex-panel rounded-none absolute inset-y-0 right-0 z-30 w-[min(20rem,88vw)] shadow-2xl lg:static lg:shadow-none lg:w-80 shrink-0 h-full min-h-0 overflow-hidden border-l border-[var(--border-color)] flex flex-col bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/95 lg:z-20"
    >
      {/* Inspector Header Tabs */}
      <div className="relative z-[2] shrink-0 px-3 py-2.5 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-[var(--bg-primary)] p-0.5 rounded-lg border border-[var(--border-color)] text-[11px]">
          <button
            type="button"
            onClick={() => setTab('context')}
            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              tab === 'context'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            {hasElementSelected ? 'Seleção' : 'Mapa'}
          </button>
          <button
            type="button"
            onClick={() => setTab('layers')}
            className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors flex items-center gap-1 ${
              tab === 'layers'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers size={11} />
            <span>Camadas ({layers.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('filters')}
            className={`px-2 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              tab === 'filters'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="Filtros de marcadores e visualização"
          >
            <Filter size={11} />
          </button>
        </div>

        <button
          type="button"
          onClick={onCollapsePanel}
          title="Recolher painel contextual"
          className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      {/* Scrollable Inspector Content */}
      <div
        style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
        className="relative z-[2] flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-4 text-xs"
      >
        {tab === 'layers' && (
          <div className="space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Camadas do Mapa
            </div>

            <div className="space-y-1.5">
              {orderedLayers.map((layer, idx) => {
                const count =
                  regions.filter((r) => r.layerId === layer.id).length +
                  paths.filter((p) => p.layerId === layer.id).length +
                  markers.filter((m) => m.layerId === layer.id).length;

                return (
                  <div
                    key={layer.id}
                    className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/70 space-y-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateLayer(layer.id, { visible: !layer.visible })}
                        title={layer.visible ? 'Ocultar camada' : 'Mostrar camada'}
                        className={`p-1 rounded cursor-pointer ${
                          layer.visible ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>

                      {readOnly ? (
                        <span className="flex-1 min-w-0 font-semibold text-[var(--text-primary)] truncate">
                          {layer.name}
                        </span>
                      ) : (
                        <input
                          type="text"
                          value={layer.name}
                          onChange={(e) => onUpdateLayer(layer.id, { name: e.target.value })}
                          className="flex-1 min-w-0 bg-transparent font-semibold text-[var(--text-primary)] focus:outline-none border-b border-transparent focus:border-[var(--accent)]"
                        />
                      )}

                      <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                        {count}
                      </span>

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => onUpdateLayer(layer.id, { locked: !layer.locked })}
                          title={layer.locked ? 'Desbloquear edição' : 'Bloquear edição'}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                        </button>
                      )}
                    </div>

                    {!readOnly && (
                      <>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 flex-1">
                            <span className="text-[var(--text-muted)]">Opac.</span>
                            <input
                              type="range"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={layer.opacity}
                              onChange={(e) =>
                                onUpdateLayer(layer.id, { opacity: parseFloat(e.target.value) })
                              }
                              className="w-20 accent-[var(--accent)] cursor-pointer"
                            />
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => onMoveLayer(layer.id, 'up')}
                              title="Mover para trás"
                              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === orderedLayers.length - 1}
                              onClick={() => onMoveLayer(layer.id, 'down')}
                              title="Mover para frente"
                              className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={12} />
                            </button>
                            {layers.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteLayerId(
                                    confirmDeleteLayerId === layer.id ? null : layer.id
                                  )
                                }
                                title="Excluir camada"
                                className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>

                        {confirmDeleteLayerId === layer.id && (
                          <div
                            style={{
                              backgroundColor: 'var(--semantic-danger-bg)',
                              borderColor: 'var(--semantic-danger-border)',
                              color: 'var(--semantic-danger-fg)',
                            }}
                            className="p-2 rounded border text-[11px] space-y-1.5"
                          >
                            <div>
                              Excluir esta camada{count > 0 ? ` e seus ${count} itens` : ''}?
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteLayerId(null);
                                  onDeleteLayer(layer.id);
                                }}
                                className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold cursor-pointer"
                              >
                                Excluir
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteLayerId(null)}
                                className="px-2 py-0.5 rounded border border-current cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* New Layer Creator */}
            {!readOnly && (
              <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Adicionar Nova Camada
                </div>
                <input
                  type="text"
                  value={newLayerName}
                  onChange={(e) => setNewLayerName(e.target.value)}
                  placeholder="Ex: Rotas Comerciais, Reinos..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="flex items-center gap-2">
                  <select
                    value={newLayerKind}
                    onChange={(e) => setNewLayerKind(e.target.value as AtlasLayerKind)}
                    className="flex-1 px-2 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    {LAYER_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const label =
                        newLayerName.trim() ||
                        LAYER_KIND_OPTIONS.find((k) => k.value === newLayerKind)?.label ||
                        'Nova Camada';
                      onCreateLayer(label, newLayerKind);
                      setNewLayerName('');
                    }}
                    className="codex-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Criar</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'filters' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Exibição de Marcadores
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Oculte ou exiba marcadores por categoria sem excluí-los.
              </p>
              <div className="space-y-1">
                {allMarkerCategories.map((cat) => {
                  const hidden = hiddenMarkerCategories.has(cat.id);
                  const count = markers.filter((m) => m.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onToggleMarkerCategoryFilter(cat.id)}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between cursor-pointer transition-colors ${
                        hidden
                          ? 'border-transparent bg-[var(--bg-secondary)]/40 opacity-55'
                          : 'border-[var(--border-color)] bg-[var(--bg-primary)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 text-[var(--text-primary)]">
                        <span style={{ color: cat.defaultColor }}>
                          {renderAtlasMarkerIcon(cat.defaultIcon, 13)}
                        </span>
                        <span>{cat.label}</span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)]">
                        {count} · {hidden ? 'Oculto' : 'Visível'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--border-color)] space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Visualização do Palco
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--text-secondary)]">Opacidade da imagem base</span>
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    {Math.round(map.viewSettings.imageOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={map.viewSettings.imageOpacity}
                  onChange={(e) =>
                    onUpdateViewSettings({ imageOpacity: parseFloat(e.target.value) })
                  }
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                  Fundo do Visualizador
                </label>
                <select
                  value={map.viewSettings.backgroundStyle}
                  onChange={(e) =>
                    onUpdateViewSettings({
                      backgroundStyle: e.target.value as AtlasMap['viewSettings']['backgroundStyle'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)]"
                >
                  <option value="theme">Tema do Story Codex</option>
                  <option value="parchment">Pergaminho Claro</option>
                  <option value="dark">Obsidiana Escura</option>
                  <option value="blueprint">Azul Cartográfico</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {tab === 'context' && (
          <>
            {/* MULTI-REGION SELECTION */}
            {selectedMultiRegions.length > 1 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-[var(--text-primary)]">
                    {selectedMultiRegions.length} Regiões Selecionadas
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelect(null)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>

                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {selectedMultiRegions.map((r) => (
                    <div
                      key={r.id}
                      className="px-2.5 py-1.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-center gap-2"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: r.fillColor }}
                      />
                      <span className="truncate flex-1 font-medium text-[var(--text-primary)]">
                        {r.name}
                      </span>
                      {r.entityId && (
                        <Link2 size={11} className="text-[var(--accent)] shrink-0" />
                      )}
                    </div>
                  ))}
                </div>

                {!readOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmMergeOpen(true)}
                      className="w-full codex-btn-primary py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Combine size={14} />
                      <span>Unir / Mesclar Regiões</span>
                    </button>

                    {confirmMergeOpen && (
                      <div
                        style={{
                          backgroundColor: 'var(--semantic-warn-bg)',
                          borderColor: 'var(--semantic-warn-border)',
                          color: 'var(--semantic-warn-fg)',
                        }}
                        className="p-2.5 rounded-lg border text-[11px] space-y-2"
                      >
                        <div>
                          A união combinará os polígonos selecionados em uma única região mantendo o nome e vínculo da primeira região selecionada. Deseja prosseguir?
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmMergeOpen(false);
                              onMergeSelectedRegions(selectedMultiRegions.map((r) => r.id));
                            }}
                            className="px-2.5 py-1 rounded bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold cursor-pointer"
                          >
                            Confirmar União
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmMergeOpen(false)}
                            className="px-2.5 py-1 rounded border border-current cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* SINGLE REGION INSPECTOR */}
            {selectedRegion && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    <Sparkles size={12} />
                    <span>Região Vetorial</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelect(null)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Voltar ao Mapa
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Nome da Região
                  </label>
                  {readOnly ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)]">
                      {selectedRegion.name}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={selectedRegion.name}
                      onChange={(e) => onUpdateRegion(selectedRegion.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>

                {(!readOnly || selectedRegion.description) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Descrição
                    </label>
                    {readOnly ? (
                      <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] whitespace-pre-wrap">
                        {selectedRegion.description}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        value={selectedRegion.description}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, { description: e.target.value })
                        }
                        placeholder="Notas geográficas, soberania, clima..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
                      />
                    )}
                  </div>
                )}

                {/* Codex Entity Link */}
                <EntityLinkerBlock
                  entityId={selectedRegion.entityId}
                  entityById={entityById}
                  entities={entities}
                  categoryLabelMap={categoryLabelMap}
                  readOnly={readOnly}
                  onLink={(id) => onUpdateRegion(selectedRegion.id, { entityId: id })}
                  onUnlink={() => onUpdateRegion(selectedRegion.id, { entityId: undefined })}
                  onOpenEntity={onOpenEntityInCodex}
                  onCreateEntity={() =>
                    onRequestCreateEntity({
                      kind: 'region',
                      id: selectedRegion.id,
                      name: selectedRegion.name,
                      description: selectedRegion.description,
                      defaultCategory: 'regiao',
                    })
                  }
                />

                {/* Submap Drill-down Link */}
                {(!readOnly || (selectedRegion.linkedMapId && mapById.has(selectedRegion.linkedMapId))) && (
                  <div className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/50 space-y-1.5">
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                      Submapa Associado (Aprofundar)
                    </label>
                    {!readOnly && (
                      <select
                        value={selectedRegion.linkedMapId || ''}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, {
                            linkedMapId: e.target.value || undefined,
                          })
                        }
                        className="w-full px-2 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-primary)]"
                      >
                        <option value="">Nenhum submapa</option>
                        {otherAvailableMaps.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {selectedRegion.linkedMapId && mapById.has(selectedRegion.linkedMapId) && (
                      <button
                        type="button"
                        onClick={() => onSelectMap(selectedRegion.linkedMapId!)}
                        className="w-full py-1.5 px-2.5 rounded bg-[var(--accent)]/15 text-[var(--accent)] font-semibold hover:bg-[var(--accent)]/25 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <MapIcon size={12} />
                        <span>Entrar em "{mapById.get(selectedRegion.linkedMapId)!.name}"</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Hierarchy & Layer */}
                {!readOnly && (
                  <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Camada
                    </label>
                    <select
                      value={selectedRegion.layerId}
                      onChange={(e) => onUpdateRegion(selectedRegion.id, { layerId: e.target.value })}
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px] text-[var(--text-primary)]"
                    >
                      {orderedLayers.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Região Pai
                    </label>
                    <select
                      value={selectedRegion.parentRegionId || ''}
                      onChange={(e) =>
                        onUpdateRegion(selectedRegion.id, {
                          parentRegionId: e.target.value || undefined,
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px] text-[var(--text-primary)]"
                    >
                      <option value="">Nenhuma</option>
                      {regions
                        .filter((r) => r.id !== selectedRegion.id)
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                )}

                {/* Visual Styling */}
                {!readOnly && (
                <div className="pt-2 border-t border-[var(--border-color)] space-y-2.5">
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    Estilo Cartográfico
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {ATLAS_COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          onUpdateRegion(selectedRegion.id, {
                            fillColor: hex,
                            strokeColor: hex,
                          })
                        }
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-full border cursor-pointer ${
                          selectedRegion.fillColor === hex
                            ? 'ring-2 ring-[var(--text-primary)] border-white'
                            : 'border-black/30'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center justify-between px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)]">
                      <span className="text-[11px] text-[var(--text-secondary)]">Preenchimento</span>
                      <input
                        type="color"
                        value={selectedRegion.fillColor}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, { fillColor: e.target.value })
                        }
                        className="w-6 h-5 bg-transparent cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)]">
                      <span className="text-[11px] text-[var(--text-secondary)]">Borda</span>
                      <input
                        type="color"
                        value={selectedRegion.strokeColor}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, { strokeColor: e.target.value })
                        }
                        className="w-6 h-5 bg-transparent cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Opacidade do preenchimento</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedRegion.fillOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={0.9}
                      step={0.05}
                      value={selectedRegion.fillOpacity}
                      onChange={(e) =>
                        onUpdateRegion(selectedRegion.id, {
                          fillOpacity: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Espessura ({selectedRegion.strokeWidth}px)
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={8}
                        step={0.5}
                        value={selectedRegion.strokeWidth}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, {
                            strokeWidth: parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-[var(--accent)] cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                        Traço da borda
                      </label>
                      <select
                        value={selectedRegion.strokeStyle}
                        onChange={(e) =>
                          onUpdateRegion(selectedRegion.id, {
                            strokeStyle: e.target.value as AtlasStrokeStyle,
                          })
                        }
                        className="w-full px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                      >
                        <option value="solid">Contínua</option>
                        <option value="dashed">Tracejada</option>
                        <option value="dotted">Pontilhada</option>
                      </select>
                    </div>
                  </div>
                </div>
                )}

                {/* Geometry Actions */}
                {!readOnly && (
                  <div className="pt-2 border-t border-[var(--border-color)] space-y-2">
                  <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                    Geometria: {selectedRegion.points.length} vértices
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={onEnterSplitMode}
                      className="py-1.5 px-2 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Scissors size={12} />
                      <span>Dividir Região</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSimplifyRegion(selectedRegion.id)}
                      className="py-1.5 px-2 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[11px] font-medium cursor-pointer"
                    >
                      Suavizar Vértices
                    </button>
                  </div>

                  {confirmDeleteItemKey === `reg:${selectedRegion.id}` ? (
                    <div
                      style={{
                        backgroundColor: 'var(--semantic-danger-bg)',
                        borderColor: 'var(--semantic-danger-border)',
                        color: 'var(--semantic-danger-fg)',
                      }}
                      className="p-2 rounded-lg border text-[11px] space-y-1.5"
                    >
                      <div>Excluir região "{selectedRegion.name}"?</div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteItemKey(null);
                            onDeleteRegion(selectedRegion.id);
                          }}
                          className="px-2.5 py-0.5 rounded bg-red-600 text-white font-semibold cursor-pointer"
                        >
                          Excluir
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemKey(null)}
                          className="px-2.5 py-0.5 rounded border border-current cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteItemKey(`reg:${selectedRegion.id}`)}
                      className="w-full py-1.5 rounded-lg border border-red-500/35 text-red-500 hover:bg-red-500/10 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Excluir Região</span>
                    </button>
                  )}
                  </div>
                )}
              </div>
            )}

            {/* PATH INSPECTOR */}
            {selectedPath && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Traçado / Fronteira
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelect(null)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Voltar ao Mapa
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Nome do Traçado
                  </label>
                  {readOnly ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)]">
                      {selectedPath.name}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={selectedPath.name}
                      onChange={(e) => onUpdatePath(selectedPath.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)]"
                    />
                  )}
                </div>

                {(!readOnly || selectedPath.description) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Descrição
                    </label>
                    {readOnly ? (
                      <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] whitespace-pre-wrap">
                        {selectedPath.description}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        value={selectedPath.description}
                        onChange={(e) => onUpdatePath(selectedPath.id, { description: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] resize-none"
                      />
                    )}
                  </div>
                )}

                <EntityLinkerBlock
                  entityId={selectedPath.entityId}
                  entityById={entityById}
                  entities={entities}
                  categoryLabelMap={categoryLabelMap}
                  readOnly={readOnly}
                  onLink={(id) => onUpdatePath(selectedPath.id, { entityId: id })}
                  onUnlink={() => onUpdatePath(selectedPath.id, { entityId: undefined })}
                  onOpenEntity={onOpenEntityInCodex}
                  onCreateEntity={() =>
                    onRequestCreateEntity({
                      kind: 'path',
                      id: selectedPath.id,
                      name: selectedPath.name,
                      description: selectedPath.description,
                      defaultCategory: 'lugar',
                    })
                  }
                />

                {!readOnly && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Camada
                    </label>
                    <select
                      value={selectedPath.layerId}
                      onChange={(e) => onUpdatePath(selectedPath.id, { layerId: e.target.value })}
                      className="w-full px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                    >
                      {orderedLayers.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="flex items-center justify-between px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] self-end">
                    <span className="text-[11px]">Cor</span>
                    <input
                      type="color"
                      value={selectedPath.strokeColor}
                      onChange={(e) =>
                        onUpdatePath(selectedPath.id, { strokeColor: e.target.value })
                      }
                      className="w-6 h-5 bg-transparent cursor-pointer"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Espessura ({selectedPath.strokeWidth}px)
                    </label>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={0.5}
                      value={selectedPath.strokeWidth}
                      onChange={(e) =>
                        onUpdatePath(selectedPath.id, { strokeWidth: parseFloat(e.target.value) })
                      }
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                      Estilo
                    </label>
                    <select
                      value={selectedPath.strokeStyle}
                      onChange={(e) =>
                        onUpdatePath(selectedPath.id, {
                          strokeStyle: e.target.value as AtlasStrokeStyle,
                        })
                      }
                      className="w-full px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                    >
                      <option value="solid">Contínua</option>
                      <option value="dashed">Tracejada</option>
                      <option value="dotted">Pontilhada</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2 cursor-pointer text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedPath.closed)}
                    onChange={(e) => onUpdatePath(selectedPath.id, { closed: e.target.checked })}
                    className="accent-[var(--accent)]"
                  />
                  <span>Fechar contorno</span>
                </label>

                {selectedPath.points.length >= 3 && (
                  <button
                    type="button"
                    onClick={() => onConvertPathToRegion(selectedPath.id)}
                    className="w-full py-1.5 px-3 rounded-lg border border-[var(--accent)]/50 text-[var(--accent)] hover:bg-[var(--accent)]/10 text-xs font-semibold cursor-pointer"
                  >
                    Converter em Região Interativa
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onDeletePath(selectedPath.id)}
                  className="w-full py-1.5 rounded-lg border border-red-500/35 text-red-500 hover:bg-red-500/10 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                >
                      <Trash2 size={12} />
                      <span>Excluir Traçado</span>
                    </button>
                  </>
                )}
              </div>
            )}

            {/* MARKER INSPECTOR */}
            {selectedMarker && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1">
                    <MapPin size={12} />
                    <span>Marcador</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelect(null)}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Voltar ao Mapa
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Nome do Local / Marco
                  </label>
                  {readOnly ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)]">
                      {selectedMarker.name}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={selectedMarker.name}
                      onChange={(e) => onUpdateMarker(selectedMarker.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)]"
                    />
                  )}
                </div>

                {(!readOnly || selectedMarker.description) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Descrição
                    </label>
                    {readOnly ? (
                      <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] whitespace-pre-wrap">
                        {selectedMarker.description}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        value={selectedMarker.description}
                        onChange={(e) =>
                          onUpdateMarker(selectedMarker.id, { description: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] resize-none"
                      />
                    )}
                  </div>
                )}

                <EntityLinkerBlock
                  entityId={selectedMarker.entityId}
                  entityById={entityById}
                  entities={entities}
                  categoryLabelMap={categoryLabelMap}
                  readOnly={readOnly}
                  onLink={(id) => onUpdateMarker(selectedMarker.id, { entityId: id })}
                  onUnlink={() => onUpdateMarker(selectedMarker.id, { entityId: undefined })}
                  onOpenEntity={onOpenEntityInCodex}
                  onCreateEntity={() =>
                    onRequestCreateEntity({
                      kind: 'marker',
                      id: selectedMarker.id,
                      name: selectedMarker.name,
                      description: selectedMarker.description,
                      defaultCategory: selectedMarker.category === 'evento' ? 'evento' : 'lugar',
                    })
                  }
                />

                {/* Category + Custom Category Creator */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Categoria
                    </label>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setNewCatOpen((v) => !v)}
                        className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        {newCatOpen ? 'Fechar' : '+ Nova Categoria'}
                      </button>
                    )}
                  </div>
                  {readOnly ? (
                    <div className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)]">
                      {allMarkerCategories.find((c) => c.id === selectedMarker.category)?.label ||
                        selectedMarker.category}
                    </div>
                  ) : (
                    <select
                      value={selectedMarker.category}
                      onChange={(e) => {
                        const cat = allMarkerCategories.find((c) => c.id === e.target.value);
                        onUpdateMarker(selectedMarker.id, {
                          category: e.target.value,
                          icon: cat?.defaultIcon || selectedMarker.icon,
                          color: cat?.defaultColor || selectedMarker.color,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)]"
                    >
                      {allMarkerCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  )}

                  {!readOnly && newCatOpen && (
                    <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2">
                      <input
                        type="text"
                        value={newCatLabel}
                        onChange={(e) => setNewCatLabel(e.target.value)}
                        placeholder="Nome da categoria (ex: Portais)"
                        className="w-full px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs"
                      />
                      <div className="flex items-center gap-2">
                        <select
                          value={newCatIcon}
                          onChange={(e) => setNewCatIcon(e.target.value)}
                          className="flex-1 px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs"
                        >
                          {ATLAS_ICON_OPTIONS.map((ic) => (
                            <option key={ic.id} value={ic.id}>
                              {ic.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="color"
                          value={newCatColor}
                          onChange={(e) => setNewCatColor(e.target.value)}
                          className="w-7 h-6 bg-transparent cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newCatLabel.trim()) return;
                            onAddCustomMarkerCategory(newCatLabel.trim(), newCatIcon, newCatColor);
                            setNewCatLabel('');
                            setNewCatOpen(false);
                          }}
                          className="codex-btn-primary px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {!readOnly && (
                  <>
                    {/* Icon & Color Picker */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Ícone & Cor
                        </span>
                        <input
                          type="color"
                          value={selectedMarker.color}
                          onChange={(e) => onUpdateMarker(selectedMarker.id, { color: e.target.value })}
                          className="w-6 h-5 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="grid grid-cols-6 gap-1">
                        {ATLAS_ICON_OPTIONS.slice(0, 18).map((ic) => (
                          <button
                            key={ic.id}
                            type="button"
                            onClick={() => onUpdateMarker(selectedMarker.id, { icon: ic.id })}
                            title={ic.label}
                            className={`p-1.5 rounded border flex items-center justify-center cursor-pointer ${
                              selectedMarker.icon === ic.id
                                ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {renderAtlasMarkerIcon(ic.id, 13)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Size & Layer */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                          Tamanho
                        </label>
                        <select
                          value={selectedMarker.size || 'md'}
                          onChange={(e) =>
                            onUpdateMarker(selectedMarker.id, {
                              size: e.target.value as 'sm' | 'md' | 'lg',
                            })
                          }
                          className="w-full px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                        >
                          <option value="sm">Pequeno</option>
                          <option value="md">Médio</option>
                          <option value="lg">Grande</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                          Camada
                        </label>
                        <select
                          value={selectedMarker.layerId}
                          onChange={(e) =>
                            onUpdateMarker(selectedMarker.id, { layerId: e.target.value })
                          }
                          className="w-full px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                        >
                          {orderedLayers.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {/* Linked Submap */}
                {(!readOnly || (selectedMarker.linkedMapId && mapById.has(selectedMarker.linkedMapId))) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                      Abrir Mapa Associado
                    </label>
                    <div className="flex gap-1.5">
                      {!readOnly && (
                        <select
                          value={selectedMarker.linkedMapId || ''}
                          onChange={(e) =>
                            onUpdateMarker(selectedMarker.id, {
                              linkedMapId: e.target.value || undefined,
                            })
                          }
                          className="flex-1 px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                        >
                          <option value="">Nenhum</option>
                          {otherAvailableMaps.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {selectedMarker.linkedMapId && mapById.has(selectedMarker.linkedMapId) && (
                        <button
                          type="button"
                          onClick={() => onSelectMap(selectedMarker.linkedMapId!)}
                          className={`${
                            readOnly ? 'w-full py-1.5 px-2.5 flex items-center justify-center gap-1.5' : 'px-2.5 py-1.5'
                          } rounded bg-[var(--accent)]/15 text-[var(--accent)] font-semibold cursor-pointer`}
                        >
                          {readOnly ? (
                            <>
                              <MapIcon size={12} />
                              <span>Entrar em "{mapById.get(selectedMarker.linkedMapId)!.name}"</span>
                            </>
                          ) : (
                            'Ir'
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onDeleteMarker(selectedMarker.id)}
                    className="w-full py-1.5 rounded-lg border border-red-500/35 text-red-500 hover:bg-red-500/10 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Trash2 size={12} />
                    <span>Excluir Marcador</span>
                  </button>
                )}
              </div>
            )}

            {/* MAP PROPERTIES (DEFAULT WHEN NOTHING SELECTED) */}
            {!hasElementSelected && (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Propriedades do Mapa
                  </div>
                  <h3 className="codex-theme-heading text-base font-bold text-[var(--text-primary)]">
                    {map.name}
                  </h3>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {getMapTypeLabel(map.type)}
                    {map.imageWidth && map.imageHeight
                      ? ` · ${map.imageWidth}×${map.imageHeight}px`
                      : ' · Sem imagem base'}
                  </div>
                  {map.description && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed pt-1">
                      {map.description}
                    </p>
                  )}

                  {!readOnly && (
                    <div className="pt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEditMapMetadata(map)}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[11px] font-medium cursor-pointer"
                      >
                        Editar Dados
                      </button>
                      <button
                        type="button"
                        onClick={onReplaceMapImage}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <ImageIcon size={12} />
                        <span>Substituir Imagem</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Stats Summary */}
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--border-color)] font-mono tabular-nums text-center">
                  <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      {regions.length}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] font-sans">Regiões</div>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      {markers.length}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] font-sans">Marcadores</div>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)]">
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      {paths.length}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] font-sans">Traçados</div>
                  </div>
                </div>

                {/* Regions Quick List */}
                {regions.length > 0 && (
                  <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Regiões neste Mapa
                    </div>
                    <div className="space-y-1 max-h-44 overflow-y-auto">
                      {regions.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onSelect({ kind: 'region', id: r.id })}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: r.fillColor }}
                            />
                            <span className="truncate text-[var(--text-primary)] font-medium">
                              {r.name}
                            </span>
                          </span>
                          {r.entityId && entityById.has(r.entityId) && (
                            <span className="text-[10px] text-[var(--accent)] truncate max-w-[90px]">
                              {entityById.get(r.entityId)!.name}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Map-to-Map Relationships */}
                {(!readOnly || relatedMapsForActive.length > 0) && (
                  <div className="pt-3 border-t border-[var(--border-color)] space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                      <GitBranch size={12} className="text-[var(--accent)]" />
                      <span>Relações entre Mapas</span>
                    </div>

                    {relatedMapsForActive.length > 0 && (
                      <div className="space-y-1">
                        {relatedMapsForActive.map(({ rel, otherMap }) => (
                          <div
                            key={rel.id}
                            className="p-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectMap(otherMap.id)}
                                className="font-semibold text-[var(--accent)] hover:underline truncate block text-left cursor-pointer"
                              >
                                {otherMap.name}
                              </button>
                              <div className="text-[10px] text-[var(--text-muted)]">
                                {MAP_RELATION_TYPE_OPTIONS.find((t) => t.value === rel.relationType)
                                  ?.label || rel.relationType}
                                {rel.description ? ` · ${rel.description}` : ''}
                              </div>
                            </div>
                            {!readOnly && (
                              <button
                                type="button"
                                onClick={() => onDeleteMapRelation(rel.id)}
                                title="Remover vínculo"
                                className="p-1 text-[var(--text-muted)] hover:text-red-500 cursor-pointer shrink-0"
                              >
                                <X size={12} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {!readOnly &&
                      (otherAvailableMaps.length > 0 ? (
                        <div className="space-y-1.5 p-2.5 rounded-lg bg-[var(--bg-secondary)]/50 border border-[var(--border-color)]">
                          <select
                            value={relTargetMapId}
                            onChange={(e) => setRelTargetMapId(e.target.value)}
                            className="w-full px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                          >
                            <option value="">Selecionar outro mapa...</option>
                            {otherAvailableMaps.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={relType}
                            onChange={(e) => setRelType(e.target.value as AtlasMapRelationType)}
                            className="w-full px-2 py-1.5 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                          >
                            {MAP_RELATION_TYPE_OPTIONS.map((t) => (
                              <option key={t.value} value={t.value}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={relNotes}
                            onChange={(e) => setRelNotes(e.target.value)}
                            placeholder="Nota da relação (ex: Era Antiga)"
                            className="w-full px-2 py-1 rounded bg-[var(--bg-primary)] border border-[var(--border-color)] text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={!relTargetMapId}
                            onClick={() => {
                              if (!relTargetMapId) return;
                              onAddMapRelation(relTargetMapId, relType, relNotes.trim() || undefined);
                              setRelTargetMapId('');
                              setRelNotes('');
                            }}
                            className="w-full py-1.5 rounded-md border border-[var(--border-color)] hover:bg-[var(--bg-primary)] text-[11px] font-semibold disabled:opacity-45 cursor-pointer"
                          >
                            + Vincular Mapa
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Crie mais mapas para conectá-los por geografia, época ou tema.
                        </p>
                      ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};

interface EntityLinkerBlockProps {
  entityId?: string;
  entityById: Map<string, Entity>;
  entities: Entity[];
  categoryLabelMap: Map<string, string>;
  onLink: (entityId: string) => void;
  onUnlink: () => void;
  onOpenEntity: (entityId: string) => void;
  onCreateEntity: () => void;
  readOnly?: boolean;
}

const EntityLinkerBlock: React.FC<EntityLinkerBlockProps> = ({
  entityId,
  entityById,
  entities,
  categoryLabelMap,
  onLink,
  onUnlink,
  onOpenEntity,
  onCreateEntity,
  readOnly = false,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const linkedEntity = entityId ? entityById.get(entityId) : undefined;
  const isBrokenRef = Boolean(entityId && !linkedEntity);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? entities.filter(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            (e.subtitle || '').toLowerCase().includes(q) ||
            e.type.toLowerCase().includes(q)
        )
      : entities;
    return list.slice(0, 12);
  }, [entities, query]);

  return (
    <div className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/60 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1">
          <Link2 size={12} className="text-[var(--accent)]" />
          <span>Ficha no Story Codex</span>
        </span>
      </div>

      {linkedEntity ? (
        <div className="space-y-2">
          <div className="p-2 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
            <div className="font-semibold text-[var(--text-primary)] truncate">
              {linkedEntity.name}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {categoryLabelMap.get(linkedEntity.type) || linkedEntity.type}
              {linkedEntity.subtitle ? ` · ${linkedEntity.subtitle}` : ''}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenEntity(linkedEntity.id)}
              className="flex-1 codex-btn-primary py-1.5 px-2.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <ExternalLink size={11} />
              <span>Abrir Ficha</span>
            </button>
            {!readOnly && (
              <button
                type="button"
                onClick={onUnlink}
                title="Desvincular ficha"
                className="px-2 py-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
              >
                <Unlink size={12} />
              </button>
            )}
          </div>
        </div>
      ) : isBrokenRef && !readOnly ? (
        <div
          style={{
            backgroundColor: 'var(--semantic-warn-bg)',
            borderColor: 'var(--semantic-warn-border)',
            color: 'var(--semantic-warn-fg)',
          }}
          className="p-2 rounded border text-[11px] space-y-1.5"
        >
          <div className="flex items-start gap-1.5">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            <span>A ficha vinculada anteriormente não existe mais no Codex.</span>
          </div>
          <button
            type="button"
            onClick={onUnlink}
            className="underline font-semibold cursor-pointer"
          >
            Remover vínculo obsoleto
          </button>
        </div>
      ) : readOnly ? (
        <div className="text-[11px] text-[var(--text-muted)]">
          Nenhuma ficha vinculada.
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="flex-1 py-1.5 px-2 rounded-md border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <Search size={11} />
              <span>Vincular Existente</span>
            </button>
            <button
              type="button"
              onClick={onCreateEntity}
              className="flex-1 py-1.5 px-2 rounded-md border border-[var(--accent)]/50 text-[var(--accent)] hover:bg-[var(--accent)]/10 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus size={11} />
              <span>Criar Ficha</span>
            </button>
          </div>

          {searchOpen && (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar ficha pelo nome..."
                className="w-full px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs focus:outline-none focus:border-[var(--accent)]"
              />
              <div className="max-h-36 overflow-y-auto space-y-1">
                {filtered.length === 0 ? (
                  <div className="text-[11px] text-[var(--text-muted)] text-center py-2">
                    Nenhuma ficha encontrada.
                  </div>
                ) : (
                  filtered.map((ent) => (
                    <button
                      key={ent.id}
                      type="button"
                      onClick={() => {
                        onLink(ent.id);
                        setSearchOpen(false);
                        setQuery('');
                      }}
                      className="w-full text-left px-2 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {ent.name}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {categoryLabelMap.get(ent.type) || ent.type}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
