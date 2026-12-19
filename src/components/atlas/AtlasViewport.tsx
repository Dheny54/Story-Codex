import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crosshair,
  Eye,
  EyeOff,
  Grid,
  Hand,
  Image as ImageIcon,
  Layers,
  MapPin,
  Maximize,
  Minus,
  MousePointer,
  PanelLeft,
  PanelRight,
  PenTool,
  Plus,
  Redo2,
  RotateCcw,
  Scissors,
  Spline,
  Tag,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  AtlasLayer,
  AtlasMap,
  AtlasMarker,
  AtlasPoint,
  AtlasRegion,
  AtlasSelection,
  AtlasToolMode,
  AtlasVectorPath,
} from '../../types/atlas';
import { Entity } from '../../types/codex';
import {
  clampPoint01,
  pointsToSvgPath,
  polygonCentroid,
} from '../../utils/atlasGeometry';
import {
  ATLAS_MAX_ZOOM,
  ATLAS_MIN_ZOOM,
  AtlasPan,
  computeFitView,
  computePanToCenterNorm,
  computeZoomAtPointer,
} from '../../utils/atlasViewportMath';
import { GraphThemeBackdrop } from '../GraphThemeBackdrop';
import { renderAtlasMarkerIcon } from './atlasConstants';

interface AtlasViewportProps {
  map: AtlasMap | null;
  imageUrl: string | null;
  imageLoading: boolean;
  imageError: string | null;
  theme: string;
  layers: AtlasLayer[];
  regions: AtlasRegion[];
  paths: AtlasVectorPath[];
  markers: AtlasMarker[];
  entities: Entity[];
  hiddenMarkerCategories: Set<string>;
  toolMode: AtlasToolMode;
  selection: AtlasSelection;
  canUndo: boolean;
  canRedo: boolean;
  navOpen: boolean;
  inspectorOpen: boolean;
  focusTrigger?: number;
  onToggleNav: () => void;
  onToggleInspector: () => void;
  onChangeToolMode: (mode: AtlasToolMode) => void;
  onSelect: (selection: AtlasSelection) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenVectorize: () => void;
  onOpenMapCreate: () => void;
  onOpenReplaceImage: () => void;
  onUpdateViewSettings: (patch: Partial<AtlasMap['viewSettings']>) => void;
  onCreateRegionFromDraw: (points: AtlasPoint[]) => void;
  onCreatePathFromDraw: (points: AtlasPoint[]) => void;
  onSplitRegionWithLine: (regionId: string, cutLine: AtlasPoint[]) => void;
  onPlaceMarker: (pt: AtlasPoint) => void;
  onMoveMarker: (markerId: string, pt: AtlasPoint, commitUndo: boolean) => void;
  onUpdateRegionPoints: (regionId: string, points: AtlasPoint[], commitUndo: boolean) => void;
  onUpdatePathPoints: (pathId: string, points: AtlasPoint[], commitUndo: boolean) => void;
  readOnly?: boolean;
}

const MIN_ZOOM = ATLAS_MIN_ZOOM;
const MAX_ZOOM = ATLAS_MAX_ZOOM;

function getStrokeDasharray(style: 'solid' | 'dashed' | 'dotted', width: number): string | undefined {
  if (style === 'dashed') return `${Math.max(6, width * 3)} ${Math.max(4, width * 2)}`;
  if (style === 'dotted') return `${Math.max(1.5, width)} ${Math.max(3, width * 2.2)}`;
  return undefined;
}

export const AtlasViewport: React.FC<AtlasViewportProps> = ({
  map,
  imageUrl,
  imageLoading,
  imageError,
  theme,
  layers,
  regions,
  paths,
  markers,
  entities,
  hiddenMarkerCategories,
  toolMode,
  selection,
  canUndo,
  canRedo,
  navOpen,
  inspectorOpen,
  focusTrigger,
  onToggleNav,
  onToggleInspector,
  onChangeToolMode,
  onSelect,
  onUndo,
  onRedo,
  onOpenVectorize,
  onOpenMapCreate,
  onOpenReplaceImage,
  onUpdateViewSettings,
  onCreateRegionFromDraw,
  onCreatePathFromDraw,
  onSplitRegionWithLine,
  onPlaceMarker,
  onMoveMarker,
  onUpdateRegionPoints,
  onUpdatePathPoints,
  readOnly = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const stageW = map?.imageWidth && map.imageWidth > 0 ? map.imageWidth : 1600;
  const stageH = map?.imageHeight && map.imageHeight > 0 ? map.imageHeight : 1000;

  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  const [pan, setPan] = useState<AtlasPan>({ x: 0, y: 0 });
  const panRef = useRef<AtlasPan>({ x: 0, y: 0 });
  panRef.current = pan;

  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [cursorNorm, setCursorNorm] = useState<AtlasPoint | null>(null);

  // Active drawing draft points (for draw-region, draw-path, split-region)
  const [draftPoints, setDraftPoints] = useState<AtlasPoint[]>([]);

  // Transform-based panning state
  const panDragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startClientX: 0, startClientY: 0, origPanX: 0, origPanY: 0 });

  // Vertex or marker dragging state
  const itemDragRef = useRef<{
    kind: 'region-vertex' | 'path-vertex' | 'marker' | null;
    id: string;
    vertexIdx?: number;
    origPoints?: AtlasPoint[];
    moved: boolean;
  }>({ kind: null, id: '', moved: false });

  // Multi-touch pointer tracking for pinch-zoom & touch pan
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);

  const layerMap = useMemo(() => new Map(layers.map((l) => [l.id, l])), [layers]);
  const entityMap = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);

  const orderedLayers = useMemo(
    () => [...layers].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [layers]
  );

  // Fit map cleanly inside container and center
  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const fitted = computeFitView(stageW, stageH, rect.width, rect.height);
    zoomRef.current = fitted.zoom;
    panRef.current = fitted.pan;
    setZoom(fitted.zoom);
    setPan(fitted.pan);
  }, [stageW, stageH]);

  // Refit when active map changes
  useEffect(() => {
    if (!map) return;
    setDraftPoints([]);
    const timer = setTimeout(() => {
      fitToScreen();
    }, 30);
    return () => clearTimeout(timer);
  }, [map?.id, stageW, stageH, fitToScreen]);

  // Keep map centered smoothly if viewport container resizes significantly and zoom wasn't zoomed-in manually? No—keep user pan untouched, only auto-fit on initial mount/map switch.

  // Center & focus on selected element when requested externally (e.g. jump from Codex)
  useEffect(() => {
    if (!focusTrigger || !selection || !containerRef.current) return;
    let targetNorm: AtlasPoint | null = null;
    if (selection.kind === 'marker') {
      const m = markers.find((x) => x.id === selection.id);
      if (m) targetNorm = { x: m.x, y: m.y };
    } else if (selection.kind === 'region') {
      const r = regions.find((x) => x.id === selection.id);
      if (r && r.points.length > 0) targetNorm = polygonCentroid(r.points);
    } else if (selection.kind === 'path') {
      const p = paths.find((x) => x.id === selection.id);
      if (p && p.points.length > 0) targetNorm = p.points[Math.floor(p.points.length / 2)];
    }
    if (!targetNorm) return;

    const el = containerRef.current;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const targetZoom = Math.max(
      zoomRef.current,
      Math.min(2.2, Math.max(rect.width / stageW, rect.height / stageH) * 1.35)
    );
    const nextPan = computePanToCenterNorm(
      targetZoom,
      targetNorm.x,
      targetNorm.y,
      stageW,
      stageH,
      rect.width,
      rect.height
    );
    zoomRef.current = targetZoom;
    panRef.current = nextPan;
    setZoom(targetZoom);
    setPan(nextPan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTrigger]);

  // Clear draft when changing tool
  useEffect(() => {
    setDraftPoints([]);
  }, [toolMode]);

  // Convert client pointer position to normalized [0..1] map coordinates
  const clientToNormalized = useCallback((clientX: number, clientY: number): AtlasPoint | null => {
    const boardEl = boardRef.current;
    if (!boardEl) return null;
    const rect = boardEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return clampPoint01({
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    });
  }, []);

  const zoomAtPoint = useCallback((factor: number, clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerX = clientX - rect.left;
    const pointerY = clientY - rect.top;
    const next = computeZoomAtPointer(zoomRef.current, panRef.current, factor, pointerX, pointerY);
    if (Math.abs(next.zoom - zoomRef.current) < 0.0001) return;
    zoomRef.current = next.zoom;
    panRef.current = next.pan;
    setZoom(next.zoom);
    setPan(next.pan);
  }, []);

  // Mouse-wheel zoom centered accurately at pointer position (no viewport scrollbars)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-atlas-overlay="true"]')) {
        return;
      }
      e.preventDefault();
      // Normalize trackpad vs discrete wheel steps smoothly
      const rawStep = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      const clampedStep = Math.max(-120, Math.min(120, rawStep));
      const factor = Math.exp(-clampedStep * 0.0014);
      zoomAtPoint(factor, e.clientX, e.clientY);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [zoomAtPoint, map?.id]);

  const zoomAtCenter = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAtPoint(factor, rect.left + rect.width * 0.5, rect.top + rect.height * 0.5);
  };

  const finalizeDraft = useCallback(
    (pointsToUse?: AtlasPoint[]) => {
      const pts = pointsToUse || draftPoints;
      if (toolMode === 'draw-region') {
        if (pts.length >= 3) {
          onCreateRegionFromDraw(pts);
        }
        setDraftPoints([]);
      } else if (toolMode === 'draw-path') {
        if (pts.length >= 2) {
          onCreatePathFromDraw(pts);
        }
        setDraftPoints([]);
      } else if (toolMode === 'split-region') {
        const targetId =
          selection?.kind === 'region'
            ? selection.id
            : selection?.kind === 'multi-region' && selection.ids.length === 1
            ? selection.ids[0]
            : null;
        if (targetId && pts.length >= 2) {
          onSplitRegionWithLine(targetId, pts);
        }
        setDraftPoints([]);
      }
    },
    [
      draftPoints,
      toolMode,
      selection,
      onCreateRegionFromDraw,
      onCreatePathFromDraw,
      onSplitRegionWithLine,
    ]
  );

  // Keyboard shortcuts (Escape cancels draw, Enter finalizes draw, Space enables temporary hand-pan)
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'Escape' && draftPoints.length > 0) {
        setDraftPoints([]);
      } else if (e.key === 'Enter' && draftPoints.length > 0) {
        e.preventDefault();
        finalizeDraft();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };
    const onBlur = () => setSpacePressed(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [draftPoints, finalizeDraft]);

  const endCanvasInteraction = useCallback(
    (clientX?: number, clientY?: number) => {
      if (panDragRef.current.active) {
        panDragRef.current.active = false;
        setIsPanning(false);
      }

      if (itemDragRef.current.kind) {
        const { kind, id, vertexIdx, origPoints, moved } = itemDragRef.current;
        itemDragRef.current = { kind: null, id: '', moved: false };
        if (moved && typeof clientX === 'number' && typeof clientY === 'number') {
          const pt = clientToNormalized(clientX, clientY);
          if (pt) {
            if (kind === 'marker') {
              onMoveMarker(id, pt, true);
            } else if (kind === 'region-vertex' && typeof vertexIdx === 'number' && origPoints) {
              const updated = origPoints.map((p, idx) => (idx === vertexIdx ? pt : p));
              onUpdateRegionPoints(id, updated, true);
            } else if (kind === 'path-vertex' && typeof vertexIdx === 'number' && origPoints) {
              const updated = origPoints.map((p, idx) => (idx === vertexIdx ? pt : p));
              onUpdatePathPoints(id, updated, true);
            }
          }
        }
      }
    },
    [clientToNormalized, onMoveMarker, onUpdatePathPoints, onUpdateRegionPoints]
  );

  // Global pointerup / pointercancel cleanup so drags or pinches never get stuck
  useEffect(() => {
    const handleWindowPointerEnd = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        endCanvasInteraction(e.clientX, e.clientY);
      }
    };
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
    };
  }, [endCanvasInteraction]);

  const handleCanvasPointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-atlas-overlay="true"]')) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      panDragRef.current.active = false;
      itemDragRef.current = { kind: null, id: '', moved: false };
      setIsPanning(false);
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchRef.current = {
        dist,
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
      };
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('[data-atlas-overlay="true"]')) return;
    if (activePointersRef.current.size >= 2) return;

    const isTouch = e.pointerType !== 'mouse';

    // Middle mouse, Space+drag, Alt+drag, Navigate mode, or touch drag on background => Pan stage freely
    if (
      e.button === 1 ||
      (e.button === 0 && (toolMode === 'navigate' || e.altKey || spacePressed)) ||
      (isTouch && toolMode === 'select' && !target?.closest('[data-atlas-item="true"]'))
    ) {
      if (!isTouch) e.preventDefault();
      panDragRef.current = {
        active: true,
        startClientX: e.clientX,
        startClientY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
      setIsPanning(true);
      if (!isTouch) return;
    }

    if (e.button !== 0 || !map) return;

    const pt = clientToNormalized(e.clientX, e.clientY);
    if (!pt) return;

    if (!readOnly && toolMode === 'place-marker') {
      onPlaceMarker(pt);
      return;
    }

    if (!readOnly && (toolMode === 'draw-region' || toolMode === 'draw-path' || toolMode === 'split-region')) {
      // If drawing region and user clicks near the first vertex with >=3 points, close polygon
      if (toolMode === 'draw-region' && draftPoints.length >= 3) {
        const first = draftPoints[0];
        const distPx = Math.hypot((pt.x - first.x) * stageW * zoom, (pt.y - first.y) * stageH * zoom);
        if (distPx <= (isTouch ? 20 : 12)) {
          finalizeDraft(draftPoints);
          return;
        }
      }
      setDraftPoints((prev) => [...prev, pt]);
      return;
    }

    // Select mode: click empty background deselects (unless holding Shift)
    if (toolMode === 'select' && target && !target.closest('[data-atlas-item="true"]')) {
      if (!e.shiftKey) {
        onSelect(null);
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch-zoom + midpoint pan
    if (pinchRef.current && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const newMidX = (pts[0].x + pts[1].x) * 0.5;
      const newMidY = (pts[0].y + pts[1].y) * 0.5;

      const dxMid = newMidX - pinchRef.current.midX;
      const dyMid = newMidY - pinchRef.current.midY;
      const movedPan = {
        x: panRef.current.x + dxMid,
        y: panRef.current.y + dyMid,
      };
      panRef.current = movedPan;
      setPan(movedPan);

      const factor = newDist / Math.max(1, pinchRef.current.dist);
      if (Math.abs(factor - 1) > 0.002) {
        zoomAtPoint(factor, newMidX, newMidY);
      }

      pinchRef.current = { dist: newDist, midX: newMidX, midY: newMidY };
      return;
    }

    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.startClientX;
      const dy = e.clientY - panDragRef.current.startClientY;
      const nextPan = {
        x: panDragRef.current.origPanX + dx,
        y: panDragRef.current.origPanY + dy,
      };
      panRef.current = nextPan;
      setPan(nextPan);
      return;
    }

    const pt = clientToNormalized(e.clientX, e.clientY);
    if (pt) setCursorNorm(pt);

    if (itemDragRef.current.kind && pt) {
      itemDragRef.current.moved = true;
      const { kind, id, vertexIdx, origPoints } = itemDragRef.current;
      if (kind === 'marker') {
        onMoveMarker(id, pt, false);
      } else if (kind === 'region-vertex' && typeof vertexIdx === 'number' && origPoints) {
        const updated = origPoints.map((p, idx) => (idx === vertexIdx ? pt : p));
        onUpdateRegionPoints(id, updated, false);
      } else if (kind === 'path-vertex' && typeof vertexIdx === 'number' && origPoints) {
        const updated = origPoints.map((p, idx) => (idx === vertexIdx ? pt : p));
        onUpdatePathPoints(id, updated, false);
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      endCanvasInteraction(e.clientX, e.clientY);
    }
  };

  const isRegionSelected = (id: string) =>
    (selection?.kind === 'region' && selection.id === id) ||
    (selection?.kind === 'multi-region' && selection.ids.includes(id));

  const selectedRegionForVertices = useMemo(() => {
    if (readOnly || toolMode !== 'edit-vertices' || !selection) return null;
    if (selection.kind === 'region') return regions.find((r) => r.id === selection.id) || null;
    if (selection.kind === 'multi-region' && selection.ids.length === 1) {
      return regions.find((r) => r.id === selection.ids[0]) || null;
    }
    return null;
  }, [readOnly, toolMode, selection, regions]);

  const selectedPathForVertices = useMemo(() => {
    if (readOnly || toolMode !== 'edit-vertices' || selection?.kind !== 'path') return null;
    return paths.find((p) => p.id === selection.id) || null;
  }, [readOnly, toolMode, selection, paths]);

  const handleRegionClick = (reg: AtlasRegion, e: React.MouseEvent) => {
    e.stopPropagation();
    if (toolMode === 'draw-region' || toolMode === 'draw-path' || toolMode === 'place-marker' || toolMode === 'split-region') {
      return;
    }

    if (e.shiftKey && toolMode === 'select') {
      if (!selection) {
        onSelect({ kind: 'region', id: reg.id });
      } else if (selection.kind === 'region') {
        if (selection.id === reg.id) onSelect(null);
        else onSelect({ kind: 'multi-region', ids: [selection.id, reg.id] });
      } else if (selection.kind === 'multi-region') {
        const exists = selection.ids.includes(reg.id);
        const nextIds = exists
          ? selection.ids.filter((x) => x !== reg.id)
          : [...selection.ids, reg.id];
        if (nextIds.length === 0) onSelect(null);
        else if (nextIds.length === 1) onSelect({ kind: 'region', id: nextIds[0] });
        else onSelect({ kind: 'multi-region', ids: nextIds });
      } else {
        onSelect({ kind: 'region', id: reg.id });
      }
      return;
    }

    onSelect({ kind: 'region', id: reg.id });
  };

  if (!map) {
    return (
      <div className="codex-graph-stage bg-[var(--graph-canvas-bg)] flex-1 min-w-0 h-full relative flex items-center justify-center p-6 overflow-hidden">
        <GraphThemeBackdrop />
        <div className="codex-panel relative z-10 max-w-md w-full p-6 rounded-2xl border border-[var(--border-color)] text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center">
            <ImageIcon size={24} />
          </div>
          <div className="space-y-1.5">
            <h3 className="codex-theme-heading text-lg font-bold text-[var(--text-primary)]">
              Atlas Cartográfico
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {readOnly
                ? 'Nenhum mapa foi publicado para este universo ainda.'
                : 'Importe o mapa do seu universo, vetorize seus contornos e fronteiras, crie camadas interativas e conecte cada região às fichas da enciclopédia.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!navOpen && (
              <button
                type="button"
                onClick={onToggleNav}
                className="px-3.5 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Abrir Painel de Mapas
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={onOpenMapCreate}
                className="codex-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} />
                <span>Criar Primeiro Mapa</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const bgStyle = map.viewSettings.backgroundStyle;
  const isThemeBackground = bgStyle === 'theme';

  const stageBgStyle =
    bgStyle === 'parchment'
      ? { backgroundColor: '#e6d8bc' }
      : bgStyle === 'dark'
      ? { backgroundColor: '#0b0e14' }
      : bgStyle === 'blueprint'
      ? { backgroundColor: '#0c2340' }
      : undefined;

  const hasVisibleImage = Boolean(imageUrl && map.viewSettings.showImage);

  const boardFrameStyle: React.CSSProperties =
    bgStyle === 'parchment'
      ? {
          backgroundColor: hasVisibleImage ? 'rgba(245, 235, 212, 0.45)' : '#f5ebd4',
          borderColor: '#9e825c',
          boxShadow: 'inset 0 0 28px rgba(84, 54, 24, 0.08), 0 18px 44px rgba(38, 23, 9, 0.28)',
        }
      : bgStyle === 'dark'
      ? {
          backgroundColor: hasVisibleImage ? 'rgba(19, 25, 36, 0.45)' : '#131924',
          borderColor: '#334155',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
        }
      : bgStyle === 'blueprint'
      ? {
          backgroundColor: hasVisibleImage ? 'rgba(17, 48, 87, 0.45)' : '#113057',
          borderColor: 'rgba(56, 189, 248, 0.45)',
          boxShadow: '0 20px 50px rgba(4, 15, 34, 0.55)',
        }
      : {
          backgroundColor: hasVisibleImage
            ? 'color-mix(in srgb, var(--graph-node-bg) 50%, transparent)'
            : 'var(--graph-node-bg)',
          backgroundImage: hasVisibleImage ? undefined : 'var(--theme-surface-sheen)',
          borderColor: 'var(--graph-node-border)',
          boxShadow: 'var(--graph-node-shadow), 0 20px 48px rgba(0, 0, 0, 0.32)',
        };

  const gridStrokeColor =
    bgStyle === 'parchment'
      ? '#694a2b'
      : bgStyle === 'dark'
      ? '#94a3b8'
      : bgStyle === 'blueprint'
      ? '#38bdf8'
      : 'var(--graph-edge-default)';

  const toolCursorClass =
    isPanning
      ? 'cursor-grabbing'
      : toolMode === 'navigate' || spacePressed
      ? 'cursor-grab'
      : toolMode === 'draw-region' ||
        toolMode === 'draw-path' ||
        toolMode === 'split-region' ||
        toolMode === 'place-marker'
      ? 'cursor-crosshair'
      : 'cursor-default';

  const handleSizeStage = Math.max(4, 6 / zoom);

  return (
    <div
      style={stageBgStyle}
      className={`${
        isThemeBackground ? 'codex-graph-stage bg-[var(--graph-canvas-bg)]' : ''
      } flex-1 min-w-0 h-full relative overflow-hidden select-none`}
    >
      {isThemeBackground && <GraphThemeBackdrop />}

      {/* Top Toolbar Overlay */}
      <div
        data-atlas-overlay="true"
        className="absolute top-2.5 left-2.5 right-2.5 sm:top-3 sm:left-3 sm:right-3 z-20 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pointer-events-none"
      >
        {/* Left: Panel Toggle + Editing Tools */}
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          {!navOpen && (
            <button
              type="button"
              onClick={onToggleNav}
              title="Mostrar painel de mapas"
              className="codex-panel px-2.5 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <PanelLeft size={14} className="text-[var(--accent)]" />
              <span className="hidden sm:inline">Mapas</span>
            </button>
          )}

          <div className="codex-panel p-1 rounded-lg border border-[var(--border-color)] flex flex-wrap items-center gap-0.5 shadow-sm">
            <ToolBtn
              active={toolMode === 'navigate'}
              icon={<Hand size={14} />}
              label="Mover"
              title="Navegar e arrastar o mapa"
              onClick={() => onChangeToolMode('navigate')}
            />
            <ToolBtn
              active={toolMode === 'select'}
              icon={<MousePointer size={14} />}
              label="Selecionar"
              title="Selecionar regiões, traçados ou marcadores (Shift+clique para múltipla)"
              onClick={() => onChangeToolMode('select')}
            />
            {!readOnly && (
              <>
                <ToolBtn
                  active={toolMode === 'edit-vertices'}
                  icon={<Crosshair size={14} />}
                  label="Vértices"
                  title="Mover vértices, clicar na aresta (+) para adicionar ou Alt+clique para remover"
                  onClick={() => onChangeToolMode('edit-vertices')}
                />
                <div className="w-px h-5 bg-[var(--border-color)] mx-0.5" />
                <ToolBtn
                  active={toolMode === 'draw-region'}
                  icon={<PenTool size={14} />}
                  label="Região"
                  title="Desenhar nova região poligonal"
                  onClick={() => onChangeToolMode('draw-region')}
                />
                <ToolBtn
                  active={toolMode === 'draw-path'}
                  icon={<Spline size={14} />}
                  label="Traçado"
                  title="Desenhar linha, rota ou fronteira"
                  onClick={() => onChangeToolMode('draw-path')}
                />
                <ToolBtn
                  active={toolMode === 'split-region'}
                  icon={<Scissors size={14} />}
                  label="Dividir"
                  title="Dividir a região selecionada desenhando uma linha de corte"
                  onClick={() => onChangeToolMode('split-region')}
                />
                <ToolBtn
                  active={toolMode === 'place-marker'}
                  icon={<MapPin size={14} />}
                  label="Marcador"
                  title="Clicar no mapa para inserir marcador"
                  onClick={() => onChangeToolMode('place-marker')}
                />
              </>
            )}
          </div>

          {/* Undo / Redo */}
          {!readOnly && (
            <div className="codex-panel p-1 rounded-lg border border-[var(--border-color)] flex items-center gap-0.5 shadow-sm">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                title="Desfazer (Ctrl+Z)"
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                title="Refazer (Ctrl+Y)"
                className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                <Redo2 size={14} />
              </button>
            </div>
          )}
        </div>

        {/* Right: Vectorize + Inspector Toggle */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          {!readOnly &&
            (imageUrl ? (
              <button
                type="button"
                onClick={onOpenVectorize}
                className="codex-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                title="Reconhecer contornos e divisões territoriais automaticamente"
              >
                <Wand2 size={14} />
                <span>Vetorizar Imagem</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenReplaceImage}
                className="codex-panel px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-secondary)] flex items-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
              >
                <ImageIcon size={14} />
                <span>Importar Imagem Base</span>
              </button>
            ))}

          {!inspectorOpen && (
            <button
              type="button"
              onClick={onToggleInspector}
              title="Mostrar painel contextual e camadas"
              className="codex-panel px-2.5 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Layers size={14} className="text-[var(--accent)]" />
              <PanelRight size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Active Drawing / Split Context Banner */}
      {!readOnly &&
        (toolMode === 'draw-region' ||
          toolMode === 'draw-path' ||
          toolMode === 'split-region' ||
          toolMode === 'place-marker' ||
          toolMode === 'edit-vertices') && (
        <div
          data-atlas-overlay="true"
          className="absolute top-28 sm:top-20 lg:top-16 left-1/2 -translate-x-1/2 z-20 codex-panel px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-[var(--border-color)] shadow-lg flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-xs max-w-[calc(100%-1.25rem)]"
        >
          {toolMode === 'draw-region' && (
            <>
              <span className="text-[var(--text-secondary)]">
                Clique para marcar vértices da região ({draftPoints.length} pontos).
              </span>
              {draftPoints.length >= 3 && (
                <button
                  type="button"
                  onClick={() => finalizeDraft()}
                  className="codex-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Check size={12} />
                  <span>Fechar Região</span>
                </button>
              )}
              {draftPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftPoints([])}
                  className="px-2 py-1 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </>
          )}

          {toolMode === 'draw-path' && (
            <>
              <span className="text-[var(--text-secondary)]">
                Clique para traçar rota ou fronteira ({draftPoints.length} pontos).
              </span>
              {draftPoints.length >= 2 && (
                <button
                  type="button"
                  onClick={() => finalizeDraft()}
                  className="codex-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Check size={12} />
                  <span>Concluir Traçado</span>
                </button>
              )}
              {draftPoints.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftPoints([])}
                  className="px-2 py-1 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </>
          )}

          {toolMode === 'split-region' && (
            <>
              {selection?.kind === 'region' ? (
                <>
                  <span className="text-[var(--text-secondary)]">
                    Trace uma linha atravessando a região selecionada ({draftPoints.length} pontos).
                  </span>
                  {draftPoints.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => finalizeDraft()}
                      className="codex-btn-primary px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Scissors size={12} />
                      <span>Aplicar Corte</span>
                    </button>
                  )}
                  {draftPoints.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraftPoints([])}
                      className="px-2 py-1 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </>
              ) : (
                <span className="text-amber-500 font-medium">
                  Selecione primeiro uma região única no mapa para dividi-la.
                </span>
              )}
            </>
          )}

          {toolMode === 'place-marker' && (
            <span className="text-[var(--text-secondary)]">
              Clique em qualquer ponto do mapa para posicionar um novo marcador.
            </span>
          )}

          {toolMode === 'edit-vertices' && (
            <span className="text-[var(--text-secondary)]">
              {selectedRegionForVertices || selectedPathForVertices
                ? 'Arraste vértices, clique em (+) na aresta para adicionar ou Alt+clique para remover.'
                : 'Clique em uma região ou traçado para editar seus vértices.'}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setDraftPoints([]);
              onChangeToolMode('select');
            }}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Voltar ao modo de seleção"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Infinite Pan/Zoom Map Canvas Viewport (No Scrollbars) */}
      <div
        ref={containerRef}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onDoubleClick={(e) => {
          if (readOnly) return;
          if ((e.target as HTMLElement)?.closest('[data-atlas-overlay="true"]')) return;
          if (toolMode === 'draw-region' || toolMode === 'draw-path' || toolMode === 'split-region') {
            finalizeDraft();
          }
        }}
        style={{ overscrollBehavior: 'contain', touchAction: 'none' }}
        className={`relative z-[1] w-full h-full overflow-hidden ${toolCursorClass}`}
      >
        {/* Transformed Map Canvas Stage */}
        <div
          ref={boardRef}
          style={{
            width: `${stageW}px`,
            height: `${stageH}px`,
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute top-0 left-0 will-change-transform"
        >
          {/* Canvas Border Frame (Theme-Adaptive Map Board) */}
          <div
            style={boardFrameStyle}
            className="relative w-full h-full rounded-sm border overflow-hidden transition-colors duration-150"
          >
          {/* Reference Map Image (Never Mutated) */}
          {imageUrl && map.viewSettings.showImage && (
            <img
              src={imageUrl}
              alt={map.name}
              referrerPolicy="no-referrer"
              draggable={false}
              style={{ opacity: map.viewSettings.imageOpacity }}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            />
          )}

          {imageLoading && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 text-xs text-white pointer-events-none">
              Carregando imagem de referência...
            </div>
          )}

          {imageError && (
            <div className="absolute inset-4 flex items-center justify-center pointer-events-none">
              <div className="codex-panel px-4 py-3 rounded-lg border border-red-500/40 text-xs text-red-400">
                {imageError}
              </div>
            </div>
          )}

          {/* Optional Reference Grid */}
          {map.viewSettings.showGrid && (
            <svg
              viewBox={`0 0 ${stageW} ${stageH}`}
              style={{ color: gridStrokeColor }}
              className="absolute inset-0 w-full h-full pointer-events-none opacity-25"
            >
              <defs>
                <pattern
                  id={`atlas_grid_${map.id}`}
                  width={stageW / 12}
                  height={stageW / 12}
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d={`M ${stageW / 12} 0 L 0 0 0 ${stageW / 12}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1 / Math.max(0.4, zoom)}
                  />
                </pattern>
              </defs>
              <rect
                width={stageW}
                height={stageH}
                fill={`url(#atlas_grid_${map.id})`}
              />
            </svg>
          )}

          {/* Vector Layers SVG */}
          <svg
            viewBox={`0 0 ${stageW} ${stageH}`}
            className="absolute inset-0 w-full h-full overflow-visible"
          >
            {orderedLayers.map((layer) => {
              if (!layer.visible) return null;
              const layerRegions = regions.filter((r) => r.layerId === layer.id && r.visible);
              const layerPaths = paths.filter((p) => p.layerId === layer.id && p.visible);

              return (
                <g key={layer.id} style={{ opacity: layer.opacity }}>
                  {/* Regions */}
                  {layerRegions.map((reg) => {
                    const selected = isRegionSelected(reg.id);
                    const hovered = hoveredId === reg.id;
                    const strokeW =
                      (reg.strokeWidth || 2) *
                      (selected ? 1.55 : hovered ? 1.25 : 1) *
                      Math.max(0.45, Math.min(1.4, stageW / 1400));
                    const d = pointsToSvgPath(reg.points, stageW, stageH, true, reg.holes);
                    const centroid = polygonCentroid(reg.points);
                    const linkedEntity = reg.entityId ? entityMap.get(reg.entityId) : undefined;

                    return (
                      <g
                        key={reg.id}
                        data-atlas-item="true"
                        onMouseEnter={() => setHoveredId(reg.id)}
                        onMouseLeave={() => setHoveredId((prev) => (prev === reg.id ? null : prev))}
                        onClick={(e) => handleRegionClick(reg, e)}
                        className={layer.locked ? 'pointer-events-none' : 'cursor-pointer'}
                      >
                        <path
                          d={d}
                          fill={reg.fillColor}
                          fillOpacity={
                            selected
                              ? Math.min(0.85, reg.fillOpacity + 0.16)
                              : hovered
                              ? Math.min(0.8, reg.fillOpacity + 0.08)
                              : reg.fillOpacity
                          }
                          stroke={selected ? '#ffffff' : reg.strokeColor}
                          strokeWidth={strokeW}
                          strokeDasharray={getStrokeDasharray(reg.strokeStyle, strokeW)}
                          strokeLinejoin="round"
                        />
                        {selected && (
                          <path
                            d={d}
                            fill="none"
                            stroke="var(--accent)"
                            strokeWidth={strokeW * 0.7}
                            strokeDasharray="6 4"
                          />
                        )}

                        {map.viewSettings.showLabels && reg.name && (
                          <text
                            x={centroid.x * stageW}
                            y={centroid.y * stageH}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={Math.max(10, Math.min(22, 13 / Math.sqrt(zoom)))}
                            fontWeight={selected ? 700 : 600}
                            fill="#ffffff"
                            stroke="rgba(0,0,0,0.78)"
                            strokeWidth={Math.max(2, 3 / zoom)}
                            paintOrder="stroke"
                            className="pointer-events-none select-none"
                          >
                            {reg.name}
                            {linkedEntity ? ' ★' : ''}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Independent Vector Paths (Borders / Routes) */}
                  {layerPaths.map((pItem) => {
                    const selected = selection?.kind === 'path' && selection.id === pItem.id;
                    const hovered = hoveredId === pItem.id;
                    const strokeW =
                      (pItem.strokeWidth || 2.5) *
                      (selected ? 1.5 : hovered ? 1.25 : 1) *
                      Math.max(0.45, Math.min(1.4, stageW / 1400));
                    const d = pointsToSvgPath(pItem.points, stageW, stageH, Boolean(pItem.closed));

                    return (
                      <g
                        key={pItem.id}
                        data-atlas-item="true"
                        onMouseEnter={() => setHoveredId(pItem.id)}
                        onMouseLeave={() =>
                          setHoveredId((prev) => (prev === pItem.id ? null : prev))
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          if (
                            toolMode === 'draw-region' ||
                            toolMode === 'draw-path' ||
                            toolMode === 'place-marker'
                          ) {
                            return;
                          }
                          onSelect({ kind: 'path', id: pItem.id });
                        }}
                        className={layer.locked ? 'pointer-events-none' : 'cursor-pointer'}
                      >
                        {/* Invisible wide hit-area */}
                        <path
                          d={d}
                          fill="none"
                          stroke="transparent"
                          strokeWidth={Math.max(14, strokeW * 4)}
                          strokeLinecap="round"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={selected ? 'var(--accent)' : pItem.strokeColor}
                          strokeOpacity={pItem.strokeOpacity ?? 0.9}
                          strokeWidth={strokeW}
                          strokeDasharray={getStrokeDasharray(pItem.strokeStyle, strokeW)}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* Vertex Handles in Edit-Vertices Mode (Region) */}
            {selectedRegionForVertices && (
              <g data-atlas-item="true">
                {/* Edge Midpoint Insert (+) Handles */}
                {selectedRegionForVertices.points.map((pt, idx, arr) => {
                  const next = arr[(idx + 1) % arr.length];
                  const mx = ((pt.x + next.x) * 0.5) * stageW;
                  const my = ((pt.y + next.y) * 0.5) * stageH;
                  return (
                    <circle
                      key={`mid_${idx}`}
                      cx={mx}
                      cy={my}
                      r={handleSizeStage * 0.72}
                      fill="var(--bg-surface)"
                      stroke="var(--accent)"
                      strokeWidth={Math.max(1, 1.5 / zoom)}
                      className="cursor-copy opacity-80 hover:opacity-100"
                      onPointerDown={(e) => {
                        if (activePointersRef.current.size >= 2) return;
                        e.stopPropagation();
                        const newPt = clampPoint01({
                          x: (pt.x + next.x) * 0.5,
                          y: (pt.y + next.y) * 0.5,
                        });
                        const nextPoints = [...arr];
                        nextPoints.splice(idx + 1, 0, newPt);
                        onUpdateRegionPoints(selectedRegionForVertices.id, nextPoints, true);
                      }}
                    >
                      <title>Clique para inserir novo vértice nesta aresta</title>
                    </circle>
                  );
                })}

                {/* Existing Vertex Handles */}
                {selectedRegionForVertices.points.map((pt, idx, arr) => (
                  <circle
                    key={`vtx_${idx}`}
                    cx={pt.x * stageW}
                    cy={pt.y * stageH}
                    r={handleSizeStage}
                    fill="#ffffff"
                    stroke="var(--accent)"
                    strokeWidth={Math.max(1.2, 2 / zoom)}
                    className="cursor-move"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (arr.length > 3) {
                        const nextPoints = arr.filter((_, i) => i !== idx);
                        onUpdateRegionPoints(selectedRegionForVertices.id, nextPoints, true);
                      }
                    }}
                    onPointerDown={(e) => {
                      if (activePointersRef.current.size >= 2) return;
                      e.stopPropagation();
                      if (e.altKey && arr.length > 3) {
                        const nextPoints = arr.filter((_, i) => i !== idx);
                        onUpdateRegionPoints(selectedRegionForVertices.id, nextPoints, true);
                        return;
                      }
                      itemDragRef.current = {
                        kind: 'region-vertex',
                        id: selectedRegionForVertices.id,
                        vertexIdx: idx,
                        origPoints: arr,
                        moved: false,
                      };
                    }}
                  >
                    <title>Arrastar vértice · Alt+Clique ou botão direito para remover</title>
                  </circle>
                ))}
              </g>
            )}

            {/* Vertex Handles in Edit-Vertices Mode (Path) */}
            {selectedPathForVertices && (
              <g data-atlas-item="true">
                {selectedPathForVertices.points.map((pt, idx, arr) => {
                  if (!selectedPathForVertices.closed && idx === arr.length - 1) return null;
                  const next = arr[(idx + 1) % arr.length];
                  const mx = ((pt.x + next.x) * 0.5) * stageW;
                  const my = ((pt.y + next.y) * 0.5) * stageH;
                  return (
                    <circle
                      key={`pmid_${idx}`}
                      cx={mx}
                      cy={my}
                      r={handleSizeStage * 0.72}
                      fill="var(--bg-surface)"
                      stroke="var(--accent)"
                      strokeWidth={Math.max(1, 1.5 / zoom)}
                      className="cursor-copy opacity-80 hover:opacity-100"
                      onPointerDown={(e) => {
                        if (activePointersRef.current.size >= 2) return;
                        e.stopPropagation();
                        const newPt = clampPoint01({
                          x: (pt.x + next.x) * 0.5,
                          y: (pt.y + next.y) * 0.5,
                        });
                        const nextPoints = [...arr];
                        nextPoints.splice(idx + 1, 0, newPt);
                        onUpdatePathPoints(selectedPathForVertices.id, nextPoints, true);
                      }}
                    />
                  );
                })}

                {selectedPathForVertices.points.map((pt, idx, arr) => (
                  <circle
                    key={`pvtx_${idx}`}
                    cx={pt.x * stageW}
                    cy={pt.y * stageH}
                    r={handleSizeStage}
                    fill="#ffffff"
                    stroke="var(--accent)"
                    strokeWidth={Math.max(1.2, 2 / zoom)}
                    className="cursor-move"
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (arr.length > 2) {
                        onUpdatePathPoints(
                          selectedPathForVertices.id,
                          arr.filter((_, i) => i !== idx),
                          true
                        );
                      }
                    }}
                    onPointerDown={(e) => {
                      if (activePointersRef.current.size >= 2) return;
                      e.stopPropagation();
                      if (e.altKey && arr.length > 2) {
                        onUpdatePathPoints(
                          selectedPathForVertices.id,
                          arr.filter((_, i) => i !== idx),
                          true
                        );
                        return;
                      }
                      itemDragRef.current = {
                        kind: 'path-vertex',
                        id: selectedPathForVertices.id,
                        vertexIdx: idx,
                        origPoints: arr,
                        moved: false,
                      };
                    }}
                  />
                ))}
              </g>
            )}

            {/* Live Drawing Preview Polyline / Polygon */}
            {draftPoints.length > 0 && (
              <g className="pointer-events-none">
                <path
                  d={pointsToSvgPath(
                    cursorNorm ? [...draftPoints, cursorNorm] : draftPoints,
                    stageW,
                    stageH,
                    toolMode === 'draw-region' && draftPoints.length >= 2
                  )}
                  fill={toolMode === 'draw-region' ? 'var(--accent)' : 'none'}
                  fillOpacity={toolMode === 'draw-region' ? 0.18 : 0}
                  stroke={toolMode === 'split-region' ? '#ef4444' : 'var(--accent)'}
                  strokeWidth={Math.max(2, 2.5 / zoom)}
                  strokeDasharray="6 4"
                />
                {draftPoints.map((pt, idx) => (
                  <circle
                    key={`draft_${idx}`}
                    cx={pt.x * stageW}
                    cy={pt.y * stageH}
                    r={idx === 0 && toolMode === 'draw-region' ? handleSizeStage * 1.3 : handleSizeStage * 0.85}
                    fill={idx === 0 ? 'var(--accent)' : '#ffffff'}
                    stroke="#000000"
                    strokeWidth={Math.max(1, 1.5 / zoom)}
                  />
                ))}
              </g>
            )}
          </svg>

          {/* Interactive Markers Layer */}
          {markers.map((mk) => {
            const layer = layerMap.get(mk.layerId);
            if ((layer && !layer.visible) || !mk.visible) return null;
            if (hiddenMarkerCategories.has(mk.category)) return null;
            const selected = selection?.kind === 'marker' && selection.id === mk.id;
            const sizeScale = mk.size === 'lg' ? 1.2 : mk.size === 'sm' ? 0.85 : 1;
            const invScale = (1 / Math.max(0.35, zoom)) * sizeScale;

            return (
              <div
                key={mk.id}
                data-atlas-item="true"
                style={{
                  left: `${mk.x * 100}%`,
                  top: `${mk.y * 100}%`,
                  transform: `translate(-50%, -50%) scale(${invScale})`,
                  opacity: layer ? layer.opacity : 1,
                }}
                onPointerDown={(e) => {
                  if (activePointersRef.current.size >= 2) return;
                  e.stopPropagation();
                  if (toolMode === 'navigate' || toolMode === 'draw-region' || toolMode === 'draw-path') {
                    return;
                  }
                  onSelect({ kind: 'marker', id: mk.id });
                  if (!readOnly && !layer?.locked && (toolMode === 'select' || toolMode === 'place-marker')) {
                    itemDragRef.current = {
                      kind: 'marker',
                      id: mk.id,
                      moved: false,
                    };
                  }
                }}
                className={`absolute z-10 flex flex-col items-center group ${
                  layer?.locked ? 'pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <div
                  style={{
                    backgroundColor: mk.color || 'var(--accent)',
                    borderColor: selected ? '#ffffff' : 'rgba(0,0,0,0.45)',
                  }}
                  className={`w-7 h-7 rounded-full border-2 text-white shadow-md flex items-center justify-center transition-transform ${
                    selected ? 'ring-2 ring-[var(--accent)] scale-115' : 'group-hover:scale-110'
                  }`}
                >
                  {renderAtlasMarkerIcon(mk.icon, 14)}
                </div>

                {map.viewSettings.showLabels && mk.name && (
                  <span className="mt-0.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-medium whitespace-nowrap shadow-xs pointer-events-none">
                    {mk.name}
                  </span>
                )}
              </div>
            );
          })}
          </div>
        </div>
      </div>

      {/* Bottom Left Coordinates / Quick View Toggles */}
      <div
        data-atlas-overlay="true"
        className="absolute bottom-2.5 left-2.5 sm:bottom-4 sm:left-4 z-20 flex items-center gap-1.5"
      >
        <div className="codex-panel px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-[var(--border-color)] flex items-center gap-1 sm:gap-1.5 text-[11px] shadow-sm">
          {imageUrl && (
            <button
              type="button"
              onClick={() => onUpdateViewSettings({ showImage: !map.viewSettings.showImage })}
              title={
                map.viewSettings.showImage
                  ? 'Ocultar imagem de referência'
                  : 'Mostrar imagem de referência'
              }
              className={`p-1 rounded cursor-pointer ${
                map.viewSettings.showImage ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {map.viewSettings.showImage ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdateViewSettings({ showLabels: !map.viewSettings.showLabels })}
            title="Alternar rótulos no mapa"
            className={`p-1 rounded cursor-pointer ${
              map.viewSettings.showLabels ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Tag size={13} />
          </button>
          <button
            type="button"
            onClick={() => onUpdateViewSettings({ showGrid: !map.viewSettings.showGrid })}
            title="Alternar grade de referência"
            className={`p-1 rounded cursor-pointer ${
              map.viewSettings.showGrid ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Grid size={13} />
          </button>

          {cursorNorm && (
            <span className="hidden sm:inline pl-1.5 border-l border-[var(--border-color)] font-mono tabular-nums text-[var(--text-muted)]">
              {(cursorNorm.x * 100).toFixed(1)}%, {(cursorNorm.y * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {/* Bottom Right Zoom Controls */}
      <div
        data-atlas-overlay="true"
        className="absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 z-20"
      >
        <div className="codex-panel p-0.5 sm:p-1 rounded-lg border border-[var(--border-color)] flex items-center gap-0.5 sm:gap-1 shadow-sm text-xs">
          <button
            type="button"
            onClick={() => zoomAtCenter(1 / 1.25)}
            title="Diminuir zoom"
            className="p-1.5 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Minus size={14} />
          </button>
          <span className="px-1.5 font-mono tabular-nums text-[11px] font-semibold text-[var(--text-primary)] min-w-[46px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => zoomAtCenter(1.25)}
            title="Aumentar zoom"
            className="p-1.5 rounded text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus size={14} />
          </button>
          <div className="w-px h-4 bg-[var(--border-color)] mx-0.5" />
          <button
            type="button"
            onClick={fitToScreen}
            title="Ajustar mapa à tela"
            className="px-2 py-1 rounded text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
          >
            <Maximize size={12} />
            <span className="hidden sm:inline">Ajustar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const el = containerRef.current;
              if (!el) return;
              const rect = el.getBoundingClientRect();
              const nextPan = computePanToCenterNorm(1, 0.5, 0.5, stageW, stageH, rect.width, rect.height);
              zoomRef.current = 1;
              panRef.current = nextPan;
              setZoom(1);
              setPan(nextPan);
            }}
            title="Zoom real 100%"
            className="px-2 py-1 rounded text-[11px] font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};

interface ToolBtnProps {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  title: string;
  onClick: () => void;
}

const ToolBtn: React.FC<ToolBtnProps> = ({ active, icon, label, title, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={`px-2 py-1.5 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
      active
        ? 'bg-[var(--accent)] text-[var(--accent-contrast)] font-semibold shadow-xs'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
    }`}
  >
    {icon}
    <span className="hidden xl:inline">{label}</span>
  </button>
);
