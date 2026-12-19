import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Edit2,
  Copy,
  Trash2,
  Star,
  ArrowRight,
  Library,
} from 'lucide-react';
import {
  Chapter,
  CharacterArc,
  Entity,
  LiteraryWork,
  StoryConflict,
  StoryScene,
  TimelineEvent,
  WorkPart,
  WorkStatus,
  WorkType,
} from '../../../types/codex';
import { codexDB } from '../../../db/indexedDB';
import {
  computeWorkProgress,
  sanitizeCoverImageUrl,
  WORK_STATUS_LABELS,
  WORK_TYPE_LABELS,
} from '../../../utils/manuscriptUtils';
import { WorkFormModal } from './WorkFormModal';
import { WorkWorkspace } from './WorkWorkspace';
import { StoryToolTab } from '../../StoryToolsView';
import { ModalPortal } from '../../ModalPortal';

interface WorkMetricsCache {
  chapterCount: number;
  wordCount: number;
  completionPercentage: number;
}

interface NarrativeLibraryViewProps {
  projectId: string;
  entities: Entity[];
  arcs: CharacterArc[];
  conflicts: StoryConflict[];
  scenes: StoryScene[];
  timeline?: TimelineEvent[];
  onUpdateScene?: (scene: StoryScene) => void;
  onOpenEntity?: (entityId: string) => void;
  onJumpToStoryTab?: (tab: StoryToolTab) => void;
  readOnly?: boolean;
  preloadedWorks?: LiteraryWork[];
  preloadedParts?: WorkPart[];
  preloadedChapters?: Chapter[];
  reloadToken?: number;
}

export const NarrativeLibraryView: React.FC<NarrativeLibraryViewProps> = ({
  projectId,
  entities,
  arcs,
  conflicts,
  scenes,
  timeline = [],
  onUpdateScene,
  onOpenEntity,
  onJumpToStoryTab,
  readOnly = false,
  preloadedWorks,
  preloadedParts,
  preloadedChapters,
  reloadToken = 0,
}) => {
  const [works, setWorks] = useState<LiteraryWork[]>([]);
  const [metricsByWork, setMetricsByWork] = useState<Record<string, WorkMetricsCache>>({});
  const [isLoading, setIsLoading] = useState(true);

  const [activeWorkId, setActiveWorkId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('todos');
  const [filterStatus, setFilterStatus] = useState<string>('todos');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingWork, setEditingWork] = useState<LiteraryWork | undefined>(undefined);
  const [confirmDeleteWork, setConfirmDeleteWork] = useState<LiteraryWork | null>(null);

  const loadLibrary = useCallback(async () => {
    setIsLoading(true);
    try {
      if (preloadedWorks !== undefined || readOnly) {
        const loadedWorks = preloadedWorks || [];
        const allParts = preloadedParts || [];
        const allChapters = preloadedChapters || [];
        setWorks(loadedWorks);

        const metricPairs = loadedWorks.map((w) => {
          const parts = allParts.filter((p) => p.workId === w.id);
          const chapters = allChapters.filter((c) => c.workId === w.id);
          const prog = computeWorkProgress(chapters, parts);
          return [
            w.id,
            {
              chapterCount: prog.totalChapters,
              wordCount: prog.totalWords,
              completionPercentage: prog.completionPercentage,
            },
          ] as const;
        });
        setMetricsByWork(Object.fromEntries(metricPairs));
      } else {
        const loadedWorks = await codexDB.getWorks(projectId);
        setWorks(loadedWorks);

        const metricPairs = await Promise.all(
          loadedWorks.map(async (w) => {
            const [parts, summaries] = await Promise.all([
              codexDB.getWorkParts(w.id, projectId),
              codexDB.getChapterSummariesByWork(w.id, projectId),
            ]);
            const prog = computeWorkProgress(summaries, parts);
            return [
              w.id,
              {
                chapterCount: prog.totalChapters,
                wordCount: prog.totalWords,
                completionPercentage: prog.completionPercentage,
              },
            ] as const;
          })
        );
        setMetricsByWork(Object.fromEntries(metricPairs));
      }
    } catch (err) {
      console.error('Erro ao carregar Biblioteca Narrativa:', err);
    } finally {
      setIsLoading(false);
    }
  }, [projectId, readOnly, preloadedWorks, preloadedParts, preloadedChapters]);

  useEffect(() => {
    setActiveWorkId(null);
  }, [projectId]);

  useEffect(() => {
    loadLibrary();
  }, [projectId, reloadToken, loadLibrary]);

  const activeWork = useMemo(
    () => works.find((w) => w.id === activeWorkId) || null,
    [works, activeWorkId]
  );

  const filteredWorks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return works.filter((w) => {
      if (filterType !== 'todos' && w.type !== filterType) return false;
      if (filterStatus !== 'todos' && w.status !== filterStatus) return false;
      if (!q) return true;
      return (
        w.title.toLowerCase().includes(q) ||
        (w.subtitle || '').toLowerCase().includes(q) ||
        (w.synopsis || '').toLowerCase().includes(q)
      );
    });
  }, [works, searchQuery, filterType, filterStatus]);

  const handleSaveWork = async (workData: LiteraryWork) => {
    if (readOnly) return;
    // Se marcar como principal, desmarca as demais obras do mesmo universo
    if (workData.isPrimary) {
      for (const other of works) {
        if (other.id !== workData.id && other.isPrimary) {
          await codexDB.saveWork({ ...other, isPrimary: false });
        }
      }
    }

    await codexDB.saveWork(workData);
    await loadLibrary();
    if (!editingWork) {
      setActiveWorkId(workData.id);
    }
  };

  const handleDuplicateWork = async (workId: string) => {
    if (readOnly) return;
    await codexDB.duplicateWork(workId);
    await loadLibrary();
  };

  const handleConfirmDeleteWork = async () => {
    if (readOnly || !confirmDeleteWork) return;
    await codexDB.deleteWork(confirmDeleteWork.id);
    if (activeWorkId === confirmDeleteWork.id) {
      setActiveWorkId(null);
    }
    setConfirmDeleteWork(null);
    await loadLibrary();
  };

  if (activeWork) {
    return (
      <WorkWorkspace
        work={activeWork}
        entities={entities}
        arcs={arcs}
        conflicts={conflicts}
        scenes={scenes}
        timeline={timeline}
        readOnly={readOnly}
        preloadedParts={preloadedParts}
        preloadedChapters={preloadedChapters}
        reloadToken={reloadToken}
        onWorkUpdated={(updated) => {
          if (readOnly) return;
          setWorks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)));
        }}
        onWorkDuplicated={async (copy) => {
          if (readOnly) return;
          await loadLibrary();
          setActiveWorkId(copy.id);
        }}
        onWorkDeleted={async () => {
          if (readOnly) return;
          setActiveWorkId(null);
          await loadLibrary();
        }}
        onBackToLibrary={() => {
          setActiveWorkId(null);
          loadLibrary();
        }}
        onUpdateScene={readOnly ? undefined : onUpdateScene}
        onOpenEntity={onOpenEntity}
        onJumpToStoryTab={readOnly ? undefined : onJumpToStoryTab}
      />
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
        <div>
          <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
            Escrita Literária do Universo
          </div>
          <h1 className="text-2xl font-bold codex-theme-heading text-[var(--text-primary)] flex items-center gap-2 mt-0.5">
            <Library size={22} className="text-[var(--accent)]" />
            <span>Biblioteca Narrativa</span>
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Organize romances, contos, roteiros e coletâneas ambientados neste universo, integrando capítulos às fichas e à cronologia.
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={() => {
              setEditingWork(undefined);
              setFormModalOpen(true);
            }}
            className="codex-btn-primary flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer shrink-0"
          >
            <Plus size={15} />
            <span>Nova Obra</span>
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar obra por título, subtítulo ou sinopse..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por tipo de obra"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
          >
            <option value="todos">Todos os tipos</option>
            {(Object.keys(WORK_TYPE_LABELS) as WorkType[]).map((t) => (
              <option key={t} value={t}>
                {WORK_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por status editorial"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
          >
            <option value="todos">Todos os status</option>
            {(Object.keys(WORK_STATUS_LABELS) as WorkStatus[]).map((st) => (
              <option key={st} value={st}>
                {WORK_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Works Grid */}
      {isLoading ? (
        <div className="p-12 text-center text-xs text-[var(--text-muted)]">
          Carregando obras da biblioteca...
        </div>
      ) : works.length === 0 ? (
        <div className="p-12 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] space-y-3">
          <BookOpen size={30} className="mx-auto text-[var(--text-muted)] opacity-60" />
          <div className="space-y-1">
            <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
              {readOnly ? 'Nenhuma obra publicada neste universo' : 'Nenhuma obra criada neste universo'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              {readOnly
                ? 'Este universo compartilhado ainda não possui obras literárias disponíveis para leitura.'
                : 'Crie sua primeira obra literária para estruturar partes e capítulos, escrever em ambiente focado e exportar em DOCX ou PDF.'}
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setEditingWork(undefined);
                setFormModalOpen(true);
              }}
              className="codex-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Plus size={14} />
              <span>Criar Primeira Obra</span>
            </button>
          )}
        </div>
      ) : filteredWorks.length === 0 ? (
        <div className="p-10 text-center border border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
          Nenhuma obra corresponde aos filtros atuais.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredWorks.map((work) => {
            const safeCover = sanitizeCoverImageUrl(work.coverImage);
            const stats = metricsByWork[work.id] || {
              chapterCount: 0,
              wordCount: 0,
              completionPercentage: 0,
            };

            return (
              <article
                key={work.id}
                className="codex-card border flex flex-col overflow-hidden hover:border-[var(--accent)] transition-colors group"
              >
                <div
                  onClick={() => setActiveWorkId(work.id)}
                  className="p-4 flex gap-4 flex-1 cursor-pointer"
                >
                  {safeCover ? (
                    <img
                      src={safeCover}
                      alt={work.title}
                      className="w-20 h-28 object-cover rounded-lg border border-[var(--border-color)] shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-28 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 p-2.5 flex flex-col justify-between shrink-0">
                      <span className="text-[9px] font-mono uppercase tracking-wider text-[var(--text-muted)] truncate">
                        {WORK_TYPE_LABELS[work.type]}
                      </span>
                      <span className="text-[11px] font-bold codex-theme-heading text-[var(--text-primary)] line-clamp-3 leading-tight">
                        {work.title}
                      </span>
                      <span className="text-[9px] font-mono text-[var(--accent)]">
                        {stats.chapterCount} cap.
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1 flex flex-col justify-between space-y-2">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--text-muted)]">
                        <span>{WORK_TYPE_LABELS[work.type]}</span>
                        <span>·</span>
                        <span>{WORK_STATUS_LABELS[work.status]}</span>
                        {work.isPrimary && (
                          <>
                            <span>·</span>
                            <span className="text-[var(--accent)] inline-flex items-center gap-0.5 font-semibold">
                              <Star size={10} />
                              Principal
                            </span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)] truncate mt-1 group-hover:text-[var(--accent)] transition-colors">
                        {work.title}
                      </h3>

                      {work.subtitle && (
                        <p className="text-xs italic text-[var(--text-secondary)] truncate">
                          {work.subtitle}
                        </p>
                      )}

                      {work.synopsis && (
                        <p className="text-xs text-[var(--text-muted)] line-clamp-2 mt-1 leading-relaxed">
                          {work.synopsis}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                        <span>
                          {stats.chapterCount} {stats.chapterCount === 1 ? 'capítulo' : 'capítulos'} ·{' '}
                          {stats.wordCount.toLocaleString('pt-BR')} palavras
                        </span>
                        <span className="text-[var(--accent)] font-semibold">
                          {stats.completionPercentage}%
                        </span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)]"
                          style={{ width: `${stats.completionPercentage}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2.5 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/30 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setActiveWorkId(work.id)}
                    className="font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Abrir obra</span>
                    <ArrowRight size={13} />
                  </button>

                  {!readOnly && (
                    <div className="flex items-center gap-1 text-[var(--text-muted)]">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingWork(work);
                          setFormModalOpen(true);
                        }}
                        title="Editar metadados da obra"
                        className="p-1.5 rounded hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateWork(work.id)}
                        title="Duplicar obra"
                        className="p-1.5 rounded hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteWork(work)}
                        title="Excluir obra"
                        className="p-1.5 rounded hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Work Modal */}
      {!readOnly && formModalOpen && (
        <WorkFormModal
          projectId={projectId}
          initialWork={editingWork}
          onSave={handleSaveWork}
          onClose={() => {
            setFormModalOpen(false);
            setEditingWork(undefined);
          }}
        />
      )}

      {/* Delete Work Confirmation Modal */}
      {!readOnly && confirmDeleteWork && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="codex-modal border w-full max-w-md p-5 space-y-4 text-xs">
              <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Excluir "{confirmDeleteWork.title}"?
              </h3>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Esta ação excluirá permanentemente esta obra, suas partes e seus capítulos escritos.
              </p>
              <p className="text-[var(--text-muted)] leading-relaxed">
                Personagens, locais, cronologia, relacionamentos e demais itens do Universo continuarão intactos.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteWork(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteWork}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                >
                  Confirmar Exclusão
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
