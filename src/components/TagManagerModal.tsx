import React, { useState, useEffect } from 'react';
import { Tag, Plus, Edit2, Trash2, X, Check, Palette, AlertTriangle } from 'lucide-react';
import { TagDef, Entity } from '../types/codex';
import { ModalPortal } from './ModalPortal';

interface TagManagerModalProps {
  projectId: string;
  tags: TagDef[];
  entities: Entity[];
  onClose: () => void;
  onSaveTag: (tag: TagDef) => void;
  onDeleteTag: (tagId: string) => void;
  onSelectTagToFilter?: (tagName: string) => void;
}

const PRESET_COLORS = [
  '#ef4444', // Red
  '#f97316', // Orange
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#06b6d4', // Cyan
  '#3b82f6', // Blue
  '#6366f1', // Indigo
  '#8b5cf6', // Purple
  '#ec4899', // Pink
  '#64748b', // Slate
  '#d97706', // Gold / Brass
  '#84cc16'  // Lime
];

export const TagManagerModal: React.FC<TagManagerModalProps> = ({
  projectId,
  tags = [],
  entities = [],
  onClose,
  onSaveTag,
  onDeleteTag,
  onSelectTagToFilter
}) => {
  const [editingTag, setEditingTag] = useState<Partial<TagDef> | null>(null);
  const [tagName, setTagName] = useState('');
  const [tagColor, setTagColor] = useState('#3b82f6');
  const [tagDesc, setTagDesc] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [formError, setFormError] = useState('');
  const [tagToDelete, setTagToDelete] = useState<TagDef | null>(null);

  // Collect all unique tags used across entities
  const entityTagCounts = new Map<string, number>();
  entities.forEach((e) => {
    (e.tags || []).forEach((t) => {
      const lower = t.toLowerCase().trim();
      entityTagCounts.set(lower, (entityTagCounts.get(lower) || 0) + 1);
    });
  });

  // Ensure all tags in entities are represented in the list even if not yet saved in tagDefs
  const allKnownTagNames = new Set<string>();
  tags.forEach((t) => allKnownTagNames.add(t.name.toLowerCase().trim()));
  entityTagCounts.forEach((_, name) => allKnownTagNames.add(name));

  const displayTags: TagDef[] = Array.from(allKnownTagNames).map((name) => {
    const existing = tags.find((t) => t.name.toLowerCase().trim() === name);
    if (existing) return existing;
    return {
      id: `tag_${name}`,
      projectId,
      name,
      color: '#64748b',
      description: ''
    };
  });

  const filteredTags = displayTags.filter((t) =>
    t.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleStartCreate = () => {
    setEditingTag({
      id: `tag_${Date.now()}`,
      projectId,
      name: '',
      color: PRESET_COLORS[Math.floor(Math.random() * PRESET_COLORS.length)],
      description: ''
    });
    setTagName('');
    setTagColor(PRESET_COLORS[0]);
    setTagDesc('');
    setFormError('');
  };

  const handleStartEdit = (tag: TagDef) => {
    setEditingTag(tag);
    setTagName(tag.name);
    setTagColor(tag.color || '#3b82f6');
    setTagDesc(tag.description || '');
    setFormError('');
  };

  const handleSave = () => {
    const cleanName = tagName.trim().toLowerCase().replace(/^#/, '');
    if (!cleanName) {
      setFormError('Digite um nome válido para a tag.');
      return;
    }

    const tagToSave: TagDef = {
      id: editingTag?.id || `tag_${Date.now()}`,
      projectId,
      name: cleanName,
      color: tagColor,
      description: tagDesc.trim()
    };

    onSaveTag(tagToSave);
    setEditingTag(null);
    setFormError('');
  };

  const confirmDelete = () => {
    if (tagToDelete) {
      onDeleteTag(tagToDelete.id);
      setTagToDelete(null);
    }
  };

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (tagToDelete) {
          setTagToDelete(null);
        } else if (editingTag) {
          setEditingTag(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tagToDelete, editingTag, onClose]);

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="codex-modal border w-full max-w-xl max-h-[min(85dvh,calc(100dvh-1.5rem))] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
              <Tag size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Gerenciador de Tags
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Organize, crie e personalize as cores das etiquetas do seu universo.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Area */}
        <div className="p-4 flex-1 overflow-y-auto space-y-4">
          {/* Top action & search */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Buscar tag..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <button
              onClick={handleStartCreate}
              className="codex-btn-primary flex items-center gap-1 px-3 py-1.5 text-xs cursor-pointer shadow-xs"
            >
              <Plus size={14} />
              <span>Nova Tag</span>
            </button>
          </div>

          {/* Edit / Create Form */}
          {editingTag && (
            <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-[var(--text-primary)]">
                <span>{editingTag.id?.startsWith('tag_') && !tags.some(t => t.id === editingTag.id) ? 'Criar Nova Tag' : 'Editar Tag'}</span>
                <button
                  onClick={() => setEditingTag(null)}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Nome da Tag</label>
                  <input
                    type="text"
                    value={tagName}
                    onChange={(e) => {
                      setTagName(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="ex: nobreza, magia_negra, capitulo_1"
                    className="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                  />
                  {formError && (
                    <p className="text-[11px] text-rose-500 mt-1 font-medium">{formError}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">Cor da Tag</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={tagColor}
                      onChange={(e) => setTagColor(e.target.value)}
                      className="w-8 h-8 rounded border border-[var(--border-color)] cursor-pointer p-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={tagColor}
                      onChange={(e) => setTagColor(e.target.value)}
                      className="flex-1 px-2 py-1.5 font-mono text-xs rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              </div>

              {/* Color Presets */}
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] font-medium mb-1">Paleta Rápida</label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTagColor(c)}
                      className="w-5 h-5 rounded-full border border-black/20 hover:scale-110 transition-transform cursor-pointer"
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-[var(--text-muted)] font-medium mb-1">Descrição / Contexto (Opcional)</label>
                <input
                  type="text"
                  value={tagDesc}
                  onChange={(e) => setTagDesc(e.target.value)}
                  placeholder="ex: Personagens que possuem títulos régios no reino do Norte"
                  className="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] text-xs"
                />
              </div>

              {/* Preview */}
              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">Pré-visualização:</span>
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium text-white shadow-xs"
                    style={{ backgroundColor: tagColor }}
                  >
                    #{tagName || 'exemplo'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSave}
                  className="codex-btn-primary flex items-center gap-1 px-3 py-1.5 text-xs cursor-pointer"
                >
                  <Check size={14} />
                  <span>Salvar Tag</span>
                </button>
              </div>
            </div>
          )}

          {/* Tag List */}
          <div className="space-y-1.5">
            {filteredTags.length === 0 ? (
              <div className="text-center py-8 text-xs text-[var(--text-muted)]">
                Nenhuma tag encontrada. Clique em <strong>+ Nova Tag</strong> para criar uma.
              </div>
            ) : (
              filteredTags.map((t) => {
                const count = entityTagCounts.get(t.name.toLowerCase()) || 0;
                return (
                  <div
                    key={t.id}
                    className="flex items-center justify-between p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] hover:border-[var(--text-muted)] transition-colors text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/20"
                        style={{ backgroundColor: t.color || '#64748b' }}
                      />
                      <span
                        className="font-medium px-2 py-0.5 rounded-full text-white text-[11px] shrink-0"
                        style={{ backgroundColor: t.color || '#64748b' }}
                      >
                        #{t.name}
                      </span>
                      {t.description && (
                        <span className="text-[var(--text-muted)] text-[11px] truncate hidden sm:inline">
                          — {t.description}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-mono text-[var(--text-muted)] px-1.5 py-0.5 rounded bg-[var(--bg-secondary)]" title="Fichas associadas">
                        {count} {count === 1 ? 'ficha' : 'fichas'}
                      </span>
                      <button
                        onClick={() => handleStartEdit(t)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        title="Editar Tag"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => setTagToDelete(t)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                        title="Excluir Tag"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>

      {/* Delete confirmation modal - Centered on screen, no scrolling required */}
      {tagToDelete && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-[60] animate-fadeIn"
          onClick={() => setTagToDelete(null)}
        >
          <div
            className="codex-modal border max-w-sm w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="p-2.5 rounded-xl shrink-0"
                style={{
                  backgroundColor: 'var(--semantic-danger-bg)',
                  color: 'var(--semantic-danger-fg)',
                }}
              >
                <Trash2 size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold codex-theme-heading text-[var(--text-primary)]">
                  Excluir Tag
                </h3>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Deseja realmente remover a tag{' '}
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium text-white shadow-2xs"
                    style={{ backgroundColor: tagToDelete.color || '#64748b' }}
                  >
                    #{tagToDelete.name}
                  </span>
                  ?
                </p>
              </div>
            </div>

            {(() => {
              const count = entityTagCounts.get(tagToDelete.name.toLowerCase()) || 0;
              if (count > 0) {
                return (
                  <div
                    className="p-2.5 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--semantic-warn-bg)',
                      borderColor: 'var(--semantic-warn-border)',
                      color: 'var(--semantic-warn-fg)',
                    }}
                  >
                    Esta tag está presente em <strong>{count}</strong> {count === 1 ? 'ficha' : 'fichas'}.
                  </div>
                );
              }
              return null;
            })()}

            <div className="flex items-center gap-2 justify-end pt-2 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setTagToDelete(null)}
                className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer shadow-xs transition-colors"
              >
                <Trash2 size={13} />
                <span>Confirmar Exclusão</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </ModalPortal>
  );
};
