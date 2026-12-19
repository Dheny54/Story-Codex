import React, { useState } from 'react';
import {
  KeyRound,
  Plus,
  Trash2,
  Edit2,
  Users,
  Eye,
  Sparkles,
  CheckCircle,
  Clock,
  HelpCircle,
  Search,
  X
} from 'lucide-react';
import { ForeshadowingClue, Entity } from '../../types/codex';
import { ModalPortal } from '../ModalPortal';

interface StoryCluesTrackerProps {
  clues: ForeshadowingClue[];
  entities: Entity[];
  onSaveClue: (clue: ForeshadowingClue) => void;
  onDeleteClue: (clueId: string) => void;
  onOpenEntity: (entityId: string) => void;
  readOnly?: boolean;
}

export const StoryCluesTracker: React.FC<StoryCluesTrackerProps> = ({
  clues = [],
  entities = [],
  onSaveClue,
  onDeleteClue,
  onOpenEntity,
  readOnly = false
}) => {
  const [filterStatus, setFilterStatus] = useState<string>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingClue, setEditingClue] = useState<Partial<ForeshadowingClue>>({});
  const [isModalOpen, setIsModalOpen] = useState(false);

  const characters = entities.filter((e) => e.type === 'personagem');
  const entityMap = new Map<string, Entity>();
  entities.forEach((e) => entityMap.set(e.id, e));

  const filteredClues = clues.filter((c) => {
    if (filterStatus !== 'todos' && c.status !== filterStatus) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        c.name.toLowerCase().includes(q) ||
        c.readerPerception.toLowerCase().includes(q) ||
        c.trueMeaning.toLowerCase().includes(q) ||
        c.firstAppearance.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleOpenNew = () => {
    if (readOnly) return;
    setEditingClue({
      id: `clue_${Date.now()}`,
      projectId: entities[0]?.projectId || 'proj_default',
      name: '',
      firstAppearance: '',
      readerPerception: '',
      trueMeaning: '',
      whoKnowsIds: [],
      revealTiming: '',
      relatedEntityIds: [],
      status: 'pendente'
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (clue: ForeshadowingClue) => {
    if (readOnly) return;
    setEditingClue({ ...clue });
    setIsModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!editingClue.name?.trim()) {
      return;
    }

    onSaveClue({
      id: editingClue.id || `clue_${Date.now()}`,
      projectId: editingClue.projectId || entities[0]?.projectId || 'proj_default',
      name: editingClue.name.trim(),
      firstAppearance: editingClue.firstAppearance?.trim() || '',
      readerPerception: editingClue.readerPerception?.trim() || '',
      trueMeaning: editingClue.trueMeaning?.trim() || '',
      whoKnowsIds: editingClue.whoKnowsIds || [],
      revealTiming: editingClue.revealTiming?.trim() || '',
      relatedEntityIds: editingClue.relatedEntityIds || [],
      status: editingClue.status || 'pendente'
    });

    setIsModalOpen(false);
  };

  const handleQuickStatus = (clue: ForeshadowingClue, nextStatus: ForeshadowingClue['status']) => {
    if (readOnly) return;
    onSaveClue({ ...clue, status: nextStatus });
  };

  const getStatusBadge = (status: ForeshadowingClue['status']) => {
    switch (status) {
      case 'revelado':
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 font-bold border border-emerald-500/30 flex items-center gap-1">
            <CheckCircle size={10} />
            <span>Revelado / Pago</span>
          </span>
        );
      case 'em_andamento':
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 font-bold border border-amber-500/30 flex items-center gap-1">
            <Clock size={10} />
            <span>Em Andamento</span>
          </span>
        );
      default:
        return (
          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-400 font-bold border border-purple-500/30 flex items-center gap-1">
            <KeyRound size={10} />
            <span>Pendente (Plantada)</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <KeyRound size={20} />
            <span>Pistas, Segredos & Foreshadowing (Chekhov's Guns)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Rastreie elementos plantados no início da história para garantir que cada pista tenha seu pagamento dramático no momento certo.
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={handleOpenNew}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
          >
            <Plus size={14} />
            <span>Nova Pista / Foreshadowing</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)]">
        <div className="flex items-center gap-1 bg-[var(--bg-secondary)] p-1 rounded-lg border border-[var(--border-color)] text-xs">
          <button
            type="button"
            onClick={() => setFilterStatus('todos')}
            className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              filterStatus === 'todos' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold shadow-2xs' : 'text-[var(--text-muted)]'
            }`}
          >
            Todas ({clues.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('pendente')}
            className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              filterStatus === 'pendente' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold shadow-2xs' : 'text-[var(--text-muted)]'
            }`}
          >
            Pendentes ({clues.filter((c) => c.status === 'pendente').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('em_andamento')}
            className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              filterStatus === 'em_andamento' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold shadow-2xs' : 'text-[var(--text-muted)]'
            }`}
          >
            Em Andamento ({clues.filter((c) => c.status === 'em_andamento').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('revelado')}
            className={`px-3 py-1 rounded-md font-medium cursor-pointer transition-colors ${
              filterStatus === 'revelado' ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold shadow-2xs' : 'text-[var(--text-muted)]'
            }`}
          >
            Reveladas ({clues.filter((c) => c.status === 'revelado').length})
          </button>
        </div>

        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar pistas..."
            className="pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs text-[var(--text-primary)] focus:outline-none"
          />
        </div>
      </div>

      {/* Clues Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredClues.length === 0 ? (
          <div className="md:col-span-2 p-10 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
            {readOnly
              ? 'Nenhuma pista registrada com os filtros selecionados.'
              : 'Nenhuma pista registrada com os filtros selecionados. Clique em "+ Nova Pista" para registrar elementos sutis da sua história.'}
          </div>
        ) : (
          filteredClues.map((clue) => {
            const whoKnows = (clue.whoKnowsIds || []).map((id) => entityMap.get(id)).filter(Boolean) as Entity[];

            return (
              <div
                key={clue.id}
                className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors space-y-3 shadow-xs group"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
                  <div>
                    {getStatusBadge(clue.status)}
                    <h3 className="text-base font-bold text-[var(--text-primary)] mt-1.5">
                      {clue.name}
                    </h3>
                  </div>

                  {!readOnly && (
                    <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(clue)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        title="Editar pista"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteClue(clue.id)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                        title="Excluir pista"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {/* The Duality: Perception vs Truth */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-1">
                    <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">
                      Percepção do Leitor / Falsa Aparência:
                    </span>
                    <p className="text-[var(--text-secondary)] leading-relaxed italic">
                      "{clue.readerPerception || 'Ainda não definida'}"
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/20 space-y-1">
                    <span className="font-bold text-purple-400 block text-[10px] uppercase">
                      O Verdadeiro Significado Oculto:
                    </span>
                    <p className="text-[var(--text-primary)] leading-relaxed font-medium">
                      "{clue.trueMeaning || 'Ainda não definido'}"
                    </p>
                  </div>
                </div>

                {/* Timing details */}
                <div className="space-y-1 text-[11px] text-[var(--text-muted)] pt-1">
                  {clue.firstAppearance && (
                    <div>
                      <strong className="text-[var(--text-secondary)]">Primeira Aparição:</strong> {clue.firstAppearance}
                    </div>
                  )}
                  {clue.revealTiming && (
                    <div>
                      <strong className="text-[var(--text-secondary)]">Momento do Pagamento / Revelação:</strong> {clue.revealTiming}
                    </div>
                  )}
                  {whoKnows.length > 0 && (
                    <div className="flex items-center gap-1 pt-0.5">
                      <strong className="text-[var(--text-secondary)]">Quem sabe:</strong>
                      <span>{whoKnows.map((w) => w.name).join(', ')}</span>
                    </div>
                  )}
                </div>

                {/* Card Quick Status Switcher */}
                {!readOnly && (
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)] text-xs">
                    <span className="text-[11px] text-[var(--text-muted)]">Alternar estágio:</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(clue, 'pendente')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          clue.status === 'pendente' ? 'bg-purple-600 text-white' : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                        }`}
                      >
                        Pendente
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(clue, 'em_andamento')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          clue.status === 'em_andamento' ? 'bg-amber-600 text-white' : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                        }`}
                      >
                        Em Andamento
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(clue, 'revelado')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          clue.status === 'revelado' ? 'bg-emerald-600 text-white' : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                        }`}
                      >
                        Revelado
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal */}
      {!readOnly && isModalOpen && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 my-auto animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-[var(--text-primary)] border-b border-[var(--border-color)] pb-3">
              {editingClue.name ? 'Editar Pista / Foreshadowing' : 'Nova Pista / Foreshadowing'}
            </h3>

            <form onSubmit={handleSaveModal} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Nome da Pista / Objeto / Segredo *
                </label>
                <input
                  type="text"
                  required
                  value={editingClue.name || ''}
                  onChange={(e) => setEditingClue({ ...editingClue, name: e.target.value })}
                  placeholder="Ex: O Medalhão Quebrado, O Tique Nervoso do Chanceler..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Primeira Aparição (Onde é plantado)
                </label>
                <input
                  type="text"
                  value={editingClue.firstAppearance || ''}
                  onChange={(e) => setEditingClue({ ...editingClue, firstAppearance: e.target.value })}
                  placeholder="Ex: Capítulo 2, no banquete real..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  O que o Leitor / Personagens Pensam que é (Falsa Ilusão)
                </label>
                <textarea
                  rows={2}
                  value={editingClue.readerPerception || ''}
                  onChange={(e) => setEditingClue({ ...editingClue, readerPerception: e.target.value })}
                  placeholder="Ex: Todos acham que é uma simples joia de herança sem valor..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  O Verdadeiro Significado Oculto (A Verdade)
                </label>
                <textarea
                  rows={2}
                  value={editingClue.trueMeaning || ''}
                  onChange={(e) => setEditingClue({ ...editingClue, trueMeaning: e.target.value })}
                  placeholder="Ex: É a chave de selamento que abre a cripta do antigo rei..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Momento do Pagamento (Quando a verdade é revelada)
                </label>
                <input
                  type="text"
                  value={editingClue.revealTiming || ''}
                  onChange={(e) => setEditingClue({ ...editingClue, revealTiming: e.target.value })}
                  placeholder="Ex: No clímax da expedição ao farol submerso..."
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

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
                  Salvar Pista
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
