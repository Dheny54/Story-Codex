import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Users,
  Compass,
  StickyNote,
  Eye,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Check,
  AlertTriangle,
  RefreshCw,
  Plus,
  Search,
  X,
  ExternalLink,
  ListTree,
  ChevronLeft,
  ChevronRight,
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
} from '../../../types/codex';
import { codexDB } from '../../../db/indexedDB';
import {
  CHAPTER_STATUS_LABELS,
  computeTextMetrics,
  getOrderedWorkChapters,
  recordWorkWritingSnapshot,
  sanitizeCoverImageUrl,
  sanitizeManuscriptHtml,
  WORK_STATUS_LABELS,
  WORK_TYPE_LABELS,
} from '../../../utils/manuscriptUtils';
import { ManuscriptNavigator } from './ManuscriptNavigator';
import { LiteraryEditor, LiteraryEditorHandle } from './LiteraryEditor';
import { ManuscriptBlocksRenderer } from './ManuscriptBlocksRenderer';
import { ChapterInspectorPanel } from './ChapterInspectorPanel';
import { WorkProgressOverview } from './WorkProgressOverview';
import { ReadingModeView } from './ReadingModeView';
import { ManuscriptExportModal } from './ManuscriptExportModal';
import { QuickEntityInspectorModal } from './QuickEntityInspectorModal';
import { WorkFormModal } from './WorkFormModal';
import { StoryToolTab } from '../../StoryToolsView';
import { useSpellcheck } from '../../../contexts/SpellcheckContext';

export type WorkWorkspaceSection =
  | 'overview'
  | 'manuscript'
  | 'characters'
  | 'planning'
  | 'notes';

type SaveState = 'saved' | 'saving' | 'error';

interface WorkWorkspaceProps {
  work: LiteraryWork;
  entities: Entity[];
  arcs: CharacterArc[];
  conflicts: StoryConflict[];
  scenes: StoryScene[];
  timeline: TimelineEvent[];
  onWorkUpdated: (updated: LiteraryWork) => void;
  onWorkDuplicated: (copy: LiteraryWork) => void;
  onWorkDeleted: (workId: string) => void;
  onBackToLibrary: () => void;
  onUpdateScene?: (scene: StoryScene) => void;
  onOpenEntity?: (entityId: string) => void;
  onJumpToStoryTab?: (tab: StoryToolTab) => void;
  readOnly?: boolean;
  preloadedParts?: WorkPart[];
  preloadedChapters?: Chapter[];
  reloadToken?: number;
}

export const WorkWorkspace: React.FC<WorkWorkspaceProps> = ({
  work: initialWork,
  entities,
  arcs,
  conflicts,
  scenes,
  timeline,
  onWorkUpdated,
  onWorkDuplicated,
  onWorkDeleted,
  onBackToLibrary,
  onUpdateScene,
  onOpenEntity,
  onJumpToStoryTab,
  readOnly = false,
  preloadedParts,
  preloadedChapters,
  reloadToken = 0,
}) => {
  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

  const [work, setWork] = useState<LiteraryWork>(initialWork);
  const [parts, setParts] = useState<WorkPart[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [section, setSection] = useState<WorkWorkspaceSection>('manuscript');
  const [navCollapsed, setNavCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [structureOpen, setStructureOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false
  );
  const [readingMode, setReadingMode] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [inspectedEntity, setInspectedEntity] = useState<Entity | null>(null);

  const [activeChapterId, setActiveChapterId] = useState<string | undefined>(undefined);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveErrorText, setSaveErrorText] = useState<string | null>(null);

  const [linkedCharSearch, setLinkedCharSearch] = useState('');

  const editorRef = useRef<LiteraryEditorHandle | null>(null);
  const pendingRetryChapterRef = useRef<Chapter | null>(null);
  const pendingRetryWorkRef = useRef<LiteraryWork | null>(null);
  const workNotesTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setWork(initialWork);
  }, [initialWork]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) {
        setStructureOpen(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (readOnly && section === 'notes') {
      setSection('manuscript');
    }
  }, [readOnly, section]);

  const lastLoadedWorkIdRef = useRef<string | null>(null);

  // Lazy load parts & chapters only for the active work
  useEffect(() => {
    let active = true;
    const isSameWorkRefresh = lastLoadedWorkIdRef.current === initialWork.id;
    const loadWorkManuscript = async () => {
      if (!isSameWorkRefresh) {
        setIsLoading(true);
      }
      try {
        if (preloadedParts !== undefined || preloadedChapters !== undefined || readOnly) {
          const loadedParts = (preloadedParts || []).filter(
            (p) => p.workId === initialWork.id
          );
          const loadedChapters = (preloadedChapters || []).filter(
            (c) => c.workId === initialWork.id
          );
          if (!active) return;
          setParts(loadedParts);
          setChapters(loadedChapters);
          const ordered = getOrderedWorkChapters(loadedParts, loadedChapters);
          setActiveChapterId((prev) =>
            prev && ordered.some((o) => o.chapter.id === prev)
              ? prev
              : ordered[0]?.chapter.id
          );
        } else {
          const [loadedParts, loadedChapters] = await Promise.all([
            codexDB.getWorkParts(initialWork.id, initialWork.projectId),
            codexDB.getChaptersByWork(initialWork.id, initialWork.projectId),
          ]);
          if (!active) return;
          setParts(loadedParts);
          setChapters(loadedChapters);
          const ordered = getOrderedWorkChapters(loadedParts, loadedChapters);
          setActiveChapterId((prev) =>
            prev && ordered.some((o) => o.chapter.id === prev)
              ? prev
              : ordered[0]?.chapter.id
          );
        }
      } catch (err) {
        console.error('Erro ao carregar manuscrito da obra:', err);
      } finally {
        lastLoadedWorkIdRef.current = initialWork.id;
        if (active) setIsLoading(false);
      }
    };
    loadWorkManuscript();
    return () => {
      active = false;
    };
  }, [initialWork.id, initialWork.projectId, readOnly, preloadedParts, preloadedChapters, reloadToken]);

  const orderedChapters = useMemo(
    () => getOrderedWorkChapters(parts, chapters),
    [parts, chapters]
  );

  const activeOrderedItem = useMemo(
    () =>
      orderedChapters.find((item) => item.chapter.id === activeChapterId) ||
      orderedChapters[0],
    [orderedChapters, activeChapterId]
  );

  const persistWorkMeta = useCallback(
    async (updatedWork: LiteraryWork) => {
      if (readOnly) return;
      setWork(updatedWork);
      onWorkUpdated(updatedWork);
      setSaveState('saving');
      setSaveErrorText(null);
      pendingRetryWorkRef.current = updatedWork;
      try {
        await codexDB.saveWork(updatedWork);
        pendingRetryWorkRef.current = null;
        setSaveState('saved');
      } catch (err: any) {
        setSaveState('error');
        setSaveErrorText(err?.message || 'Erro ao salvar dados da obra.');
      }
    },
    [onWorkUpdated, readOnly]
  );

  const persistChapter = useCallback(
    async (chapterToSave: Chapter, chaptersOverride?: Chapter[]) => {
      if (readOnly) return;
      const cleanHtml = sanitizeManuscriptHtml(chapterToSave.content || '');
      const metrics = computeTextMetrics(cleanHtml);
      const normalized: Chapter = {
        ...chapterToSave,
        content: cleanHtml,
        wordCount: metrics.words,
        charCount: metrics.characters,
        updatedAt: new Date().toISOString(),
      };

      const nextList = (chaptersOverride || chapters).map((ch) =>
        ch.id === normalized.id ? normalized : ch
      );
      setChapters(nextList);
      setSaveState('saving');
      setSaveErrorText(null);
      pendingRetryChapterRef.current = normalized;

      try {
        await codexDB.saveChapter(normalized);
        pendingRetryChapterRef.current = null;

        const totalWords = nextList.reduce((acc, c) => acc + (c.wordCount || 0), 0);
        const nextHistory = recordWorkWritingSnapshot(work.writingHistory, totalWords);
        const updatedWork: LiteraryWork = {
          ...work,
          writingHistory: nextHistory,
          updatedAt: new Date().toISOString(),
        };
        setWork(updatedWork);
        onWorkUpdated(updatedWork);
        await codexDB.saveWork(updatedWork);

        setSaveState('saved');
      } catch (err: any) {
        setSaveState('error');
        setSaveErrorText(err?.message || 'Erro ao salvar capítulo.');
      }
    },
    [chapters, work, onWorkUpdated, readOnly]
  );

  const flushActiveEditorDraft = useCallback(async () => {
    if (readOnly) return;
    const flushed = editorRef.current?.flushDraft();
    if (flushed) {
      await persistChapter(flushed);
    }
  }, [persistChapter, readOnly]);

  const handleRetrySave = async () => {
    if (pendingRetryChapterRef.current) {
      await persistChapter(pendingRetryChapterRef.current);
    }
    if (pendingRetryWorkRef.current) {
      await persistWorkMeta(pendingRetryWorkRef.current);
    }
  };

  // Preservar rascunho se usuário trocar de aba interna
  const handleSwitchSection = async (nextSec: WorkWorkspaceSection) => {
    if (section === 'manuscript' && nextSec !== 'manuscript') {
      await flushActiveEditorDraft();
    }
    setSection(nextSec);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setNavCollapsed(true);
      setStructureOpen(false);
      setInspectorOpen(false);
    }
  };

  const handleSelectChapter = async (chapterId: string) => {
    if (chapterId !== activeChapterId && section === 'manuscript') {
      await flushActiveEditorDraft();
    }
    setActiveChapterId(chapterId);
    setSection('manuscript');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setStructureOpen(false);
      setNavCollapsed(true);
    }
  };

  const handleBack = async () => {
    if (section === 'manuscript') {
      await flushActiveEditorDraft();
    }
    onBackToLibrary();
  };

  const handleOpenReading = async () => {
    if (section === 'manuscript') {
      await flushActiveEditorDraft();
    }
    setReadingMode(true);
  };

  const handleOpenExport = async () => {
    if (readOnly) return;
    if (section === 'manuscript') {
      await flushActiveEditorDraft();
    }
    setExportModalOpen(true);
  };

  // Chapter & Part Operations
  const handleCreateChapter = async (partId?: string) => {
    if (readOnly) return;
    await flushActiveEditorDraft();
    const siblings = chapters.filter((c) => (c.partId || undefined) === (partId || undefined));
    const maxOrder = siblings.reduce((m, c) => Math.max(m, c.order || 0), 0);
    const now = new Date().toISOString();
    const newChapter: Chapter = {
      id: `chap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: work.projectId,
      workId: work.id,
      partId: partId || undefined,
      order: maxOrder + 1,
      title: undefined,
      content: '<p></p>',
      wordCount: 0,
      charCount: 0,
      status: 'nao_iniciado',
      characterIds: [],
      references: {
        sceneIds: [],
        timelineEventIds: [],
        entityIds: [],
      },
      createdAt: now,
      updatedAt: now,
    };

    const nextChapters = [...chapters, newChapter];
    setChapters(nextChapters);
    setActiveChapterId(newChapter.id);
    setSection('manuscript');
    await codexDB.saveChapter(newChapter);
  };

  const handleDuplicateChapter = async (chapterId: string) => {
    if (readOnly) return;
    await flushActiveEditorDraft();
    const original = chapters.find((c) => c.id === chapterId);
    if (!original) return;
    const now = new Date().toISOString();
    const siblings = chapters.filter(
      (c) => (c.partId || undefined) === (original.partId || undefined)
    );
    const maxOrder = siblings.reduce((m, c) => Math.max(m, c.order || 0), 0);

    const copy: Chapter = {
      ...JSON.parse(JSON.stringify(original)),
      id: `chap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: original.title ? `${original.title} (Cópia)` : undefined,
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };
    const nextChapters = [...chapters, copy];
    setChapters(nextChapters);
    setActiveChapterId(copy.id);
    await codexDB.saveChapter(copy);
  };

  const handleDeleteChapter = async (chapterId: string) => {
    if (readOnly) return;
    await codexDB.deleteChapter(chapterId);
    const remaining = chapters.filter((c) => c.id !== chapterId);
    setChapters(remaining);
    if (activeChapterId === chapterId) {
      const nextOrdered = getOrderedWorkChapters(parts, remaining);
      setActiveChapterId(nextOrdered[0]?.chapter.id);
    }
  };

  const handleReorderChapters = async (
    partId: string | undefined,
    orderedIds: string[]
  ) => {
    if (readOnly) return;
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
    const next = chapters.map((c) =>
      orderMap.has(c.id)
        ? { ...c, partId: partId || undefined, order: orderMap.get(c.id)! }
        : c
    );
    setChapters(next);
    await codexDB.reorderChapters(work.id, partId, orderedIds);
  };

  const handleMoveChapterToPart = async (
    chapterId: string,
    targetPartId: string | undefined
  ) => {
    if (readOnly) return;
    await codexDB.moveChapterToPart(chapterId, targetPartId);
    const reloaded = await codexDB.getChaptersByWork(work.id, work.projectId);
    setChapters(reloaded);
  };

  const handleCreatePart = async (title: string, description?: string) => {
    if (readOnly) return;
    const now = new Date().toISOString();
    const maxOrder = parts.reduce((m, p) => Math.max(m, p.order || 0), 0);
    const newPart: WorkPart = {
      id: `part_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: work.projectId,
      workId: work.id,
      title,
      description,
      order: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };
    setParts((prev) => [...prev, newPart]);
    await codexDB.saveWorkPart(newPart);
  };

  const handleUpdatePart = async (updatedPart: WorkPart) => {
    if (readOnly) return;
    setParts((prev) => prev.map((p) => (p.id === updatedPart.id ? updatedPart : p)));
    await codexDB.saveWorkPart(updatedPart);
  };

  const handleDeletePart = async (partId: string) => {
    if (readOnly) return;
    await codexDB.deleteWorkPart(partId);
    setParts((prev) => prev.filter((p) => p.id !== partId));
    setChapters((prev) =>
      prev.map((c) => (c.partId === partId ? { ...c, partId: undefined } : c))
    );
  };

  const handleReorderParts = async (orderedIds: string[]) => {
    if (readOnly) return;
    const map = new Map(orderedIds.map((id, idx) => [id, idx + 1]));
    setParts((prev) =>
      prev
        .map((p) => (map.has(p.id) ? { ...p, order: map.get(p.id)! } : p))
        .sort((a, b) => a.order - b.order)
    );
    await codexDB.reorderWorkParts(work.id, orderedIds);
  };

  // Work characters & planning helpers
  const allCharacters = useMemo(
    () => entities.filter((e) => e.type === 'personagem'),
    [entities]
  );

  const chapterCharacterIds = useMemo(() => {
    const set = new Set<string>();
    chapters.forEach((ch) => (ch.characterIds || []).forEach((id) => set.add(id)));
    return set;
  }, [chapters]);

  const workLinkedCharacters = useMemo(() => {
    const combined = new Set<string>([
      ...(work.linkedCharacterIds || []),
      ...Array.from(chapterCharacterIds),
    ]);
    return allCharacters.filter((c) => combined.has(c.id));
  }, [allCharacters, work.linkedCharacterIds, chapterCharacterIds]);

  const availableWorkCharacters = useMemo(() => {
    const linked = new Set(work.linkedCharacterIds || []);
    const q = linkedCharSearch.trim().toLowerCase();
    return allCharacters.filter(
      (c) =>
        !linked.has(c.id) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.subtitle || '').toLowerCase().includes(q))
    );
  }, [allCharacters, work.linkedCharacterIds, linkedCharSearch]);

  const toggleWorkCharacter = (charId: string, add: boolean) => {
    if (readOnly) return;
    const current = work.linkedCharacterIds || [];
    const next = add
      ? Array.from(new Set([...current, charId]))
      : current.filter((id) => id !== charId);
    persistWorkMeta({
      ...work,
      linkedCharacterIds: next,
      updatedAt: new Date().toISOString(),
    });
  };

  const updatePlanningField = (
    field: keyof NonNullable<LiteraryWork['narrativePlanning']>,
    value: any
  ) => {
    if (readOnly) return;
    const current = work.narrativePlanning || {};
    persistWorkMeta({
      ...work,
      narrativePlanning: {
        ...current,
        [field]: value,
      },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleWorkNotesChange = (val: string) => {
    if (readOnly) return;
    const updated: LiteraryWork = {
      ...work,
      workNotes: val,
      updatedAt: new Date().toISOString(),
    };
    setWork(updated);
    setSaveState('saving');
    if (workNotesTimerRef.current) clearTimeout(workNotesTimerRef.current);
    workNotesTimerRef.current = setTimeout(() => {
      persistWorkMeta(updated);
    }, 450);
  };

  const handleDuplicateCurrentWork = async () => {
    if (readOnly) return;
    await flushActiveEditorDraft();
    const copy = await codexDB.duplicateWork(work.id);
    onWorkDuplicated(copy);
  };

  const handleDeleteCurrentWork = async () => {
    if (readOnly) return;
    await codexDB.deleteWork(work.id);
    onWorkDeleted(work.id);
  };

  if (readingMode) {
    return (
      <ReadingModeView
        work={work}
        parts={parts}
        chapters={chapters}
        activeChapterId={activeOrderedItem?.chapter.id}
        onSelectChapter={(id) => setActiveChapterId(id)}
        onExitReadingMode={() => setReadingMode(false)}
        readOnly={readOnly}
      />
    );
  }

  return (
    <div className="flex flex-col h-[calc(100dvh-6.25rem)] md:h-[calc(100dvh-3.5rem)] min-h-[420px] relative overflow-hidden bg-[var(--bg-primary)]">
      {/* Discreet Workspace Header */}
      <header className="border-b border-[var(--border-color)] bg-[var(--bg-surface)] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer shrink-0"
          >
            <ArrowLeft size={14} />
            <span className="hidden sm:inline">Biblioteca</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextOpen = navCollapsed;
              setNavCollapsed((v) => !v);
              if (nextOpen && typeof window !== 'undefined' && window.innerWidth < 1024) {
                setStructureOpen(false);
                setInspectorOpen(false);
              }
            }}
            title={navCollapsed ? 'Mostrar menu da obra' : 'Recolher menu da obra'}
            className="p-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            {navCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
          </button>

          {section === 'manuscript' && (
            <button
              type="button"
              onClick={() => {
                const nextOpen = !structureOpen;
                setStructureOpen(nextOpen);
                if (nextOpen && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setNavCollapsed(true);
                  setInspectorOpen(false);
                }
              }}
              title={structureOpen ? 'Ocultar estrutura e capítulos' : 'Mostrar estrutura e capítulos'}
              className={`lg:hidden flex items-center gap-1 px-2 py-1.5 rounded-md border text-xs font-medium cursor-pointer shrink-0 ${
                structureOpen
                  ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10'
                  : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListTree size={14} />
              <span className="hidden sm:inline">Capítulos</span>
            </button>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-bold codex-theme-heading text-[var(--text-primary)] truncate">
                {work.title}
              </h1>
              <span className="hidden md:inline text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                · {WORK_TYPE_LABELS[work.type]}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Save State Indicator */}
          {!readOnly && (
            <div className="flex items-center gap-1.5 text-[11px] font-mono px-2 py-1">
              {saveState === 'saving' && (
                <span
                  className="animate-pulse"
                  style={{ color: 'var(--semantic-warn-fg)' }}
                >
                  Salvando...
                </span>
              )}
              {saveState === 'saved' && (
                <span
                  className="flex items-center gap-1"
                  style={{ color: 'var(--semantic-success-fg)' }}
                >
                  <Check size={12} />
                  <span>Salvo</span>
                </span>
              )}
              {saveState === 'error' && (
                <div className="flex items-center gap-1.5" style={{ color: 'var(--semantic-danger-fg)' }}>
                  <AlertTriangle size={12} />
                  <span>{saveErrorText || 'Erro ao salvar'}</span>
                  <button
                    type="button"
                    onClick={handleRetrySave}
                    className="underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw size={11} />
                    <span>Tentar novamente</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {readOnly ? (
            <span className="px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs text-[var(--text-secondary)]">
              {WORK_STATUS_LABELS[work.status]}
            </span>
          ) : (
            <select
              aria-label="Status da obra"
              value={work.status}
              onChange={(e) =>
                persistWorkMeta({
                  ...work,
                  status: e.target.value as WorkStatus,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs text-[var(--text-primary)] focus:outline-none"
            >
              {(Object.keys(WORK_STATUS_LABELS) as WorkStatus[]).map((st) => (
                <option key={st} value={st}>
                  {WORK_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => handleSwitchSection('overview')}
            className={`px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer hidden sm:flex items-center gap-1 ${
              section === 'overview'
                ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10'
                : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BarChart3 size={13} />
            <span>Visão geral</span>
          </button>

          <button
            type="button"
            onClick={handleOpenReading}
            className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1 cursor-pointer"
          >
            <Eye size={13} />
            <span className="hidden sm:inline">Leitura</span>
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={handleOpenExport}
              className="codex-btn-primary px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={13} />
              <span>Exportar</span>
            </button>
          )}

          {section === 'manuscript' && activeOrderedItem && (
            <button
              type="button"
              onClick={() => {
                const nextOpen = !inspectorOpen;
                setInspectorOpen(nextOpen);
                if (nextOpen && typeof window !== 'undefined' && window.innerWidth < 1024) {
                  setNavCollapsed(true);
                  setStructureOpen(false);
                }
              }}
              title={inspectorOpen ? 'Ocultar elenco e referências' : 'Mostrar elenco e referências'}
              className={`p-1.5 rounded-md border cursor-pointer ${
                inspectorOpen
                  ? 'border-[var(--accent)] text-[var(--accent)] bg-[var(--accent)]/10'
                  : 'border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {inspectorOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
            </button>
          )}
        </div>
      </header>

      {/* Main Internal Workspace Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Mobile/Tablet Backdrop when any slide-over drawer is open */}
        {(!navCollapsed || (section === 'manuscript' && (structureOpen || (inspectorOpen && activeOrderedItem)))) && (
          <div
            onClick={() => {
              setNavCollapsed(true);
              setStructureOpen(false);
              setInspectorOpen(false);
            }}
            className="lg:hidden fixed inset-0 z-20 bg-black/45 backdrop-blur-xs"
            aria-hidden="true"
          />
        )}

        {/* Internal Collapsible Work Navigation */}
        {!navCollapsed && (
          <aside className="absolute inset-y-0 left-0 z-30 w-[min(15rem,82vw)] shadow-2xl lg:static lg:shadow-none lg:w-56 border-r border-[var(--border-color)] bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/80 flex flex-col justify-between p-2.5 shrink-0 overflow-y-auto">
            <nav className="space-y-1 text-xs">
              {(
                [
                  { id: 'overview', label: 'Visão geral', icon: <BarChart3 size={15} /> },
                  { id: 'manuscript', label: 'Manuscrito', icon: <BookOpen size={15} /> },
                  { id: 'characters', label: 'Personagens vinculados', icon: <Users size={15} /> },
                  { id: 'planning', label: 'Planejamento narrativo', icon: <Compass size={15} /> },
                  ...(!readOnly ? [{ id: 'notes' as WorkWorkspaceSection, label: 'Notas da obra', icon: <StickyNote size={15} /> }] : []),
                ] as { id: WorkWorkspaceSection; label: string; icon: React.ReactNode }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSwitchSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                    section === item.id
                      ? 'bg-[var(--accent)]/12 text-[var(--accent)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="pt-3 border-t border-[var(--border-color)] px-2 text-[11px] text-[var(--text-muted)] font-mono tabular-nums space-y-1">
              <div>{chapters.length} capítulos</div>
              <div>
                {chapters.reduce((acc, c) => acc + (c.wordCount || 0), 0).toLocaleString('pt-BR')}{' '}
                palavras
              </div>
            </div>
          </aside>
        )}

        {/* Active Section Viewport */}
        <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[var(--text-muted)]">
              Carregando manuscrito da obra...
            </div>
          ) : section === 'overview' ? (
            <div className="flex-1 overflow-y-auto">
              <WorkProgressOverview
                work={work}
                parts={parts}
                chapters={chapters}
                onOpenChapterInEditor={handleSelectChapter}
                onOpenManuscript={() => setSection('manuscript')}
                onOpenReadingMode={handleOpenReading}
                onOpenExport={handleOpenExport}
                onEditWork={() => {
                  if (!readOnly) setEditModalOpen(true);
                }}
                onDuplicateWork={handleDuplicateCurrentWork}
                onDeleteWork={handleDeleteCurrentWork}
                readOnly={readOnly}
              />
            </div>
          ) : section === 'manuscript' ? (
            <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative">
              {/* Outline / Structure Panel */}
              {structureOpen && (
                <div className="absolute inset-y-0 left-0 z-30 w-[min(17.5rem,85vw)] shadow-2xl lg:static lg:shadow-none lg:w-64 xl:w-72 border-r border-[var(--border-color)] bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/55 shrink-0 flex flex-col min-h-0">
                  <ManuscriptNavigator
                    parts={parts}
                    chapters={chapters}
                    activeChapterId={activeOrderedItem?.chapter.id}
                    onSelectChapter={handleSelectChapter}
                    onCreateChapter={handleCreateChapter}
                    onDuplicateChapter={handleDuplicateChapter}
                    onDeleteChapter={handleDeleteChapter}
                    onReorderChapters={handleReorderChapters}
                    onMoveChapterToPart={handleMoveChapterToPart}
                    onCreatePart={handleCreatePart}
                    onUpdatePart={handleUpdatePart}
                    onDeletePart={handleDeletePart}
                    onReorderParts={handleReorderParts}
                    readOnly={readOnly}
                  />
                </div>
              )}

              {/* Center Writing / Reading Canvas */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
                {activeOrderedItem ? (
                  readOnly ? (
                    (() => {
                      const curIdx = orderedChapters.findIndex(
                        (o) => o.chapter.id === activeOrderedItem.chapter.id
                      );
                      const prevCh = curIdx > 0 ? orderedChapters[curIdx - 1] : undefined;
                      const nextCh =
                        curIdx >= 0 && curIdx < orderedChapters.length - 1
                          ? orderedChapters[curIdx + 1]
                          : undefined;
                      return (
                        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
                          <article className="max-w-3xl mx-auto bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl px-5 sm:px-12 py-7 sm:py-12 shadow-xs">
                            <header className="text-center space-y-2 pb-7 mb-7 border-b border-[var(--border-color)]">
                              {activeOrderedItem.part && (
                                <div className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--accent)]">
                                  {activeOrderedItem.part.title}
                                </div>
                              )}
                              <div className="text-xs font-mono uppercase tracking-[0.2em] text-[var(--text-muted)] flex items-center justify-center gap-2 flex-wrap">
                                <span>Capítulo {activeOrderedItem.chapterNumber}</span>
                                <span>·</span>
                                <span>{CHAPTER_STATUS_LABELS[activeOrderedItem.chapter.status]}</span>
                                <span>·</span>
                                <span>
                                  {(activeOrderedItem.chapter.wordCount || 0).toLocaleString('pt-BR')} palavras
                                </span>
                              </div>
                              <h2 className="text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)] leading-tight">
                                {activeOrderedItem.chapter.title?.trim() ||
                                  `Capítulo ${activeOrderedItem.chapterNumber}`}
                              </h2>
                            </header>

                            <div
                              className="text-base sm:text-[17px] text-[var(--text-primary)] leading-relaxed min-h-[30vh]"
                              style={{ fontFamily: "'Cormorant Garamond', Georgia, serif" }}
                            >
                              <ManuscriptBlocksRenderer html={activeOrderedItem.chapter.content} />
                            </div>

                            <footer className="mt-10 pt-5 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 text-xs">
                              <button
                                type="button"
                                disabled={!prevCh}
                                onClick={() => prevCh && handleSelectChapter(prevCh.chapter.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <ChevronLeft size={14} />
                                <span>
                                  {prevCh ? `Cap. ${prevCh.chapterNumber}` : 'Início'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={handleOpenReading}
                                className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-[var(--accent)] hover:border-[var(--accent)] flex items-center gap-1.5 cursor-pointer font-medium"
                              >
                                <Eye size={13} />
                                <span>Modo de Leitura</span>
                              </button>

                              <button
                                type="button"
                                disabled={!nextCh}
                                onClick={() => nextCh && handleSelectChapter(nextCh.chapter.id)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                              >
                                <span>
                                  {nextCh ? `Cap. ${nextCh.chapterNumber}` : 'Fim'}
                                </span>
                                <ChevronRight size={14} />
                              </button>
                            </footer>
                          </article>
                        </div>
                      );
                    })()
                  ) : (
                    <LiteraryEditor
                      ref={editorRef}
                      chapter={activeOrderedItem.chapter}
                      chapterNumber={activeOrderedItem.chapterNumber}
                      part={activeOrderedItem.part}
                      onDraftChange={(updated) => {
                        setChapters((prev) =>
                          prev.map((ch) => (ch.id === updated.id ? updated : ch))
                        );
                      }}
                      onFlushSave={(updated) => persistChapter(updated)}
                    />
                  )
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
                    <BookOpen size={30} className="text-[var(--text-muted)] opacity-55" />
                    <div className="space-y-1">
                      <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                        {readOnly
                          ? `Nenhum capítulo publicado em "${work.title}"`
                          : `Comece o manuscrito de "${work.title}"`}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] max-w-md">
                        {readOnly
                          ? 'Esta obra ainda não possui capítulos disponíveis para leitura.'
                          : 'Crie o primeiro capítulo ou organize sua obra em partes opcionais pela barra lateral da estrutura.'}
                      </p>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => handleCreateChapter(undefined)}
                        className="codex-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Criar Primeiro Capítulo</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Right Collapsible Cast & References Panel */}
              {inspectorOpen && activeOrderedItem && (
                <div className="absolute inset-y-0 right-0 z-30 w-[min(19rem,88vw)] shadow-2xl lg:static lg:shadow-none lg:w-72 xl:w-80 border-l border-[var(--border-color)] bg-[var(--bg-surface)] lg:bg-[var(--bg-surface)]/75 shrink-0 flex flex-col min-h-0">
                  <ChapterInspectorPanel
                    chapter={activeOrderedItem.chapter}
                    entities={entities}
                    scenes={scenes}
                    timeline={timeline}
                    onUpdateChapter={(updated) => persistChapter(updated)}
                    onInspectEntity={(ent) => setInspectedEntity(ent)}
                    onUpdateSceneStatus={
                      !readOnly && onUpdateScene
                        ? (scene, status) => onUpdateScene({ ...scene, status })
                        : undefined
                    }
                    onJumpToScenesTool={
                      !readOnly && onJumpToStoryTab ? () => onJumpToStoryTab('scenes') : undefined
                    }
                    readOnly={readOnly}
                  />
                </div>
              )}
            </div>
          ) : section === 'characters' ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
              <div className="border-b border-[var(--border-color)] pb-4">
                <h2 className="text-xl font-bold codex-theme-heading text-[var(--text-primary)]">
                  Personagens Vinculados à Obra
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Elenco central da obra somado aos personagens presentes nos capítulos. Todas as fichas pertencem à enciclopédia compartilhada do Universo.
                </p>
              </div>

              <div className={readOnly ? 'space-y-3' : 'grid grid-cols-1 md:grid-cols-2 gap-6'}>
                <div className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    No elenco da obra ({workLinkedCharacters.length})
                  </h3>
                  {workLinkedCharacters.length === 0 ? (
                    <div className="p-6 text-center border border-dashed border-[var(--border-color)] rounded-xl text-xs text-[var(--text-muted)]">
                      Nenhum personagem vinculado ainda.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {workLinkedCharacters.map((char) => {
                        const isDirectWorkLink = (work.linkedCharacterIds || []).includes(char.id);
                        const chaptersWithChar = orderedChapters.filter((o) =>
                          (o.chapter.characterIds || []).includes(char.id)
                        );
                        const safeImg = sanitizeCoverImageUrl(char.image);
                        return (
                          <div
                            key={char.id}
                            className="codex-card border p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {safeImg ? (
                                <img
                                  src={safeImg}
                                  alt={char.name}
                                  className="w-10 h-10 rounded-lg object-cover border border-[var(--border-color)] shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-center font-bold text-[var(--accent)] shrink-0">
                                  {char.name.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                                  {char.name}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)] truncate">
                                  {char.subtitle ? `${char.subtitle} · ` : ''}
                                  {chaptersWithChar.length} {chaptersWithChar.length === 1 ? 'capítulo' : 'capítulos'}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setInspectedEntity(char)}
                                className="px-2.5 py-1 rounded border border-[var(--border-color)] text-xs text-[var(--accent)] hover:border-[var(--accent)] cursor-pointer"
                              >
                                Ver ficha
                              </button>
                              {!readOnly && isDirectWorkLink && (
                                <button
                                  type="button"
                                  onClick={() => toggleWorkCharacter(char.id, false)}
                                  title="Desvincular da obra"
                                  className="p-1.5 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {!readOnly && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                      Adicionar personagem do Universo
                    </h3>
                    <div className="relative">
                      <Search
                        size={13}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                      />
                      <input
                        type="text"
                        value={linkedCharSearch}
                        onChange={(e) => setLinkedCharSearch(e.target.value)}
                        placeholder="Buscar personagem na enciclopédia..."
                        className="w-full pl-8 pr-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>
                    <div className="max-h-96 overflow-y-auto space-y-1.5">
                      {availableWorkCharacters.length === 0 ? (
                        <p className="text-xs text-[var(--text-muted)] py-3">
                          Nenhum personagem disponível para vincular.
                        </p>
                      ) : (
                        availableWorkCharacters.map((char) => (
                          <button
                            key={char.id}
                            type="button"
                            onClick={() => toggleWorkCharacter(char.id, true)}
                            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)] text-left text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--text-primary)] truncate">
                                {char.name}
                              </div>
                              {char.subtitle && (
                                <div className="text-[11px] text-[var(--text-muted)] truncate">
                                  {char.subtitle}
                                </div>
                              )}
                            </div>
                            <Plus size={14} className="text-[var(--accent)] shrink-0" />
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : section === 'planning' ? (
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-5xl mx-auto space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
                <div>
                  <h2 className="text-xl font-bold codex-theme-heading text-[var(--text-primary)]">
                    Planejamento Narrativo da Obra
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    {readOnly
                      ? 'Premissa, tema, tom e conexões narrativas desta obra.'
                      : 'Defina premissa, tema e conecte arcos ou conflitos do Universo a este livro sem duplicar dados.'}
                  </p>
                </div>
                {!readOnly && onJumpToStoryTab && (
                  <button
                    type="button"
                    onClick={() => onJumpToStoryTab('scenes')}
                    className="px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--accent)] hover:border-[var(--accent)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Abrir Quadro de Cenas</span>
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="md:col-span-2 space-y-1.5">
                  <label className="font-semibold text-[var(--text-secondary)] block">
                    Premissa Dramática
                  </label>
                  {readOnly ? (
                    <div className="w-full px-3 py-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap">
                      {work.narrativePlanning?.premise || 'Sem premissa definida.'}
                    </div>
                  ) : (
                    <textarea
                      rows={3}
                      spellCheck={nativeSpellCheckAttr}
                      lang={spellcheckLangAttr}
                      value={work.narrativePlanning?.premise || ''}
                      onChange={(e) => updatePlanningField('premise', e.target.value)}
                      placeholder="Qual é o gancho central, conflito motor e promessa desta obra?"
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--text-secondary)] block">
                    Tema Central
                  </label>
                  {readOnly ? (
                    <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
                      {work.narrativePlanning?.theme || 'Não definido'}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={work.narrativePlanning?.theme || ''}
                      onChange={(e) => updatePlanningField('theme', e.target.value)}
                      placeholder="Ex: Memória vs. esquecimento, preço do poder..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-[var(--text-secondary)] block">
                    Tom & Atmosfera
                  </label>
                  {readOnly ? (
                    <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)]">
                      {work.narrativePlanning?.tone || 'Não definido'}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={work.narrativePlanning?.tone || ''}
                      onChange={(e) => updatePlanningField('tone', e.target.value)}
                      placeholder="Ex: Intimista, gótico, melancólico, épico..."
                      className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  )}
                </div>
              </div>

              {/* Linked Universe Conflicts */}
              <div className="codex-panel border p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    Conflitos do Universo abordados nesta obra
                  </h3>
                  {!readOnly && onJumpToStoryTab && (
                    <button
                      type="button"
                      onClick={() => onJumpToStoryTab('conflicts')}
                      className="text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Gerenciar Conflitos
                    </button>
                  )}
                </div>

                {readOnly ? (
                  (() => {
                    const linkedIds = work.narrativePlanning?.linkedConflictIds || [];
                    const linkedConflicts = conflicts.filter((c) => linkedIds.includes(c.id));
                    return linkedConflicts.length === 0 ? (
                      <p className="text-[var(--text-muted)]">
                        Nenhum conflito vinculado a esta obra.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {linkedConflicts.map((conf) => (
                          <div
                            key={conf.id}
                            className="p-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/6"
                          >
                            <div className="font-semibold text-[var(--text-primary)]">
                              {conf.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {conf.status}
                              {conf.sideA && conf.sideB ? ` · ${conf.sideA} vs. ${conf.sideB}` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()
                ) : conflicts.length === 0 ? (
                  <p className="text-[var(--text-muted)]">
                    Nenhum conflito cadastrado em Story Tools ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {conflicts.map((conf) => {
                      const linkedIds = work.narrativePlanning?.linkedConflictIds || [];
                      const checked = linkedIds.includes(conf.id);
                      return (
                        <label
                          key={conf.id}
                          className={`p-3 rounded-lg border cursor-pointer flex items-start gap-2.5 ${
                            checked
                              ? 'border-[var(--accent)] bg-[var(--accent)]/8'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? Array.from(new Set([...linkedIds, conf.id]))
                                : linkedIds.filter((id) => id !== conf.id);
                              updatePlanningField('linkedConflictIds', next);
                            }}
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--text-primary)]">
                              {conf.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {conf.status}
                              {conf.sideA && conf.sideB ? ` · ${conf.sideA} vs. ${conf.sideB}` : ''}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Linked Universe Character Arcs */}
              <div className="codex-panel border p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                    Arcos de Personagem acompanhados nesta obra
                  </h3>
                  {!readOnly && onJumpToStoryTab && (
                    <button
                      type="button"
                      onClick={() => onJumpToStoryTab('arcs')}
                      className="text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Gerenciar Arcos
                    </button>
                  )}
                </div>

                {readOnly ? (
                  (() => {
                    const linkedIds = work.narrativePlanning?.linkedArcIds || [];
                    const linkedArcs = arcs.filter((a) => linkedIds.includes(a.id));
                    return linkedArcs.length === 0 ? (
                      <p className="text-[var(--text-muted)]">
                        Nenhum arco de personagem vinculado a esta obra.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {linkedArcs.map((arc) => {
                          const charName =
                            entities.find((e) => e.id === arc.characterEntityId)?.name ||
                            'Personagem';
                          return (
                            <div
                              key={arc.id}
                              className="p-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/6"
                            >
                              <div className="font-semibold text-[var(--text-primary)]">
                                Arco de {charName}
                              </div>
                              {arc.catalyst && (
                                <div className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                                  {arc.catalyst}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : arcs.length === 0 ? (
                  <p className="text-[var(--text-muted)]">
                    Nenhum arco de personagem preenchido ainda.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {arcs.map((arc) => {
                      const charName =
                        entities.find((e) => e.id === arc.characterEntityId)?.name ||
                        'Personagem';
                      const linkedIds = work.narrativePlanning?.linkedArcIds || [];
                      const checked = linkedIds.includes(arc.id);
                      return (
                        <label
                          key={arc.id}
                          className={`p-3 rounded-lg border cursor-pointer flex items-start gap-2.5 ${
                            checked
                              ? 'border-[var(--accent)] bg-[var(--accent)]/8'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? Array.from(new Set([...linkedIds, arc.id]))
                                : linkedIds.filter((id) => id !== arc.id);
                              updatePlanningField('linkedArcIds', next);
                            }}
                            className="mt-0.5 accent-[var(--accent)]"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--text-primary)]">
                              Arco de {charName}
                            </div>
                            {arc.catalyst && (
                              <div className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                                {arc.catalyst}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Notas da obra */
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-4xl mx-auto space-y-4">
              <div className="border-b border-[var(--border-color)] pb-4">
                <h2 className="text-xl font-bold codex-theme-heading text-[var(--text-primary)]">
                  Notas Privadas da Obra
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Espaço livre de anotações exclusivas desta obra (pesquisas, cronograma editorial, ideias soltas). Nunca incluído na leitura ou exportação DOCX/PDF.
                </p>
              </div>
              <textarea
                rows={18}
                spellCheck={nativeSpellCheckAttr}
                lang={spellcheckLangAttr}
                value={work.workNotes || ''}
                onChange={(e) => handleWorkNotesChange(e.target.value)}
                placeholder="Escreva anotações gerais desta obra..."
                className="w-full px-4 py-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      {!readOnly && exportModalOpen && (
        <ManuscriptExportModal
          work={work}
          parts={parts}
          chapters={chapters}
          activeChapterId={activeOrderedItem?.chapter.id}
          onClose={() => setExportModalOpen(false)}
        />
      )}

      {!readOnly && editModalOpen && (
        <WorkFormModal
          projectId={work.projectId}
          initialWork={work}
          onSave={persistWorkMeta}
          onClose={() => setEditModalOpen(false)}
        />
      )}

      {inspectedEntity && (
        <QuickEntityInspectorModal
          entity={inspectedEntity}
          allEntities={entities}
          onClose={() => setInspectedEntity(null)}
          onNavigateToFullEntity={
            onOpenEntity
              ? async (id) => {
                  await flushActiveEditorDraft();
                  setInspectedEntity(null);
                  onOpenEntity(id);
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
