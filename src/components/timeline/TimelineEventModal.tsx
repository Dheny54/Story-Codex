import React, { useState, useEffect } from 'react';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Users,
  AlertTriangle,
  Flame,
  Check,
  Sparkles,
  Layers,
  ArrowRight
} from 'lucide-react';
import { TimelineEvent, Entity } from '../../types/codex';
import { useSpellcheck } from '../../contexts/SpellcheckContext';
import { ModalPortal } from '../ModalPortal';

interface TimelineEventModalProps {
  isOpen: boolean;
  event: Partial<TimelineEvent>;
  entities: Entity[];
  existingEras: string[];
  onClose: () => void;
  onSave: (event: TimelineEvent) => void;
}

export const TimelineEventModal: React.FC<TimelineEventModalProps> = ({
  isOpen,
  event,
  entities = [],
  existingEras = [],
  onClose,
  onSave
}) => {
  const [formData, setFormData] = useState<Partial<TimelineEvent>>({});
  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

  useEffect(() => {
    if (event) {
      setFormData({
        importance: 'medio',
        entityIds: [],
        era: '',
        ...event
      });
    }
  }, [event, isOpen]);

  if (!isOpen) return null;

  const characters = entities.filter((e) => e.type === 'personagem');
  const places = entities.filter((e) => e.type === 'lugar' || e.type === 'pais' || e.type === 'reino');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title?.trim() || !formData.dateDisplay?.trim()) {
      alert('Por favor, informe ao menos o título e a datação do evento.');
      return;
    }

    onSave({
      id: formData.id || `time_${Date.now()}`,
      projectId: formData.projectId || entities[0]?.projectId || 'proj_default',
      title: formData.title.trim(),
      dateDisplay: formData.dateDisplay.trim(),
      year: formData.year ? Number(formData.year) : undefined,
      era: formData.era?.trim() || undefined,
      category: formData.category?.trim() || undefined,
      locationEntityId: formData.locationEntityId || undefined,
      entityIds: formData.entityIds || [],
      description: formData.description?.trim() || '',
      consequences: formData.consequences?.trim() || undefined,
      importance: formData.importance || 'medio',
      order: formData.order
    });
  };

  const toggleParticipant = (charId: string) => {
    const current = formData.entityIds || [];
    if (current.includes(charId)) {
      setFormData({ ...formData, entityIds: current.filter((id) => id !== charId) });
    } else {
      setFormData({ ...formData, entityIds: [...current, charId] });
    }
  };

  const importanceOptions: { value: 'baixo' | 'medio' | 'alto' | 'climatico'; label: string; desc: string; color: string }[] = [
    { value: 'baixo', label: 'Secundário / Contextual', desc: 'Acontecimento rotineiro ou histórico menor', color: 'border-slate-500/40 text-slate-400 bg-slate-500/10' },
    { value: 'medio', label: 'Relevante / Padrão', desc: 'Impacto direto em personagens ou enredo local', color: 'border-blue-500/40 text-blue-400 bg-blue-500/10' },
    { value: 'alto', label: 'Crítico / Maior', desc: 'Guerra, tratado, morte de figura-chave ou descoberta', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10' },
    { value: 'climatico', label: 'Catastrófico / Clímax', desc: 'Muda os rumos do mundo ou encerra uma era inteira', color: 'border-red-500/50 text-red-400 bg-red-500/15' }
  ];

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl max-w-2xl w-full max-h-[calc(100dvh-1.5rem)] flex flex-col shadow-2xl animate-in fade-in zoom-in-95 duration-150 my-auto">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/50 rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center">
              <Calendar size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {formData.id && formData.title ? 'Editar Evento Cronológico' : 'Novo Evento Histórico'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Registre momentos na linha do tempo com vínculos a lugares, personagens e impactos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Row 1: Title */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Título do Evento *
            </label>
            <input
              type="text"
              required
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              value={formData.title || ''}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="Ex: Tratado de Maré-Alta, Incidente da Sonda Ícaro, Queda do Cometa..."
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)] transition-colors"
            />
          </div>

          {/* Row 2: Date, Year & Era */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Datação Canônica *
              </label>
              <input
                type="text"
                required
                value={formData.dateDisplay || ''}
                onChange={(e) => setFormData({ ...formData, dateDisplay: e.target.value })}
                placeholder="Ex: Ano 450 d.C., 14 de Maio, Primavera..."
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Ano Numérico (Opcional)
              </label>
              <input
                type="number"
                value={formData.year ?? ''}
                onChange={(e) => setFormData({ ...formData, year: e.target.value ? Number(e.target.value) : undefined })}
                placeholder="Ex: 450 (para ordenação)"
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Era / Período Histórico
              </label>
              <div className="relative">
                <input
                  type="text"
                  list="eras-datalist"
                  value={formData.era || ''}
                  onChange={(e) => setFormData({ ...formData, era: e.target.value })}
                  placeholder="Ex: Primeira Era, Guerra Antiga..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <datalist id="eras-datalist">
                  {existingEras.map((er) => (
                    <option key={er} value={er} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          {/* Row 3: Importance */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Nível de Importância / Gravidade
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {importanceOptions.map((opt) => {
                const isSelected = formData.importance === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFormData({ ...formData, importance: opt.value })}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all flex flex-col justify-between ${
                      isSelected
                        ? `${opt.color} ring-2 ring-[var(--accent)] shadow-xs font-bold`
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span className="text-xs font-semibold">{opt.label.split('/')[0]}</span>
                    <span className="text-[10px] text-[var(--text-muted)] line-clamp-1 mt-1">
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 4: Description */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Descrição do Acontecimento
            </label>
            <textarea
              rows={3}
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              value={formData.description || ''}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Descreva o que ocorreu neste evento, quem agiu, como se desenrolou e o que foi testemunhado..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Row 5: Consequences */}
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1.5">
              <Sparkles size={13} className="text-amber-500" />
              <span>Consequências & Ramificações no Mundo</span>
            </label>
            <textarea
              rows={2}
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              value={formData.consequences || ''}
              onChange={(e) => setFormData({ ...formData, consequences: e.target.value })}
              placeholder="Quais alianças mudaram? Quem morreu ou ganhou poder? Que nova lei ou maldição surgiu deste evento?"
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Row 6: Location & Participants */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            {/* Location Entity */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1 flex items-center gap-1">
                <MapPin size={13} className="text-emerald-500" />
                <span>Local do Evento</span>
              </label>
              <select
                value={formData.locationEntityId || ''}
                onChange={(e) => setFormData({ ...formData, locationEntityId: e.target.value || undefined })}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="">Nenhum local específico vinculado</option>
                {places.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type})
                  </option>
                ))}
              </select>
            </div>

            {/* Participants selection */}
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Users size={13} className="text-blue-500" />
                  <span>Personagens Envolvidos</span>
                </span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">
                  {formData.entityIds?.length || 0} selecionados
                </span>
              </label>
              <div className="max-h-28 overflow-y-auto p-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] space-y-1">
                {characters.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)] italic p-1">
                    Nenhum personagem cadastrado no projeto ainda.
                  </p>
                ) : (
                  characters.map((c) => {
                    const isChecked = (formData.entityIds || []).includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleParticipant(c.id)}
                        className={`w-full flex items-center justify-between px-2 py-1 rounded text-xs transition-colors cursor-pointer ${
                          isChecked
                            ? 'bg-[var(--accent)]/15 text-[var(--accent)] font-semibold'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                        }`}
                      >
                        <span className="truncate">{c.name}</span>
                        {isChecked && <Check size={12} className="shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Modal Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-color)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shadow-xs"
            >
              {formData.id && formData.title ? 'Salvar Alterações' : 'Criar Evento'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
