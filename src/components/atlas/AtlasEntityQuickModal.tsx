import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { CategoryDefinition, Entity } from '../../types/codex';
import { ModalPortal } from '../ModalPortal';

interface AtlasEntityQuickModalProps {
  projectId: string;
  initialName: string;
  initialDescription?: string;
  categories: CategoryDefinition[];
  defaultCategory?: string;
  onClose: () => void;
  onCreate: (entity: Entity) => Promise<void>;
}

export const AtlasEntityQuickModal: React.FC<AtlasEntityQuickModalProps> = ({
  projectId,
  initialName,
  initialDescription = '',
  categories,
  defaultCategory = 'lugar',
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState(initialName);
  const [subtitle, setSubtitle] = useState('');
  const [category, setCategory] = useState(defaultCategory);
  const [summary, setSummary] = useState(initialDescription);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const newEntity: Entity = {
        id: `ent_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        projectId,
        type: category,
        name: name.trim(),
        subtitle: subtitle.trim() || undefined,
        status: 'provisorio',
        isFavorite: false,
        tags: [],
        sections: [
          {
            id: `sec_geo_${Date.now()}`,
            title: 'Descrição & Geografia',
            order: 1,
            secrecy: 'publico',
            fields: [
              {
                id: `fld_desc_${Date.now()}`,
                label: 'Visão Geral',
                type: 'textarea',
                value: summary.trim(),
                order: 1,
                visible: true,
                secrecy: 'publico',
              },
            ],
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      await onCreate(newEntity);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        data-atlas-overlay="true"
      >
      <div className="codex-modal w-full max-w-md rounded-xl border border-[var(--border-color)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[var(--border-color)] flex items-center justify-between">
          <h3 className="codex-theme-heading text-sm font-bold text-[var(--text-primary)]">
            Criar Ficha no Codex e Vincular
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Nome da Ficha *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Categoria na Enciclopédia
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Subtítulo (opcional)
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Ex: Reino do Norte, Porto Livre..."
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Resumo Inicial
            </label>
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="codex-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Plus size={13} />
              <span>Criar e Vincular</span>
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
