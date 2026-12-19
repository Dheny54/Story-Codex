import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  BookOpen,
  ScrollText,
  Type,
} from 'lucide-react';
import { Chapter, LiteraryWork, WorkPart } from '../../../types/codex';
import {
  getOrderedWorkChapters,
  OrderedChapterItem,
  WORK_TYPE_LABELS,
} from '../../../utils/manuscriptUtils';
import { ManuscriptBlocksRenderer } from './ManuscriptBlocksRenderer';
import { ModalPortal } from '../../ModalPortal';

interface ReadingModeViewProps {
  work: LiteraryWork;
  parts: WorkPart[];
  chapters: Chapter[];
  activeChapterId?: string;
  onSelectChapter: (chapterId: string) => void;
  onExitReadingMode: () => void;
  readOnly?: boolean;
}

type ReadingFontScale = 'sm' | 'md' | 'lg';
type ReadingFontFamily = 'editorial' | 'project';

export const ReadingModeView: React.FC<ReadingModeViewProps> = ({
  work,
  parts,
  chapters,
  activeChapterId,
  onSelectChapter,
  onExitReadingMode,
  readOnly = false,
}) => {
  const ordered = useMemo(() => getOrderedWorkChapters(parts, chapters), [parts, chapters]);
  const [continuousMode, setContinuousMode] = useState<boolean>(false);
  const [fontScale, setFontScale] = useState<ReadingFontScale>('md');
  const [fontMode, setFontMode] = useState<ReadingFontFamily>('editorial');
  const [fsMode, setFsMode] = useState<'none' | 'native' | 'fallback'>('none');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isFullscreen = fsMode !== 'none';

  useEffect(() => {
    const syncNativeFullscreen = () => {
      const currentEl = document.fullscreenElement;
      if (containerRef.current && currentEl === containerRef.current) {
        setFsMode('native');
      } else {
        setFsMode((prev) => (prev === 'native' ? 'none' : prev));
      }
    };
    document.addEventListener('fullscreenchange', syncNativeFullscreen);
    document.addEventListener('webkitfullscreenchange', syncNativeFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncNativeFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncNativeFullscreen);
    };
  }, []);

  const currentIdx = useMemo(() => {
    if (ordered.length === 0) return -1;
    const found = ordered.findIndex((item) => item.chapter.id === activeChapterId);
    return found >= 0 ? found : 0;
  }, [ordered, activeChapterId]);

  const currentItem: OrderedChapterItem<Chapter> | undefined =
    currentIdx >= 0 ? ordered[currentIdx] : undefined;

  const prevItem = currentIdx > 0 ? ordered[currentIdx - 1] : undefined;
  const nextItem =
    currentIdx >= 0 && currentIdx < ordered.length - 1 ? ordered[currentIdx + 1] : undefined;

  const toggleFullscreen = async () => {
    try {
      if (typeof document === 'undefined') return;
      if (fsMode === 'fallback') {
        setFsMode('none');
        return;
      }
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setFsMode('native');
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setFsMode('none');
      } else {
        setFsMode((prev) => (prev === 'none' ? 'fallback' : 'none'));
      }
    } catch {
      setFsMode((prev) => (prev === 'none' ? 'fallback' : 'none'));
    }
  };

  const fontSizeClass =
    fontScale === 'sm'
      ? 'text-[15px] sm:text-base'
      : fontScale === 'lg'
      ? 'text-lg sm:text-[20px]'
      : 'text-base sm:text-[18px]';

  const readingFontStyle =
    fontMode === 'editorial'
      ? { fontFamily: "'Cormorant Garamond', Georgia, serif" }
      : undefined;

  const contentNode = (
    <div
      ref={containerRef}
      className={`${
        isFullscreen ? 'fixed inset-0 z-50' : 'min-h-full'
      } flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]`}
    >
      {/* Discreet Reading Control Bar */}
      <div className="sticky top-0 z-20 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-sm px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (typeof document !== 'undefined' && document.fullscreenElement) {
                document.exitFullscreen().catch(() => {});
              }
              onExitReadingMode();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <ArrowLeft size={14} />
            <span>{readOnly ? 'Voltar à Obra' : 'Voltar à Escrita'}</span>
          </button>

          <div className="hidden sm:block min-w-0">
            <div className="text-xs font-bold codex-theme-heading text-[var(--text-primary)] truncate">
              {work.title}
            </div>
            {currentItem && !continuousMode && (
              <div className="text-[11px] text-[var(--text-muted)] truncate">
                {currentItem.part ? `${currentItem.part.title} · ` : ''}
                Capítulo {currentItem.chapterNumber}
                {currentItem.chapter.title?.trim() ? ` — ${currentItem.chapter.title.trim()}` : ''}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Chapter selector in reading mode */}
          {ordered.length > 0 && !continuousMode && (
            <select
              value={currentItem?.chapter.id || ''}
              onChange={(e) => onSelectChapter(e.target.value)}
              className="px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-xs text-[var(--text-primary)] max-w-[200px] focus:outline-none"
            >
              {ordered.map((item) => (
                <option key={item.chapter.id} value={item.chapter.id}>
                  Cap. {item.chapterNumber}
                  {item.chapter.title?.trim() ? ` — ${item.chapter.title.trim()}` : ' (sem título)'}
                </option>
              ))}
            </select>
          )}

          {/* Mode Toggle */}
          <div className="flex items-center border border-[var(--border-color)] rounded-md p-0.5 bg-[var(--bg-secondary)] text-[11px]">
            <button
              type="button"
              onClick={() => setContinuousMode(false)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer font-medium ${
                !continuousMode
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookOpen size={12} />
              <span>Capítulo</span>
            </button>
            <button
              type="button"
              onClick={() => setContinuousMode(true)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded cursor-pointer font-medium ${
                continuousMode
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ScrollText size={12} />
              <span>Obra Contínua</span>
            </button>
          </div>

          {/* Font size controls */}
          <div className="flex items-center border border-[var(--border-color)] rounded-md bg-[var(--bg-secondary)] text-[11px]">
            {(['sm', 'md', 'lg'] as ReadingFontScale[]).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setFontScale(sz)}
                className={`px-2 py-1 cursor-pointer font-mono ${
                  fontScale === sz
                    ? 'bg-[var(--bg-surface)] text-[var(--accent)] font-bold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
                title={`Tamanho de leitura ${sz.toUpperCase()}`}
              >
                {sz === 'sm' ? 'A-' : sz === 'md' ? 'A' : 'A+'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setFontMode((m) => (m === 'editorial' ? 'project' : 'editorial'))}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Alternar entre fonte editorial literária e fonte do projeto"
          >
            <Type size={12} />
            <span className="hidden md:inline">
              {fontMode === 'editorial' ? 'Serifa Literária' : 'Fonte do Universo'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            title={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Book Surface */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-8 sm:py-12">
        {ordered.length === 0 ? (
          <div className="max-w-2xl mx-auto p-10 text-center border border-dashed border-[var(--border-color)] rounded-xl bg-[var(--bg-surface)] text-sm text-[var(--text-muted)]">
            Nenhum capítulo escrito ainda nesta obra.
          </div>
        ) : continuousMode ? (
          <article
            style={readingFontStyle}
            className="max-w-3xl mx-auto bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl px-4 sm:px-14 py-7 sm:py-16 shadow-xs space-y-14"
          >
            {/* Folha de Rosto */}
            <header className="text-center space-y-3 pb-10 border-b border-[var(--border-color)]">
              <div className="text-xs font-mono uppercase tracking-[0.25em] text-[var(--text-muted)]">
                {WORK_TYPE_LABELS[work.type]}
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold codex-theme-heading text-[var(--text-primary)] leading-tight">
                {work.title}
              </h1>
              {work.subtitle && (
                <p className="text-lg italic text-[var(--text-secondary)]">{work.subtitle}</p>
              )}
              {work.synopsis && (
                <p className="text-sm text-[var(--text-muted)] max-w-xl mx-auto pt-3 leading-relaxed">
                  {work.synopsis}
                </p>
              )}
            </header>

            {ordered.map((item, idx) => {
              const prevPartId = idx > 0 ? ordered[idx - 1].part?.id : undefined;
              const showPartHeading = Boolean(item.part && item.part.id !== prevPartId);

              return (
                <section
                  key={item.chapter.id}
                  className={idx > 0 ? 'pt-10 border-t border-[var(--border-color)]/70' : ''}
                >
                  {showPartHeading && item.part && (
                    <div className="text-center py-6 mb-8 border-y border-[var(--border-color)] space-y-2">
                      <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-[var(--accent)]">
                        Parte
                      </div>
                      <h2 className="text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)]">
                        {item.part.title}
                      </h2>
                      {item.part.description && (
                        <p className="text-sm italic text-[var(--text-muted)] max-w-lg mx-auto">
                          {item.part.description}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="text-center space-y-2 mb-8">
                    <div className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--text-muted)]">
                      Capítulo {item.chapterNumber}
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)]">
                      {item.chapter.title?.trim() || `Capítulo ${item.chapterNumber}`}
                    </h3>
                  </div>

                  <div className={`${fontSizeClass} text-[var(--text-primary)]`}>
                    <ManuscriptBlocksRenderer html={item.chapter.content} />
                  </div>
                </section>
              );
            })}
          </article>
        ) : (
          currentItem && (
            <article
              style={readingFontStyle}
              className="max-w-3xl mx-auto bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl px-4 sm:px-14 py-7 sm:py-16 shadow-xs"
            >
              <header className="text-center space-y-2 pb-8 mb-8 border-b border-[var(--border-color)]">
                {currentItem.part && (
                  <div className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--accent)]">
                    {currentItem.part.title}
                  </div>
                )}
                <div className="text-xs font-mono uppercase tracking-[0.24em] text-[var(--text-muted)]">
                  Capítulo {currentItem.chapterNumber}
                </div>
                <h1 className="text-2xl sm:text-4xl font-bold codex-theme-heading text-[var(--text-primary)] leading-tight">
                  {currentItem.chapter.title?.trim() || `Capítulo ${currentItem.chapterNumber}`}
                </h1>
              </header>

              <div className={`${fontSizeClass} text-[var(--text-primary)] min-h-[38vh]`}>
                <ManuscriptBlocksRenderer html={currentItem.chapter.content} />
              </div>

              <footer className="mt-10 sm:mt-14 pt-6 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3 text-xs">
                <button
                  type="button"
                  disabled={!prevItem}
                  onClick={() => prevItem && onSelectChapter(prevItem.chapter.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={15} />
                  <span>
                    {prevItem
                      ? `Anterior: Cap. ${prevItem.chapterNumber}`
                      : 'Início da Obra'}
                  </span>
                </button>

                <span className="font-mono tabular-nums text-[var(--text-muted)]">
                  {currentIdx + 1} / {ordered.length}
                </span>

                <button
                  type="button"
                  disabled={!nextItem}
                  onClick={() => nextItem && onSelectChapter(nextItem.chapter.id)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <span>
                    {nextItem
                      ? `Próximo: Cap. ${nextItem.chapterNumber}`
                      : 'Fim da Obra'}
                  </span>
                  <ChevronRight size={15} />
                </button>
              </footer>
            </article>
          )
        )}
      </div>
    </div>
  );

  if (fsMode === 'fallback') {
    return <ModalPortal>{contentNode}</ModalPortal>;
  }

  return contentNode;
};
