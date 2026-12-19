import React, { useState } from 'react';
import {
  Layers,
  Plus,
  Calendar,
  MapPin,
  Users,
  Edit2,
  Trash2,
  ExternalLink,
  ChevronRight,
  Flame
} from 'lucide-react';
import { TimelineEvent, Entity } from '../../types/codex';

interface TimelineErasBoardProps {
  events: TimelineEvent[];
  entityMap: Map<string, Entity>;
  readOnly?: boolean;
  onOpenEntity: (entityId: string) => void;
  onEditEvent: (event: TimelineEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onSaveEvent: (event: TimelineEvent) => void;
  onCreateEventInEra: (eraName: string) => void;
}

export const TimelineErasBoard: React.FC<TimelineErasBoardProps> = ({
  events = [],
  entityMap,
  readOnly = false,
  onOpenEntity,
  onEditEvent,
  onDeleteEvent,
  onSaveEvent,
  onCreateEventInEra
}) => {
  const [newEraName, setNewEraName] = useState('');
  const [showNewEraInput, setShowNewEraInput] = useState(false);

  // Group events by era
  const erasMap = new Map<string, TimelineEvent[]>();

  // Ensure known eras appear first, and untagged last
  events.forEach((ev) => {
    const eraKey = ev.era?.trim() || 'Sem Era Atribuída';
    if (!erasMap.has(eraKey)) {
      erasMap.set(eraKey, []);
    }
    erasMap.get(eraKey)!.push(ev);
  });

  if (erasMap.size === 0) {
    erasMap.set('Era Inicial', []);
  }

  const handleCreateNewEra = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEraName.trim()) return;
    onCreateEventInEra(newEraName.trim());
    setNewEraName('');
    setShowNewEraInput(false);
  };

  return (
    <div className="space-y-4">
      {/* Board Top Actions */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Layers size={16} className="text-[var(--accent)]" />
          <span className="text-xs font-bold text-[var(--text-primary)]">
            Quadro de Épocas & Grandes Eras
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            ({erasMap.size} {erasMap.size === 1 ? 'período histórico' : 'períodos históricos'})
          </span>
        </div>

        {!readOnly && (
          <div>
            {showNewEraInput ? (
              <form onSubmit={handleCreateNewEra} className="flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newEraName}
                  onChange={(e) => setNewEraName(e.target.value)}
                  placeholder="Nome da nova Era..."
                  className="px-2.5 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Adicionar
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewEraInput(false)}
                  className="px-2 py-1 rounded text-xs text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewEraInput(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shadow-2xs"
              >
                <Plus size={13} className="text-[var(--accent)]" />
                <span>+ Nova Era</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Eras Columns Container */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
        {Array.from(erasMap.entries()).map(([eraName, eraEvents]) => (
          <div
            key={eraName}
            className="flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 overflow-hidden shadow-2xs"
          >
            {/* Column Header */}
            <div className="flex items-center justify-between p-3.5 border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
              <div>
                <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                  <span className="truncate">{eraName}</span>
                </h3>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {eraEvents.length} {eraEvents.length === 1 ? 'acontecimento' : 'acontecimentos'}
                </span>
              </div>

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => onCreateEventInEra(eraName === 'Sem Era Atribuída' ? '' : eraName)}
                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                  title={`Inserir novo evento em ${eraName}`}
                >
                  <Plus size={15} />
                </button>
              )}
            </div>

            {/* Column Events List */}
            <div className="p-2.5 space-y-2.5 max-h-[650px] overflow-y-auto">
              {eraEvents.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)]/60 text-xs text-[var(--text-muted)]">
                  Nenhum evento registrado nesta época ainda.
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => onCreateEventInEra(eraName === 'Sem Era Atribuída' ? '' : eraName)}
                      className="block mx-auto mt-2 text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                    >
                      + Registrar primeiro evento
                    </button>
                  )}
                </div>
              ) : (
                eraEvents.map((ev) => {
                  const location = ev.locationEntityId ? entityMap.get(ev.locationEntityId) : null;
                  const isClimactic = ev.importance === 'climatico';

                  return (
                    <div
                      key={ev.id}
                      className={`p-3 rounded-xl border bg-[var(--bg-surface)] space-y-2 hover:border-[var(--text-muted)] transition-all shadow-2xs group ${
                        isClimactic
                          ? 'border-red-500/40 ring-1 ring-red-500/10'
                          : 'border-[var(--border-color)]'
                      }`}
                    >
                      {/* Date & Importance */}
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="font-mono font-bold text-[var(--accent)] truncate">
                          {ev.dateDisplay}
                        </span>
                        {ev.importance && (
                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.2 rounded bg-[var(--bg-secondary)] text-[var(--text-muted)] border border-[var(--border-color)]">
                            {ev.importance}
                          </span>
                        )}
                      </div>

                      {/* Title */}
                      <h4 className="text-xs font-bold text-[var(--text-primary)] leading-tight">
                        {ev.title}
                      </h4>

                      {/* Description */}
                      {ev.description && (
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                          {ev.description}
                        </p>
                      )}

                      {/* Location chip */}
                      {location && (
                        <button
                          type="button"
                          onClick={() => onOpenEntity(location.id)}
                          className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:underline truncate cursor-pointer"
                        >
                          <MapPin size={10} className="text-emerald-500 shrink-0" />
                          <span className="truncate">{location.name}</span>
                        </button>
                      )}

                      {/* Card Actions */}
                      {!readOnly && (
                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--border-color)]">
                          <button
                            type="button"
                            onClick={() => onEditEvent(ev)}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                            title="Editar evento"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEvent(ev.id)}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                            title="Excluir evento"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
