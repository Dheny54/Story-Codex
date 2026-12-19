import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  Network,
  Plus,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ExternalLink,
  Filter,
  Share2,
  Search,
  Play,
  Pause,
  Layers,
  Settings2,
  Eye,
  EyeOff,
  Edit2,
  X,
  Sparkles,
  ArrowRight,
  Maximize2,
  Check,
  SlidersHorizontal,
  Lock,
  Link2,
  LayoutGrid
} from 'lucide-react';
import { Entity, Relation, CategoryDefinition } from '../types/codex';
import { RelationTypeSelectField } from './RelationTypeSelectField';
import { getRelationCategoryColor } from '../utils/relationTypes';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import { GraphThemeBackdrop } from './GraphThemeBackdrop';
import { ModalPortal } from './ModalPortal';

interface RelationGraphProps {
  projectId?: string;
  entities: Entity[];
  relations: Relation[];
  categories?: CategoryDefinition[];
  isAuthorMode?: boolean;
  onOpenEntity: (entityId: string) => void;
  onSaveRelation: (relation: Relation) => void;
  onDeleteRelation: (relationId: string) => void;
  readOnly?: boolean;
}

interface NodePosition {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const COLOR_PALETTE = [
  '#818cf8', '#f59e0b', '#0ea5e9', '#06b6d4', '#f43f5e', '#ec4899',
  '#10b981', '#8b5cf6', '#d946ef', '#14b8a6', '#eab308', '#6366f1',
  '#f97316', '#64748b', '#22c55e', '#a855f7', '#0284c7', '#e11d48'
];

const BUILTIN_CATEGORY_COLORS: Record<string, { color: string; name: string }> = {
  personagem: { color: '#818cf8', name: 'Personagem' },
  organizacao: { color: '#f59e0b', name: 'Organização' },
  faccao: { color: '#f59e0b', name: 'Facção' },
  lugar: { color: '#0ea5e9', name: 'Lugar' },
  pais: { color: '#06b6d4', name: 'País' },
  regiao: { color: '#14b8a6', name: 'Região' },
  objeto: { color: '#f43f5e', name: 'Item / Objeto' },
  item: { color: '#f43f5e', name: 'Item' },
  evento: { color: '#ec4899', name: 'Evento' },
  conceito: { color: '#10b981', name: 'Conceito' },
  magia: { color: '#8b5cf6', name: 'Magia' },
  tecnologia: { color: '#0284c7', name: 'Tecnologia' },
  religiao: { color: '#eab308', name: 'Religião' },
  especie: { color: '#d946ef', name: 'Espécie' },
  cultura: { color: '#f97316', name: 'Cultura' },
  idioma: { color: '#22c55e', name: 'Idioma' },
  criatura: { color: '#e11d48', name: 'Criatura' },
  outro: { color: '#94a3b8', name: 'Outro' }
};

const PRINCIPAL_CATEGORY_IDS = new Set([
  'personagem',
  'organizacao',
  'faccao',
  'lugar',
  'pais',
  'regiao',
  'objeto',
  'item',
  'evento'
]);

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

function hexToRgba(hex: string, alpha: number): string {
  let clean = hex.replace('#', '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  if (isNaN(num)) return `rgba(148, 163, 184, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Identifica se o alvo do evento pertence a uma camada sobreposta ao grafo
 * (como a barra lateral de relações ou os controles HUD), impedindo captura indevida pelo mapa.
 */
export function isEventInsideGraphOverlay(
  target: EventTarget | null,
  overlayRoot?: HTMLElement | null
): boolean {
  if (!target || typeof target !== 'object') return false;
  if (overlayRoot && typeof overlayRoot.contains === 'function') {
    try {
      if (overlayRoot.contains(target as Node)) {
        return true;
      }
    } catch {
      // ignore non-DOM mock targets
    }
  }
  const maybeEl = target as { closest?: (selector: string) => unknown };
  if (typeof maybeEl.closest === 'function') {
    if (maybeEl.closest('[data-graph-overlay="true"]')) {
      return true;
    }
  }
  return false;
}

export function shouldCanvasCaptureWheel(
  target: EventTarget | null,
  overlayRoot?: HTMLElement | null
): boolean {
  return !isEventInsideGraphOverlay(target, overlayRoot);
}

export function shouldCanvasStartPan(
  target: EventTarget | null,
  overlayRoot?: HTMLElement | null
): boolean {
  if (isEventInsideGraphOverlay(target, overlayRoot)) return false;
  const tagName = String((target as HTMLElement | null)?.tagName || '').toLowerCase();
  if (['circle', 'text', 'button', 'input', 'textarea', 'select', 'a'].includes(tagName)) {
    return false;
  }
  return true;
}

export function computeNextGraphZoom(currentZoom: number, deltaY: number): number {
  const zoomFactor = deltaY < 0 ? 1.08 : 0.92;
  return Math.min(3.5, Math.max(0.25, currentZoom * zoomFactor));
}

export function getEntityConnectedRelations(
  relations: Relation[],
  entityId: string | null,
  isAuthorMode = true
): Relation[] {
  if (!entityId) return [];
  return (relations || []).filter((r) => {
    const isConnected = r.sourceEntityId === entityId || r.targetEntityId === entityId;
    if (!isConnected) return false;
    if (!isAuthorMode && (r.isSecret || r.status === 'secreto' || r.status === 'oculto')) {
      return false;
    }
    return true;
  });
}

export const RelationGraph: React.FC<RelationGraphProps> = ({
  projectId,
  entities = [],
  relations = [],
  categories = [],
  isAuthorMode = true,
  onOpenEntity,
  onSaveRelation,
  onDeleteRelation,
  readOnly = false
}) => {
  const effectiveAuthorMode = isAuthorMode && !readOnly;
  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryPreset, setCategoryPreset] = useState<'principais' | 'todas' | 'personalizado'>('principais');
  const [categoryFilters, setCategoryFilters] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    PRINCIPAL_CATEGORY_IDS.forEach((id) => {
      initial[id] = true;
    });
    return initial;
  });

  // Link Types & Status Filters
  const [selectedRelationType, setSelectedRelationType] = useState<string>('todos');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('todos');
  const [showSecretRelations, setShowSecretRelations] = useState<boolean>(true);
  const [minIntensityFilter, setMinIntensityFilter] = useState<number>(1);

  // Modals
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [relationConfigModalOpen, setRelationConfigModalOpen] = useState(false);

  const [showLabels, setShowLabels] = useState(true);
  const [physicsActive, setPhysicsActive] = useState(true);

  // Canvas Transform state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Node Positions & Dragging
  const [nodePositions, setNodePositions] = useState<Record<string, NodePosition>>({});
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Modals & Drawers
  const [newRelationModalOpen, setNewRelationModalOpen] = useState(false);
  const [editingRelation, setEditingRelation] = useState<Relation | null>(null);
  const [relSourceId, setRelSourceId] = useState('');
  const [relTargetId, setRelTargetId] = useState('');
  const [relType, setRelType] = useState('amizade');
  const [relDesc, setRelDesc] = useState('');

  // Edit relation fields state
  const [editRelType, setEditRelType] = useState('');
  const [editRelDesc, setEditRelDesc] = useState('');
  const [editRelStatus, setEditRelStatus] = useState<Relation['status']>('ativo');
  const [editRelIntensity, setEditRelIntensity] = useState(3);
  const [editRelIsSecret, setEditRelIsSecret] = useState(false);
  const [confirmDeleteRelId, setConfirmDeleteRelId] = useState<string | null>(null);
  const [drawerRelationFilter, setDrawerRelationFilter] = useState('');

  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

  const containerRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const relationsListRef = useRef<HTMLDivElement>(null);
  const animFrameRef = useRef<number | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;
  const panStartRef = useRef(panStart);
  panStartRef.current = panStart;
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const nodeDragPendingRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    active: boolean;
    isTouch: boolean;
  } | null>(null);
  const suppressNextNodeClickRef = useRef(false);
  const panOriginRef = useRef<{ x: number; y: number } | null>(null);

  // Build complete list of available categories
  const allAvailableCategories = useMemo(() => {
    const list: { id: string; name: string; color: string }[] = [];
    const seen = new Set<string>();

    // 1. From passed custom categories
    if (categories && categories.length > 0) {
      categories.forEach((c) => {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          list.push({
            id: c.id,
            name: c.singularName || c.name || c.id,
            color: c.color || '#818cf8'
          });
        }
      });
    }

    // 2. From default built-in categories
    Object.entries(BUILTIN_CATEGORY_COLORS).forEach(([id, data]) => {
      if (!seen.has(id)) {
        seen.add(id);
        list.push({ id, name: data.name, color: data.color });
      }
    });

    // 3. From any existing entity types
    (entities || []).forEach((e) => {
      if (e.type && !seen.has(e.type)) {
        seen.add(e.type);
        const color = COLOR_PALETTE[Math.abs(hashString(e.type)) % COLOR_PALETTE.length];
        list.push({
          id: e.type,
          name: e.type.charAt(0).toUpperCase() + e.type.slice(1),
          color
        });
      }
    });

    return list;
  }, [categories, entities]);

  // Counts of entities per category in current project
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (entities || []).forEach((e) => {
      const type = e.type || 'outro';
      counts[type] = (counts[type] || 0) + 1;
    });
    return counts;
  }, [entities]);

  // Color lookup helper
  const getCategoryStyles = useCallback(
    (type: string) => {
      const found = allAvailableCategories.find((c) => c.id === type);
      const color =
        found?.color ||
        BUILTIN_CATEGORY_COLORS[type]?.color ||
        COLOR_PALETTE[Math.abs(hashString(type)) % COLOR_PALETTE.length];
      const name =
        found?.name ||
        BUILTIN_CATEGORY_COLORS[type]?.name ||
        type.charAt(0).toUpperCase() + type.slice(1);

      return {
        fill: color,
        stroke: color,
        glow: hexToRgba(color, 0.45),
        text: name
      };
    },
    [allAvailableCategories]
  );

  // Apply Presets
  const handleApplyPreset = (preset: 'principais' | 'todas' | 'personalizado') => {
    setCategoryPreset(preset);
    if (preset === 'principais') {
      const next: Record<string, boolean> = {};
      allAvailableCategories.forEach((c) => {
        next[c.id] = PRINCIPAL_CATEGORY_IDS.has(c.id);
      });
      setCategoryFilters(next);
    } else if (preset === 'todas') {
      const next: Record<string, boolean> = {};
      allAvailableCategories.forEach((c) => {
        next[c.id] = true;
      });
      setCategoryFilters(next);
    }
  };

  const handleToggleCategory = (catId: string) => {
    setCategoryPreset('personalizado');
    setCategoryFilters((prev) => ({
      ...prev,
      [catId]: prev[catId] === false ? true : false
    }));
  };

  const handleSelectAllCategories = (select: boolean) => {
    setCategoryPreset(select ? 'todas' : 'personalizado');
    const next: Record<string, boolean> = {};
    allAvailableCategories.forEach((c) => {
      next[c.id] = select;
    });
    setCategoryFilters(next);
  };

  // Wheel zoom with native non-passive listener on the graph canvas only
  // Events originating over the Slideover Inspector Drawer or HUD overlays scroll naturally without zooming the graph.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (!shouldCanvasCaptureWheel(e.target, drawerRef.current)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      setZoom((z) => computeNextGraphZoom(z, e.deltaY));
    };

    container.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleNativeWheel);
    };
  }, []);

  // Reset drawer scroll & local filter when switching selected entity
  useEffect(() => {
    setDrawerRelationFilter('');
    if (relationsListRef.current) {
      relationsListRef.current.scrollTop = 0;
    }
  }, [selectedNodeId]);

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    (entities || []).forEach((e) => map.set(e.id, e));
    return map;
  }, [entities]);

  // Node degrees (number of connections for sizing)
  const nodeDegrees = useMemo(() => {
    const deg: Record<string, number> = {};
    (relations || []).forEach((r) => {
      deg[r.sourceEntityId] = (deg[r.sourceEntityId] || 0) + 1;
      deg[r.targetEntityId] = (deg[r.targetEntityId] || 0) + 1;
    });
    return deg;
  }, [relations]);

  // Initial circular/scatter distribution for new entities
  useEffect(() => {
    const width = 900;
    const height = 600;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.38;

    setNodePositions((prev) => {
      const next: Record<string, NodePosition> = { ...prev };
      (entities || []).forEach((entity, index) => {
        if (!next[entity.id]) {
          const angle = (index / Math.max((entities || []).length, 1)) * 2 * Math.PI;
          const jitter = (Math.random() - 0.5) * 40;
          next[entity.id] = {
            x: centerX + (radius + jitter) * Math.cos(angle),
            y: centerY + (radius + jitter) * Math.sin(angle),
            vx: 0,
            vy: 0
          };
        }
      });
      return next;
    });
  }, [entities.length]);

  // Filtered nodes based on category & search
  const visibleEntities = useMemo(() => {
    return (entities || []).filter((e) => {
      const type = e.type || 'outro';
      if (categoryFilters[type] === false) return false;
      return true;
    });
  }, [entities, categoryFilters]);

  const visibleEntityIds = useMemo(() => {
    return new Set(visibleEntities.map((e) => e.id));
  }, [visibleEntities]);

  // All unique relation types found in project
  const allRelationTypes = useMemo(() => {
    const types = new Set<string>();
    (relations || []).forEach((r) => {
      if (r.type && r.type.trim()) {
        types.add(r.type.trim());
      }
    });
    return Array.from(types).sort();
  }, [relations]);

  // Count relations per type
  const relationTypeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (relations || []).forEach((r) => {
      const t = (r.type || 'conexão').toLowerCase();
      counts[t] = (counts[t] || 0) + 1;
    });
    return counts;
  }, [relations]);

  // Filtered relations based on visible nodes & connection filters
  const filteredRelations = useMemo(() => {
    return (relations || []).filter((r) => {
      if (!visibleEntityIds.has(r.sourceEntityId) || !visibleEntityIds.has(r.targetEntityId)) {
        return false;
      }
      if (
        selectedRelationType !== 'todos' &&
        (r.type || '').toLowerCase() !== selectedRelationType.toLowerCase()
      ) {
        return false;
      }
      if (
        selectedStatusFilter !== 'todos' &&
        (r.status || 'ativo').toLowerCase() !== selectedStatusFilter.toLowerCase()
      ) {
        return false;
      }
      if ((!effectiveAuthorMode || !showSecretRelations) && (r.isSecret || r.status === 'secreto' || r.status === 'oculto')) {
        return false;
      }
      if ((r.intensity ?? 3) < minIntensityFilter) {
        return false;
      }
      return true;
    });
  }, [
    relations,
    visibleEntityIds,
    selectedRelationType,
    selectedStatusFilter,
    showSecretRelations,
    minIntensityFilter,
    effectiveAuthorMode
  ]);

  // Highlight connections for hovered or selected node
  const connectedNodeIds = useMemo(() => {
    const target = hoveredNodeId || selectedNodeId;
    if (!target) return null;
    const ids = new Set<string>([target]);
    filteredRelations.forEach((r) => {
      if (r.sourceEntityId === target) ids.add(r.targetEntityId);
      if (r.targetEntityId === target) ids.add(r.sourceEntityId);
    });
    return ids;
  }, [hoveredNodeId, selectedNodeId, filteredRelations]);

  // Deduplicated connected pairs for stable harmonic relaxation
  const uniqueConnectedPairs = useMemo(() => {
    const pairs: { idA: string; idB: string }[] = [];
    const seen = new Set<string>();
    filteredRelations.forEach((r) => {
      if (!r.sourceEntityId || !r.targetEntityId || r.sourceEntityId === r.targetEntityId) return;
      const key = r.sourceEntityId < r.targetEntityId
        ? `${r.sourceEntityId}_${r.targetEntityId}`
        : `${r.targetEntityId}_${r.sourceEntityId}`;
      if (!seen.has(key)) {
        seen.add(key);
        pairs.push({ idA: r.sourceEntityId, idB: r.targetEntityId });
      }
    });
    return pairs;
  }, [filteredRelations]);

  // Force-directed Physics Simulation (Calm, stable, critically damped)
  useEffect(() => {
    if (!physicsActive) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      return;
    }

    const width = 900;
    const height = 600;
    const centerX = width / 2;
    const centerY = height / 2;

    const simulate = () => {
      setNodePositions((prev) => {
        const next: Record<string, NodePosition> = {};
        const entityList = visibleEntities;
        const count = entityList.length;
        if (count === 0) return prev;

        // Initialize positions gracefully if needed (radial layout rather than single point)
        entityList.forEach((e, idx) => {
          const existing = prev[e.id];
          if (existing && isFinite(existing.x) && isFinite(existing.y)) {
            next[e.id] = {
              x: existing.x,
              y: existing.y,
              vx: (existing.vx || 0) * 0.65, // Strong friction damping
              vy: (existing.vy || 0) * 0.65
            };
          } else {
            const angle = (idx / Math.max(1, count)) * Math.PI * 2;
            const radius = 170 + (idx % 3) * 35;
            next[e.id] = {
              x: centerX + Math.cos(angle) * radius,
              y: centerY + Math.sin(angle) * radius,
              vx: 0,
              vy: 0
            };
          }
        });

        // 1. Soft Coulomb Repulsion between all node pairs (never explodes or divides by zero)
        for (let i = 0; i < count; i++) {
          const idA = entityList[i].id;
          const posA = next[idA];
          if (!posA) continue;

          for (let j = i + 1; j < count; j++) {
            const idB = entityList[j].id;
            const posB = next[idB];
            if (!posB) continue;

            const dx = posB.x - posA.x;
            const dy = posB.y - posA.y;
            const distSq = dx * dx + dy * dy;
            const dist = Math.sqrt(distSq) || 1;

            if (dist < 260) {
              // Softened inverse-square repulsion capped strictly at 0.75px per frame
              const rep = Math.min(0.75, 450 / (distSq + 900));
              const fx = (dx / dist) * rep;
              const fy = (dy / dist) * rep;

              if (idA !== draggingNodeId) {
                posA.vx -= fx;
                posA.vy -= fy;
              }
              if (idB !== draggingNodeId) {
                posB.vx += fx;
                posB.vy += fy;
              }
            }
          }
        }

        // 2. Calm Hooke Spring between unique connected pairs (deduplicated!)
        uniqueConnectedPairs.forEach(({ idA, idB }) => {
          const posA = next[idA];
          const posB = next[idB];
          if (!posA || !posB) return;

          const dx = posB.x - posA.x;
          const dy = posB.y - posA.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const desiredDist = 135;
          const diff = dist - desiredDist;

          // Proportional gentle relaxation, capped strictly at 0.9px per frame
          const spring = Math.max(-0.9, Math.min(0.9, diff * 0.018));
          const fx = (dx / dist) * spring;
          const fy = (dy / dist) * spring;

          if (idA !== draggingNodeId) {
            posA.vx += fx;
            posA.vy += fy;
          }
          if (idB !== draggingNodeId) {
            posB.vx -= fx;
            posB.vy -= fy;
          }
        });

        // 3. Gentle center gravity, strict velocity clamping, and boundary settling
        entityList.forEach((e) => {
          if (e.id === draggingNodeId) return;
          const pos = next[e.id];
          if (!pos) return;

          // Gentle center gravity
          const dx = centerX - pos.x;
          const dy = centerY - pos.y;
          pos.vx += dx * 0.0006;
          pos.vy += dy * 0.0006;

          // Velocity clamp to prevent high speeds or sudden launches
          pos.vx = Math.max(-1.8, Math.min(1.8, pos.vx));
          pos.vy = Math.max(-1.8, Math.min(1.8, pos.vy));

          // Apply displacement
          pos.x += pos.vx;
          pos.y += pos.vy;

          // Boundary limits with velocity zeroing on contact
          if (pos.x < 55) { pos.x = 55; pos.vx = 0; }
          if (pos.x > width - 55) { pos.x = width - 55; pos.vx = 0; }
          if (pos.y < 55) { pos.y = 55; pos.vy = 0; }
          if (pos.y > height - 55) { pos.y = height - 55; pos.vy = 0; }
        });

        return { ...prev, ...next };
      });

      animFrameRef.current = requestAnimationFrame(simulate);
    };

    animFrameRef.current = requestAnimationFrame(simulate);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [physicsActive, draggingNodeId, visibleEntities, uniqueConnectedPairs]);

  useEffect(() => {
    const clearPointer = (e: PointerEvent) => {
      activePointersRef.current.delete(e.pointerId);
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      if (activePointersRef.current.size === 0) {
        nodeDragPendingRef.current = null;
        panOriginRef.current = null;
        setIsPanning(false);
        setDraggingNodeId(null);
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
    if (isEventInsideGraphOverlay(e.target, drawerRef.current)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      nodeDragPendingRef.current = null;
      panOriginRef.current = null;
      setIsPanning(false);
      setDraggingNodeId(null);
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      pinchRef.current = {
        dist,
        midX: (pts[0].x + pts[1].x) * 0.5,
        midY: (pts[0].y + pts[1].y) * 0.5,
      };
    }
  };

  // Canvas Pointer, Touch & Drag handlers (ignores interactions inside overlays/drawer)
  const handlePointerDownCanvas = (e: React.PointerEvent) => {
    if (activePointersRef.current.size >= 2) return;
    if (shouldCanvasStartPan(e.target, drawerRef.current)) {
      const nextPanStart = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
      panStartRef.current = nextPanStart;
      panOriginRef.current = { x: e.clientX, y: e.clientY };
      setPanStart(nextPanStart);
      setIsPanning(true);
    }
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent) => {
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
      const newZoom = Math.min(3.5, Math.max(0.25, prevZoom * factor));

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

    const pendingNode = nodeDragPendingRef.current;
    if (pendingNode && !pendingNode.active) {
      const dist = Math.hypot(e.clientX - pendingNode.startX, e.clientY - pendingNode.startY);
      const threshold = pendingNode.isTouch ? 9 : 3;
      if (dist > threshold) {
        pendingNode.active = true;
        setDraggingNodeId(pendingNode.id);
      }
    }

    const activeDragId = pendingNode?.active ? pendingNode.id : draggingNodeId;

    if (isPanning) {
      const nextPan = {
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      };
      panRef.current = nextPan;
      setPan(nextPan);
    } else if (activeDragId && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const mouseX = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
      const mouseY = (e.clientY - rect.top - panRef.current.y) / zoomRef.current;

      setNodePositions((prev) => ({
        ...prev,
        [activeDragId]: {
          x: mouseX,
          y: mouseY,
          vx: 0,
          vy: 0
        }
      }));
    }
  };

  const handlePointerUpCanvas = (e: React.PointerEvent) => {
    const pendingNode = nodeDragPendingRef.current;
    if (pendingNode) {
      if (!pendingNode.active && !isEventInsideGraphOverlay(e.target, drawerRef.current)) {
        suppressNextNodeClickRef.current = true;
        setSelectedNodeId((prev) => (prev === pendingNode.id ? null : pendingNode.id));
        window.setTimeout(() => {
          suppressNextNodeClickRef.current = false;
        }, 350);
      }
      nodeDragPendingRef.current = null;
    } else if (
      panOriginRef.current &&
      activePointersRef.current.size <= 1 &&
      !isEventInsideGraphOverlay(e.target, drawerRef.current)
    ) {
      const moveDist = Math.hypot(
        e.clientX - panOriginRef.current.x,
        e.clientY - panOriginRef.current.y
      );
      if (moveDist < 6) {
        setSelectedNodeId(null);
      }
    }

    panOriginRef.current = null;
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setIsPanning(false);
      setDraggingNodeId(null);
    }
  };

  const handleOrganizeRadial = () => {
    const width = 900;
    const height = 600;
    const centerX = width / 2;
    const centerY = height / 2;
    const list = visibleEntities;
    const count = list.length;
    const radius = Math.min(width, height) * 0.35;

    setNodePositions((prev) => {
      const next: Record<string, NodePosition> = { ...prev };
      list.forEach((entity, index) => {
        const angle = (index / Math.max(count, 1)) * 2 * Math.PI - Math.PI / 2;
        next[entity.id] = {
          x: centerX + radius * Math.cos(angle),
          y: centerY + radius * Math.sin(angle),
          vx: 0,
          vy: 0
        };
      });
      return next;
    });
  };

  // Relation Creation
  const handleCreateRelation = () => {
    if (readOnly) return;
    if (!relSourceId || !relTargetId || relSourceId === relTargetId) {
      return;
    }

    const cleanType = (relType || '').trim() || 'amizade';

    const newRel: Relation = {
      id: `rel_${Date.now()}`,
      projectId: projectId || entities[0]?.projectId || 'proj_default',
      sourceEntityId: relSourceId,
      targetEntityId: relTargetId,
      type: cleanType,
      description: relDesc.trim(),
      status: 'ativo',
      intensity: 3
    };

    onSaveRelation(newRel);
    setNewRelationModalOpen(false);
    setRelDesc('');
  };

  // Relation Editing
  const handleOpenEditRelation = (rel: Relation) => {
    if (readOnly) return;
    setEditingRelation(rel);
    setEditRelType(rel.type || 'amizade');
    setEditRelDesc(rel.description || '');
    setEditRelStatus(rel.status || 'ativo');
    setEditRelIntensity(rel.intensity ?? 3);
    setEditRelIsSecret(Boolean(rel.isSecret));
  };

  const handleSaveEditedRelation = () => {
    if (readOnly || !editingRelation) return;
    const cleanType = (editRelType || '').trim() || 'amizade';
    const updated: Relation = {
      ...editingRelation,
      type: cleanType,
      description: editRelDesc.trim(),
      status: editRelStatus,
      intensity: editRelIntensity,
      isSecret: editRelIsSecret
    };

    onSaveRelation(updated);
    setEditingRelation(null);
  };

  // Selected Entity for Drawer
  const selectedEntity = selectedNodeId ? entityMap.get(selectedNodeId) : null;
  const selectedEntityRelations = useMemo(
    () => getEntityConnectedRelations(relations, selectedNodeId, effectiveAuthorMode),
    [selectedNodeId, relations, effectiveAuthorMode]
  );

  const displayedDrawerRelations = useMemo(() => {
    const q = drawerRelationFilter.trim().toLowerCase();
    if (!q || !selectedEntity) return selectedEntityRelations;
    return selectedEntityRelations.filter((rel) => {
      const otherId =
        rel.sourceEntityId === selectedEntity.id ? rel.targetEntityId : rel.sourceEntityId;
      const otherName = (entityMap.get(otherId)?.name || '').toLowerCase();
      return (
        otherName.includes(q) ||
        (rel.type || '').toLowerCase().includes(q) ||
        (rel.description || '').toLowerCase().includes(q)
      );
    });
  }, [selectedEntityRelations, drawerRelationFilter, selectedEntity, entityMap]);

  // Categories filtered for the modal search
  const modalFilteredCategories = useMemo(() => {
    if (!categorySearchQuery) return allAvailableCategories;
    const q = categorySearchQuery.toLowerCase();
    return allAvailableCategories.filter((c) => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q));
  }, [allAvailableCategories, categorySearchQuery]);

  return (
    <div className="h-full min-h-0 flex flex-col p-2.5 sm:p-5 max-w-7xl mx-auto gap-2 sm:gap-4">
      {/* Top Header */}
      <div className="shrink-0 flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-3 border-b border-[var(--border-color)] pb-2 sm:pb-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="hidden sm:flex text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider items-center gap-1.5">
              <Sparkles size={13} className="text-[var(--accent)]" />
              <span>Grafo Narrativo Interativo</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-bold text-[var(--text-primary)] codex-theme-heading flex items-center gap-2">
              <Network size={20} className="text-[var(--accent)] sm:w-[22px] sm:h-[22px]" />
              <span>Mapa de Relações</span>
            </h1>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setRelSourceId(selectedNodeId || entities[0]?.id || '');
                setRelTargetId(entities[1]?.id || '');
                setNewRelationModalOpen(true);
              }}
              className="sm:hidden flex items-center gap-1 px-2.5 py-1.5 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs shrink-0"
            >
              <Plus size={14} />
              <span>Nova</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Preset Selector */}
          <div className="flex flex-wrap items-center bg-[var(--bg-secondary)] p-0.5 sm:p-1 rounded-lg border border-[var(--border-color)] text-xs max-w-full">
            <span className="hidden sm:inline px-2 text-[var(--text-muted)] font-medium text-[11px]">Preset:</span>
            <button
              type="button"
              onClick={() => handleApplyPreset('principais')}
              className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer transition-all ${
                categoryPreset === 'principais'
                  ? 'codex-btn-primary shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Principais
            </button>
            <button
              type="button"
              onClick={() => handleApplyPreset('todas')}
              className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer transition-all ${
                categoryPreset === 'todas'
                  ? 'codex-btn-primary shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => setCategoryModalOpen(true)}
              className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-semibold cursor-pointer transition-all ${
                categoryPreset === 'personalizado'
                  ? 'codex-btn-primary shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
              title="Configurar categorias visíveis"
            >
              <Settings2 size={12} />
              <span>Categorias</span>
            </button>
          </div>

          {/* Relation Types Config Button */}
          <button
            type="button"
            onClick={() => setRelationConfigModalOpen(true)}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg border text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors ${
              selectedRelationType !== 'todos' || selectedStatusFilter !== 'todos' || !showSecretRelations
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                : 'border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Configurar tipos e filtros de ligações"
          >
            <SlidersHorizontal size={13} />
            <span>Ligações ({filteredRelations.length})</span>
          </button>

          {/* New Connection Button (Desktop/Tablet) */}
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setRelSourceId(selectedNodeId || entities[0]?.id || '');
                setRelTargetId(entities[1]?.id || '');
                setNewRelationModalOpen(true);
              }}
              className="hidden sm:flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
            >
              <Plus size={14} />
              <span>Nova Relação</span>
            </button>
          )}
        </div>
      </div>

      {/* Theme-Adaptive Graph Stage */}
      <div
        ref={containerRef}
        onPointerDownCapture={handleCanvasPointerDownCapture}
        onPointerDown={handlePointerDownCanvas}
        onPointerMove={handlePointerMoveCanvas}
        onPointerUp={handlePointerUpCanvas}
        onPointerCancel={handlePointerUpCanvas}
        style={{ overscrollBehavior: 'none' }}
        className="codex-graph-stage relative w-full flex-1 min-h-0 lg:max-h-[680px] rounded-xl border border-[var(--border-color)] bg-[var(--graph-canvas-bg)] overflow-hidden select-none cursor-grab active:cursor-grabbing shadow-inner"
      >
        <GraphThemeBackdrop />

        {/* Graph HUD Controls: Search, Type Filters, Physics, Zoom */}
        <div
          data-graph-overlay="true"
          className="absolute top-2 left-2 right-2 sm:top-3 sm:left-3 sm:right-3 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 z-10 pointer-events-none"
        >
          {/* Left HUD: Search & Category Chips */}
          <div className="codex-graph-hud flex flex-wrap items-center gap-2 pointer-events-auto bg-[var(--graph-overlay-bg)] backdrop-blur-md p-1 px-1.5 sm:p-1.5 sm:px-2 rounded-lg border border-[var(--graph-overlay-border)] shadow-lg text-xs cursor-default">
            <div className="flex items-center gap-1 px-2 py-1 rounded bg-[var(--graph-input-bg)] border border-[var(--graph-overlay-border)] text-[var(--graph-text)]">
              <Search size={12} className="text-[var(--graph-text-muted)]" />
              <input
                type="text"
                data-spellcheck-ignore="true"
                placeholder="Buscar no grafo..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-transparent text-xs text-[var(--graph-text)] placeholder:text-[var(--graph-text-muted)] focus:outline-none w-28 sm:w-36"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] cursor-pointer"
                >
                  <X size={11} />
                </button>
              )}
            </div>

            {/* Quick Category Filter Chips */}
            <div className="hidden lg:flex items-center gap-1 pl-1 border-l border-[var(--graph-overlay-border)] max-w-md overflow-x-auto py-0.5">
              {allAvailableCategories.slice(0, 7).map((cat) => {
                const active = categoryFilters[cat.id] !== false;
                const count = categoryCounts[cat.id] || 0;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleToggleCategory(cat.id)}
                    style={{
                      borderColor: active ? cat.color : 'transparent',
                      backgroundColor: active ? `${cat.color}22` : 'transparent',
                      color: active ? cat.color : 'var(--graph-text-muted)'
                    }}
                    className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border cursor-pointer transition-all whitespace-nowrap flex items-center gap-1"
                    title={`${cat.name} (${count} entidades)`}
                  >
                    <span>{cat.name.slice(0, 5)}</span>
                    {count > 0 && <span className="opacity-70 text-[9px]">({count})</span>}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="px-2 py-0.5 rounded text-[10px] font-mono text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] cursor-pointer transition-all"
              >
                +Todas
              </button>
            </div>
          </div>

          {/* Right HUD: Graph Options & Zoom */}
          <div className="codex-graph-hud flex items-center gap-1.5 pointer-events-auto bg-[var(--graph-overlay-bg)] backdrop-blur-md p-1.5 rounded-lg border border-[var(--graph-overlay-border)] shadow-lg text-xs">
            {/* Physics Toggle */}
            <button
              type="button"
              onClick={() => setPhysicsActive((p) => !p)}
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                physicsActive
                  ? 'text-[var(--semantic-success-fg)] bg-[var(--semantic-success-bg)]'
                  : 'text-[var(--graph-text-muted)] hover:text-[var(--graph-text)]'
              }`}
              title={physicsActive ? 'Pausar simulação de física' : 'Ativar simulação de física'}
            >
              {physicsActive ? <Pause size={13} /> : <Play size={13} />}
            </button>

            {/* Labels Toggle */}
            <button
              type="button"
              onClick={() => setShowLabels((l) => !l)}
              className={`p-1.5 rounded cursor-pointer transition-colors ${
                showLabels ? 'text-[var(--accent)] bg-[var(--accent)]/10' : 'text-[var(--graph-text-muted)] hover:text-[var(--graph-text)]'
              }`}
              title={showLabels ? 'Ocultar rótulos de texto' : 'Exibir rótulos de texto'}
            >
              {showLabels ? <Eye size={13} /> : <EyeOff size={13} />}
            </button>

            <div className="h-4 w-[1px] bg-[var(--graph-overlay-border)] mx-0.5" />

            {/* Zoom Controls */}
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, z - 0.15))}
              className="p-1.5 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
              title="Diminuir Zoom"
            >
              <ZoomOut size={13} />
            </button>
            <span className="text-[10px] font-mono text-[var(--graph-text-muted)] w-8 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.5, z + 0.15))}
              className="p-1.5 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
              title="Aumentar Zoom"
            >
              <ZoomIn size={13} />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="p-1.5 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
              title="Resetar visão central"
            >
              <RotateCcw size={13} />
            </button>
            <button
              type="button"
              onClick={handleOrganizeRadial}
              className="p-1.5 rounded text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer"
              title="Reorganizar nós em círculo ordenado"
            >
              <LayoutGrid size={13} />
            </button>
          </div>
        </div>

        {/* SVG Graph Canvas */}
        <svg className="w-full h-full" style={{ touchAction: 'none' }}>
          <defs>
            {/* Theme-Adaptive Grid Pattern */}
            <pattern id="obsidian-dots" x="0" y="0" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="var(--graph-grid-dot)" />
            </pattern>

            {/* Glowing marker arrow */}
            <marker
              id="arrowhead"
              viewBox="0 0 10 10"
              refX="18"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--graph-text-muted)" />
            </marker>
          </defs>

          {/* Dot grid background */}
          <rect width="100%" height="100%" fill="url(#obsidian-dots)" />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* 1. EDGES / RELATIONS */}
            {filteredRelations.map((rel) => {
              const posA = nodePositions[rel.sourceEntityId];
              const posB = nodePositions[rel.targetEntityId];
              if (!posA || !posB) return null;

              const isHighlighted =
                connectedNodeIds?.has(rel.sourceEntityId) && connectedNodeIds?.has(rel.targetEntityId);
              const isDimmed = connectedNodeIds !== null && !isHighlighted;

              const midX = (posA.x + posB.x) / 2;
              const midY = (posA.y + posB.y) / 2;

              return (
                <g
                  key={rel.id}
                  className={readOnly ? 'group' : 'cursor-pointer group'}
                  onClick={(e) => {
                    if (readOnly) return;
                    e.stopPropagation();
                    handleOpenEditRelation(rel);
                  }}
                >
                  {/* Invisible thick line for easy hovering & clicking */}
                  <line
                    x1={posA.x}
                    y1={posA.y}
                    x2={posB.x}
                    y2={posB.y}
                    stroke="transparent"
                    strokeWidth="14"
                  />

                  {/* Visible Edge Line */}
                  <line
                    x1={posA.x}
                    y1={posA.y}
                    x2={posB.x}
                    y2={posB.y}
                    stroke={
                      isHighlighted
                        ? 'var(--accent)'
                        : isDimmed
                        ? 'var(--graph-edge-muted)'
                        : rel.isSecret
                        ? 'var(--semantic-warn-fg)'
                        : rel.status === 'rompido'
                        ? 'var(--semantic-danger-fg)'
                        : `${getRelationCategoryColor(rel.type)}99`
                    }
                    strokeWidth={
                      isHighlighted ? 2.5 : Math.max(1.2, (rel.intensity ?? 3) * 0.55)
                    }
                    strokeOpacity={isDimmed ? 0.35 : isHighlighted ? 1 : 0.8}
                    strokeDasharray={rel.isSecret ? '4 4' : rel.status === 'rompido' ? '2 3' : 'none'}
                    className="transition-colors duration-200"
                  />

                  {/* Relation Label Pill */}
                  {showLabels && (
                    <g
                      transform={`translate(${midX}, ${midY})`}
                      className={`transition-opacity duration-200 ${
                        isHighlighted ? 'opacity-100' : isDimmed ? 'opacity-20' : 'opacity-85 group-hover:opacity-100'
                      }`}
                    >
                      {(() => {
                        const relColor = getRelationCategoryColor(rel.type);
                        const labelText = (rel.type || 'ligação').toUpperCase();
                        const pillWidth = Math.max(54, labelText.length * 6.5 + 14);
                        return (
                          <>
                            <rect
                              x={-pillWidth / 2}
                              y="-9"
                              width={pillWidth}
                              height="18"
                              rx="5"
                              fill="var(--graph-overlay-bg)"
                              stroke={isHighlighted ? 'var(--accent)' : `${relColor}88`}
                              strokeWidth={isHighlighted ? '1.3' : '0.9'}
                            />
                            <text
                              textAnchor="middle"
                              y="3.5"
                              fontSize="8"
                              fontWeight="600"
                              fill={isHighlighted ? 'var(--graph-text)' : rel.isSecret ? 'var(--semantic-warn-fg)' : relColor}
                              className="font-mono uppercase pointer-events-none"
                            >
                              {labelText}
                            </text>
                          </>
                        );
                      })()}
                    </g>
                  )}
                </g>
              );
            })}

            {/* 2. NODES */}
            {visibleEntities.map((entity) => {
              const pos = nodePositions[entity.id] || { x: 450, y: 300 };
              const styles = getCategoryStyles(entity.type || 'outro');
              const degree = nodeDegrees[entity.id] || 0;
              const radius = 7 + Math.min(degree * 2.2, 18);

              const isHovered = hoveredNodeId === entity.id;
              const isSelected = selectedNodeId === entity.id;
              const isMatch =
                searchQuery && entity.name.toLowerCase().includes(searchQuery.toLowerCase());
              const isConnected = connectedNodeIds?.has(entity.id);
              const isDimmed = connectedNodeIds !== null && !isConnected;

              return (
                <g
                  key={entity.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onPointerDown={(e) => {
                    if (activePointersRef.current.size >= 2) return;
                    e.stopPropagation();
                    nodeDragPendingRef.current = {
                      id: entity.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      active: false,
                      isTouch: e.pointerType !== 'mouse',
                    };
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredNodeId(entity.id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredNodeId(null);
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (suppressNextNodeClickRef.current) {
                      suppressNextNodeClickRef.current = false;
                      return;
                    }
                    setSelectedNodeId((prev) => (prev === entity.id ? null : entity.id));
                  }}
                  className="cursor-pointer group"
                >
                  {/* Generous invisible hit target for comfortable touch tapping */}
                  <circle r={Math.max(24, radius + 14)} fill="transparent" />

                  {/* Outer Glow Halo */}
                  {(isHovered || isSelected || isMatch) && (
                    <circle
                      r={radius + 8}
                      fill={styles.glow}
                      className="animate-pulse"
                    />
                  )}

                  {/* Base Circle */}
                  <circle
                    r={radius}
                    fill={styles.fill}
                    stroke={isSelected || isMatch ? 'var(--graph-text)' : styles.stroke}
                    strokeWidth={isSelected || isMatch ? 2.5 : 1.5}
                    opacity={isDimmed ? 0.2 : 1}
                    className="transition-all duration-200"
                  />

                  {/* Center Dot */}
                  <circle
                    r={Math.max(2, radius * 0.3)}
                    fill="var(--graph-canvas-bg)"
                    opacity={isDimmed ? 0.2 : 0.85}
                  />

                  {/* Text Label */}
                  {showLabels && (
                    <g
                      transform={`translate(0, ${radius + 12})`}
                      opacity={isDimmed ? 0.25 : 1}
                      className="pointer-events-none transition-opacity duration-200"
                    >
                      <text
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight={isSelected || isHovered || isMatch ? 'bold' : '500'}
                        fill={isSelected || isHovered || isMatch ? 'var(--graph-text)' : 'var(--graph-text)'}
                        style={{
                          paintOrder: 'stroke',
                          stroke: 'var(--graph-canvas-bg)',
                          strokeWidth: 3,
                          strokeLinejoin: 'round'
                        }}
                        className="select-none tracking-tight"
                      >
                        {entity.name}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Bottom Status Pill */}
        <div
          data-graph-overlay="true"
          className="codex-graph-hud absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] text-[10px] font-mono text-[var(--graph-text-muted)] bg-[var(--graph-overlay-bg)] backdrop-blur-md px-2.5 sm:px-3 py-1.5 rounded-lg border border-[var(--graph-overlay-border)] flex flex-wrap items-center gap-2 sm:gap-3"
        >
          <span>{visibleEntities.length} entidades visíveis</span>
          <span>•</span>
          <span>{filteredRelations.length} de {relations.length} conexões</span>
          <span className="hidden sm:inline">•</span>
          <span className="hidden sm:inline">Scroll para zoom (bloqueia rolagem da página)</span>
        </div>

        {/* Slideover Inspector Drawer (isolated scroll & pointer events) */}
        {selectedEntity && (
          <aside
            ref={drawerRef}
            data-graph-overlay="true"
            aria-label={`Relações de ${selectedEntity.name}`}
            onWheel={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
            className="absolute top-0 right-0 bottom-0 w-[min(21rem,calc(100%-0.5rem))] sm:w-88 bg-[var(--graph-overlay-bg)] backdrop-blur-xl border-l border-[var(--graph-overlay-border)] shadow-2xl flex flex-col h-full min-h-0 overflow-hidden z-20 animate-slideLeft text-[var(--graph-text)] cursor-default select-text"
          >
            {/* Fixed Top Header & Quick Controls */}
            <div className="shrink-0 p-2.5 sm:p-4 pb-2 sm:pb-3 space-y-2 sm:space-y-3 border-b border-[var(--graph-overlay-border)]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span
                    style={{
                      backgroundColor: `${getCategoryStyles(selectedEntity.type).fill}28`,
                      color: getCategoryStyles(selectedEntity.type).stroke,
                      borderColor: getCategoryStyles(selectedEntity.type).stroke
                    }}
                    className="inline-block px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider border font-bold"
                  >
                    {getCategoryStyles(selectedEntity.type).text}
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-[var(--graph-text)] codex-theme-heading mt-1.5 break-words leading-snug">
                    {selectedEntity.name}
                  </h3>
                  {selectedEntity.subtitle && (
                    <p className="text-xs text-[var(--graph-text-muted)] mt-0.5 break-words">
                      {selectedEntity.subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="p-2 -mr-1 rounded-md text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] hover:bg-[var(--graph-card-hover-bg)] cursor-pointer shrink-0"
                  title="Fechar painel lateral"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Quick Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenEntity(selectedEntity.id)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
                >
                  <ExternalLink size={13} />
                  <span>Abrir Ficha Completa</span>
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setRelSourceId(selectedEntity.id);
                      setRelTargetId('');
                      setNewRelationModalOpen(true);
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--graph-overlay-border)] hover:bg-[var(--graph-card-hover-bg)] text-[var(--graph-text)] text-xs font-medium cursor-pointer shrink-0"
                    title="Conectar a outra entidade"
                  >
                    <Plus size={14} />
                    <span>Relação</span>
                  </button>
                )}
              </div>

              {/* List Header & Optional Quick Filter */}
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between text-xs text-[var(--graph-text)] font-semibold">
                  <span>Relações Conectadas ({selectedEntityRelations.length})</span>
                  {!readOnly && (
                    <span className="text-[10px] font-mono text-[var(--graph-text-muted)]">Clique para editar</span>
                  )}
                </div>

                {selectedEntityRelations.length > 4 && (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--graph-input-bg)] border border-[var(--graph-overlay-border)]">
                    <Search size={11} className="text-[var(--graph-text-muted)] shrink-0" />
                    <input
                      type="text"
                      data-spellcheck-ignore="true"
                      value={drawerRelationFilter}
                      onChange={(e) => setDrawerRelationFilter(e.target.value)}
                      placeholder="Filtrar relações desta ficha..."
                      className="flex-1 bg-transparent text-[11px] text-[var(--graph-text)] placeholder:text-[var(--graph-text-muted)] focus:outline-none"
                    />
                    {drawerRelationFilter && (
                      <button
                        type="button"
                        onClick={() => setDrawerRelationFilter('')}
                        className="text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] cursor-pointer"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Dedicated Scrollable Relations List */}
            <div
              ref={relationsListRef}
              role="region"
              aria-label="Lista de relações conectadas"
              tabIndex={0}
              style={{ overscrollBehavior: 'contain', touchAction: 'pan-y' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 pt-3 pb-5 space-y-2 focus:outline-none"
            >
              {selectedEntityRelations.length === 0 ? (
                <div className="text-xs text-[var(--graph-text-muted)] py-6 text-center italic">
                  Nenhuma conexão cadastrada para esta entidade.
                </div>
              ) : displayedDrawerRelations.length === 0 ? (
                <div className="text-xs text-[var(--graph-text-muted)] py-6 text-center italic">
                  Nenhuma relação corresponde ao filtro aplicado.
                </div>
              ) : (
                displayedDrawerRelations.map((rel) => {
                  const isSource = rel.sourceEntityId === selectedEntity.id;
                  const otherId = isSource ? rel.targetEntityId : rel.sourceEntityId;
                  const other = entityMap.get(otherId);
                  const relColor = getRelationCategoryColor(rel.type);

                  return (
                    <div
                      key={rel.id}
                      onClick={() => {
                        if (readOnly) return;
                        setConfirmDeleteRelId(null);
                        handleOpenEditRelation(rel);
                      }}
                      className={`p-3 rounded-lg bg-[var(--graph-card-bg)] border border-[var(--graph-overlay-border)] transition-all space-y-1.5 group ${
                        readOnly
                          ? ''
                          : 'hover:bg-[var(--graph-card-hover-bg)] hover:border-[var(--accent)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span
                            className="text-[10px] font-mono text-[var(--graph-text-muted)] shrink-0"
                            title={isSource ? 'Origem → Destino' : 'Destino ← Origem'}
                          >
                            {isSource ? '→' : '←'}
                          </span>
                          <span className="text-xs font-semibold text-[var(--graph-text)] group-hover:text-[var(--accent)] transition-colors break-words">
                            {other?.name || 'Entidade desconhecida'}
                          </span>
                          {rel.isSecret && (
                            <span className="text-[10px] text-[var(--semantic-warn-fg)] bg-[var(--semantic-warn-bg)] border border-[var(--semantic-warn-border)] px-1.5 py-0.5 rounded font-mono shrink-0">
                              Secreto
                            </span>
                          )}
                        </div>
                        <span
                          className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border shrink-0"
                          style={{
                            color: relColor,
                            borderColor: `${relColor}40`,
                            backgroundColor: `${relColor}15`,
                          }}
                        >
                          {rel.type}
                        </span>
                      </div>

                      {rel.description && (
                        <p className="text-[11px] text-[var(--graph-text-muted)] leading-relaxed whitespace-pre-wrap break-words">
                          {rel.description}
                        </p>
                      )}

                      <div className="pt-1 flex items-center justify-between gap-2 text-[10px] text-[var(--graph-text-muted)]">
                        {!readOnly ? (
                          <span className="group-hover:text-[var(--graph-text)] transition-colors">
                            Editar relação
                          </span>
                        ) : (
                          <span />
                        )}
                        {other && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenEntity(other.id);
                            }}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--graph-card-bg)] hover:bg-[var(--graph-card-hover-bg)] text-[var(--graph-text-muted)] hover:text-[var(--graph-text)] transition-colors cursor-pointer"
                            title={`Abrir ficha de ${other.name}`}
                          >
                            <span>Abrir ficha</span>
                            <ExternalLink size={10} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        )}
      </div>

      {/* MODAL: CONFIGURAR TODAS AS CATEGORIAS */}
      {categoryModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="codex-modal border rounded-xl shadow-2xl max-w-lg w-full p-4 sm:p-5 space-y-4 max-h-[min(85dvh,calc(100dvh-1.5rem))] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <Layers className="text-[var(--accent)]" size={20} />
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                    Configurar Categorias do Grafo
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Ative ou desative qualquer tipo de elemento no mapa de relações.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Quick Presets and Search */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyPreset('principais')}
                  className="flex-1 py-1.5 px-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-all text-center"
                >
                  Preset: Apenas Principais
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAllCategories(true)}
                  className="py-1.5 px-3 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer transition-all"
                >
                  Marcar Todas
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectAllCategories(false)}
                  className="py-1.5 px-3 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] text-xs font-semibold text-[var(--text-muted)] cursor-pointer transition-all"
                >
                  Desmarcar
                </button>
              </div>

              <div className="relative">
                <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  placeholder="Filtrar categorias..."
                  value={categorySearchQuery}
                  onChange={(e) => setCategorySearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            {/* Categories List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 max-h-80">
              {modalFilteredCategories.map((cat) => {
                const isChecked = categoryFilters[cat.id] !== false;
                const count = categoryCounts[cat.id] || 0;

                return (
                  <label
                    key={cat.id}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-[var(--border-color)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleToggleCategory(cat.id)}
                        className="rounded border-[var(--border-color)] text-[var(--accent)] focus:ring-0 cursor-pointer"
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full flex-shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {cat.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">
                        {count} {count === 1 ? 'entidade' : 'entidades'}
                      </span>
                      {PRINCIPAL_CATEGORY_IDS.has(cat.id) && (
                        <span className="text-[9px] font-mono uppercase bg-[var(--bg-secondary)] px-1.5 py-0.5 rounded text-[var(--text-muted)] border border-[var(--border-color)]">
                          Principal
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--border-color)]">
              <span className="text-xs text-[var(--text-muted)]">
                {visibleEntities.length} entidades ativas no grafo
              </span>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="px-4 py-2 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
              >
                Concluir
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL: CONFIGURAR TIPOS DE LIGAÇÃO */}
      {relationConfigModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="codex-modal border rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="text-[var(--accent)]" size={20} />
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                    Filtros e Tipos de Ligações
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Controle quais tipos de conexões narrativas devem ser exibidas.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRelationConfigModalOpen(false)}
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Type filter */}
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1.5">
                  Tipo de Ligação:
                </label>
                <select
                  value={selectedRelationType}
                  onChange={(e) => setSelectedRelationType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="todos">Todos os Tipos de Ligação ({relations.length})</option>
                  {allRelationTypes.map((t) => (
                    <option key={t} value={t}>
                      {t.charAt(0).toUpperCase() + t.slice(1)} ({relationTypeCounts[t.toLowerCase()] || 0})
                    </option>
                  ))}
                </select>
              </div>

              {/* Status filter */}
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1.5">
                  Status da Relação:
                </label>
                <select
                  value={selectedStatusFilter}
                  onChange={(e) => setSelectedStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="todos">Todos os Status</option>
                  <option value="ativo">Apenas Ativos</option>
                  <option value="rompido">Apenas Rompidos / Inimizades</option>
                  <option value="historico">Apenas Históricos / Passados</option>
                  {effectiveAuthorMode && <option value="secreto">Apenas Segredos</option>}
                </select>
              </div>

              {/* Min intensity */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-[var(--text-secondary)]">
                    Intensidade Mínima:
                  </label>
                  <span className="font-mono text-[var(--accent)] font-bold">
                    {minIntensityFilter} / 5
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={minIntensityFilter}
                  onChange={(e) => setMinIntensityFilter(Number(e.target.value))}
                  className="w-full accent-[var(--accent)] cursor-pointer"
                />
              </div>

              {/* Secret relations toggle */}
              {effectiveAuthorMode && (
                <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSecretRelations}
                    onChange={(e) => setShowSecretRelations(e.target.checked)}
                    className="rounded border-[var(--border-color)] text-[var(--accent)] focus:ring-0 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-semibold text-[var(--text-primary)] block">
                      Exibir Ligações Secretas
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] block">
                      Linhas tracejadas em amarelo para conspirações e pactos ocultos.
                    </span>
                  </div>
                </label>
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => {
                  setSelectedRelationType('todos');
                  setSelectedStatusFilter('todos');
                  setShowSecretRelations(true);
                  setMinIntensityFilter(1);
                }}
                className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
              >
                Resetar Filtros
              </button>
              <button
                type="button"
                onClick={() => setRelationConfigModalOpen(false)}
                className="px-4 py-2 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
              >
                Aplicar Filtros
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL: NOVA RELAÇÃO */}
      {!readOnly && newRelationModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="codex-modal border rounded-xl shadow-2xl max-w-md w-full p-4 sm:p-5 space-y-4 max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <Plus className="text-[var(--accent)]" size={20} />
                <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                  Criar Nova Conexão no Grafo
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setNewRelationModalOpen(false)}
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Origem:
                </label>
                <select
                  value={relSourceId}
                  onChange={(e) => setRelSourceId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">Selecione...</option>
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Destino:
                </label>
                <select
                  value={relTargetId}
                  onChange={(e) => setRelTargetId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">Selecione...</option>
                  {entities.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.type})
                    </option>
                  ))}
                </select>
              </div>

              <RelationTypeSelectField
                value={relType}
                onChange={setRelType}
                label="Tipo de Ligação:"
              />

              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Descrição ou Contexto Narrativo:
                </label>
                <textarea
                  rows={3}
                  spellCheck={nativeSpellCheckAttr}
                  lang={spellcheckLangAttr}
                  placeholder="Como essas entidades se relacionam ou influenciam a trama..."
                  value={relDesc}
                  onChange={(e) => setRelDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setNewRelationModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleCreateRelation}
                className="px-4 py-2 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
              >
                Criar Conexão
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}

      {/* MODAL: EDITAR RELAÇÃO EXISTENTE */}
      {!readOnly && editingRelation && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="codex-modal border rounded-xl shadow-2xl max-w-md w-full p-4 sm:p-5 space-y-4 max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2">
                <Edit2 className="text-[var(--accent)]" size={18} />
                <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                  Editar Relação
                </h3>
              </div>
              <div className="flex items-center gap-1">
                {confirmDeleteRelId === editingRelation.id ? (
                  <div className="flex items-center gap-1 bg-[var(--semantic-danger-bg)] border border-[var(--semantic-danger-border)] rounded-lg px-2 py-1">
                    <span className="text-[11px] text-[var(--semantic-danger-fg)] font-semibold">Remover?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteRelation(editingRelation.id);
                        setConfirmDeleteRelId(null);
                        setEditingRelation(null);
                      }}
                      className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteRelId(null)}
                      className="px-1.5 py-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] text-[10px] cursor-pointer"
                    >
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteRelId(editingRelation.id)}
                    className="p-1.5 rounded-md text-[var(--semantic-danger-fg)] hover:bg-[var(--semantic-danger-bg)] cursor-pointer transition-colors"
                    title="Excluir Relação"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteRelId(null);
                    setEditingRelation(null);
                  }}
                  className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] flex items-center justify-between">
                <div className="font-semibold text-[var(--text-primary)]">
                  {entityMap.get(editingRelation.sourceEntityId)?.name || 'Origem'}
                </div>
                <ArrowRight size={14} className="text-[var(--accent)]" />
                <div className="font-semibold text-[var(--text-primary)]">
                  {entityMap.get(editingRelation.targetEntityId)?.name || 'Destino'}
                </div>
              </div>

              <RelationTypeSelectField
                value={editRelType}
                onChange={setEditRelType}
                label="Tipo de Relação:"
              />

              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Descrição / Contexto:
                </label>
                <textarea
                  rows={3}
                  spellCheck={nativeSpellCheckAttr}
                  lang={spellcheckLangAttr}
                  value={editRelDesc}
                  onChange={(e) => setEditRelDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                    Status:
                  </label>
                  <select
                    value={editRelStatus}
                    onChange={(e) => setEditRelStatus(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="rompido">Rompido / Em conflito</option>
                    <option value="historico">Histórico / Passado</option>
                    <option value="secreto">Secreto / Clandestino</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-[var(--text-secondary)]">
                      Intensidade:
                    </label>
                    <span className="font-mono text-[var(--accent)] font-bold">
                      {editRelIntensity} / 5
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="5"
                    value={editRelIntensity}
                    onChange={(e) => setEditRelIntensity(Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer mt-2"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editRelIsSecret}
                  onChange={(e) => setEditRelIsSecret(e.target.checked)}
                  className="rounded border-[var(--border-color)] text-[var(--accent)] focus:ring-0 cursor-pointer"
                />
                <span className="text-xs text-[var(--text-primary)]">
                  Marcar como Segredo do Autor (ocultar de leitores casuais)
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setEditingRelation(null)}
                className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEditedRelation}
                className="px-4 py-2 rounded-lg codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
              >
                Salvar Alterações
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};

export default RelationGraph;
