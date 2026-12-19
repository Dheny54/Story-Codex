import React, { useState } from 'react';
import {
  Clapperboard,
  Plus,
  Trash2,
  Edit2,
  MapPin,
  Users,
  Eye,
  CheckCircle,
  FileText,
  Clock,
  ExternalLink,
  ChevronRight,
  ListOrdered,
  LayoutGrid
} from 'lucide-react';
import { StoryScene, Entity } from '../../types/codex';
import { ModalPortal } from '../ModalPortal';

interface StoryScenesKanbanProps {
  scenes: StoryScene[];
  entities: Entity[];
  onSaveScene: (scene: StoryScene) => void;
  onDeleteScene: (sceneId: string) => void;
  onOpenEntity: (entityId: string) => void;
  readOnly?: boolean;
}

const STATUS_COLUMNS: { key: StoryScene['status']; label: string; color: string }[] = [
  { key: 'ideia', label: 'Ideia / Rascunho', color: 'border-slate-500/30 text-slate-400' },
  { key: 'planejada', label: 'Planejada', color: 'border-blue-500/30 text-blue-400' },
  { key: 'escrita', label: 'Em Escrita', color: 'border-amber-500/30 text-amber-400' },
  { key: 'revisada', label: 'Revisada', color: 'border-purple-500/30 text-purple-400' },
  { key: 'finalizada', label: 'Finalizada', color: 'border-emerald-500/30 text-emerald-400' }
];

export const StoryScenesKanban: React.FC<StoryScenesKanbanProps> = ({
  scenes = [],
  entities = [],
  onSaveScene,
  onDeleteScene,
  onOpenEntity,
  readOnly = false
}) => {
  const [viewMode, setViewMode] = useState<'kanban' | 'outline'>('kanban');
  const [editingScene, setEditingScene] = useState<Partial<StoryScene> | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const characters = entities.filter((e) => e.type === 'personagem');
  const places = entities.filter((e) => e.type === 'lugar' || e.type === 'pais' || e.type === 'reino');

  const entityMap = new Map<string, Entity>();
  entities.forEach((e) => entityMap.set(e.id, e));

  const sortedScenes = [...scenes].sort((a, b) => a.sceneNumber - b.sceneNumber);

  const handleOpenNewScene = (initialStatus: StoryScene['status'] = 'ideia') => {
    if (readOnly) return;
    const nextNumber = scenes.length > 0 ? Math.max(...scenes.map((s) => s.sceneNumber || 0)) + 1 : 1;
    setEditingScene({
      id: `scene_${Date.now()}`,
      projectId: entities[0]?.projectId || 'proj_default',
      title: '',
      sceneNumber: nextNumber,
      act: 1,
      characterIds: [],
      summary: '',
      status: initialStatus
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (scene: StoryScene) => {
    if (readOnly) return;
    setEditingScene({ ...scene });
    setIsModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!editingScene?.title?.trim()) {
      return;
    }

    onSaveScene({
      id: editingScene.id || `scene_${Date.now()}`,
      projectId: editingScene.projectId || entities[0]?.projectId || 'proj_default',
      title: editingScene.title.trim(),
      sceneNumber: editingScene.sceneNumber || 1,
      act: editingScene.act || 1,
      povCharacterId: editingScene.povCharacterId || undefined,
      characterIds: editingScene.characterIds || [],
      locationEntityId: editingScene.locationEntityId || undefined,
      summary: editingScene.summary?.trim() || '',
      objective: editingScene.objective?.trim() || undefined,
      conflict: editingScene.conflict?.trim() || undefined,
      outcome: editingScene.outcome?.trim() || undefined,
      status: editingScene.status || 'ideia',
      notes: editingScene.notes?.trim() || undefined
    });

    setIsModalOpen(false);
    setEditingScene(null);
  };

  const handleQuickStatusChange = (scene: StoryScene, newStatus: StoryScene['status']) => {
    if (readOnly) return;
    onSaveScene({ ...scene, status: newStatus });
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Clapperboard size={20} />
            <span>Quadro de Cenas & Roteiro</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Estruture cada sequência da narrativa com POV, objetivos, conflitos centrais e desfecho dramático.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* View Toggle */}
          <div className="flex items-center bg-[var(--bg-secondary)] p-1 rounded-xl border border-[var(--border-color)] text-xs">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                viewMode === 'kanban'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <LayoutGrid size={13} />
              <span>Quadro Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('outline')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold cursor-pointer transition-all ${
                viewMode === 'outline'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListOrdered size={13} />
              <span>Lista de Roteiro</span>
            </button>
          </div>

          {!readOnly && (
            <button
              type="button"
              onClick={() => handleOpenNewScene('ideia')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
            >
              <Plus size={14} />
              <span>Nova Cena</span>
            </button>
          )}
        </div>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3.5 items-start">
          {STATUS_COLUMNS.map((col) => {
            const colScenes = sortedScenes.filter((s) => s.status === col.key);

            return (
              <div
                key={col.key}
                className="flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 overflow-hidden shadow-2xs"
              >
                {/* Column header */}
                <div className="flex items-center justify-between p-3 border-b border-[var(--border-color)] bg-[var(--bg-surface)]">
                  <div>
                    <h3 className="text-xs font-bold text-[var(--text-primary)]">
                      {col.label}
                    </h3>
                    <span className="text-[10px] font-mono text-[var(--text-muted)]">
                      {colScenes.length} {colScenes.length === 1 ? 'cena' : 'cenas'}
                    </span>
                  </div>

                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleOpenNewScene(col.key)}
                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                      title={`Adicionar cena em ${col.label}`}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </div>

                {/* Column scene cards */}
                <div className="p-2 space-y-2.5 max-h-[min(600px,65dvh)] overflow-y-auto">
                  {colScenes.length === 0 ? (
                    <div className="p-4 text-center border border-dashed border-[var(--border-color)] rounded-xl text-[11px] text-[var(--text-muted)] italic">
                      Nenhuma cena neste estágio.
                    </div>
                  ) : (
                    colScenes.map((scene) => {
                      const povChar = scene.povCharacterId ? entityMap.get(scene.povCharacterId) : null;
                      const location = scene.locationEntityId ? entityMap.get(scene.locationEntityId) : null;

                      return (
                        <div
                          key={scene.id}
                          className="p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-2 hover:border-[var(--text-muted)] transition-all shadow-2xs group"
                        >
                          {/* Header: Scene # & Act */}
                          <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] border-b border-[var(--border-color)] pb-1.5">
                            <span className="font-bold text-[var(--accent)]">
                              Cena #{scene.sceneNumber}
                            </span>
                            {scene.act && (
                              <span className="px-1.5 py-0.2 rounded bg-[var(--bg-secondary)]">
                                Ato {scene.act}
                              </span>
                            )}
                          </div>

                          <h4 className="text-xs font-bold text-[var(--text-primary)] leading-tight">
                            {scene.title}
                          </h4>

                          {scene.summary && (
                            <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                              {scene.summary}
                            </p>
                          )}

                          {/* Chips */}
                          <div className="space-y-1 text-[10px] pt-1">
                            {povChar && (
                              <div className="flex items-center gap-1 text-[var(--text-muted)]">
                                <Eye size={10} className="text-purple-500 shrink-0" />
                                <span className="font-semibold text-[var(--text-secondary)] truncate">POV: {povChar.name}</span>
                              </div>
                            )}

                            {location && (
                              <div className="flex items-center gap-1 text-[var(--text-muted)]">
                                <MapPin size={10} className="text-emerald-500 shrink-0" />
                                <span className="truncate">{location.name}</span>
                              </div>
                            )}
                          </div>

                          {/* Card Footer Actions */}
                          <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border-color)]">
                            {readOnly ? (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)]">
                                {col.label}
                              </span>
                            ) : (
                              <>
                                <select
                                  value={scene.status}
                                  onChange={(e) => handleQuickStatusChange(scene, e.target.value as StoryScene['status'])}
                                  className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] focus:outline-none"
                                >
                                  {STATUS_COLUMNS.map((c) => (
                                    <option key={c.key} value={c.key}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(scene)}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                    title="Editar cena"
                                  >
                                    <Edit2 size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteScene(scene.id)}
                                    className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                    title="Excluir cena"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Outline View */}
      {viewMode === 'outline' && (
        <div className="space-y-3">
          {sortedScenes.length === 0 ? (
            <div className="p-8 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
              {readOnly
                ? 'Nenhuma cena cadastrada neste universo.'
                : 'Nenhuma cena cadastrada ainda. Clique em "+ Nova Cena" para começar o roteiro.'}
            </div>
          ) : (
            sortedScenes.map((scene) => {
              const povChar = scene.povCharacterId ? entityMap.get(scene.povCharacterId) : null;
              const location = scene.locationEntityId ? entityMap.get(scene.locationEntityId) : null;
              const participants = (scene.characterIds || []).map((id) => entityMap.get(id)).filter(Boolean) as Entity[];

              return (
                <div
                  key={scene.id}
                  className="p-4 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors space-y-2.5 shadow-2xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs font-bold text-[var(--accent)] px-2 py-0.5 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                        #{scene.sceneNumber}
                      </span>
                      {scene.act && (
                        <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase">
                          Ato {scene.act}
                        </span>
                      )}
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {scene.title}
                      </h3>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                        {STATUS_COLUMNS.find((c) => c.key === scene.status)?.label || scene.status}
                      </span>
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(scene)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                          title="Editar cena"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteScene(scene.id)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                          title="Excluir cena"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  {scene.summary && (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {scene.summary}
                    </p>
                  )}

                  {/* Dramatic details grid */}
                  {(scene.objective || scene.conflict || scene.outcome) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                      {scene.objective && (
                        <div className="p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                          <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Objetivo da Cena:</span>
                          <span className="text-[var(--text-primary)]">{scene.objective}</span>
                        </div>
                      )}
                      {scene.conflict && (
                        <div className="p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                          <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Conflito Central:</span>
                          <span className="text-[var(--text-primary)]">{scene.conflict}</span>
                        </div>
                      )}
                      {scene.outcome && (
                        <div className="p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                          <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Desfecho / Consequência:</span>
                          <span className="text-[var(--text-primary)]">{scene.outcome}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Metadata Chips */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {povChar && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-secondary)] px-2 py-0.5 rounded border border-[var(--border-color)]">
                        <Eye size={11} className="text-purple-500" />
                        <span>POV: {povChar.name}</span>
                      </span>
                    )}

                    {location && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-secondary)] px-2 py-0.5 rounded border border-[var(--border-color)]">
                        <MapPin size={11} className="text-emerald-500" />
                        <span>{location.name}</span>
                      </span>
                    )}

                    {participants.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Users size={11} className="text-blue-500" />
                        <span>Presentes: {participants.map((p) => p.name).join(', ')}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Modal for creating/editing scene */}
      {!readOnly && isModalOpen && editingScene && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl max-w-xl w-full max-h-[calc(100dvh-1.5rem)] flex flex-col shadow-2xl p-6 space-y-4 my-auto animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-[var(--text-primary)] border-b border-[var(--border-color)] pb-3">
              {editingScene.title ? 'Editar Cena' : 'Nova Cena do Roteiro'}
            </h3>

            <form onSubmit={handleSaveModal} className="space-y-4 overflow-y-auto max-h-[70dvh] pr-1">
              {/* Row 1: Title & Number */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Título da Cena *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingScene.title || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, title: e.target.value })}
                    placeholder="Ex: A Chegada à Capital, O Confronto na Taverna..."
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Número
                  </label>
                  <input
                    type="number"
                    value={editingScene.sceneNumber ?? 1}
                    onChange={(e) => setEditingScene({ ...editingScene, sceneNumber: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 2: Status & Act */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Status da Cena
                  </label>
                  <select
                    value={editingScene.status || 'ideia'}
                    onChange={(e) => setEditingScene({ ...editingScene, status: e.target.value as StoryScene['status'] })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    {STATUS_COLUMNS.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Ato Dramático
                  </label>
                  <select
                    value={editingScene.act ?? 1}
                    onChange={(e) => setEditingScene({ ...editingScene, act: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value={1}>Ato 1 (Partida / Apresentação)</option>
                    <option value={2}>Ato 2 (Conflito / Escalada)</option>
                    <option value={3}>Ato 3 (Clímax / Resolução)</option>
                  </select>
                </div>
              </div>

              {/* Row 3: POV & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Ponto de Vista (POV)
                  </label>
                  <select
                    value={editingScene.povCharacterId || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, povCharacterId: e.target.value || undefined })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="">Nenhum POV fixo</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Localização da Cena
                  </label>
                  <select
                    value={editingScene.locationEntityId || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, locationEntityId: e.target.value || undefined })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="">Nenhum local específico</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Summary */}
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Resumo da Ação (O que acontece)
                </label>
                <textarea
                  rows={2}
                  value={editingScene.summary || ''}
                  onChange={(e) => setEditingScene({ ...editingScene, summary: e.target.value })}
                  placeholder="Descreva a sequência de ações principais que ocorrem nesta cena..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              {/* Objective, Conflict, Outcome */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Objetivo do POV
                  </label>
                  <input
                    type="text"
                    value={editingScene.objective || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, objective: e.target.value })}
                    placeholder="O que busca alcançar?"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Conflito Central
                  </label>
                  <input
                    type="text"
                    value={editingScene.conflict || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, conflict: e.target.value })}
                    placeholder="Quem/o que impede?"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Desfecho / Consequência
                  </label>
                  <input
                    type="text"
                    value={editingScene.outcome || ''}
                    onChange={(e) => setEditingScene({ ...editingScene, outcome: e.target.value })}
                    placeholder="Como termina a cena?"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 cursor-pointer shadow-xs"
                >
                  Salvar Cena
                </button>
              </div>
            </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
