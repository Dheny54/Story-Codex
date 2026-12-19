import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Plus,
  Trash2,
  Edit2,
  Clock,
  MapPin,
  Users,
  Sparkles,
  RefreshCw,
  Search,
  Filter,
  ArrowUpDown,
  GripVertical,
  Layers,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  X,
  ExternalLink,
  Flame,
  Check
} from 'lucide-react';
import { TimelineEvent, Entity } from '../types/codex';
import { TimelineEventModal } from './timeline/TimelineEventModal';
import { TimelineHorizontalRail } from './timeline/TimelineHorizontalRail';
import { TimelineErasBoard } from './timeline/TimelineErasBoard';
import { ModalPortal } from './ModalPortal';

interface TimelineViewProps {
  projectId?: string;
  timeline: TimelineEvent[];
  entities: Entity[];
  readOnly?: boolean;
  onOpenEntity: (entityId: string) => void;
  onSaveEvent: (event: TimelineEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onReorderEvents?: (events: TimelineEvent[]) => void;
}

export type TimelineDisplayMode = 'vertical' | 'horizontal' | 'eras';

export const TimelineView: React.FC<TimelineViewProps> = ({
  projectId,
  timeline = [],
  entities = [],
  readOnly = false,
  onOpenEntity,
  onSaveEvent,
  onDeleteEvent,
  onReorderEvents
}) => {
  // View mode
  const [viewMode, setViewMode] = useState<TimelineDisplayMode>('vertical');

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('todos');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('todos');
  const [selectedEra, setSelectedEra] = useState<string>('todas');
  const [selectedImportance, setSelectedImportance] = useState<string>('todas');
  const [sortByDate, setSortByDate] = useState<boolean>(false);

  // Modal states
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [currentEvent, setCurrentEvent] = useState<Partial<TimelineEvent>>({});
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  // Drag & drop state for timeline events in vertical mode
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Global safety listener for drag states
  useEffect(() => {
    const handleGlobalDragEnd = () => {
      setDraggedIndex(null);
      setDragOverIndex(null);
    };
    window.addEventListener('dragend', handleGlobalDragEnd);
    window.addEventListener('mouseup', handleGlobalDragEnd);
    return () => {
      window.removeEventListener('dragend', handleGlobalDragEnd);
      window.removeEventListener('mouseup', handleGlobalDragEnd);
    };
  }, []);

  const characters = (entities || []).filter((e) => e.type === 'personagem');
  const places = (entities || []).filter((e) => e.type === 'lugar' || e.type === 'pais' || e.type === 'reino');
  const eventEntities = (entities || []).filter((e) => e.type === 'evento');

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    (entities || []).forEach((e) => map.set(e.id, e));
    return map;
  }, [entities]);

  // Extract distinct eras
  const existingEras = useMemo(() => {
    const erasSet = new Set<string>();
    timeline.forEach((t) => {
      if (t.era?.trim()) erasSet.add(t.era.trim());
    });
    return Array.from(erasSet);
  }, [timeline]);

  // Find unlinked event entities
  const unlinkedEventEntities = useMemo(() => {
    return eventEntities.filter(
      (evEnt) => !timeline.some((t) => t.title.toLowerCase() === evEnt.name.toLowerCase() || t.id === evEnt.id)
    );
  }, [eventEntities, timeline]);

  // Filtered and sorted events
  const filteredEvents = useMemo(() => {
    let list = [...timeline];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (ev) =>
          ev.title.toLowerCase().includes(q) ||
          ev.dateDisplay.toLowerCase().includes(q) ||
          (ev.description && ev.description.toLowerCase().includes(q)) ||
          (ev.consequences && ev.consequences.toLowerCase().includes(q)) ||
          (ev.era && ev.era.toLowerCase().includes(q))
      );
    }

    // Character filter
    if (selectedCharacterId !== 'todos') {
      list = list.filter((ev) => (ev.entityIds || []).includes(selectedCharacterId));
    }

    // Location filter
    if (selectedLocationId !== 'todos') {
      list = list.filter((ev) => ev.locationEntityId === selectedLocationId);
    }

    // Era filter
    if (selectedEra !== 'todas') {
      list = list.filter((ev) => (ev.era || '') === selectedEra);
    }

    // Importance filter
    if (selectedImportance !== 'todas') {
      list = list.filter((ev) => (ev.importance || 'medio') === selectedImportance);
    }

    // Sort order
    if (sortByDate) {
      list.sort((a, b) => {
        if (a.year !== undefined && b.year !== undefined) {
          return a.year - b.year;
        }
        return a.dateDisplay.localeCompare(b.dateDisplay);
      });
    }

    return list;
  }, [timeline, searchQuery, selectedCharacterId, selectedLocationId, selectedEra, selectedImportance, sortByDate]);

  // Handler: Open modal for new event
  const handleOpenNewEvent = (initialData: Partial<TimelineEvent> = {}) => {
    setCurrentEvent({
      id: `time_${Date.now()}`,
      projectId: projectId || entities[0]?.projectId || 'proj_default',
      title: '',
      dateDisplay: '',
      description: '',
      entityIds: [],
      importance: 'medio',
      ...initialData
    });
    setEditModalOpen(true);
  };

  // Handler: Insert between events
  const handleInsertBetween = (targetIndex: number) => {
    const prevEvent = timeline[targetIndex];
    handleOpenNewEvent({
      era: prevEvent?.era || '',
      dateDisplay: prevEvent?.dateDisplay ? `Pouco após ${prevEvent.dateDisplay}` : '',
      order: (prevEvent?.order ?? targetIndex) + 0.5
    });
  };

  // Handler: Open modal for edit event
  const handleOpenEditEvent = (ev: TimelineEvent) => {
    setCurrentEvent({ ...ev });
    setEditModalOpen(true);
  };

  // Handler: Save from modal
  const handleSaveModal = (ev: TimelineEvent) => {
    onSaveEvent(ev);
    setEditModalOpen(false);
  };

  // Handler: Drag and drop reordering
  const handleDropEvent = (targetIndex: number) => {
    if (draggedIndex === null || draggedIndex === targetIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    const newTimeline = [...timeline];
    const [movedItem] = newTimeline.splice(draggedIndex, 1);
    newTimeline.splice(targetIndex, 0, movedItem);

    if (onReorderEvents) {
      onReorderEvents(newTimeline);
    } else {
      onSaveEvent(movedItem);
    }

    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // Sync event entity into timeline
  const handleImportEntityToTimeline = (eventEntity: Entity) => {
    let dateStr = 'Data Canônica';
    let desc = eventEntity.subtitle || '';
    eventEntity.sections.forEach((sec) => {
      sec.fields.forEach((f) => {
        if (f.label.toLowerCase().includes('data') || f.label.toLowerCase().includes('ano')) {
          dateStr = String(f.value);
        }
        if (f.label.toLowerCase().includes('descrição') || f.label.toLowerCase().includes('resumo')) {
          desc = String(f.value);
        }
      });
    });

    const newTimelineItem: TimelineEvent = {
      id: `time_${Date.now()}_${eventEntity.id}`,
      projectId: eventEntity.projectId || projectId || 'proj_default',
      title: eventEntity.name,
      dateDisplay: dateStr,
      description: desc || `Registro histórico sincronizado a partir da ficha ${eventEntity.name}.`,
      importance: 'alto',
      entityIds: [eventEntity.id]
    };

    onSaveEvent(newTimelineItem);
  };

  const handleSyncAllEntities = () => {
    unlinkedEventEntities.forEach((ent, idx) => {
      setTimeout(() => {
        handleImportEntityToTimeline(ent);
      }, idx * 60);
    });
    setSyncModalOpen(false);
  };

  const getImportanceBadge = (importance?: string) => {
    switch (importance) {
      case 'climatico':
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger-fg)] font-bold border border-[var(--semantic-danger-border)] flex items-center gap-1">
            <Flame size={11} />
            <span>Clímax / Cataclismo</span>
          </span>
        );
      case 'alto':
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[var(--semantic-warn-bg)] text-[var(--semantic-warn-fg)] font-bold border border-[var(--semantic-warn-border)]">
            Crítico / Maior
          </span>
        );
      case 'baixo':
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
            Secundário
          </span>
        );
      default:
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[var(--semantic-info-bg)] text-[var(--semantic-info-fg)] font-semibold border border-[var(--semantic-info-border)]">
            Relevante
          </span>
        );
    }
  };

  return (
    <div className="p-4 sm:p-8 max-w-6xl mx-auto space-y-6">
      {/* 1. Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-5">
        <div>
          <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider flex items-center gap-1.5">
            <Calendar size={13} className="text-[var(--accent)]" />
            <span>Historiografia & Sucessão Temporal</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] codex-theme-heading mt-1">
            Cronologia & Linha do Tempo
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1 max-w-2xl leading-relaxed">
            Organize os grandes acontecimentos do seu universo em múltiplos ângulos: fluxo vertical com inserção rápida, trilho panorâmico horizontal e quadro de épocas.
          </p>

          {/* Quick Metrics Bar */}
          <div className="flex flex-wrap items-center gap-3 pt-3 text-xs">
            <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] text-[var(--text-secondary)] font-medium">
              <strong className="text-[var(--text-primary)]">{timeline.length}</strong> eventos registrados
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] text-[var(--text-secondary)] font-medium">
              <strong className="text-[var(--text-primary)]">{existingEras.length}</strong> eras mapeadas
            </span>
            <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] text-[var(--text-secondary)] font-medium">
              <strong className="text-[var(--text-primary)]">{characters.length}</strong> personagens vinculáveis
            </span>
          </div>
        </div>

        {/* Header Action Buttons */}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Sync Button */}
            {unlinkedEventEntities.length > 0 && (
              <button
                type="button"
                onClick={() => setSyncModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent)]/10 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent)]/20 cursor-pointer transition-colors shadow-2xs"
                title="Sincronizar eventos cadastrados nas fichas com a linha do tempo"
              >
                <RefreshCw size={13} className="animate-spin-slow" />
                <span>Sincronizar ({unlinkedEventEntities.length} novas fichas)</span>
              </button>
            )}

            {/* New Event Button */}
            <button
              type="button"
              onClick={() => handleOpenNewEvent()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl codex-btn-primary text-xs font-bold cursor-pointer shadow-xs"
            >
              <Plus size={15} />
              <span>Novo Evento Histórico</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. Mode Selector & Filters Bar */}
      <div className="codex-panel space-y-3 border p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* View Modes Tabs */}
          <div className="flex flex-wrap items-center gap-1 bg-[var(--bg-secondary)] p-1 rounded-xl border border-[var(--border-color)]">
            <button
              type="button"
              onClick={() => setViewMode('vertical')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                viewMode === 'vertical'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Clock size={13} />
              <span>Linha Vertical</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('horizontal')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                viewMode === 'horizontal'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Calendar size={13} />
              <span>Trilho Panorâmico</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('eras')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                viewMode === 'eras'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Layers size={13} />
              <span>Quadro de Eras</span>
            </button>
          </div>

          {/* Sort order toggle */}
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setSortByDate(!sortByDate)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                sortByDate
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title={sortByDate ? 'Ordenado cronologicamente por ano/data' : 'Ordenado manualmente pela ordem dramática'}
            >
              <ArrowUpDown size={13} />
              <span>{sortByDate ? 'Cronológico Automático' : 'Ordem Narrativa / Manual'}</span>
            </button>
          </div>
        </div>

        {/* Search & Dynamic Filter Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 pt-2 border-t border-[var(--border-color)] text-xs">
          {/* Search box */}
          <div className="relative md:col-span-2">
            <Search size={14} className="absolute left-3 top-2.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, descrição, ano, consequências..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Character Filter */}
          <div>
            <select
              value={selectedCharacterId}
              onChange={(e) => setSelectedCharacterId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="todos">Todos os Personagens</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Location Filter */}
          <div>
            <select
              value={selectedLocationId}
              onChange={(e) => setSelectedLocationId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="todos">Todos os Locais</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Importance Filter */}
          <div>
            <select
              value={selectedImportance}
              onChange={(e) => setSelectedImportance(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="todas">Todas as Importâncias</option>
              <option value="climatico">Clímax / Cataclísmico</option>
              <option value="alto">Crítico / Maior</option>
              <option value="medio">Relevante / Padrão</option>
              <option value="baixo">Secundário</option>
            </select>
          </div>
        </div>
      </div>

      {/* 3. Main Views Content */}
      {viewMode === 'horizontal' ? (
        <TimelineHorizontalRail
          events={filteredEvents}
          entityMap={entityMap}
          readOnly={readOnly}
          onOpenEntity={onOpenEntity}
          onEditEvent={handleOpenEditEvent}
          onDeleteEvent={onDeleteEvent}
          onInsertEventAfter={handleInsertBetween}
        />
      ) : viewMode === 'eras' ? (
        <TimelineErasBoard
          events={filteredEvents}
          entityMap={entityMap}
          readOnly={readOnly}
          onOpenEntity={onOpenEntity}
          onEditEvent={handleOpenEditEvent}
          onDeleteEvent={onDeleteEvent}
          onSaveEvent={onSaveEvent}
          onCreateEventInEra={(eraName) => handleOpenNewEvent({ era: eraName })}
        />
      ) : (
        /* Vertical Chronology Stream */
        <div className="space-y-6">
          <div className="relative pl-6 sm:pl-8 border-l-2 border-[var(--border-strong)] ml-4 sm:ml-8 space-y-6 py-4">
            {filteredEvents.length === 0 ? (
              <div className="p-12 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] space-y-3">
                <Calendar size={32} className="mx-auto text-[var(--text-muted)] opacity-60" />
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Nenhum evento registrado com os filtros atuais
                </h3>
                <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
                  {readOnly
                    ? 'Ajuste os filtros para visualizar os eventos desta cronologia.'
                    : 'Ajuste os filtros ou crie o primeiro acontecimento histórico desta cronologia.'}
                </p>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleOpenNewEvent()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl codex-btn-primary text-xs font-semibold cursor-pointer shadow-xs"
                  >
                    <Plus size={14} />
                    <span>Criar Primeiro Evento</span>
                  </button>
                )}
              </div>
            ) : (
              filteredEvents.map((ev, index) => {
                const location = ev.locationEntityId ? entityMap.get(ev.locationEntityId) : null;
                const participants = (ev.entityIds || [])
                  .map((id) => entityMap.get(id))
                  .filter(Boolean) as Entity[];
                const isClimactic = ev.importance === 'climatico';
                const isDragging = draggedIndex === index;
                const isOver = dragOverIndex === index;

                return (
                  <React.Fragment key={ev.id}>
                    {/* Event Node and Card */}
                      <div
                        onDragOver={(e) => {
                          if (readOnly) return;
                          if (e.dataTransfer.types.includes('application/x-codex-timeline-event')) {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverIndex !== index) {
                              setDragOverIndex(index);
                            }
                          }
                        }}
                        onDragLeave={(e) => {
                          if (readOnly) return;
                          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                            if (dragOverIndex === index) {
                              setDragOverIndex(null);
                            }
                          }
                        }}
                        onDrop={(e) => {
                          if (readOnly) return;
                          const rawIdx = e.dataTransfer.getData('application/x-codex-timeline-event');
                          if (rawIdx !== '') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDropEvent(index);
                          }
                        }}
                        className={`relative group transition-all select-none ${
                          isOver ? 'scale-[1.01]' : ''
                        } ${isDragging ? 'opacity-35 border-dashed' : 'opacity-100'}`}
                      >
                        {/* Timeline node dot on line */}
                        <div
                          className={`absolute -left-[31px] sm:-left-[39px] top-5 w-4 h-4 rounded-full border-2 border-[var(--border-strong)] bg-[var(--bg-surface)] flex items-center justify-center transition-transform group-hover:scale-125 ${
                            isClimactic
                              ? 'ring-4 ring-red-500/30 bg-red-500 border-red-600'
                              : ev.importance === 'alto'
                              ? 'ring-3 ring-amber-500/25 bg-amber-500 border-amber-600'
                              : 'bg-blue-500'
                          }`}
                        />

                        {/* Event Card */}
                        <div
                          className={`codex-card p-5 border transition-all space-y-3.5 shadow-sm select-text ${
                            isClimactic
                              ? 'border-[var(--semantic-danger-border)] ring-1 ring-[var(--semantic-danger-border)]'
                              : isOver
                              ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30'
                              : 'border-[var(--border-color)]'
                          }`}
                        >
                          {/* Top bar with drag handle, date, era and importance badge */}
                          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                            <div className="flex items-center gap-2">
                              {/* Drag Handle */}
                              {!readOnly && (
                                <div
                                  draggable={!sortByDate}
                                  onDragStart={(e) => {
                                    e.stopPropagation();
                                    e.dataTransfer.setData('application/x-codex-timeline-event', String(index));
                                    e.dataTransfer.effectAllowed = 'move';
                                    setDraggedIndex(index);
                                  }}
                                  onDragEnd={() => {
                                    setDraggedIndex(null);
                                    setDragOverIndex(null);
                                  }}
                                  className={`p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded hover:bg-[var(--bg-secondary)] transition-colors select-none ${
                                    sortByDate ? 'opacity-30 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                                  }`}
                                  title={
                                    sortByDate
                                      ? 'Desative o ordenamento automático para arrastar e reordenar'
                                      : 'Segure e arraste para reordenar a sucessão cronológica'
                                  }
                                >
                                  <GripVertical size={16} />
                                </div>
                              )}

                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-mono font-bold text-[var(--accent)] tracking-wider">
                                    {ev.dateDisplay}
                                  </span>
                                  {ev.era && (
                                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
                                      {ev.era}
                                    </span>
                                  )}
                                  {getImportanceBadge(ev.importance)}
                                </div>
                                <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] codex-theme-heading mt-0.5">
                                  {ev.title}
                                </h3>
                              </div>
                            </div>

                            {/* Action Buttons */}
                            {!readOnly && (
                              <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity select-none">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditEvent(ev)}
                                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                                  title="Editar evento"
                                >
                                  <Edit2 size={14} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteEvent(ev.id)}
                                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] hover:bg-[var(--semantic-danger-bg)] transition-colors cursor-pointer"
                                  title="Excluir evento"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            )}
                          </div>

                        {/* Description */}
                        {ev.description && (
                          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                            {ev.description}
                          </p>
                        )}

                        {/* Consequences Box if present */}
                        {ev.consequences && (
                          <div className="p-3 rounded-xl bg-[var(--semantic-warn-bg)] border border-[var(--semantic-warn-border)] text-xs space-y-1">
                            <span className="font-bold text-[var(--semantic-warn-fg)] flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-mono">
                              <Sparkles size={12} />
                              <span>Ramificações & Consequências no Mundo:</span>
                            </span>
                            <p className="text-[var(--text-secondary)] leading-relaxed italic">
                              {ev.consequences}
                            </p>
                          </div>
                        )}

                        {/* Metadata Chips: Location & Participants */}
                        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                          {location && (
                            <button
                              type="button"
                              onClick={() => onOpenEntity(location.id)}
                              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--text-secondary)] bg-[var(--bg-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] px-2.5 py-1 rounded-lg border border-[var(--border-color)] transition-colors cursor-pointer"
                              title={`Ver detalhes do local: ${location.name}`}
                            >
                              <MapPin size={12} className="text-emerald-500 shrink-0" />
                              <span className="font-semibold">{location.name}</span>
                              <ExternalLink size={10} className="opacity-50" />
                            </button>
                          )}

                          {participants.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-[var(--text-muted)] font-medium flex items-center gap-1">
                                <Users size={12} className="text-blue-500 shrink-0" />
                                <span>Presentes:</span>
                              </span>
                              {participants.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => onOpenEntity(p.id)}
                                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] bg-[var(--bg-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] px-2 py-0.5 rounded-md border border-[var(--border-color)] transition-colors cursor-pointer"
                                >
                                  <span>{p.name}</span>
                                  <ExternalLink size={9} className="opacity-40" />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Smooth In-Between Insertion Point */}
                    {!readOnly && (
                      <div className="relative py-1 flex items-center justify-center group/insert">
                        <div className="absolute inset-x-0 h-px bg-transparent group-hover/insert:bg-[var(--accent)]/30 transition-colors" />
                        <button
                          type="button"
                          onClick={() => handleInsertBetween(index)}
                          className="relative z-10 opacity-0 group-hover/insert:opacity-100 codex-touch-show flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--accent)]/40 bg-[var(--bg-surface)] text-[11px] font-semibold text-[var(--accent)] shadow-xs hover:scale-105 transition-all cursor-pointer"
                          title="Inserir novo evento cronológico neste intervalo temporal"
                        >
                          <Plus size={12} />
                          <span>Inserir evento neste intervalo</span>
                        </button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 4. Edit/Create Modal */}
      {!readOnly && (
        <TimelineEventModal
          isOpen={editModalOpen}
          event={currentEvent}
          entities={entities}
          existingEras={existingEras}
          onClose={() => setEditModalOpen(false)}
          onSave={handleSaveModal}
        />
      )}

      {/* 5. Synchronize Event Entities Modal */}
      {!readOnly && syncModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="codex-modal border rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <h3 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading flex items-center gap-2">
                  <RefreshCw size={16} className="text-[var(--accent)]" />
                  <span>Sincronizar Fichas de Eventos</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setSyncModalOpen(false)}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                Foram encontradas <strong>{unlinkedEventEntities.length}</strong> fichas da categoria "Evento" no Codex que ainda não possuem um marcador correspondente nesta linha do tempo. Deseja importá-las automaticamente?
              </p>

              <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                {unlinkedEventEntities.map((ent) => (
                  <div
                    key={ent.id}
                    className="flex items-center justify-between p-2 rounded-lg bg-[var(--bg-surface)] text-xs border border-[var(--border-color)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)] truncate">{ent.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        handleImportEntityToTimeline(ent);
                      }}
                      className="px-2 py-0.5 rounded codex-btn-primary text-[10px] font-bold cursor-pointer"
                    >
                      Importar
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setSyncModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleSyncAllEntities}
                  className="px-4 py-1.5 rounded-lg codex-btn-primary text-xs font-bold cursor-pointer shadow-xs"
                >
                  Importar Todos ({unlinkedEventEntities.length})
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
