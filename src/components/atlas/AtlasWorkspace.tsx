import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AtlasLayer,
  AtlasLayerKind,
  AtlasMap,
  AtlasMapRelation,
  AtlasMapRelationType,
  AtlasMarker,
  AtlasNavigationTarget,
  AtlasPoint,
  AtlasProjectBundleData,
  AtlasRegion,
  AtlasSelection,
  AtlasToolMode,
  AtlasVectorizeCandidatePath,
  AtlasVectorizeCandidateRegion,
  AtlasVectorPath,
} from '../../types/atlas';
import { CategoryDefinition, Entity } from '../../types/codex';
import { atlasDataUrlToBlob, codexDB } from '../../db/indexedDB';
import {
  mergePolygons,
  polygonArea,
  simplifyDouglasPeucker,
  splitPolygonByPolyline,
} from '../../utils/atlasGeometry';
import {
  ATLAS_COLOR_SWATCHES,
  BUILTIN_MARKER_CATEGORIES,
  createDefaultAtlasLayers,
  DEFAULT_VIEW_SETTINGS,
} from './atlasConstants';
import { AtlasNavPanel } from './AtlasNavPanel';
import { AtlasViewport } from './AtlasViewport';
import { AtlasInspectorPanel } from './AtlasInspectorPanel';
import { AtlasMapModal, AtlasMapModalResult } from './AtlasMapModal';
import { AtlasVectorizeModal } from './AtlasVectorizeModal';
import { AtlasEntityQuickModal } from './AtlasEntityQuickModal';

interface AtlasWorkspaceProps {
  projectId: string;
  theme: string;
  entities: Entity[];
  categories: CategoryDefinition[];
  initialTarget?: AtlasNavigationTarget | null;
  reloadToken?: number;
  onConsumeInitialTarget?: () => void;
  onActiveMapChange?: (map: AtlasMap | null) => void;
  onAtlasDataChanged?: () => void;
  onOpenEntityInCodex: (entityId: string) => void;
  onCreateEntityInCodex: (entity: Entity) => Promise<void>;
  readOnly?: boolean;
  preloadedAtlasData?: AtlasProjectBundleData;
}

interface MapVectorSnapshot {
  layers: AtlasLayer[];
  regions: AtlasRegion[];
  paths: AtlasVectorPath[];
  markers: AtlasMarker[];
}

export const AtlasWorkspace: React.FC<AtlasWorkspaceProps> = ({
  projectId,
  theme,
  entities,
  categories,
  initialTarget,
  reloadToken,
  onConsumeInitialTarget,
  onActiveMapChange,
  onAtlasDataChanged,
  onOpenEntityInCodex,
  onCreateEntityInCodex,
  readOnly = false,
  preloadedAtlasData,
}) => {
  const [maps, setMaps] = useState<AtlasMap[]>([]);
  const [allLayers, setAllLayers] = useState<AtlasLayer[]>([]);
  const [allRegions, setAllRegions] = useState<AtlasRegion[]>([]);
  const [allPaths, setAllPaths] = useState<AtlasVectorPath[]>([]);
  const [allMarkers, setAllMarkers] = useState<AtlasMarker[]>([]);
  const [mapRelations, setMapRelations] = useState<AtlasMapRelation[]>([]);

  const [activeMapId, setActiveMapId] = useState<string | null>(null);
  const [selection, setSelection] = useState<AtlasSelection>(null);
  const [toolMode, setToolMode] = useState<AtlasToolMode>('select');
  const [navOpen, setNavOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [hiddenMarkerCategories, setHiddenMarkerCategories] = useState<Set<string>>(
    () => new Set()
  );

  // Reference image ObjectURL state
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const currentObjectUrlRef = useRef<string | null>(null);

  // Modals
  const [mapModalState, setMapModalState] = useState<{
    mode: 'create' | 'edit' | 'replace-image';
    map?: AtlasMap;
    defaultParentMapId?: string;
  } | null>(null);
  const [vectorizeOpen, setVectorizeOpen] = useState(false);
  const [quickEntityRequest, setQuickEntityRequest] = useState<{
    kind: 'region' | 'marker' | 'path';
    id: string;
    name: string;
    description?: string;
    defaultCategory?: string;
  } | null>(null);

  // Undo / Redo per map session
  const [history, setHistory] = useState<{
    past: MapVectorSnapshot[];
    future: MapVectorSnapshot[];
  }>({ past: [], future: [] });

  // Focus trigger when navigating directly to an element from Codex
  const [focusTrigger, setFocusTrigger] = useState(0);

  // Transient inline status feedback toast
  const [toastMsg, setToastMsg] = useState<{
    text: string;
    tone: 'info' | 'warn';
  } | null>(null);

  const showToast = useCallback((text: string, tone: 'info' | 'warn' = 'info') => {
    setToastMsg({ text, tone });
    setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3400);
  }, []);

  // Load all project Atlas data
  const loadProjectAtlas = useCallback(async () => {
    if (preloadedAtlasData !== undefined || readOnly) {
      const data = preloadedAtlasData || {
        maps: [],
        layers: [],
        regions: [],
        paths: [],
        markers: [],
        mapRelations: [],
        assets: [],
      };
      setMaps(data.maps);
      setAllLayers(data.layers);
      setAllRegions(data.regions);
      setAllPaths(data.paths);
      setAllMarkers(data.markers);
      setMapRelations(data.mapRelations);
      setActiveMapId((prev) => {
        if (prev && data.maps.some((m) => m.id === prev)) return prev;
        return data.maps[0]?.id || null;
      });
      return;
    }

    const data = await codexDB.getAtlasProjectData(projectId);
    setMaps(data.maps);
    setAllLayers(data.layers);
    setAllRegions(data.regions);
    setAllPaths(data.paths);
    setAllMarkers(data.markers);
    setMapRelations(data.mapRelations);
    setActiveMapId((prev) => {
      if (prev && data.maps.some((m) => m.id === prev)) return prev;
      return data.maps[0]?.id || null;
    });
  }, [projectId, preloadedAtlasData, readOnly]);

  useEffect(() => {
    setHistory({ past: [], future: [] });
    setSelection(null);
    loadProjectAtlas();
  }, [loadProjectAtlas, reloadToken]);

  useEffect(() => {
    if (readOnly && toolMode !== 'select' && toolMode !== 'navigate') {
      setToolMode('select');
    }
  }, [readOnly, toolMode]);

  // Handle jump target from Codex EntityDetailView
  useEffect(() => {
    if (!initialTarget || maps.length === 0) return;
    if (maps.some((m) => m.id === initialTarget.mapId)) {
      setActiveMapId(initialTarget.mapId);
      setSelection(initialTarget.selection || null);
      setInspectorOpen(true);
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setNavOpen(false);
      }
      setFocusTrigger((n) => n + 1);
    }
    if (onConsumeInitialTarget) {
      onConsumeInitialTarget();
    }
  }, [initialTarget, maps, onConsumeInitialTarget]);

  const activeMap = useMemo(
    () => maps.find((m) => m.id === activeMapId) || null,
    [maps, activeMapId]
  );

  useEffect(() => {
    if (onActiveMapChange) onActiveMapChange(activeMap);
  }, [activeMap, onActiveMapChange]);

  const activeLayers = useMemo(
    () =>
      allLayers
        .filter((l) => l.mapId === activeMapId)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [allLayers, activeMapId]
  );

  const activeRegions = useMemo(
    () => allRegions.filter((r) => r.mapId === activeMapId),
    [allRegions, activeMapId]
  );

  const activePaths = useMemo(
    () => allPaths.filter((p) => p.mapId === activeMapId),
    [allPaths, activeMapId]
  );

  const activeMarkers = useMemo(
    () => allMarkers.filter((m) => m.mapId === activeMapId),
    [allMarkers, activeMapId]
  );

  // Load reference image Blob from IndexedDB cleanly with ObjectURL cleanup
  useEffect(() => {
    let cancelled = false;

    const cleanupUrl = () => {
      if (currentObjectUrlRef.current) {
        URL.revokeObjectURL(currentObjectUrlRef.current);
        currentObjectUrlRef.current = null;
      }
    };

    if (!activeMap?.assetId) {
      cleanupUrl();
      setImageUrl(null);
      setImageLoading(false);
      setImageError(null);
      return;
    }

    setImageLoading(true);
    setImageError(null);

    (async () => {
      try {
        const asset = preloadedAtlasData
          ? preloadedAtlasData.assets?.find((a) => a.id === activeMap.assetId)
          : await codexDB.getAtlasAsset(activeMap.assetId!);
        if (cancelled) return;
        cleanupUrl();
        if (!asset) {
          setImageUrl(null);
          setImageError('Imagem de referência não encontrada no armazenamento local.');
          return;
        }

        let blob: Blob | undefined =
          'blob' in asset && asset.blob instanceof Blob ? asset.blob : undefined;
        if (!blob && asset.dataUrl) {
          blob = atlasDataUrlToBlob(asset.dataUrl, asset.mimeType);
        }
        if (blob) {
          const url = URL.createObjectURL(blob);
          currentObjectUrlRef.current = url;
          setImageUrl(url);
        } else if (asset.dataUrl) {
          setImageUrl(asset.dataUrl);
        } else {
          setImageUrl(null);
          setImageError('Dados binários da imagem indisponíveis.');
        }
      } catch (err: any) {
        if (!cancelled) {
          setImageUrl(null);
          setImageError(err?.message || 'Erro ao carregar imagem do mapa.');
        }
      } finally {
        if (!cancelled) setImageLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      cleanupUrl();
    };
  }, [activeMap?.id, activeMap?.assetId, preloadedAtlasData]);

  const captureSnapshot = useCallback(
    (): MapVectorSnapshot => ({
      layers: JSON.parse(JSON.stringify(activeLayers)),
      regions: JSON.parse(JSON.stringify(activeRegions)),
      paths: JSON.parse(JSON.stringify(activePaths)),
      markers: JSON.parse(JSON.stringify(activeMarkers)),
    }),
    [activeLayers, activeRegions, activePaths, activeMarkers]
  );

  const pushUndoState = useCallback(() => {
    const snap = captureSnapshot();
    setHistory((prev) => ({
      past: [...prev.past.slice(-39), snap],
      future: [],
    }));
  }, [captureSnapshot]);

  const applySnapshot = useCallback(
    async (targetMapId: string, snap: MapVectorSnapshot) => {
      const prevLayers = allLayers.filter((l) => l.mapId === targetMapId);
      const prevRegions = allRegions.filter((r) => r.mapId === targetMapId);
      const prevPaths = allPaths.filter((p) => p.mapId === targetMapId);
      const prevMarkers = allMarkers.filter((m) => m.mapId === targetMapId);

      setAllLayers((all) => [...all.filter((l) => l.mapId !== targetMapId), ...snap.layers]);
      setAllRegions((all) => [...all.filter((r) => r.mapId !== targetMapId), ...snap.regions]);
      setAllPaths((all) => [...all.filter((p) => p.mapId !== targetMapId), ...snap.paths]);
      setAllMarkers((all) => [...all.filter((m) => m.mapId !== targetMapId), ...snap.markers]);

      // Sync IDB store cleanly
      const snapLayerIds = new Set(snap.layers.map((x) => x.id));
      for (const l of prevLayers) {
        if (!snapLayerIds.has(l.id)) await codexDB.deleteAtlasLayer(l.id);
      }
      for (const l of snap.layers) await codexDB.saveAtlasLayer(l);

      const snapRegIds = new Set(snap.regions.map((x) => x.id));
      for (const r of prevRegions) {
        if (!snapRegIds.has(r.id)) await codexDB.deleteAtlasRegion(r.id);
      }
      for (const r of snap.regions) await codexDB.saveAtlasRegion(r);

      const snapPathIds = new Set(snap.paths.map((x) => x.id));
      for (const p of prevPaths) {
        if (!snapPathIds.has(p.id)) await codexDB.deleteAtlasPath(p.id);
      }
      for (const p of snap.paths) await codexDB.saveAtlasPath(p);

      const snapMrkIds = new Set(snap.markers.map((x) => x.id));
      for (const m of prevMarkers) {
        if (!snapMrkIds.has(m.id)) await codexDB.deleteAtlasMarker(m.id);
      }
      for (const m of snap.markers) await codexDB.saveAtlasMarker(m);

      onAtlasDataChanged?.();
    },
    [allLayers, allRegions, allPaths, allMarkers, onAtlasDataChanged]
  );

  const handleUndo = useCallback(async () => {
    if (readOnly || !activeMapId || history.past.length === 0) return;
    const prevSnap = history.past[history.past.length - 1];
    const currentSnap = captureSnapshot();
    setHistory((h) => ({
      past: h.past.slice(0, -1),
      future: [currentSnap, ...h.future.slice(0, 39)],
    }));
    await applySnapshot(activeMapId, prevSnap);
    setSelection(null);
  }, [readOnly, activeMapId, history.past, captureSnapshot, applySnapshot]);

  const handleRedo = useCallback(async () => {
    if (readOnly || !activeMapId || history.future.length === 0) return;
    const nextSnap = history.future[0];
    const currentSnap = captureSnapshot();
    setHistory((h) => ({
      past: [...h.past.slice(-39), currentSnap],
      future: h.future.slice(1),
    }));
    await applySnapshot(activeMapId, nextSnap);
    setSelection(null);
  }, [readOnly, activeMapId, history.future, captureSnapshot, applySnapshot]);

  // Global Ctrl+Z / Ctrl+Y inside Atlas
  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly, handleUndo, handleRedo]);

  // Ensure an active layer exists for a kind
  const resolveTargetLayerId = useCallback(
    async (preferredKind: AtlasLayerKind): Promise<string> => {
      if (!activeMapId) return '';
      const visibleMatch = activeLayers.find((l) => l.kind === preferredKind && !l.locked);
      if (visibleMatch) return visibleMatch.id;
      const anyUnlocked = activeLayers.find((l) => !l.locked);
      if (anyUnlocked) return anyUnlocked.id;
      if (activeLayers[0]) return activeLayers[0].id;

      const fallbackLayer: AtlasLayer = {
        id: `alay_${Date.now()}`,
        projectId,
        mapId: activeMapId,
        name: 'Camada Principal',
        kind: preferredKind,
        visible: true,
        opacity: 1,
        order: 1,
      };
      await codexDB.saveAtlasLayer(fallbackLayer);
      setAllLayers((prev) => [...prev, fallbackLayer]);
      return fallbackLayer.id;
    },
    [activeMapId, activeLayers, projectId]
  );

  // Map Create / Edit / Replace Image Submit
  const handleMapModalConfirm = async (data: AtlasMapModalResult) => {
    if (readOnly) return;
    const now = new Date().toISOString();
    if (!mapModalState) return;

    if (mapModalState.mode === 'create') {
      const mapId = `amap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      let assetId: string | undefined;

      if (data.newImage) {
        assetId = `aasset_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        await codexDB.saveAtlasAsset({
          id: assetId,
          projectId,
          mapId,
          blob: data.newImage.blob,
          mimeType: data.newImage.mimeType,
          width: data.newImage.width,
          height: data.newImage.height,
          sizeBytes: data.newImage.sizeBytes,
          fileName: data.newImage.fileName,
          updatedAt: now,
        });
      }

      const newMap: AtlasMap = {
        id: mapId,
        projectId,
        name: data.name,
        description: data.description,
        type: data.type,
        parentMapId: data.parentMapId,
        assetId,
        imageWidth: data.newImage?.width || 1600,
        imageHeight: data.newImage?.height || 1000,
        imageMimeType: data.newImage?.mimeType,
        imageFileName: data.newImage?.fileName,
        viewSettings: { ...DEFAULT_VIEW_SETTINGS },
        order: maps.length + 1,
        createdAt: now,
        updatedAt: now,
      };

      const defaultLayers = createDefaultAtlasLayers(projectId, mapId);
      for (const l of defaultLayers) {
        await codexDB.saveAtlasLayer(l);
      }
      await codexDB.saveAtlasMap(newMap);

      setMaps((prev) => [...prev, newMap]);
      setAllLayers((prev) => [...prev, ...defaultLayers]);
      setActiveMapId(newMap.id);
      setSelection(null);
      setHistory({ past: [], future: [] });
      onAtlasDataChanged?.();
      showToast(`Mapa "${newMap.name}" criado.`);
      return;
    }

    const target = mapModalState.map;
    if (!target) return;

    let nextAssetId = target.assetId;
    let nextW = target.imageWidth;
    let nextH = target.imageHeight;
    let nextMime = target.imageMimeType;
    let nextFile = target.imageFileName;

    if (data.newImage) {
      if (target.assetId) {
        await codexDB.deleteAtlasAsset(target.assetId);
      }
      nextAssetId = `aasset_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      await codexDB.saveAtlasAsset({
        id: nextAssetId,
        projectId,
        mapId: target.id,
        blob: data.newImage.blob,
        mimeType: data.newImage.mimeType,
        width: data.newImage.width,
        height: data.newImage.height,
        sizeBytes: data.newImage.sizeBytes,
        fileName: data.newImage.fileName,
        updatedAt: now,
      });
      nextW = data.newImage.width;
      nextH = data.newImage.height;
      nextMime = data.newImage.mimeType;
      nextFile = data.newImage.fileName;
    }

    const updatedMap: AtlasMap = {
      ...target,
      name: mapModalState.mode === 'replace-image' ? target.name : data.name,
      description: mapModalState.mode === 'replace-image' ? target.description : data.description,
      type: mapModalState.mode === 'replace-image' ? target.type : data.type,
      parentMapId: mapModalState.mode === 'replace-image' ? target.parentMapId : data.parentMapId,
      assetId: nextAssetId,
      imageWidth: nextW,
      imageHeight: nextH,
      imageMimeType: nextMime,
      imageFileName: nextFile,
      updatedAt: now,
    };

    await codexDB.saveAtlasMap(updatedMap);
    setMaps((prev) => prev.map((m) => (m.id === updatedMap.id ? updatedMap : m)));
    onAtlasDataChanged?.();
    showToast(
      mapModalState.mode === 'replace-image'
        ? 'Imagem de referência substituída preservando seus vetores.'
        : 'Dados do mapa atualizados.'
    );
  };

  const handleDuplicateMap = async (mapId: string) => {
    if (readOnly) return;
    const duplicated = await codexDB.duplicateAtlasMap(mapId);
    await loadProjectAtlas();
    setActiveMapId(duplicated.id);
    setSelection(null);
    onAtlasDataChanged?.();
    showToast(`Mapa duplicado como "${duplicated.name}".`);
  };

  const handleDeleteMap = async (mapId: string) => {
    if (readOnly) return;
    await codexDB.deleteAtlasMap(mapId);
    await loadProjectAtlas();
    setSelection(null);
    onAtlasDataChanged?.();
    showToast('Mapa excluído.', 'warn');
  };

  const handleUpdateViewSettings = async (patch: Partial<AtlasMap['viewSettings']>) => {
    if (!activeMap) return;
    const updated: AtlasMap = {
      ...activeMap,
      viewSettings: { ...activeMap.viewSettings, ...patch },
      updatedAt: new Date().toISOString(),
    };
    setMaps((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    if (!readOnly) {
      await codexDB.saveAtlasMap(updated);
    }
  };

  const handleAddCustomMarkerCategory = async (label: string, icon: string, color: string) => {
    if (readOnly || !activeMap) return;
    const customCat = {
      id: `mcat_${Date.now()}`,
      label,
      icon,
      color,
    };
    const updated: AtlasMap = {
      ...activeMap,
      customMarkerCategories: [...(activeMap.customMarkerCategories || []), customCat],
      updatedAt: new Date().toISOString(),
    };
    setMaps((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    await codexDB.saveAtlasMap(updated);

    if (selection?.kind === 'marker') {
      await handleUpdateMarker(selection.id, {
        category: customCat.id,
        icon: customCat.icon,
        color: customCat.color,
      });
    }
  };

  // Layer CRUD
  const handleCreateLayer = async (name: string, kind: AtlasLayerKind) => {
    if (readOnly || !activeMapId) return;
    pushUndoState();
    const maxOrder = activeLayers.reduce((m, l) => Math.max(m, l.order || 0), 0);
    const layer: AtlasLayer = {
      id: `alay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      mapId: activeMapId,
      name,
      kind,
      visible: true,
      opacity: 1,
      order: maxOrder + 1,
    };
    setAllLayers((prev) => [...prev, layer]);
    await codexDB.saveAtlasLayer(layer);
    onAtlasDataChanged?.();
  };

  const handleUpdateLayer = async (layerId: string, patch: Partial<AtlasLayer>) => {
    if (readOnly) {
      if (!('visible' in patch)) return;
      setAllLayers((prev) =>
        prev.map((l) => (l.id === layerId ? { ...l, visible: Boolean(patch.visible) } : l))
      );
      return;
    }
    const existing = allLayers.find((l) => l.id === layerId);
    if (!existing) return;
    const updated = { ...existing, ...patch };
    setAllLayers((prev) => prev.map((l) => (l.id === layerId ? updated : l)));
    await codexDB.saveAtlasLayer(updated);
  };

  const handleMoveLayer = async (layerId: string, direction: 'up' | 'down') => {
    if (readOnly) return;
    const idx = activeLayers.findIndex((l) => l.id === layerId);
    if (idx < 0) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= activeLayers.length) return;
    pushUndoState();

    const reordered = [...activeLayers];
    const [item] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, item);

    const updated = reordered.map((l, i) => ({ ...l, order: i + 1 }));
    setAllLayers((prev) => [
      ...prev.filter((l) => l.mapId !== activeMapId),
      ...updated,
    ]);
    for (const l of updated) await codexDB.saveAtlasLayer(l);
  };

  const handleDeleteLayer = async (layerId: string) => {
    if (readOnly || activeLayers.length <= 1) return;
    pushUndoState();

    const regToDel = activeRegions.filter((r) => r.layerId === layerId);
    const pathToDel = activePaths.filter((p) => p.layerId === layerId);
    const mrkToDel = activeMarkers.filter((m) => m.layerId === layerId);

    setAllLayers((prev) => prev.filter((l) => l.id !== layerId));
    setAllRegions((prev) => prev.filter((r) => r.layerId !== layerId));
    setAllPaths((prev) => prev.filter((p) => p.layerId !== layerId));
    setAllMarkers((prev) => prev.filter((m) => m.layerId !== layerId));
    setSelection(null);

    for (const r of regToDel) await codexDB.deleteAtlasRegion(r.id);
    for (const p of pathToDel) await codexDB.deleteAtlasPath(p.id);
    for (const m of mrkToDel) await codexDB.deleteAtlasMarker(m.id);
    await codexDB.deleteAtlasLayer(layerId);
    onAtlasDataChanged?.();
  };

  // Draw Region / Path / Split / Merge / Marker Actions
  const handleCreateRegionFromDraw = async (points: AtlasPoint[]) => {
    if (readOnly || !activeMapId || points.length < 3) return;
    pushUndoState();
    const layerId = await resolveTargetLayerId('regioes');
    const color = ATLAS_COLOR_SWATCHES[activeRegions.length % ATLAS_COLOR_SWATCHES.length];
    const now = new Date().toISOString();
    const region: AtlasRegion = {
      id: `areg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      mapId: activeMapId,
      layerId,
      name: `Região ${activeRegions.length + 1}`,
      description: '',
      points,
      fillColor: color,
      fillOpacity: 0.3,
      strokeColor: color,
      strokeWidth: 2,
      strokeStyle: 'solid',
      visible: true,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    setAllRegions((prev) => [...prev, region]);
    await codexDB.saveAtlasRegion(region);
    setSelection({ kind: 'region', id: region.id });
    setInspectorOpen(true);
    setToolMode('select');
    onAtlasDataChanged?.();
  };

  const handleCreatePathFromDraw = async (points: AtlasPoint[]) => {
    if (readOnly || !activeMapId || points.length < 2) return;
    pushUndoState();
    const layerId = await resolveTargetLayerId('rotas');
    const now = new Date().toISOString();
    const pathItem: AtlasVectorPath = {
      id: `apath_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      mapId: activeMapId,
      layerId,
      name: `Traçado ${activePaths.length + 1}`,
      description: '',
      points,
      closed: false,
      strokeColor: '#f59e0b',
      strokeWidth: 3,
      strokeOpacity: 0.9,
      strokeStyle: 'solid',
      visible: true,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    setAllPaths((prev) => [...prev, pathItem]);
    await codexDB.saveAtlasPath(pathItem);
    setSelection({ kind: 'path', id: pathItem.id });
    setInspectorOpen(true);
    setToolMode('select');
    onAtlasDataChanged?.();
  };

  const handleSplitRegionWithLine = async (regionId: string, cutLine: AtlasPoint[]) => {
    if (readOnly) return;
    const target = activeRegions.find((r) => r.id === regionId);
    if (!target) return;
    const pieces = splitPolygonByPolyline(target.points, cutLine);
    if (!pieces || pieces.length < 2) {
      showToast(
        'A linha de corte precisa atravessar completamente a região selecionada (entrada e saída na borda).',
        'warn'
      );
      return;
    }

    pushUndoState();
    const now = new Date().toISOString();
    const created: AtlasRegion[] = pieces.map((pts, idx) => ({
      ...target,
      id:
        idx === 0
          ? target.id
          : `areg_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      name: idx === 0 ? target.name : `${target.name} (Parte ${idx + 1})`,
      points: pts,
      holes: undefined,
      // Keep Codex link only on primary piece to avoid unintentional duplicate attribution
      entityId: idx === 0 ? target.entityId : undefined,
      fillColor:
        idx === 0
          ? target.fillColor
          : ATLAS_COLOR_SWATCHES[(activeRegions.length + idx) % ATLAS_COLOR_SWATCHES.length],
      updatedAt: now,
      createdAt: idx === 0 ? target.createdAt : now,
    }));

    setAllRegions((prev) => [
      ...prev.filter((r) => r.id !== target.id),
      ...created,
    ]);
    for (const r of created) await codexDB.saveAtlasRegion(r);
    setSelection({ kind: 'region', id: created[0].id });
    setToolMode('select');
    onAtlasDataChanged?.();
    showToast(`Região dividida em ${created.length} áreas.`);
  };

  const handleMergeSelectedRegions = async (regionIds: string[]) => {
    if (readOnly) return;
    const selectedRegs = activeRegions.filter((r) => regionIds.includes(r.id));
    if (selectedRegs.length < 2) return;

    const mergedPoints = mergePolygons(selectedRegs.map((r) => r.points));
    if (!mergedPoints || polygonArea(mergedPoints) <= 1e-6) {
      showToast('Não foi possível unir os polígonos selecionados.', 'warn');
      return;
    }

    pushUndoState();
    const primary = selectedRegs[0];
    const now = new Date().toISOString();
    const merged: AtlasRegion = {
      ...primary,
      points: mergedPoints,
      holes: undefined,
      updatedAt: now,
    };

    const removeSet = new Set(selectedRegs.slice(1).map((r) => r.id));
    setAllRegions((prev) =>
      prev.filter((r) => !removeSet.has(r.id)).map((r) => (r.id === primary.id ? merged : r))
    );
    await codexDB.saveAtlasRegion(merged);
    for (const delId of removeSet) {
      await codexDB.deleteAtlasRegion(delId);
    }
    setSelection({ kind: 'region', id: merged.id });
    onAtlasDataChanged?.();
    showToast(`${selectedRegs.length} regiões unificadas em "${merged.name}".`);
  };

  const handlePlaceMarker = async (pt: AtlasPoint) => {
    if (readOnly || !activeMapId) return;
    pushUndoState();
    const layerId = await resolveTargetLayerId('marcadores');
    const defCat = BUILTIN_MARKER_CATEGORIES[0];
    const now = new Date().toISOString();
    const marker: AtlasMarker = {
      id: `amrk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      mapId: activeMapId,
      layerId,
      name: `Marco ${activeMarkers.length + 1}`,
      description: '',
      x: pt.x,
      y: pt.y,
      category: defCat.id,
      icon: defCat.defaultIcon,
      color: defCat.defaultColor,
      size: 'md',
      visible: true,
      createdAt: now,
      updatedAt: now,
    };
    setAllMarkers((prev) => [...prev, marker]);
    await codexDB.saveAtlasMarker(marker);
    setSelection({ kind: 'marker', id: marker.id });
    setInspectorOpen(true);
    setToolMode('select');
    onAtlasDataChanged?.();
  };

  const dragUndoCapturedRef = useRef(false);

  const handleMoveMarker = async (markerId: string, pt: AtlasPoint, commitUndo: boolean) => {
    if (readOnly) return;
    if (!dragUndoCapturedRef.current) {
      pushUndoState();
      dragUndoCapturedRef.current = true;
    }
    const existing = allMarkers.find((m) => m.id === markerId);
    if (!existing) return;
    const updated: AtlasMarker = {
      ...existing,
      x: pt.x,
      y: pt.y,
      updatedAt: new Date().toISOString(),
    };
    setAllMarkers((prev) => prev.map((m) => (m.id === markerId ? updated : m)));
    if (commitUndo) {
      dragUndoCapturedRef.current = false;
      await codexDB.saveAtlasMarker(updated);
    }
  };

  const handleUpdateRegionPoints = async (
    regionId: string,
    points: AtlasPoint[],
    commitUndo: boolean
  ) => {
    if (readOnly) return;
    if (!dragUndoCapturedRef.current) {
      pushUndoState();
      dragUndoCapturedRef.current = true;
    }
    const existing = allRegions.find((r) => r.id === regionId);
    if (!existing) return;
    const updated: AtlasRegion = {
      ...existing,
      points,
      updatedAt: new Date().toISOString(),
    };
    setAllRegions((prev) => prev.map((r) => (r.id === regionId ? updated : r)));
    if (commitUndo) {
      dragUndoCapturedRef.current = false;
      await codexDB.saveAtlasRegion(updated);
    }
  };

  const handleUpdatePathPoints = async (
    pathId: string,
    points: AtlasPoint[],
    commitUndo: boolean
  ) => {
    if (readOnly) return;
    if (!dragUndoCapturedRef.current) {
      pushUndoState();
      dragUndoCapturedRef.current = true;
    }
    const existing = allPaths.find((p) => p.id === pathId);
    if (!existing) return;
    const updated: AtlasVectorPath = {
      ...existing,
      points,
      updatedAt: new Date().toISOString(),
    };
    setAllPaths((prev) => prev.map((p) => (p.id === pathId ? updated : p)));
    if (commitUndo) {
      dragUndoCapturedRef.current = false;
      await codexDB.saveAtlasPath(updated);
    }
  };

  const handleUpdateRegion = async (regionId: string, patch: Partial<AtlasRegion>) => {
    if (readOnly) return;
    const existing = allRegions.find((r) => r.id === regionId);
    if (!existing) return;
    const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    setAllRegions((prev) => prev.map((r) => (r.id === regionId ? updated : r)));
    await codexDB.saveAtlasRegion(updated);
    if ('entityId' in patch || 'name' in patch) onAtlasDataChanged?.();
  };

  const handleSimplifyRegion = async (regionId: string) => {
    if (readOnly) return;
    const existing = allRegions.find((r) => r.id === regionId);
    if (!existing || existing.points.length <= 4) return;
    pushUndoState();
    const simplified = simplifyDouglasPeucker(existing.points, 0.0045, true);
    if (simplified.length >= 3) {
      await handleUpdateRegion(regionId, { points: simplified });
      showToast(`Vértices reduzidos de ${existing.points.length} para ${simplified.length}.`);
    }
  };

  const handleDeleteRegion = async (regionId: string) => {
    if (readOnly) return;
    pushUndoState();
    setAllRegions((prev) => prev.filter((r) => r.id !== regionId));
    if (selection?.kind === 'region' && selection.id === regionId) setSelection(null);
    await codexDB.deleteAtlasRegion(regionId);
    onAtlasDataChanged?.();
  };

  const handleUpdatePath = async (pathId: string, patch: Partial<AtlasVectorPath>) => {
    if (readOnly) return;
    const existing = allPaths.find((p) => p.id === pathId);
    if (!existing) return;
    const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    setAllPaths((prev) => prev.map((p) => (p.id === pathId ? updated : p)));
    await codexDB.saveAtlasPath(updated);
    if ('entityId' in patch || 'name' in patch) onAtlasDataChanged?.();
  };

  const handleConvertPathToRegion = async (pathId: string) => {
    if (readOnly) return;
    const pItem = allPaths.find((p) => p.id === pathId);
    if (!pItem || pItem.points.length < 3) return;
    pushUndoState();
    const layerId = await resolveTargetLayerId('regioes');
    const now = new Date().toISOString();
    const reg: AtlasRegion = {
      id: `areg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      mapId: pItem.mapId,
      layerId,
      name: pItem.name,
      description: pItem.description,
      points: pItem.points,
      fillColor: pItem.strokeColor,
      fillOpacity: 0.28,
      strokeColor: pItem.strokeColor,
      strokeWidth: pItem.strokeWidth,
      strokeStyle: pItem.strokeStyle,
      visible: true,
      entityId: pItem.entityId,
      source: pItem.source,
      createdAt: now,
      updatedAt: now,
    };
    setAllPaths((prev) => prev.filter((x) => x.id !== pathId));
    setAllRegions((prev) => [...prev, reg]);
    await codexDB.deleteAtlasPath(pathId);
    await codexDB.saveAtlasRegion(reg);
    setSelection({ kind: 'region', id: reg.id });
    onAtlasDataChanged?.();
    showToast(`Traçado "${reg.name}" convertido em região interativa.`);
  };

  const handleDeletePath = async (pathId: string) => {
    if (readOnly) return;
    pushUndoState();
    setAllPaths((prev) => prev.filter((p) => p.id !== pathId));
    if (selection?.kind === 'path' && selection.id === pathId) setSelection(null);
    await codexDB.deleteAtlasPath(pathId);
    onAtlasDataChanged?.();
  };

  const handleUpdateMarker = async (markerId: string, patch: Partial<AtlasMarker>) => {
    if (readOnly) return;
    const existing = allMarkers.find((m) => m.id === markerId);
    if (!existing) return;
    const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    setAllMarkers((prev) => prev.map((m) => (m.id === markerId ? updated : m)));
    await codexDB.saveAtlasMarker(updated);
    if ('entityId' in patch || 'name' in patch) onAtlasDataChanged?.();
  };

  const handleDeleteMarker = async (markerId: string) => {
    if (readOnly) return;
    pushUndoState();
    setAllMarkers((prev) => prev.filter((m) => m.id !== markerId));
    if (selection?.kind === 'marker' && selection.id === markerId) setSelection(null);
    await codexDB.deleteAtlasMarker(markerId);
    onAtlasDataChanged?.();
  };

  // Vectorize Commit
  const handleVectorizeCommit = async (payload: {
    targetLayerId: string | '__new_layer__';
    newLayerName?: string;
    regions: AtlasVectorizeCandidateRegion[];
    paths: AtlasVectorizeCandidatePath[];
  }) => {
    if (readOnly || !activeMapId) return;
    pushUndoState();
    const now = new Date().toISOString();

    let resolvedLayerId = payload.targetLayerId;
    if (resolvedLayerId === '__new_layer__') {
      const maxOrder = activeLayers.reduce((m, l) => Math.max(m, l.order || 0), 0);
      const newLayer: AtlasLayer = {
        id: `alay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        projectId,
        mapId: activeMapId,
        name: payload.newLayerName || 'Vetores Extraídos',
        kind: 'regioes',
        visible: true,
        opacity: 1,
        order: maxOrder + 1,
      };
      await codexDB.saveAtlasLayer(newLayer);
      setAllLayers((prev) => [...prev, newLayer]);
      resolvedLayerId = newLayer.id;
    }

    const newRegions: AtlasRegion[] = payload.regions.map((cand, idx) => ({
      id: `areg_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
      projectId,
      mapId: activeMapId,
      layerId: resolvedLayerId,
      name: cand.suggestedName,
      description: '',
      points: cand.points,
      fillColor: cand.suggestedColor,
      fillOpacity: 0.28,
      strokeColor: cand.suggestedColor,
      strokeWidth: 2,
      strokeStyle: 'solid',
      visible: true,
      source: 'vectorized',
      confidence: cand.confidence,
      createdAt: now,
      updatedAt: now,
    }));

    const newPaths: AtlasVectorPath[] = payload.paths.map((cand, idx) => ({
      id: `apath_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 5)}`,
      projectId,
      mapId: activeMapId,
      layerId: resolvedLayerId,
      name: cand.suggestedName,
      description: '',
      points: cand.points,
      closed: cand.closed,
      strokeColor: '#38bdf8',
      strokeWidth: 2,
      strokeOpacity: 0.85,
      strokeStyle: 'solid',
      visible: true,
      source: 'vectorized',
      confidence: cand.confidence,
      createdAt: now,
      updatedAt: now,
    }));

    setAllRegions((prev) => [...prev, ...newRegions]);
    setAllPaths((prev) => [...prev, ...newPaths]);

    for (const r of newRegions) await codexDB.saveAtlasRegion(r);
    for (const p of newPaths) await codexDB.saveAtlasPath(p);

    if (newRegions[0]) {
      setSelection({ kind: 'region', id: newRegions[0].id });
      setInspectorOpen(true);
    }
    onAtlasDataChanged?.();
    showToast(
      `Vetorização aplicada: ${newRegions.length} regiões e ${newPaths.length} traçados salvos.`
    );
  };

  // Map-to-Map Relationships
  const handleAddMapRelation = async (
    targetMapId: string,
    relationType: AtlasMapRelationType,
    description?: string
  ) => {
    if (readOnly || !activeMapId || targetMapId === activeMapId) return;
    const rel: AtlasMapRelation = {
      id: `amrel_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      projectId,
      sourceMapId: activeMapId,
      targetMapId,
      relationType,
      description,
      createdAt: new Date().toISOString(),
    };
    setMapRelations((prev) => [...prev, rel]);
    await codexDB.saveAtlasMapRelation(rel);
  };

  const handleDeleteMapRelation = async (relationId: string) => {
    if (readOnly) return;
    setMapRelations((prev) => prev.filter((r) => r.id !== relationId));
    await codexDB.deleteAtlasMapRelation(relationId);
  };

  const handleQuickEntityCreate = async (entity: Entity) => {
    if (readOnly) return;
    await onCreateEntityInCodex(entity);
    if (!quickEntityRequest) return;
    if (quickEntityRequest.kind === 'region') {
      await handleUpdateRegion(quickEntityRequest.id, { entityId: entity.id });
    } else if (quickEntityRequest.kind === 'marker') {
      await handleUpdateMarker(quickEntityRequest.id, { entityId: entity.id });
    } else if (quickEntityRequest.kind === 'path') {
      await handleUpdatePath(quickEntityRequest.id, { entityId: entity.id });
    }
    showToast(`Ficha "${entity.name}" criada no Codex e vinculada.`);
  };

  return (
    <div className="w-full h-full min-h-0 flex relative overflow-hidden bg-transparent">
      {(navOpen || inspectorOpen) && (
        <div
          data-atlas-overlay="true"
          onClick={() => {
            setNavOpen(false);
            setInspectorOpen(false);
          }}
          className="lg:hidden absolute inset-0 z-20 bg-black/45 backdrop-blur-xs"
          aria-hidden="true"
        />
      )}

      {navOpen && (
        <AtlasNavPanel
          maps={maps}
          activeMapId={activeMapId}
          mapRelations={mapRelations}
          onSelectMap={(id) => {
            setActiveMapId(id);
            setSelection(null);
            setHistory({ past: [], future: [] });
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              setNavOpen(false);
            }
          }}
          onCreateMap={(parentMapId) => {
            if (!readOnly) setMapModalState({ mode: 'create', defaultParentMapId: parentMapId });
          }}
          onEditMap={(m) => {
            if (!readOnly) setMapModalState({ mode: 'edit', map: m });
          }}
          onDuplicateMap={handleDuplicateMap}
          onDeleteMap={handleDeleteMap}
          onCollapsePanel={() => setNavOpen(false)}
          readOnly={readOnly}
        />
      )}

      <AtlasViewport
        map={activeMap}
        imageUrl={imageUrl}
        imageLoading={imageLoading}
        imageError={imageError}
        theme={theme}
        layers={activeLayers}
        regions={activeRegions}
        paths={activePaths}
        markers={activeMarkers}
        entities={entities}
        hiddenMarkerCategories={hiddenMarkerCategories}
        toolMode={toolMode}
        selection={selection}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        navOpen={navOpen}
        inspectorOpen={inspectorOpen}
        focusTrigger={focusTrigger}
        readOnly={readOnly}
        onToggleNav={() => {
          const next = !navOpen;
          setNavOpen(next);
          if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
            setInspectorOpen(false);
          }
        }}
        onToggleInspector={() => {
          const next = !inspectorOpen;
          setInspectorOpen(next);
          if (next && typeof window !== 'undefined' && window.innerWidth < 1024) {
            setNavOpen(false);
          }
        }}
        onChangeToolMode={(mode) => {
          if (readOnly && mode !== 'select' && mode !== 'navigate') return;
          setToolMode(mode);
        }}
        onSelect={(sel) => {
          setSelection(sel);
          if (sel && (typeof window === 'undefined' || window.innerWidth >= 1024)) {
            setInspectorOpen(true);
          }
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenVectorize={() => {
          if (!readOnly) setVectorizeOpen(true);
        }}
        onOpenMapCreate={() => {
          if (!readOnly) setMapModalState({ mode: 'create' });
        }}
        onOpenReplaceImage={() => {
          if (!readOnly && activeMap) setMapModalState({ mode: 'replace-image', map: activeMap });
        }}
        onUpdateViewSettings={handleUpdateViewSettings}
        onCreateRegionFromDraw={handleCreateRegionFromDraw}
        onCreatePathFromDraw={handleCreatePathFromDraw}
        onSplitRegionWithLine={handleSplitRegionWithLine}
        onPlaceMarker={handlePlaceMarker}
        onMoveMarker={handleMoveMarker}
        onUpdateRegionPoints={handleUpdateRegionPoints}
        onUpdatePathPoints={handleUpdatePathPoints}
      />

      {inspectorOpen && (
        <AtlasInspectorPanel
          map={activeMap}
          allMaps={maps}
          layers={activeLayers}
          regions={activeRegions}
          paths={activePaths}
          markers={activeMarkers}
          mapRelations={mapRelations}
          entities={entities}
          categories={categories}
          selection={selection}
          hiddenMarkerCategories={hiddenMarkerCategories}
          readOnly={readOnly}
          onSelect={setSelection}
          onSelectMap={(id) => {
            setActiveMapId(id);
            setSelection(null);
            setHistory({ past: [], future: [] });
          }}
          onEditMapMetadata={(m) => {
            if (!readOnly) setMapModalState({ mode: 'edit', map: m });
          }}
          onReplaceMapImage={() => {
            if (!readOnly && activeMap) setMapModalState({ mode: 'replace-image', map: activeMap });
          }}
          onUpdateViewSettings={handleUpdateViewSettings}
          onAddCustomMarkerCategory={handleAddCustomMarkerCategory}
          onToggleMarkerCategoryFilter={(catId) =>
            setHiddenMarkerCategories((prev) => {
              const next = new Set(prev);
              if (next.has(catId)) next.delete(catId);
              else next.add(catId);
              return next;
            })
          }
          onAddMapRelation={handleAddMapRelation}
          onDeleteMapRelation={handleDeleteMapRelation}
          onCreateLayer={handleCreateLayer}
          onUpdateLayer={handleUpdateLayer}
          onMoveLayer={handleMoveLayer}
          onDeleteLayer={handleDeleteLayer}
          onUpdateRegion={handleUpdateRegion}
          onSimplifyRegion={handleSimplifyRegion}
          onDeleteRegion={handleDeleteRegion}
          onMergeSelectedRegions={handleMergeSelectedRegions}
          onEnterSplitMode={() => {
            if (!readOnly) setToolMode('split-region');
          }}
          onUpdatePath={handleUpdatePath}
          onConvertPathToRegion={handleConvertPathToRegion}
          onDeletePath={handleDeletePath}
          onUpdateMarker={handleUpdateMarker}
          onDeleteMarker={handleDeleteMarker}
          onOpenEntityInCodex={onOpenEntityInCodex}
          onRequestCreateEntity={(req) => {
            if (!readOnly) setQuickEntityRequest(req);
          }}
          onCollapsePanel={() => setInspectorOpen(false)}
        />
      )}

      {/* Map Create / Edit / Replace Image Modal */}
      {!readOnly && mapModalState && (
        <AtlasMapModal
          mode={mapModalState.mode}
          initialMap={mapModalState.map}
          allMaps={maps}
          defaultParentMapId={mapModalState.defaultParentMapId}
          onClose={() => setMapModalState(null)}
          onConfirm={handleMapModalConfirm}
        />
      )}

      {/* On-Demand Image Vectorization Modal */}
      {!readOnly && vectorizeOpen && activeMap && imageUrl && (
        <AtlasVectorizeModal
          imageUrl={imageUrl}
          imageWidth={activeMap.imageWidth || 1600}
          imageHeight={activeMap.imageHeight || 1000}
          layers={activeLayers}
          activeLayerId={
            activeLayers.find((l) => l.kind === 'regioes')?.id || activeLayers[0]?.id || '__new_layer__'
          }
          onClose={() => setVectorizeOpen(false)}
          onCommit={handleVectorizeCommit}
        />
      )}

      {/* Quick Create Codex Entity Modal */}
      {!readOnly && quickEntityRequest && (
        <AtlasEntityQuickModal
          projectId={projectId}
          initialName={quickEntityRequest.name}
          initialDescription={quickEntityRequest.description}
          categories={categories}
          defaultCategory={quickEntityRequest.defaultCategory}
          onClose={() => setQuickEntityRequest(null)}
          onCreate={handleQuickEntityCreate}
        />
      )}

      {/* Transient Feedback Toast */}
      {toastMsg && (
        <div
          data-atlas-overlay="true"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 codex-panel px-4 py-2 rounded-lg border shadow-xl text-xs font-medium"
          style={
            toastMsg.tone === 'warn'
              ? {
                  backgroundColor: 'var(--semantic-warn-bg)',
                  borderColor: 'var(--semantic-warn-border)',
                  color: 'var(--semantic-warn-fg)',
                }
              : undefined
          }
        >
          {toastMsg.text}
        </div>
      )}
    </div>
  );
};

export default AtlasWorkspace;
