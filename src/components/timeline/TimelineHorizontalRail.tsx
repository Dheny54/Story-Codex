import React, { useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  MapPin,
  Users,
  Edit2,
  Trash2,
  ExternalLink,
  Flame,
  Plus
} from 'lucide-react';
import { TimelineEvent, Entity } from '../../types/codex';

interface TimelineHorizontalRailProps {
  events: TimelineEvent[];
  entityMap: Map<string, Entity>;
  readOnly?: boolean;
  onOpenEntity: (entityId: string) => void;
  onEditEvent: (event: TimelineEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onInsertEventAfter: (index: number) => void;
}

export const TimelineHorizontalRail: React.FC<TimelineHorizontalRailProps> = ({
  events = [],
  entityMap,
  readOnly = false,
  onOpenEntity,
  onEditEvent,
  onDeleteEvent,
  onInsertEventAfter
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (offset: number) => {
    if (containerRef.current) {
      containerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const getImportanceDotColor = (importance?: string) => {
    switch (importance) {
      case 'climatico':
        return 'bg-red-500 ring-4 ring-red-500/30';
      case 'alto':
        return 'bg-amber-500 ring-3 ring-amber-500/25';
      case 'medio':
        return 'bg-blue-500 ring-2 ring-blue-500/20';
      default:
        return 'bg-slate-400 ring-2 ring-slate-400/20';
    }
  };

  if (events.length === 0) {
    return (
      <div className="p-12 text-center border-2 border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-secondary)]/50 space-y-2">
        <Calendar size={28} className="mx-auto text-[var(--text-muted)] opacity-60" />
        <p className="text-xs text-[var(--text-muted)] font-medium">
          Nenhum evento encontrado para exibição no trilho horizontal.
        </p>
      </div>
    );
  }

  return (
    <div className="relative group/rail bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-6 shadow-sm overflow-hidden space-y-4">
      {/* Rail Controls Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] animate-pulse" />
          <span className="text-xs font-bold text-[var(--text-primary)]">
            Trilho Panorâmico Contínuo
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            ({events.length} acontecimentos no tempo)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollBy(-360)}
            className="p-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shadow-2xs"
            title="Rolar para a esquerda"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(360)}
            className="p-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shadow-2xs"
            title="Rolar para a direita"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Horizontal Scroll Area */}
      <div
        ref={containerRef}
        className="overflow-x-auto pb-4 pt-2 scrollbar-thin scrollbar-thumb-[var(--border-color)] scroll-smooth"
      >
        <div className="flex items-start gap-6 min-w-max relative py-4">
          {/* Main Connecting Track Line */}
          <div className="absolute top-[28px] left-6 right-6 h-0.5 bg-[var(--border-strong)] z-0" />

          {events.map((ev, idx) => {
            const location = ev.locationEntityId ? entityMap.get(ev.locationEntityId) : null;
            const participants = (ev.entityIds || [])
              .map((id) => entityMap.get(id))
              .filter(Boolean) as Entity[];
            const isClimactic = ev.importance === 'climatico';

            return (
              <div key={ev.id} className="relative z-10 flex flex-col items-center w-72 shrink-0 group">
                {/* Node Point on Axis */}
                <div className="flex items-center justify-center w-14 h-14 rounded-full bg-[var(--bg-surface)] mb-2 relative">
                  <div className={`w-4 h-4 rounded-full transition-transform group-hover:scale-125 ${getImportanceDotColor(ev.importance)}`} />
                  <span className="absolute -top-1 font-mono text-[9px] font-bold text-[var(--text-muted)] bg-[var(--bg-secondary)] px-1.5 py-0.2 rounded border border-[var(--border-color)]">
                    #{idx + 1}
                  </span>
                </div>

                {/* Event Card */}
                <div
                  className={`w-full p-4 rounded-xl border bg-[var(--bg-surface)] transition-all space-y-2.5 shadow-2xs select-text ${
                    isClimactic
                      ? 'border-red-500/40 hover:border-red-500 ring-1 ring-red-500/20'
                      : 'border-[var(--border-color)] hover:border-[var(--text-muted)]'
                  }`}
                >
                  {/* Date & Era header */}
                  <div className="flex items-center justify-between gap-1 border-b border-[var(--border-color)] pb-2">
                    <span className="text-xs font-mono font-bold text-[var(--accent)] truncate">
                      {ev.dateDisplay}
                    </span>
                    {ev.era && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] shrink-0 truncate max-w-[100px]">
                        {ev.era}
                      </span>
                    )}
                  </div>

                  {/* Title & Importance */}
                  <div>
                    <h4 className="text-sm font-bold text-[var(--text-primary)] leading-snug line-clamp-2">
                      {ev.title}
                    </h4>
                    {ev.importance && (
                      <span className="inline-block text-[9px] font-mono uppercase px-1.5 py-0.2 mt-1 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
                        {ev.importance}
                      </span>
                    )}
                  </div>

                  {/* Description preview */}
                  {ev.description && (
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                      {ev.description}
                    </p>
                  )}

                  {/* Metadata Chips: Location & Participants */}
                  <div className="space-y-1 pt-1 border-t border-[var(--border-color)]">
                    {location && (
                      <button
                        type="button"
                        onClick={() => onOpenEntity(location.id)}
                        className="w-full flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:underline truncate cursor-pointer"
                      >
                        <MapPin size={11} className="text-emerald-500 shrink-0" />
                        <span className="truncate">{location.name}</span>
                      </button>
                    )}

                    {participants.length > 0 && (
                      <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Users size={11} className="text-blue-500 shrink-0" />
                        <span className="truncate">
                          {participants.map((p) => p.name).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Card Action footer */}
                  {!readOnly && (
                    <div className="flex items-center justify-between pt-1 border-t border-[var(--border-color)] text-xs text-[var(--text-muted)]">
                      <button
                        type="button"
                        onClick={() => onInsertEventAfter(idx)}
                        className="flex items-center gap-1 text-[10px] text-[var(--accent)] hover:underline font-semibold cursor-pointer"
                        title="Inserir próximo evento imediatamente após este"
                      >
                        <Plus size={11} />
                        <span>+ Segredo/Evento</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditEvent(ev)}
                          className="p-1 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                          title="Editar evento"
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          className="p-1 rounded hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                          title="Excluir evento"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
