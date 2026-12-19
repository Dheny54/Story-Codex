import React, { useState, useEffect } from 'react';
import { X, Folder, FolderPlus, Palette, Trash2, AlertCircle } from 'lucide-react';
import { EntityFolder, CategoryDefinition } from '../types/codex';
import { ModalPortal } from './ModalPortal';

interface FolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  folder?: EntityFolder | null; // if editing
  categoryId: string;
  categoryName?: string;
  categories?: CategoryDefinition[];
  onSave: (folderData: { name: string; categoryId: string; description?: string; color?: string }) => void;
  onDelete?: (folderId: string) => void;
  entityCountInFolder?: number;
}

const FOLDER_COLORS = [
  { name: 'Âmbar', hex: '#f59e0b' },
  { name: 'Esmeralda', hex: '#10b981' },
  { name: 'Azul', hex: '#3b82f6' },
  { name: 'Índigo', hex: '#6366f1' },
  { name: 'Violeta', hex: '#8b5cf6' },
  { name: 'Rosa', hex: '#ec4899' },
  { name: 'Vermelho', hex: '#ef4444' },
  { name: 'Ciano', hex: '#06b6d4' },
  { name: 'Laranja', hex: '#f97316' },
  { name: 'Ardósia', hex: '#64748b' }
];

export const FolderModal: React.FC<FolderModalProps> = ({
  isOpen,
  onClose,
  folder,
  categoryId,
  categoryName,
  categories = [],
  onSave,
  onDelete,
  entityCountInFolder = 0
}) => {
  const [name, setName] = useState('');
  const [targetCategory, setTargetCategory] = useState(categoryId);
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#f59e0b');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (folder) {
      setName(folder.name || '');
      setTargetCategory(folder.categoryId || categoryId);
      setDescription(folder.description || '');
      setColor(folder.color || '#f59e0b');
    } else {
      setName('');
      setTargetCategory(categoryId);
      setDescription('');
      setColor('#f59e0b');
    }
    setConfirmDelete(false);
  }, [folder, categoryId, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      categoryId: targetCategory || categoryId,
      description: description.trim() || undefined,
      color
    });
    onClose();
  };

  const isEditing = Boolean(folder && folder.id);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="codex-modal border w-full max-w-md overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)]">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ backgroundColor: `${color}20`, color: color }}
            >
              {isEditing ? <Folder size={18} /> : <FolderPlus size={18} />}
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                {isEditing ? 'Editar Pasta' : 'Nova Pasta'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {categoryName ? `Dentro de "${categoryName}"` : 'Agrupamento de fichas'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Folder Name */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono mb-1">
              Nome da Pasta *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Divindades Antigas, Investigadores do Caso, Tripulação Estelar..."
              className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-sm font-semibold focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Category Selector (if editing or needed) */}
          {categories.length > 0 && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono mb-1">
                Categoria de Fichas
              </label>
              <select
                value={targetCategory}
                onChange={(e) => setTargetCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono mb-1">
              Descrição (Opcional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex: Entidades celestiais veneradas em todo o continente..."
              className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>

          {/* Color Palette */}
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono mb-2 flex items-center gap-1.5">
              <Palette size={13} />
              <span>Cor da Pasta</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {FOLDER_COLORS.map((c) => {
                const isSelected = color.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                    className={`w-7 h-7 rounded-full cursor-pointer transition-all flex items-center justify-center ${
                      isSelected
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-surface)] scale-110'
                        : 'opacity-80 hover:opacity-100 hover:scale-105'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Delete Area if editing */}
          {isEditing && onDelete && folder && (
            <div className="pt-3 border-t border-[var(--border-color)] mt-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center gap-1.5 text-xs font-medium cursor-pointer hover:opacity-85"
                  style={{ color: 'var(--semantic-danger-fg)' }}
                >
                  <Trash2 size={13} />
                  <span>Excluir esta pasta...</span>
                </button>
              ) : (
                <div
                  className="p-3 rounded-lg border space-y-2"
                  style={{
                    backgroundColor: 'var(--semantic-danger-bg)',
                    borderColor: 'var(--semantic-danger-border)',
                  }}
                >
                  <div className="flex items-start gap-2" style={{ color: 'var(--semantic-danger-fg)' }}>
                    <AlertCircle size={16} className="shrink-0 mt-0.5" />
                    <p className="text-xs leading-relaxed">
                      Confirmar exclusão da pasta <strong>"{folder.name}"</strong>?
                      {entityCountInFolder > 0 && (
                        <span>
                          {' '}
                          As <strong>{entityCountInFolder} fichas</strong> contidas nela{' '}
                          <strong>NÃO serão apagadas</strong>: elas serão movidas para a raiz da categoria.
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(folder.id);
                        onClose();
                      }}
                      className="px-3 py-1 text-xs rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                    >
                      Sim, Excluir Pasta
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-4 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer disabled:opacity-50"
            >
              {isEditing ? 'Salvar Alterações' : 'Criar Pasta'}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
