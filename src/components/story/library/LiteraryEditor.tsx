import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Heading2,
  Heading3,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Minus,
  Quote,
  Pilcrow,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { Chapter, ChapterStatus, WorkPart } from '../../../types/codex';
import {
  CHAPTER_STATUS_LABELS,
  computeTextMetrics,
  normalizePlainParagraphsToHtml,
  sanitizeManuscriptHtml,
} from '../../../utils/manuscriptUtils';
import { useSpellcheck } from '../../../contexts/SpellcheckContext';

export interface LiteraryEditorHandle {
  flushDraft: () => Chapter | null;
}

interface LiteraryEditorProps {
  chapter: Chapter;
  chapterNumber: number;
  part?: WorkPart;
  onDraftChange: (updatedChapter: Chapter) => void;
  onFlushSave: (updatedChapter: Chapter) => Promise<void> | void;
}

export const LiteraryEditor = React.forwardRef<LiteraryEditorHandle, LiteraryEditorProps>(
  ({ chapter, chapterNumber, part, onDraftChange, onFlushSave }, ref) => {
    const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

    const [title, setTitle] = useState(chapter.title || '');
    const [summary, setSummary] = useState(chapter.summary || '');
    const [status, setStatus] = useState<ChapterStatus>(chapter.status || 'nao_iniciado');
    const [showSummary, setShowSummary] = useState(Boolean(chapter.summary));
    const [metrics, setMetrics] = useState(() =>
      computeTextMetrics(chapter.content || '')
    );

    const editorRef = useRef<HTMLDivElement | null>(null);
    const latestDraftRef = useRef<Chapter>(chapter);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastLoadedChapterIdRef = useRef<string>('');

    // Sincronizar somente ao trocar de capítulo para não deslocar o cursor durante a digitação
    useEffect(() => {
      latestDraftRef.current = chapter;
      if (lastLoadedChapterIdRef.current !== chapter.id) {
        lastLoadedChapterIdRef.current = chapter.id;
        setTitle(chapter.title || '');
        setSummary(chapter.summary || '');
        setStatus(chapter.status || 'nao_iniciado');
        setShowSummary(Boolean(chapter.summary));
        const safe = sanitizeManuscriptHtml(chapter.content || '');
        setMetrics(computeTextMetrics(safe));
        if (editorRef.current) {
          editorRef.current.innerHTML = safe || '<p><br></p>';
        }
      }
    }, [chapter]);

    const buildCurrentChapterPayload = (overrides?: Partial<Chapter>): Chapter => {
      const rawHtml = editorRef.current ? editorRef.current.innerHTML : latestDraftRef.current.content;
      const cleanHtml = sanitizeManuscriptHtml(rawHtml || '');
      const textMetrics = computeTextMetrics(cleanHtml);
      const next: Chapter = {
        ...latestDraftRef.current,
        title: (overrides?.title !== undefined ? overrides.title : title).trim() || undefined,
        summary: (overrides?.summary !== undefined ? overrides.summary : summary).trim() || undefined,
        status: overrides?.status !== undefined ? overrides.status : status,
        content: cleanHtml,
        wordCount: textMetrics.words,
        charCount: textMetrics.characters,
        updatedAt: new Date().toISOString(),
      };
      latestDraftRef.current = next;
      return next;
    };

    const scheduleSave = (overrides?: Partial<Chapter>) => {
      const next = buildCurrentChapterPayload(overrides);
      setMetrics({
        words: next.wordCount,
        characters: next.charCount,
        charactersNoSpaces: next.charCount,
      });
      onDraftChange(next);

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        onFlushSave(latestDraftRef.current);
      }, 450);
    };

    const flushNow = (): Chapter | null => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const next = buildCurrentChapterPayload();
      onDraftChange(next);
      onFlushSave(next);
      return next;
    };

    useImperativeHandle(ref, () => ({
      flushDraft: () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        return buildCurrentChapterPayload();
      },
    }));

    useEffect(() => {
      return () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
      };
    }, []);

    const execFormat = (command: string, value?: string) => {
      if (!editorRef.current) return;
      editorRef.current.focus();
      try {
        document.execCommand(command, false, value);
      } catch {
        // Fallback ignore if command unsupported
      }
      scheduleSave();
    };

    const insertSceneBreak = () => {
      if (!editorRef.current) return;
      editorRef.current.focus();
      try {
        document.execCommand('insertHTML', false, '<hr /><p><br></p>');
      } catch {
        const hr = document.createElement('hr');
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        editorRef.current.appendChild(hr);
        editorRef.current.appendChild(p);
      }
      scheduleSave();
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const htmlData = e.clipboardData.getData('text/html');
      const plainData = e.clipboardData.getData('text/plain');
      const safeToInsert = htmlData
        ? sanitizeManuscriptHtml(htmlData)
        : normalizePlainParagraphsToHtml(plainData);

      try {
        document.execCommand('insertHTML', false, safeToInsert);
      } catch {
        if (editorRef.current) {
          editorRef.current.innerHTML = sanitizeManuscriptHtml(
            `${editorRef.current.innerHTML}${safeToInsert}`
          );
        }
      }
      scheduleSave();
    };

    return (
      <div className="flex flex-col h-full min-h-0">
        {/* Discreet Sticky Formatting Toolbar */}
        <div className="sticky top-0 z-10 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-xs px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-0.5 text-[var(--text-secondary)]">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('bold');
              }}
              title="Negrito (Ctrl+B)"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('italic');
              }}
              title="Itálico (Ctrl+I)"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('underline');
              }}
              title="Sublinhado (Ctrl+U)"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Underline size={14} />
            </button>

            <span className="w-px h-4 bg-[var(--border-color)] mx-1.5" />

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('formatBlock', 'p');
              }}
              title="Parágrafo normal"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Pilcrow size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('formatBlock', 'h2');
              }}
              title="Título de Seção"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Heading2 size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('formatBlock', 'h3');
              }}
              title="Subtítulo"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Heading3 size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('formatBlock', 'blockquote');
              }}
              title="Citação / Epígrafe"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Quote size={14} />
            </button>

            <span className="w-px h-4 bg-[var(--border-color)] mx-1.5" />

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('justifyLeft');
              }}
              title="Alinhar à esquerda"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <AlignLeft size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('justifyCenter');
              }}
              title="Centralizar"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <AlignCenter size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('justifyRight');
              }}
              title="Alinhar à direita"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <AlignRight size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('justifyFull');
              }}
              title="Justificar"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <AlignJustify size={14} />
            </button>

            <span className="w-px h-4 bg-[var(--border-color)] mx-1.5" />

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('insertUnorderedList');
              }}
              title="Lista com marcadores"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <List size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                execFormat('insertOrderedList');
              }}
              title="Lista numerada"
              className="p-1.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ListOrdered size={14} />
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertSceneBreak();
              }}
              title="Inserir separador de cena (* * *)"
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer font-medium"
            >
              <Minus size={13} />
              <span className="hidden sm:inline">Quebra de Cena</span>
            </button>
          </div>

          {/* Chapter Status Selector */}
          <div className="flex items-center gap-2 text-xs">
            <select
              value={status}
              onChange={(e) => {
                const nextStatus = e.target.value as ChapterStatus;
                setStatus(nextStatus);
                scheduleSave({ status: nextStatus });
              }}
              className="px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] font-medium text-xs focus:outline-none focus:border-[var(--accent)]"
            >
              {(Object.keys(CHAPTER_STATUS_LABELS) as ChapterStatus[]).map((st) => (
                <option key={st} value={st}>
                  {CHAPTER_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Literary Writing Page */}
        <div className="flex-1 overflow-y-auto px-3 sm:px-8 py-6 sm:py-10">
          <div className="max-w-3xl mx-auto bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl px-4 sm:px-14 py-6 sm:py-12 shadow-xs space-y-6">
            {/* Chapter Heading Area */}
            <div className="space-y-2 border-b border-[var(--border-color)] pb-5">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                {part && (
                  <>
                    <span className="text-[var(--accent)]">{part.title}</span>
                    <span>·</span>
                  </>
                )}
                <span>Capítulo {chapterNumber}</span>
              </div>

              <input
                type="text"
                value={title}
                onChange={(e) => {
                  const val = e.target.value;
                  setTitle(val);
                  scheduleSave({ title: val });
                }}
                onBlur={flushNow}
                placeholder={`Título do Capítulo ${chapterNumber} (opcional)`}
                className="w-full bg-transparent border-0 p-0 text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)] placeholder:text-[var(--text-muted)]/55 focus:outline-none"
              />

              {/* Optional Collapsible Chapter Summary */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowSummary((s) => !s)}
                  className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showSummary ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  <span>Resumo breve do capítulo (opcional)</span>
                </button>
                {showSummary && (
                  <textarea
                    rows={2}
                    value={summary}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSummary(val);
                      scheduleSave({ summary: val });
                    }}
                    onBlur={flushNow}
                    placeholder="Síntese opcional do que acontece neste capítulo..."
                    className="mt-2 w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/45 text-xs text-[var(--text-secondary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                  />
                )}
              </div>
            </div>

            {/* Rich Literary Canvas */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              role="textbox"
              aria-multiline="true"
              aria-label={`Texto literário do Capítulo ${chapterNumber}`}
              onInput={() => scheduleSave()}
              onBlur={flushNow}
              onPaste={handlePaste}
              className="codex-literary-canvas min-h-[52vh] text-base sm:text-[17px] leading-[1.85] text-[var(--text-primary)] focus:outline-none [&_p]:mb-4 [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:mt-6 [&_h2]:mb-3 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_blockquote]:pl-4 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--border-strong)] [&_blockquote]:italic [&_blockquote]:text-[var(--text-secondary)] [&_blockquote]:my-4 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-3 [&_hr]:my-6 [&_hr]:border-0 [&_hr]:text-center [&_hr]:after:content-['*_*_*'] [&_hr]:after:tracking-[0.6em] [&_hr]:after:text-[var(--text-muted)]"
            />
          </div>
        </div>

        {/* Footer Live Counts */}
        <div className="border-t border-[var(--border-color)] bg-[var(--bg-surface)] px-4 sm:px-6 py-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-4 font-mono tabular-nums">
            <span>
              <strong className="text-[var(--text-primary)]">{metrics.words.toLocaleString('pt-BR')}</strong>{' '}
              palavras
            </span>
            <span>
              <strong className="text-[var(--text-primary)]">{metrics.characters.toLocaleString('pt-BR')}</strong>{' '}
              caracteres
            </span>
          </div>
          <span className="hidden sm:inline">
            Formatação preservada na leitura e exportação
          </span>
        </div>
      </div>
    );
  }
);

LiteraryEditor.displayName = 'LiteraryEditor';
