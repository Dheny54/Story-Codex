import React, { useState } from 'react';
import {
  ListOrdered,
  Plus,
  Trash2,
  Edit2,
  ChevronDown,
  ChevronUp,
  MapPin,
  Users,
  Eye,
  Info,
  Sparkles,
  Flame,
  CheckCircle,
  ShieldAlert,
  ArrowRight
} from 'lucide-react';
import { StoryBeat, Entity } from '../../types/codex';
import { ModalPortal } from '../ModalPortal';

interface StoryBeatSheetProps {
  beats: StoryBeat[];
  entities: Entity[];
  onSaveBeat: (beat: StoryBeat) => void;
  onDeleteBeat: (beatId: string) => void;
  onOpenEntity: (entityId: string) => void;
  readOnly?: boolean;
}

const CLASSIC_BEATS = [
  { type: 'Abertura', act: 1, title: 'Imagem de Abertura (Mundo Comum)', desc: 'O estado atual do mundo e do herói antes da ruptura.' },
  { type: 'Tema', act: 1, title: 'Declaração do Tema', desc: 'Alguém menciona a verdade central que o protagonista ainda não compreende.' },
  { type: 'Catalisador', act: 1, title: 'Incidente Incitante / Catalisador', desc: 'A vida do herói é revirada por um evento externo inegável.' },
  { type: 'Debate', act: 1, title: 'O Grande Debate / Recusa do Chamado', desc: 'O herói hesita, teme as consequências ou tenta ignorar o chamado.' },
  { type: 'Ato2', act: 2, title: 'Ruptura para o Ato 2 (Ponto Sem Retorno)', desc: 'A decisão ativa de cruzar o limiar e entrar no mundo desconhecido.' },
  { type: 'TramaB', act: 2, title: 'Trama Secundária (B-Story / Relações)', desc: 'Apresentação do relacionamento que ensina a lição emocional da história.' },
  { type: 'Jogos', act: 2, title: 'Diversão & Jogos (A Promessa da Premissa)', desc: 'As cenas icônicas que justificam o gênero da história acontecendo.' },
  { type: 'Midpoint', act: 2, title: 'Ponto Médio (Falsa Vitória ou Falsa Derrota)', desc: 'O relógio de tempo começa a correr ou os riscos se tornam públicos e mortais.' },
  { type: 'Vilões', act: 2, title: 'Os Inimigos se Fecham / A Pressão Aumenta', desc: 'Divergências internas no grupo e forças externas cercando o herói.' },
  { type: 'Perdido', act: 2, title: 'Tudo Está Perdido (Ponto Baixo / Morte Simbólica)', desc: 'O golpe devastador onde a esperança parece evaporar por completo.' },
  { type: 'NoiteEscura', act: 2, title: 'Noite Escura da Alma', desc: 'O momento de luto e reflexão onde o herói finalmente enxerga a verdade.' },
  { type: 'Ato3', act: 3, title: 'Ruptura para o Ato 3 (A Nova Ideia)', desc: 'A epifania que revela o verdadeiro plano de confronto baseado no crescimento moral.' },
  { type: 'Finale', act: 3, title: 'O Clímax / A Batalha Final', desc: 'O confronto culminante onde o herói coloca sua transformação à prova.' },
  { type: 'Fechamento', act: 3, title: 'Imagem Final (O Novo Normal)', desc: 'O espelho da imagem de abertura, provando que o mundo e o herói mudaram para sempre.' }
];

export const StoryBeatSheet: React.FC<StoryBeatSheetProps> = ({
  beats = [],
  entities = [],
  onSaveBeat,
  onDeleteBeat,
  onOpenEntity,
  readOnly = false
}) => {
  const [expandedBeatId, setExpandedBeatId] = useState<string | null>(null);
  const [editingBeat, setEditingBeat] = useState<Partial<StoryBeat> | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const characters = entities.filter((e) => e.type === 'personagem');
  const places = entities.filter((e) => e.type === 'lugar' || e.type === 'pais' || e.type === 'reino');

  const sortedBeats = [...beats].sort((a, b) => a.order - b.order);

  const handleOpenNewBeat = (actNumber: number = 1, beatType: string = 'Personalizado', defaultTitle: string = '') => {
    if (readOnly) return;
    const nextOrder = beats.length > 0 ? Math.max(...beats.map((b) => b.order || 0)) + 1 : 1;
    setEditingBeat({
      id: `beat_${Date.now()}`,
      projectId: entities[0]?.projectId || 'proj_default',
      title: defaultTitle || 'Novo Story Beat',
      act: actNumber,
      beatType: beatType,
      order: nextOrder,
      eventDescription: '',
      characterIds: [],
      objective: '',
      conflict: '',
      infoRevealed: '',
      consequence: ''
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (beat: StoryBeat) => {
    if (readOnly) return;
    setEditingBeat({ ...beat });
    setIsModalOpen(true);
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!editingBeat?.title?.trim()) {
      return;
    }

    onSaveBeat({
      id: editingBeat.id || `beat_${Date.now()}`,
      projectId: editingBeat.projectId || entities[0]?.projectId || 'proj_default',
      title: editingBeat.title.trim(),
      act: editingBeat.act || 1,
      beatType: editingBeat.beatType || 'Padrão',
      order: editingBeat.order || 1,
      eventDescription: editingBeat.eventDescription?.trim() || '',
      characterIds: editingBeat.characterIds || [],
      locationEntityId: editingBeat.locationEntityId || undefined,
      objective: editingBeat.objective?.trim() || '',
      conflict: editingBeat.conflict?.trim() || '',
      infoRevealed: editingBeat.infoRevealed?.trim() || '',
      consequence: editingBeat.consequence?.trim() || ''
    });

    setIsModalOpen(false);
    setEditingBeat(null);
  };

  const acts = [
    { number: 1, title: 'Ato I: A Partida & O Mundo Ordinário', desc: 'Apresentação, status quo, quebra de equilíbrio e a decisão de cruzar o limiar.' },
    { number: 2, title: 'Ato II: A Descida, Desafios & Ponto Baixo', desc: 'A jornada no mundo extraordinário, aproximação da caverna profunda e a crise da alma.' },
    { number: 3, title: 'Ato III: O Retorno, Clímax & Novo Normal', desc: 'A ressurreição, vitória com sacrifício e reintegração com o elixir transformador.' }
  ];

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <ListOrdered size={20} />
            <span>Story Beats & Estrutura Dramática (3 Atos)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Mapeamento dos pontos de virada essenciais (Save the Cat & Jornada do Herói) que sustentam o ritmo emocional da trama.
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => handleOpenNewBeat(1, 'Personalizado')}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
          >
            <Plus size={14} />
            <span>Novo Beat Customizado</span>
          </button>
        )}
      </div>

      {/* Suggested Beats Quick Adder */}
      {!readOnly && beats.length === 0 && (
        <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
            <Sparkles size={14} className="text-amber-500" />
            <span>Inicie com os Marcos Canônicos (Save the Cat Framework)</span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Clique em qualquer marco dramático abaixo para pré-preencher instantaneamente sua estrutura:
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {CLASSIC_BEATS.slice(0, 7).map((cb) => (
              <button
                key={cb.title}
                type="button"
                onClick={() => handleOpenNewBeat(cb.act, cb.type, cb.title)}
                className="px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer transition-colors shadow-2xs"
              >
                + {cb.title.split('(')[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Acts Breakdown */}
      <div className="space-y-6">
        {acts.map((act) => {
          const actBeats = sortedBeats.filter((b) => b.act === act.number);

          return (
            <div
              key={act.number}
              className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] overflow-hidden shadow-xs space-y-3 p-5"
            >
              {/* Act Header */}
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
                    <span>{act.title}</span>
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    {act.desc}
                  </p>
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleOpenNewBeat(act.number, 'Padrão')}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                  >
                    <Plus size={12} />
                    <span>Adicionar ao Ato {act.number}</span>
                  </button>
                )}
              </div>

              {/* Beats in this Act */}
              {actBeats.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-[var(--border-color)] rounded-xl text-xs text-[var(--text-muted)] italic">
                  Nenhum beat registrado para o Ato {act.number} ainda.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {actBeats.map((beat) => {
                    const isExpanded = expandedBeatId === beat.id;

                    return (
                      <div
                        key={beat.id}
                        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 hover:border-[var(--text-muted)] transition-colors overflow-hidden"
                      >
                        {/* Summary Header Row */}
                        <div
                          onClick={() => setExpandedBeatId(isExpanded ? null : beat.id)}
                          className="flex items-center justify-between p-3 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-xs font-bold text-[var(--accent)] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)]">
                              #{beat.order}
                            </span>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-mono uppercase px-1.5 py-0.2 rounded bg-[var(--bg-surface)] text-[var(--text-muted)] border border-[var(--border-color)]">
                                  {beat.beatType}
                                </span>
                                <h4 className="text-xs font-bold text-[var(--text-primary)]">
                                  {beat.title}
                                </h4>
                              </div>
                              {beat.eventDescription && !isExpanded && (
                                <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                                  {beat.eventDescription}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1">
                            {!readOnly && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenEdit(beat);
                                  }}
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                                  title="Editar beat"
                                >
                                  <Edit2 size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteBeat(beat.id);
                                  }}
                                  className="p-1 rounded text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                  title="Excluir beat"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </>
                            )}
                            <div className="text-[var(--text-muted)] p-1">
                              {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </div>
                          </div>
                        </div>

                        {/* Expanded details */}
                        {isExpanded && (
                          <div className="p-4 border-t border-[var(--border-color)] bg-[var(--bg-surface)] space-y-3 text-xs animate-in fade-in duration-150">
                            {beat.eventDescription && (
                              <div>
                                <span className="font-bold text-[var(--text-secondary)] block text-[11px] mb-0.5">
                                  Acontecimento:
                                </span>
                                <p className="text-[var(--text-primary)] leading-relaxed">
                                  {beat.eventDescription}
                                </p>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1 text-[11px]">
                              {beat.objective && (
                                <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                  <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Objetivo Dramático:</span>
                                  <span className="text-[var(--text-primary)]">{beat.objective}</span>
                                </div>
                              )}
                              {beat.conflict && (
                                <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                  <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">O Conflito / Obstáculo:</span>
                                  <span className="text-[var(--text-primary)]">{beat.conflict}</span>
                                </div>
                              )}
                              {beat.infoRevealed && (
                                <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                  <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Informação Revelada:</span>
                                  <span className="text-[var(--text-primary)]">{beat.infoRevealed}</span>
                                </div>
                              )}
                              {beat.consequence && (
                                <div className="p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                                  <span className="font-bold text-[var(--text-muted)] block text-[10px] uppercase">Consequência / Novo Risco:</span>
                                  <span className="text-[var(--text-primary)]">{beat.consequence}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Edit Modal */}
      {!readOnly && isModalOpen && editingBeat && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl max-w-lg w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-6 shadow-2xl space-y-4 my-auto animate-in fade-in zoom-in-95 duration-150">
            <h3 className="text-base font-bold text-[var(--text-primary)] border-b border-[var(--border-color)] pb-3">
              {editingBeat.title ? 'Editar Story Beat' : 'Novo Story Beat'}
            </h3>

            <form onSubmit={handleSaveModal} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Título do Beat *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBeat.title || ''}
                    onChange={(e) => setEditingBeat({ ...editingBeat, title: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Ato
                  </label>
                  <select
                    value={editingBeat.act ?? 1}
                    onChange={(e) => setEditingBeat({ ...editingBeat, act: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value={1}>Ato I</option>
                    <option value={2}>Ato II</option>
                    <option value={3}>Ato III</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Descrição do Acontecimento
                </label>
                <textarea
                  rows={2}
                  value={editingBeat.eventDescription || ''}
                  onChange={(e) => setEditingBeat({ ...editingBeat, eventDescription: e.target.value })}
                  placeholder="O que se desenrola neste marco da história?"
                  className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Objetivo do Beat
                  </label>
                  <input
                    type="text"
                    value={editingBeat.objective || ''}
                    onChange={(e) => setEditingBeat({ ...editingBeat, objective: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Conflito Central
                  </label>
                  <input
                    type="text"
                    value={editingBeat.conflict || ''}
                    onChange={(e) => setEditingBeat({ ...editingBeat, conflict: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Informação Revelada
                  </label>
                  <input
                    type="text"
                    value={editingBeat.infoRevealed || ''}
                    onChange={(e) => setEditingBeat({ ...editingBeat, infoRevealed: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                    Consequência
                  </label>
                  <input
                    type="text"
                    value={editingBeat.consequence || ''}
                    onChange={(e) => setEditingBeat({ ...editingBeat, consequence: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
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
                  Salvar Beat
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
