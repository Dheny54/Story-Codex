import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Sparkles,
  Heart,
  ArrowDown,
  ArrowUp,
  Users,
  GitFork,
  ExternalLink,
  Plus,
  Trash2,
  Edit2,
  X,
  Crown,
  Eye,
  Layers,
  ChevronRight,
  Filter,
  Check
} from 'lucide-react';
import { Entity, Relation } from '../types/codex';
import { GraphThemeBackdrop } from './GraphThemeBackdrop';

interface NodePosition {
  x: number;
  y: number;
}

interface GenealogicalCanvasProps {
  characters: Entity[];
  relations: Relation[];
  entityMap: Map<string, Entity>;
  readOnly?: boolean;
  onOpenEntity: (entityId: string) => void;
  onOpenAddModal: (targetCharId?: string) => void;
  onOpenEditKinship: (rel: Relation, relativeName: string) => void;
  onDeleteRelation?: (relationId: string) => void;
  onFocusCharacterInTree: (characterId: string) => void;
}

type KinshipKind = 'pai' | 'mae' | 'filho' | 'filha' | 'irmao' | 'irma' | 'conjuge' | 'ancestral' | 'neto' | 'outro';

export const GenealogicalCanvas: React.FC<GenealogicalCanvasProps> = ({
  characters,
  relations,
  entityMap,
  readOnly = false,
  onOpenEntity,
  onOpenAddModal,
  onOpenEditKinship,
  onDeleteRelation,
  onFocusCharacterInTree
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Canvas Viewport State (Pan & Zoom)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 120, y: 100 });
  const [zoom, setZoom] = useState<number>(0.95);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const panStartRef = useRef(panStart);
  panStartRef.current = panStart;
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);

  // Draggable Nodes State
  const [nodePositions, setNodePositions] = useState<Record<string, NodePosition>>({});
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [nodeDragStart, setNodeDragStart] = useState<{ mouseX: number; mouseY: number; initialX: number; initialY: number } | null>(null);

  // Selection & Search State
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [highlightFamily, setHighlightFamily] = useState<boolean>(true);

  // Helper to classify kinship between two characters
  const classifyKinshipKind = (type: string, desc = ''): KinshipKind => {
    const combined = `${type} ${desc}`.toLowerCase();
    if (combined.includes('mãe') || combined.includes('mae')) return 'mae';
    if (combined.includes('pai') || combined.includes('progenitor')) return 'pai';
    if (combined.includes('ancestral') || combined.includes('avô') || combined.includes('avó') || combined.includes('avo')) return 'ancestral';
    if (combined.includes('filh') || combined.includes('herdeir')) return 'filho';
    if (combined.includes('neto') || combined.includes('neta')) return 'neto';
    if (combined.includes('irmã') || combined.includes('irma') || combined.includes('irmão') || combined.includes('irmao') || combined.includes('gême')) return 'irmao';
    if (combined.includes('casam') || combined.includes('cônjuge') || combined.includes('conjuge') || combined.includes('espos') || combined.includes('marid') || combined.includes('romance') || combined.includes('noiv')) return 'conjuge';
    return 'outro';
  };

  // Filter family relations that connect two known characters
  const familyRelations = useMemo(() => {
    const charIds = new Set(characters.map((c) => c.id));
    return (relations || []).filter((r) => {
      if (!charIds.has(r.sourceEntityId) || !charIds.has(r.targetEntityId)) return false;
      const t = (r.type || '').toLowerCase();
      const d = (r.description || '').toLowerCase();
      return (
        t.includes('pai') ||
        t.includes('mãe') ||
        t.includes('mae') ||
        t.includes('filh') ||
        t.includes('irmã') ||
        t.includes('irma') ||
        t.includes('casam') ||
        t.includes('cônjuge') ||
        t.includes('conjuge') ||
        t.includes('espos') ||
        t.includes('marid') ||
        t.includes('romance') ||
        t.includes('famí') ||
        t.includes('fami') ||
        t.includes('sangue') ||
        t.includes('ancestral') ||
        t.includes('neto') ||
        t.includes('parentesco') ||
        d.includes('pai') ||
        d.includes('mãe') ||
        d.includes('filh') ||
        d.includes('irmã') ||
        d.includes('casam')
      );
    });
  }, [relations, characters]);

  // Family graph adjacency
  const familyAdjacency = useMemo(() => {
    const adj = new Map<string, Array<{ otherId: string; relation: Relation; kind: KinshipKind }>>();
    characters.forEach((c) => adj.set(c.id, []));

    familyRelations.forEach((r) => {
      const kind = classifyKinshipKind(r.type, r.description);
      const listA = adj.get(r.sourceEntityId);
      if (listA) listA.push({ otherId: r.targetEntityId, relation: r, kind });

      const listB = adj.get(r.targetEntityId);
      if (listB) listB.push({ otherId: r.sourceEntityId, relation: r, kind });
    });

    return adj;
  }, [characters, familyRelations]);

  // Highlight direct family members of hovered or selected node
  const connectedFamilyIds = useMemo(() => {
    const active = selectedNodeId || hoveredNodeId;
    if (!active || !highlightFamily) return null;
    const ids = new Set<string>([active]);
    const edges = familyAdjacency.get(active) || [];
    edges.forEach((e) => ids.add(e.otherId));
    return ids;
  }, [selectedNodeId, hoveredNodeId, highlightFamily, familyAdjacency]);

  // Automatic Generational Layout Generator
  const calculateGenerationalLayout = useCallback(() => {
    const generations: Record<string, number> = {};
    characters.forEach((c) => {
      generations[c.id] = 1; // Default generation level
    });

    // Determine generation levels based on parent-child and ancestor relationships
    familyRelations.forEach((r) => {
      const kind = classifyKinshipKind(r.type, r.description);
      if (kind === 'pai' || kind === 'mae' || kind === 'ancestral') {
        // source is parent of target, or vice-versa depending on phrasing
        const isTargetParent = (r.type || '').toLowerCase().includes('filh');
        const parentId = isTargetParent ? r.targetEntityId : r.sourceEntityId;
        const childId = isTargetParent ? r.sourceEntityId : r.targetEntityId;

        const pGen = generations[parentId] ?? 1;
        generations[childId] = Math.max(generations[childId] ?? 1, pGen + 1);
      }
    });

    // Group characters by generation rank
    const byGen: Record<number, string[]> = {};
    Object.entries(generations).forEach(([id, gen]) => {
      if (!byGen[gen]) byGen[gen] = [];
      byGen[gen].push(id);
    });

    const newPositions: Record<string, NodePosition> = {};
    const cardWidth = 220;
    const cardHeight = 110;
    const horizontalGap = 60;
    const verticalGap = 160;

    const sortedGens = Object.keys(byGen)
      .map(Number)
      .sort((a, b) => a - b);

    sortedGens.forEach((gen, gIdx) => {
      const charIds = byGen[gen];
      const totalWidth = charIds.length * cardWidth + (charIds.length - 1) * horizontalGap;
      const startX = 600 - totalWidth / 2;
      const y = 80 + gIdx * (cardHeight + verticalGap);

      charIds.forEach((id, i) => {
        newPositions[id] = {
          x: startX + i * (cardWidth + horizontalGap),
          y
        };
      });
    });

    // For any unpositioned character, put in row 0
    characters.forEach((c, idx) => {
      if (!newPositions[c.id]) {
        newPositions[c.id] = {
          x: 100 + (idx % 4) * (cardWidth + horizontalGap),
          y: 600 + Math.floor(idx / 4) * (cardHeight + verticalGap)
        };
      }
    });

    return newPositions;
  }, [characters, familyRelations]);

  // Initial layout calculation
  useEffect(() => {
    setNodePositions((prev) => {
      if (Object.keys(prev).length === 0) {
        return calculateGenerationalLayout();
      }
      // Add missing characters if any
      const next = { ...prev };
      let updated = false;
      const defaultLayout = calculateGenerationalLayout();
      characters.forEach((c) => {
        if (!next[c.id]) {
          next[c.id] = defaultLayout[c.id] || { x: 300, y: 300 };
          updated = true;
        }
      });
      return updated ? next : prev;
    });
  }, [characters, calculateGenerationalLayout]);

  // Reset / Realign layout
  const handleAutoAlign = () => {
    setNodePositions(calculateGenerationalLayout());
    setPan({ x: 120, y: 100 });
    setZoom(0.95);
  };

  // Center on a specific character
  const centerOnCharacter = (charId: string) => {
    const pos = nodePositions[charId];
    if (!pos || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const targetX = rect.width / 2 - (pos.x + 110) * zoom;
    const targetY = rect.height / 2 - (pos.y + 55) * zoom;
    setPan({ x: targetX, y: targetY });
    setSelectedNodeId(charId);
  };

  useEffect(() => {
    const clearPointer = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        setIsPanning(false);
        setDraggingNodeId(null);
        setNodeDragStart(null);
      }
    };
    window.addEventListener('pointerup', clearPointer);
    window.addEventListener('pointercancel', clearPointer);
    return () => {
      window.removeEventListener('pointerup', clearPointer);
      window.removeEventListener('pointercancel', clearPointer);
    };
  }, []);

  const handleCanvasPointerDownCapture = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement)?.closest('[data-genealogy-overlay="true"]')) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      setIsPanning(false);
      setDraggingNodeId(null);
      setNodeDragStart(null);
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchRef.current = {
        dist,
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
      };
    }
  };

  // Canvas Pointer / Touch / Wheel Navigation Handlers
  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (activePointersRef.current.size >= 2) return;
    // Only pan if clicked on background
    if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'svg' || (e.target as HTMLElement).id === 'genealogy-grid') {
      const nextPanStart = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
      panStartRef.current = nextPanStart;
      setPanStart(nextPanStart);
      setIsPanning(true);
      setSelectedNodeId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pinchRef.current && activePointersRef.current.size >= 2 && containerRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const newMidX = (pts[0].x + pts[1].x) * 0.5;
      const newMidY = (pts[0].y + pts[1].y) * 0.5;

      const rect = containerRef.current.getBoundingClientRect();
      const localMidX = newMidX - rect.left;
      const localMidY = newMidY - rect.top;
      const dxMid = newMidX - pinchRef.current.midX;
      const dyMid = newMidY - pinchRef.current.midY;

      const prevZoom = zoomRef.current;
      const factor = newDist / Math.max(1, pinchRef.current.dist);
      const newZoom = Math.min(2.5, Math.max(0.3, prevZoom * factor));

      const shiftedPanX = panRef.current.x + dxMid;
      const shiftedPanY = panRef.current.y + dyMid;
      const nextPan = {
        x: localMidX - (localMidX - shiftedPanX) * (newZoom / prevZoom),
        y: localMidY - (localMidY - shiftedPanY) * (newZoom / prevZoom),
      };

      zoomRef.current = newZoom;
      panRef.current = nextPan;
      setZoom(newZoom);
      setPan(nextPan);
      pinchRef.current = { dist: newDist, midX: newMidX, midY: newMidY };
      return;
    }

    if (isPanning) {
      const nextPan = { x: e.clientX - panStartRef.current.x, y: e.clientY - panStartRef.current.y };
      panRef.current = nextPan;
      setPan(nextPan);
      return;
    }

    if (draggingNodeId && nodeDragStart) {
      const dx = (e.clientX - nodeDragStart.mouseX) / zoomRef.current;
      const dy = (e.clientY - nodeDragStart.mouseY) / zoomRef.current;
      setNodePositions((prev) => ({
        ...prev,
        [draggingNodeId]: {
          x: nodeDragStart.initialX + dx,
          y: nodeDragStart.initialY + dy
        }
      }));
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setIsPanning(false);
      setDraggingNodeId(null);
      setNodeDragStart(null);
    }
  };

  // Smooth Zoom with Mouse Wheel (Non-passive native listener blocking page scroll)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;

      setZoom((prevZoom) => {
        const newZoom = Math.min(2.5, Math.max(0.3, prevZoom * zoomFactor));
        setPan((prevPan) => {
          const newPanX = mouseX - (mouseX - prevPan.x) * (newZoom / prevZoom);
          const newPanY = mouseY - (mouseY - prevPan.y) * (newZoom / prevZoom);
          return { x: newPanX, y: newPanY };
        });
        return newZoom;
      });
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, []);

  // Character Node Drag Start
  const handleNodeDragStart = (charId: string, e: React.PointerEvent) => {
    if (activePointersRef.current.size >= 2) return;
    e.stopPropagation();
    const pos = nodePositions[charId] || { x: 0, y: 0 };
    setDraggingNodeId(charId);
    setNodeDragStart({
      mouseX: e.clientX,
      mouseY: e.clientY,
      initialX: pos.x,
      initialY: pos.y
    });
    setSelectedNodeId(charId);
  };

  // Selected Character Details for Drawer
  const selectedCharacter = selectedNodeId ? entityMap.get(selectedNodeId) : null;
  const selectedCharacterKinships = useMemo(() => {
    if (!selectedNodeId) return [];
    return familyAdjacency.get(selectedNodeId) || [];
  }, [selectedNodeId, familyAdjacency]);

  return (
    <div className="codex-graph-stage relative w-full h-[clamp(260px,calc(100dvh-16rem),680px)] sm:h-[clamp(380px,calc(100dvh-15rem),680px)] rounded-2xl border border-[var(--border-color)] bg-[var(--graph-canvas-bg)] overflow-hidden select-none shadow-xl flex flex-col">
      <GraphThemeBackdrop />
      {/* TOP HUD TOOLBAR */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 z-20 pointer-events-none">
        {/* Left HUD: Title & Search */}
        <div className="flex items-center gap-2 pointer-events-auto bg-[var(--graph-overlay-bg)] backdrop-blur-md p-1.5 px-3 rounded-xl border border-[var(--graph-overlay-border)] shadow-lg text-xs">
          <div className="flex items-center gap-1.5 text-[var(--graph-text)] font-bold">
            <GitFork size={15} className="text-[var(--accent)]" />
            <span className="hidden sm:inline codex-theme-heading">Mapa Genealógico</span>
          </div>

          <div className="h-4 w-[1px] bg-[var(--graph-overlay-border)] mx-1" />

          {/* Quick Search */}
          <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--graph-input-bg)] border border-[var(--graph-overlay-border)] text-[var(--graph-text)]">
            <Search size={12} className="text-[var(--graph-text-muted)]" />
            <input
              type="text"
              placeholder="Buscar personagem..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery) {
                  const match = characters.find((c) =>
                    c.name.toLowerCase().includes(searchQuery.toLowerCase())
                  );
                  if (match) centerOnCharacter(match.id);
                }
              }}
              className="bg-transparent text-xs text-[var(--graph-text)] placeholder:text-[var(--graph-text-muted)] focus:outline-none w-28 sm:w-40"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] cursor-pointer"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>

        {/* Right HUD: Controls, Auto-Layout, Zoom */}
        <div className="flex items-center gap-1.5 pointer-events-auto bg-[var(--graph-overlay-bg)] backdrop-blur-md p-1.5 px-2 rounded-xl border border-[var(--graph-overlay-border)] shadow-lg text-xs">
          {/* Add Family Link Button */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => onOpenAddModal(selectedNodeId || undefined)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
              title="Criar novo laço familiar entre personagens"
            >
              <Plus size={13} />
              <span className="hidden md:inline">Novo Laço Familiar</span>
            </button>
          )}

          {/* Auto Align Button */}
          <button
            type="button"
            onClick={handleAutoAlign}
            className="p-1.5 rounded-lg text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer transition-colors"
            title="Reorganizar árvore em camadas generacionais automáticas"
          >
            <RotateCcw size={14} />
          </button>

          {/* Highlight branch toggle */}
          <button
            type="button"
            onClick={() => setHighlightFamily((h) => !h)}
            className={`p-1.5 rounded-lg cursor-pointer transition-colors ${
              highlightFamily ? 'text-[var(--accent)] bg-[var(--accent)]/10' : 'text-[var(--graph-text-muted)] hover:text-[var(--graph-text)]'
            }`}
            title={highlightFamily ? 'Destaque de linhagem ativo' : 'Destaque de linhagem desativado'}
          >
            <Sparkles size={14} />
          </button>

          <div className="h-4 w-[1px] bg-[var(--graph-overlay-border)] mx-0.5" />

          {/* Zoom Out */}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.3, z - 0.15))}
            className="p-1.5 rounded-lg text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
            title="Diminuir Zoom"
          >
            <ZoomOut size={14} />
          </button>

          {/* Zoom % reset */}
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 120, y: 100 });
            }}
            className="text-[10px] font-mono text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] px-1.5 py-0.5 rounded cursor-pointer w-10 text-center"
            title="Redefinir zoom para 100%"
          >
            {Math.round(zoom * 100)}%
          </button>

          {/* Zoom In */}
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))}
            className="p-1.5 rounded-lg text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
            title="Aumentar Zoom"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* CANVAS WORKSPACE (Interactive 2D Draggable Stage) */}
      <div
        ref={containerRef}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        style={{ overscrollBehavior: 'none', touchAction: 'none' }}
        className="w-full h-full cursor-grab active:cursor-grabbing relative overflow-hidden"
      >
        {/* Dot Matrix Background */}
        <div
          id="genealogy-grid"
          className="absolute inset-0 pointer-events-auto"
          style={{
            backgroundImage: `radial-gradient(circle, var(--graph-grid-dot) 1px, transparent 1px)`,
            backgroundSize: `${30 * zoom}px ${30 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`
          }}
        />

        {/* TRANSFORMED CANVAS CONTENT */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0'
          }}
          className="absolute inset-0 pointer-events-none"
        >
          {/* SVG CONNECTION LINES (Genealogical Branches) */}
          <svg className="absolute top-0 left-0 w-[5000px] h-[5000px] pointer-events-none overflow-visible">
            <defs>
              {/* Arrow markers */}
              <marker
                id="genealogy-arrow-child"
                viewBox="0 0 10 10"
                refX="6"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="var(--graph-parent-color)" />
              </marker>

              <marker
                id="genealogy-arrow-ancestor"
                viewBox="0 0 10 10"
                refX="6"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 8 5 L 0 9 z" fill="var(--graph-ancestor-color)" />
              </marker>
            </defs>

            {familyRelations.map((rel) => {
              const posA = nodePositions[rel.sourceEntityId];
              const posB = nodePositions[rel.targetEntityId];
              if (!posA || !posB) return null;

              const isHighlighted =
                connectedFamilyIds &&
                connectedFamilyIds.has(rel.sourceEntityId) &&
                connectedFamilyIds.has(rel.targetEntityId);

              const isDimmed = connectedFamilyIds && !isHighlighted;
              const kind = classifyKinshipKind(rel.type, rel.description);

              const cardW = 220;
              const cardH = 95;

              // Compute connection anchors
              let startX = posA.x + cardW / 2;
              let startY = posA.y + cardH / 2;
              let endX = posB.x + cardW / 2;
              let endY = posB.y + cardH / 2;

              // Matrimonial / Spouse horizontal link
              if (kind === 'conjuge') {
                startX = posA.x < posB.x ? posA.x + cardW : posA.x;
                endX = posA.x < posB.x ? posB.x : posB.x + cardW;
                startY = posA.y + cardH / 2;
                endY = posB.y + cardH / 2;

                const midX = (startX + endX) / 2;
                const midY = (startY + endY) / 2;

                return (
                  <g
                    key={rel.id}
                    className={`transition-opacity duration-200 ${
                      isDimmed ? 'opacity-15' : isHighlighted ? 'opacity-100' : 'opacity-70'
                    }`}
                  >
                    {/* Double wedding / marriage line */}
                    <path
                      d={`M ${startX} ${startY} L ${endX} ${endY}`}
                      stroke="var(--graph-spouse-color)"
                      strokeWidth={isHighlighted ? 3 : 2}
                      strokeDasharray={rel.status === 'rompido' ? '4,4' : undefined}
                      fill="none"
                    />
                    {/* Heart/ring icon badge at midpoint */}
                    <circle cx={midX} cy={midY} r="9" fill="var(--graph-canvas-bg)" stroke="var(--graph-spouse-color)" strokeWidth="1.5" />
                    <text
                      x={midX}
                      y={midY + 3.5}
                      textAnchor="middle"
                      fill="var(--graph-spouse-color)"
                      fontSize="9"
                      fontWeight="bold"
                    >
                      ♥
                    </text>
                  </g>
                );
              }

              // Parent-Child Branching Stem (Vertical Flow)
              if (kind === 'pai' || kind === 'mae' || kind === 'filho') {
                const isDownwards = posA.y < posB.y;
                const topNode = isDownwards ? posA : posB;
                const bottomNode = isDownwards ? posB : posA;

                const tX = topNode.x + cardW / 2;
                const tY = topNode.y + cardH;
                const bX = bottomNode.x + cardW / 2;
                const bY = bottomNode.y;

                const midY = (tY + bY) / 2;
                const pathD = `M ${tX} ${tY} C ${tX} ${midY}, ${bX} ${midY}, ${bX} ${bY}`;

                return (
                  <g
                    key={rel.id}
                    className={`transition-opacity duration-200 ${
                      isDimmed ? 'opacity-15' : isHighlighted ? 'opacity-100' : 'opacity-75'
                    }`}
                  >
                    <path
                      d={pathD}
                      stroke={kind === 'mae' ? 'var(--graph-mother-color)' : 'var(--graph-parent-color)'}
                      strokeWidth={isHighlighted ? 3 : 2}
                      fill="none"
                      markerEnd="url(#genealogy-arrow-child)"
                    />
                  </g>
                );
              }

              // Ancestor / Grandparent Golden Stem
              if (kind === 'ancestral' || kind === 'neto') {
                const isDownwards = posA.y < posB.y;
                const topNode = isDownwards ? posA : posB;
                const bottomNode = isDownwards ? posB : posA;

                const tX = topNode.x + cardW / 2;
                const tY = topNode.y + cardH;
                const bX = bottomNode.x + cardW / 2;
                const bY = bottomNode.y;

                const midY = (tY + bY) / 2;
                const pathD = `M ${tX} ${tY} C ${tX} ${midY}, ${bX} ${midY}, ${bX} ${bY}`;

                return (
                  <g
                    key={rel.id}
                    className={`transition-opacity duration-200 ${
                      isDimmed ? 'opacity-15' : isHighlighted ? 'opacity-100' : 'opacity-65'
                    }`}
                  >
                    <path
                      d={pathD}
                      stroke="var(--graph-ancestor-color)"
                      strokeWidth={isHighlighted ? 3 : 2}
                      strokeDasharray="4,3"
                      fill="none"
                      markerEnd="url(#genealogy-arrow-ancestor)"
                    />
                  </g>
                );
              }

              // Siblings Lateral Dash Link
              if (kind === 'irmao') {
                const sX = posA.x + cardW / 2;
                const sY = posA.y + cardH / 2;
                const eX = posB.x + cardW / 2;
                const eY = posB.y + cardH / 2;

                return (
                  <g
                    key={rel.id}
                    className={`transition-opacity duration-200 ${
                      isDimmed ? 'opacity-15' : isHighlighted ? 'opacity-100' : 'opacity-60'
                    }`}
                  >
                    <path
                      d={`M ${sX} ${sY} L ${eX} ${eY}`}
                      stroke="var(--graph-sibling-color)"
                      strokeWidth={isHighlighted ? 2.5 : 1.5}
                      strokeDasharray="3,3"
                      fill="none"
                    />
                  </g>
                );
              }

              // Fallback kinship
              return (
                <g
                  key={rel.id}
                  className={`transition-opacity duration-200 ${
                    isDimmed ? 'opacity-15' : isHighlighted ? 'opacity-100' : 'opacity-50'
                  }`}
                >
                  <path
                    d={`M ${startX} ${startY} L ${endX} ${endY}`}
                    stroke="var(--graph-edge-default)"
                    strokeWidth="1.5"
                    strokeDasharray="2,2"
                    fill="none"
                  />
                </g>
              );
            })}
          </svg>

          {/* CHARACTER CARDS (Draggable Nodes on Canvas) */}
          {characters.map((char) => {
            const pos = nodePositions[char.id] || { x: 0, y: 0 };
            const isSelected = selectedNodeId === char.id;
            const isHovered = hoveredNodeId === char.id;
            const isRelated = connectedFamilyIds && connectedFamilyIds.has(char.id);
            const isDimmed = connectedFamilyIds && !isRelated && !isSelected;

            const isSearchMatch =
              searchQuery.trim() !== '' &&
              char.name.toLowerCase().includes(searchQuery.toLowerCase());

            const kinships = familyAdjacency.get(char.id) || [];

            return (
              <div
                key={char.id}
                style={{
                  transform: `translate(${pos.x}px, ${pos.y}px)`,
                  width: '220px',
                  height: '95px'
                }}
                onPointerDown={(e) => handleNodeDragStart(char.id, e)}
                onMouseEnter={() => setHoveredNodeId(char.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                className={`codex-genealogy-card absolute top-0 left-0 rounded-xl bg-[var(--graph-node-bg)] border pointer-events-auto cursor-grab active:cursor-grabbing transition-all p-2.5 flex flex-col justify-between shadow-lg select-none ${
                  isSelected
                    ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/50 shadow-xl shadow-[var(--accent)]/20 z-30 scale-105'
                    : isSearchMatch
                    ? 'border-[var(--semantic-warn-fg)] ring-2 ring-[var(--semantic-warn-border)] z-25'
                    : isHovered
                    ? 'border-[var(--border-strong)] shadow-xl z-20'
                    : isRelated
                    ? 'border-[var(--accent)]/70 shadow-md z-15'
                    : isDimmed
                    ? 'border-[var(--graph-node-border)] opacity-35 z-0'
                    : 'border-[var(--graph-node-border)] hover:border-[var(--border-strong)] z-10'
                }`}
              >
                {/* Top: Avatar & Identification */}
                <div className="flex items-center gap-2.5 overflow-hidden">
                  {char.image ? (
                    <img
                      src={char.image}
                      alt={char.name}
                      className="w-11 h-11 rounded-lg object-cover border border-[var(--graph-overlay-border)] shrink-0 bg-[var(--graph-input-bg)]"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] flex items-center justify-center text-xs font-bold font-mono text-[var(--graph-text)] shrink-0">
                      {char.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="overflow-hidden flex-1 min-w-0">
                    <h4 className="text-xs font-bold text-[var(--graph-text)] truncate leading-tight">
                      {char.name}
                    </h4>
                    {char.subtitle ? (
                      <p className="text-[10px] text-[var(--graph-text-muted)] truncate italic">
                        {char.subtitle}
                      </p>
                    ) : (
                      <p className="text-[10px] text-[var(--graph-text-muted)] font-mono uppercase">
                        {char.status || 'personagem'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bottom: Kinship summary count & quick actions */}
                <div className="flex items-center justify-between pt-1.5 border-t border-[var(--graph-overlay-border)] text-[10px]">
                  <div className="flex items-center gap-1 text-[var(--graph-text-muted)] font-mono">
                    <Users size={11} className="text-[var(--accent)]" />
                    <span>
                      {kinships.length} {kinships.length === 1 ? 'laço' : 'laços'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFocusCharacterInTree(char.id);
                      }}
                      className="p-1 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
                      title="Focar árvore clássica neste personagem"
                    >
                      <GitFork size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenEntity(char.id);
                      }}
                      className="p-1 rounded text-[var(--graph-text-muted)] hover:text-[var(--accent)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
                      title="Abrir ficha do personagem"
                    >
                      <ExternalLink size={11} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* GENEALOGICAL INSPECTOR DRAWER (Side Details Card) */}
      {selectedCharacter && (
        <aside
          data-genealogy-overlay="true"
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="absolute right-2 sm:right-3 top-24 sm:top-16 bottom-2 sm:bottom-3 w-[min(20rem,calc(100%-1rem))] sm:w-80 bg-[var(--graph-overlay-bg)] backdrop-blur-md rounded-2xl border border-[var(--graph-overlay-border)] shadow-2xl p-4 flex flex-col justify-between z-40 animate-in slide-in-from-right-4 duration-200 text-[var(--graph-text)]"
        >
          <div style={{ touchAction: 'pan-y' }} className="space-y-4 overflow-y-auto overscroll-contain pr-1">
            {/* Header & Close */}
            <div className="flex items-center justify-between border-b border-[var(--graph-overlay-border)] pb-3">
              <span className="text-[10px] font-mono text-[var(--accent)] uppercase tracking-wider font-bold flex items-center gap-1">
                <Crown size={12} />
                <span>Inspeção Genealógica</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedNodeId(null)}
                className="p-1 rounded-md text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>

            {/* Character Dossier Summary */}
            <div className="flex items-center gap-3">
              {selectedCharacter.image ? (
                <img
                  src={selectedCharacter.image}
                  alt={selectedCharacter.name}
                  className="w-14 h-18 rounded-xl object-cover border border-[var(--graph-overlay-border)] shadow-md shrink-0 bg-[var(--graph-input-bg)]"
                />
              ) : (
                <div className="w-14 h-18 rounded-xl bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] flex items-center justify-center text-sm font-bold font-mono text-[var(--graph-text)] shrink-0">
                  {selectedCharacter.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-bold text-[var(--graph-text)] codex-theme-heading truncate">
                  {selectedCharacter.name}
                </h3>
                {selectedCharacter.subtitle && (
                  <p className="text-xs text-[var(--graph-text-muted)] italic truncate">
                    {selectedCharacter.subtitle}
                  </p>
                )}
                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] text-[var(--graph-text-muted)]">
                    {selectedCharacter.status}
                  </span>
                </div>
              </div>
            </div>

            {/* Relatives Breakdown List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--graph-text)]">
                <span>Laços Mapeados ({selectedCharacterKinships.length})</span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => onOpenAddModal(selectedCharacter.id)}
                    className="text-[10px] text-[var(--accent)] hover:underline flex items-center gap-0.5 cursor-pointer font-normal"
                  >
                    <Plus size={11} />
                    <span>Novo Parente</span>
                  </button>
                )}
              </div>

              {selectedCharacterKinships.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-[var(--graph-overlay-border)] text-center text-xs text-[var(--graph-text-muted)] italic">
                  Nenhum laço familiar conectado no grafo ainda.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {selectedCharacterKinships.map(({ otherId, relation }) => {
                    const relative = entityMap.get(otherId);
                    if (!relative) return null;

                    return (
                      <div
                        key={relation.id}
                        className="p-2 rounded-xl bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] flex items-center justify-between gap-2 hover:bg-[var(--graph-card-hover-bg)] transition-colors group text-xs"
                      >
                        <div
                          onClick={() => centerOnCharacter(relative.id)}
                          className="flex items-center gap-2 overflow-hidden flex-1 cursor-pointer"
                        >
                          {relative.image ? (
                            <img
                              src={relative.image}
                              alt={relative.name}
                              className="w-7 h-7 rounded-lg object-cover border border-[var(--graph-overlay-border)] shrink-0"
                            />
                          ) : (
                            <div className="w-7 h-7 rounded-lg bg-[var(--graph-card-hover-bg)] flex items-center justify-center font-mono text-[9px] text-[var(--graph-text)] shrink-0">
                              {relative.name.slice(0, 1)}
                            </div>
                          )}

                          <div className="overflow-hidden min-w-0">
                            <div className="font-semibold text-[var(--graph-text)] truncate text-xs">
                              {relative.name}
                            </div>
                            <div className="text-[10px] text-[var(--graph-text-muted)] capitalize">
                              {relation.type}
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        {!readOnly && (
                          <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => onOpenEditKinship(relation, relative.name)}
                              className="p-1 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
                              title="Editar laço"
                            >
                              <Edit2 size={11} />
                            </button>
                            {onDeleteRelation && (
                              <button
                                type="button"
                                onClick={() => onDeleteRelation(relation.id)}
                                className="p-1 rounded text-[var(--graph-text-muted)] hover:text-[var(--semantic-danger-fg)] hover:bg-[var(--semantic-danger-bg)] cursor-pointer"
                                title="Remover laço"
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="pt-3 border-t border-[var(--graph-overlay-border)] space-y-2">
            <button
              type="button"
              onClick={() => onFocusCharacterInTree(selectedCharacter.id)}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[var(--graph-card-bg)] hover:bg-[var(--graph-card-hover-bg)] border border-[var(--graph-overlay-border)] text-[var(--graph-text)] text-xs font-semibold cursor-pointer transition-colors"
            >
              <GitFork size={13} className="text-[var(--accent)]" />
              <span>Ver em Linhagem Focada</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenEntity(selectedCharacter.id)}
              className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl codex-btn-primary text-xs font-bold cursor-pointer shadow-sm"
            >
              <ExternalLink size={13} />
              <span>Abrir Ficha Completa</span>
            </button>
          </div>
        </aside>
      )}

      {/* BOTTOM LEGEND BAR */}
      <div className="codex-graph-hud absolute bottom-3 left-3 flex flex-wrap items-center gap-3 pointer-events-auto bg-[var(--graph-overlay-bg)] backdrop-blur-md p-1.5 px-3 rounded-xl border border-[var(--graph-overlay-border)] shadow-lg text-[10px] text-[var(--graph-text-muted)]">
        <span className="font-mono text-[var(--graph-text)] uppercase font-semibold">Legenda:</span>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-0.5 rounded" style={{ backgroundColor: 'var(--graph-spouse-color)' }} />
          <span>Casamento / Cônjuge</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-0.5 rounded" style={{ backgroundColor: 'var(--graph-parent-color)' }} />
          <span>Filiação (Pai/Mãe)</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-0.5 rounded" style={{ backgroundColor: 'var(--graph-sibling-color)' }} />
          <span>Irmãos</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="w-2.5 h-0.5 rounded" style={{ backgroundColor: 'var(--graph-ancestor-color)' }} />
          <span>Ancestralidade</span>
        </div>
      </div>
    </div>
  );
};
