import React, { useState } from 'react';
import { X, FolderInput, Folder, FolderPlus, Check, Layers } from 'lucide-react';
import { EntityFolder, Entity } from '../types/codex';
import { ModalPortal } from './ModalPortal';

interface MoveToFolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  entities: Entity[];
  folders: EntityFolder[];
  categoryId: string;
  categoryLabel?: string;
  onMoveToFolder: (entityIds: string[], folderId: string | undefined) => void;
  onCreateAndMove: (entityIds: string[], newFolderName: string, categoryId: string) => void;
}

export const MoveToFolderModal: React.FC<MoveToFolderModalProps> = ({
  isOpen,
  onClose,
  entities,
  folders,
  categoryId,
  categoryLabel,
  onMoveToFolder,
  onCreateAndMove
}) => {
  const [selectedFolderId, setSelectedFolderId] = useState<string | 'root'>('root');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  if (!isOpen || entities.length === 0) return null;

  // Filter folders that belong to this category (or show all relevant)
  const categoryFolders = folders.filter(
    (f) => !categoryId || categoryId === 'todas' || f.categoryId === categoryId
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entityIds = entities.map((e) => e.id);

    if (isCreatingNew) {
      if (!newFolderName.trim()) return;
      onCreateAndMove(
        entityIds,
        newFolderName.trim(),
        categoryId === 'todas' ? (entities[0]?.type || 'personagem') : categoryId
      );
    } else {
      onMoveToFolder(entityIds, selectedFolderId === 'root' ? undefined : selectedFolderId);
    }
    onClose();
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="codex-modal border w-full max-w-md overflow-hidden flex flex-col max-h-[min(85dvh,calc(100dvh-1.5rem))]">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center">
              <FolderInput size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Mover {entities.length === 1 ? 'Ficha' : `${entities.length} Fichas`}
              </h2>
              <p className="text-xs text-[var(--text-muted)] truncate max-w-xs">
                {entities.length === 1 ? entities[0].name : `${entities.length} selecionadas em ${categoryLabel || 'Categoria'}`}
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
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono mb-2">
              Selecione o destino
            </label>

            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
              {/* Option: Root (No folder) */}
              <button
                type="button"
                onClick={() => {
                  setSelectedFolderId('root');
                  setIsCreatingNew(false);
                }}
                className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors cursor-pointer ${
                  selectedFolderId === 'root' && !isCreatingNew
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers size={16} className="text-[var(--text-muted)]" />
                  <div>
                    <div className="text-xs font-medium">Sem Pasta (Raiz da Categoria)</div>
                    <div className="text-[10px] text-[var(--text-muted)]">Ficha ficará solta na lista principal</div>
                  </div>
                </div>
                {selectedFolderId === 'root' && !isCreatingNew && (
                  <Check size={16} className="text-[var(--accent)] shrink-0" />
                )}
              </button>

              {/* Folders in this category */}
              {categoryFolders.map((folder) => {
                const isSelected = selectedFolderId === folder.id && !isCreatingNew;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => {
                      setSelectedFolderId(folder.id);
                      setIsCreatingNew(false);
                    }}
                    className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                        : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className="w-6 h-6 rounded flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: `${folder.color || '#f59e0b'}20`,
                          color: folder.color || '#f59e0b'
                        }}
                      >
                        <Folder size={14} />
                      </div>
                      <div className="truncate">
                        <div className="text-xs font-medium truncate">{folder.name}</div>
                        {folder.description && (
                          <div className="text-[10px] text-[var(--text-muted)] truncate max-w-xs">
                            {folder.description}
                          </div>
                        )}
                      </div>
                    </div>
                    {isSelected && <Check size={16} className="text-[var(--accent)] shrink-0" />}
                  </button>
                );
              })}

              {/* Option: Create new folder */}
              <button
                type="button"
                onClick={() => setIsCreatingNew(true)}
                className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-colors cursor-pointer ${
                  isCreatingNew
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                    : 'border-dashed border-[var(--border-color)] bg-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--text-muted)]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FolderPlus size={16} className={isCreatingNew ? 'text-[var(--accent)]' : ''} />
                  <span className="text-xs">+ Criar Nova Pasta...</span>
                </div>
                {isCreatingNew && <Check size={16} className="text-[var(--accent)] shrink-0" />}
              </button>
            </div>
          </div>

          {/* New folder input if user selected create new */}
          {isCreatingNew && (
            <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono">
                Nome da Nova Pasta
              </label>
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Ex: Divindades Menores..."
                className="w-full px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}

          {/* Actions */}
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
              disabled={isCreatingNew && !newFolderName.trim()}
              className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer disabled:opacity-50"
            >
              Mover Ficha{entities.length > 1 ? 's' : ''}
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
