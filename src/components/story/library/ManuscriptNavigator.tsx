import React, { useMemo, useState } from 'react';
import {
  Plus,
  FolderPlus,
  ChevronUp,
  ChevronDown,
  Copy,
  Trash2,
  Edit2,
  Check,
  X,
  FileText,
  FolderOpen,
  GripVertical,
} from 'lucide-react';
import { ChapterSummary, WorkPart } from '../../../types/codex';
import {
  CHAPTER_STATUS_LABELS,
  getOrderedWorkChapters,
} from '../../../utils/manuscriptUtils';

interface ManuscriptNavigatorProps {
  parts: WorkPart[];
  chapters: ChapterSummary[];
  activeChapterId?: string;
  onSelectChapter: (chapterId: string) => void;
  onCreateChapter: (partId?: string) => void;
  onDuplicateChapter: (chapterId: string) => void;
  onDeleteChapter: (chapterId: string) => void;
  onReorderChapters: (partId: string | undefined, orderedChapterIds: string[]) => void;
  onMoveChapterToPart: (chapterId: string, targetPartId: string | undefined) => void;
  onCreatePart: (title: string, description?: string) => void;
  onUpdatePart: (part: WorkPart) => void;
  onDeletePart: (partId: string) => void;
  onReorderParts: (orderedPartIds: string[]) => void;
  readOnly?: boolean;
}

export const ManuscriptNavigator: React.FC<ManuscriptNavigatorProps> = ({
  parts,
  chapters,
  activeChapterId,
  onSelectChapter,
  onCreateChapter,
  onDuplicateChapter,
  onDeleteChapter,
  onReorderChapters,
  onMoveChapterToPart,
  onCreatePart,
  onUpdatePart,
  onDeletePart,
  onReorderParts,
  readOnly = false,
}) => {
  const [newPartOpen, setNewPartOpen] = useState(false);
  const [newPartTitle, setNewPartTitle] = useState('');
  const [newPartDesc, setNewPartDesc] = useState('');
  const [editingPartId, setEditingPartId] = useState<string | null>(null);
  const [editingPartTitle, setEditingPartTitle] = useState('');
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);
  const [confirmDeletePartId, setConfirmDeletePartId] = useState<string | null>(null);
  const [draggedChapterId, setDraggedChapterId] = useState<string | null>(null);

  const sortedParts = useMemo(
    () =>
      [...(parts || [])].sort(
        (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt.localeCompare(b.createdAt)
      ),
    [parts]
  );

  const orderedItems = useMemo(
    () => getOrderedWorkChapters(sortedParts, chapters),
    [sortedParts, chapters]
  );

  const partIdsSet = useMemo(() => new Set(sortedParts.map((p) => p.id)), [sortedParts]);

  const unpartedItems = useMemo(
    () => orderedItems.filter((item) => !item.part || !partIdsSet.has(item.part.id)),
    [orderedItems, partIdsSet]
  );

  const handleCreatePartSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !newPartTitle.trim()) return;
    onCreatePart(newPartTitle.trim(), newPartDesc.trim() || undefined);
    setNewPartTitle('');
    setNewPartDesc('');
    setNewPartOpen(false);
  };

  const moveItemInGroup = (
    groupItems: typeof orderedItems,
    index: number,
    direction: -1 | 1,
    partId: string | undefined
  ) => {
    if (readOnly) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= groupItems.length) return;
    const ids = groupItems.map((i) => i.chapter.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    onReorderChapters(partId, ids);
  };

  const movePart = (index: number, direction: -1 | 1) => {
    if (readOnly) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sortedParts.length) return;
    const ids = sortedParts.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    onReorderParts(ids);
  };

  const handleDropOnChapter = (targetChapterId: string, targetPartId: string | undefined) => {
    if (readOnly) {
      setDraggedChapterId(null);
      return;
    }
    if (!draggedChapterId || draggedChapterId === targetChapterId) {
      setDraggedChapterId(null);
      return;
    }
    const dragged = chapters.find((c) => c.id === draggedChapterId);
    if (!dragged) {
      setDraggedChapterId(null);
      return;
    }

    if ((dragged.partId || undefined) !== (targetPartId || undefined)) {
      onMoveChapterToPart(draggedChapterId, targetPartId);
    } else {
      const siblings = orderedItems
        .filter((i) => (i.part?.id || undefined) === (targetPartId || undefined))
        .map((i) => i.chapter.id);
      const fromIdx = siblings.indexOf(draggedChapterId);
      const toIdx = siblings.indexOf(targetChapterId);
      if (fromIdx !== -1 && toIdx !== -1) {
        siblings.splice(fromIdx, 1);
        siblings.splice(toIdx, 0, draggedChapterId);
        onReorderChapters(targetPartId, siblings);
      }
    }
    setDraggedChapterId(null);
  };

  const renderChapterRow = (
    item: (typeof orderedItems)[number],
    idx: number,
    groupItems: typeof orderedItems,
    partId: string | undefined
  ) => {
    const { chapter, chapterNumber } = item;
    const isActive = chapter.id === activeChapterId;
    const isConfirmingDelete = confirmDeleteChapterId === chapter.id;

    return (
      <div
        key={chapter.id}
        draggable={!readOnly}
        onDragStart={() => {
          if (!readOnly) setDraggedChapterId(chapter.id);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!readOnly) handleDropOnChapter(chapter.id, partId);
        }}
        className={`group rounded-lg border px-2.5 py-2 transition-colors ${
          isActive
            ? 'border-[var(--accent)] bg-[var(--accent)]/10'
            : 'border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-secondary)]/65'
        }`}
      >
        <div
          onClick={() => onSelectChapter(chapter.id)}
          className="flex items-start justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-start gap-1.5 min-w-0">
            {!readOnly && (
              <GripVertical
                size={13}
                className="text-[var(--text-muted)] opacity-45 mt-0.5 shrink-0 cursor-grab"
              />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                <span className="font-mono text-[11px] text-[var(--accent)] mr-1.5">
                  {chapterNumber}.
                </span>
                {chapter.title?.trim() || `Capítulo ${chapterNumber}`}
              </div>
              <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                <span>{CHAPTER_STATUS_LABELS[chapter.status]}</span>
                <span>·</span>
                <span>{chapter.wordCount || 0} pal.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Row actions */}
        {!readOnly && (isConfirmingDelete ? (
          <div className="mt-2 pt-1.5 border-t border-[var(--border-color)] flex items-center justify-between gap-1 text-[10px]">
            <span className="text-[var(--semantic-danger-fg)] font-semibold">Excluir capítulo?</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onDeleteChapter(chapter.id);
                  setConfirmDeleteChapterId(null);
                }}
                className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
              >
                Sim
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteChapterId(null)}
                className="px-1.5 py-0.5 rounded border border-[var(--border-color)] text-[var(--text-secondary)] cursor-pointer"
              >
                Não
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-1.5 pt-1 border-t border-[var(--border-color)]/50 hidden group-hover:flex codex-touch-flex items-center justify-between gap-1 text-[var(--text-muted)]">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveItemInGroup(groupItems, idx, -1, partId)}
                title="Mover para cima"
                className="p-0.5 rounded hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronUp size={12} />
              </button>
              <button
                type="button"
                disabled={idx === groupItems.length - 1}
                onClick={() => moveItemInGroup(groupItems, idx, 1, partId)}
                title="Mover para baixo"
                className="p-0.5 rounded hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
              >
                <ChevronDown size={12} />
              </button>
              {sortedParts.length > 0 && (
                <select
                  aria-label="Mover capítulo para parte"
                  value={chapter.partId || ''}
                  onChange={(e) => onMoveChapterToPart(chapter.id, e.target.value || undefined)}
                  className="ml-1 px-1 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[10px] text-[var(--text-secondary)] max-w-[95px]"
                >
                  <option value="">Sem parte</option>
                  {sortedParts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onDuplicateChapter(chapter.id)}
                title="Duplicar capítulo"
                className="p-0.5 rounded hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Copy size={12} />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteChapterId(chapter.id)}
                title="Excluir capítulo"
                className="p-0.5 rounded hover:text-[var(--semantic-danger-fg)] cursor-pointer"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-2.5 border-b border-[var(--border-color)] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          Estrutura da Obra
        </span>
        {!readOnly && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setNewPartOpen((v) => !v)}
              title="Nova Parte"
              className="p-1 rounded border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer"
            >
              <FolderPlus size={13} />
            </button>
            <button
              type="button"
              onClick={() => onCreateChapter(undefined)}
              title="Novo Capítulo"
              className="flex items-center gap-1 px-2 py-1 rounded codex-btn-primary text-[11px] font-semibold cursor-pointer"
            >
              <Plus size={12} />
              <span>Capítulo</span>
            </button>
          </div>
        )}
      </div>

      {/* Inline New Part Form */}
      {!readOnly && newPartOpen && (
        <form
          onSubmit={handleCreatePartSubmit}
          className="p-3 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-2 text-xs"
        >
          <input
            type="text"
            autoFocus
            value={newPartTitle}
            onChange={(e) => setNewPartTitle(e.target.value)}
            placeholder="Nome da Parte (ex: Parte I — A Queda)"
            className="w-full px-2.5 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
          <input
            type="text"
            value={newPartDesc}
            onChange={(e) => setNewPartDesc(e.target.value)}
            placeholder="Descrição opcional"
            className="w-full px-2.5 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)] focus:outline-none"
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setNewPartOpen(false)}
              className="px-2 py-1 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="codex-btn-primary px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer"
            >
              Criar Parte
            </button>
          </div>
        </form>
      )}

      {/* Outline Scroll Area */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {orderedItems.length === 0 && sortedParts.length === 0 ? (
          <div className="p-4 text-center border border-dashed border-[var(--border-color)] rounded-lg text-xs text-[var(--text-muted)] space-y-2">
            <FileText size={20} className="mx-auto opacity-50" />
            <p>Nenhum capítulo criado ainda.</p>
            {!readOnly && (
              <button
                type="button"
                onClick={() => onCreateChapter(undefined)}
                className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
              >
                Criar Primeiro Capítulo
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Unparted / Root Chapters */}
            {(unpartedItems.length > 0 || sortedParts.length > 0) && (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!readOnly && draggedChapterId) {
                    onMoveChapterToPart(draggedChapterId, undefined);
                    setDraggedChapterId(null);
                  }
                }}
                className="space-y-1"
              >
                {sortedParts.length > 0 && unpartedItems.length > 0 && (
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    Capítulos Iniciais / Sem Parte
                  </div>
                )}
                {unpartedItems.map((item, idx) =>
                  renderChapterRow(item, idx, unpartedItems, undefined)
                )}
              </div>
            )}

            {/* Parts & their Chapters */}
            {sortedParts.map((part, pIdx) => {
              const partItems = orderedItems.filter((i) => i.part?.id === part.id);
              const isEditing = !readOnly && editingPartId === part.id;
              const isConfirmingPartDel = !readOnly && confirmDeletePartId === part.id;

              return (
                <div
                  key={part.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!readOnly && draggedChapterId) {
                      onMoveChapterToPart(draggedChapterId, part.id);
                      setDraggedChapterId(null);
                    }
                  }}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 p-2 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    {isEditing ? (
                      <div className="flex-1 flex items-center gap-1">
                        <input
                          type="text"
                          autoFocus
                          value={editingPartTitle}
                          onChange={(e) => setEditingPartTitle(e.target.value)}
                          className="flex-1 px-2 py-1 rounded border border-[var(--accent)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (editingPartTitle.trim()) {
                              onUpdatePart({
                                ...part,
                                title: editingPartTitle.trim(),
                                updatedAt: new Date().toISOString(),
                              });
                            }
                            setEditingPartId(null);
                          }}
                          className="p-1 text-emerald-500 cursor-pointer"
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPartId(null)}
                          className="p-1 text-[var(--text-muted)] cursor-pointer"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="min-w-0 flex items-center gap-1.5">
                          <FolderOpen size={13} className="text-[var(--accent)] shrink-0" />
                          <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {part.title}
                          </span>
                        </div>
                        {!readOnly && (
                          <div className="flex items-center gap-0.5 text-[var(--text-muted)] shrink-0">
                            <button
                              type="button"
                              disabled={pIdx === 0}
                              onClick={() => movePart(pIdx, -1)}
                              title="Subir parte"
                              className="p-0.5 hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronUp size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={pIdx === sortedParts.length - 1}
                              onClick={() => movePart(pIdx, 1)}
                              title="Descer parte"
                              className="p-0.5 hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ChevronDown size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => onCreateChapter(part.id)}
                              title="Novo capítulo nesta parte"
                              className="p-0.5 hover:text-[var(--accent)] cursor-pointer"
                            >
                              <Plus size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPartId(part.id);
                                setEditingPartTitle(part.title);
                              }}
                              title="Renomear parte"
                              className="p-0.5 hover:text-[var(--text-primary)] cursor-pointer"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePartId(part.id)}
                              title="Excluir parte (preserva capítulos)"
                              className="p-0.5 hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {isConfirmingPartDel && (
                    <div className="p-2 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[10px] space-y-1.5">
                      <p className="text-[var(--text-secondary)]">
                        Excluir esta parte? Os capítulos serão movidos para fora da parte sem perder o texto.
                      </p>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePartId(null)}
                          className="px-2 py-0.5 rounded border border-[var(--border-color)] cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeletePart(part.id);
                            setConfirmDeletePartId(null);
                          }}
                          className="px-2 py-0.5 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                        >
                          Excluir Parte
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1 pl-1">
                    {partItems.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] italic text-[var(--text-muted)]">
                        {readOnly ? 'Parte sem capítulos.' : 'Parte vazia — adicione ou arraste capítulos aqui.'}
                      </div>
                    ) : (
                      partItems.map((item, idx) =>
                        renderChapterRow(item, idx, partItems, part.id)
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};
