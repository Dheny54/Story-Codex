import React, { useMemo, useState } from 'react';
import { X, Download, FileText, BookCheck, ShieldCheck } from 'lucide-react';
import { Chapter, LiteraryWork, WorkPart } from '../../../types/codex';
import {
  exportManuscriptToDocx,
  exportManuscriptToPdf,
  ManuscriptExportFormat,
  ManuscriptExportScope,
} from '../../../services/manuscriptExportService';
import { getOrderedWorkChapters } from '../../../utils/manuscriptUtils';
import { ModalPortal } from '../../ModalPortal';

interface ManuscriptExportModalProps {
  work: LiteraryWork;
  parts: WorkPart[];
  chapters: Chapter[];
  activeChapterId?: string;
  onClose: () => void;
}

export const ManuscriptExportModal: React.FC<ManuscriptExportModalProps> = ({
  work,
  parts,
  chapters,
  activeChapterId,
  onClose,
}) => {
  const ordered = useMemo(() => getOrderedWorkChapters(parts, chapters), [parts, chapters]);

  const [scope, setScope] = useState<ManuscriptExportScope>(
    activeChapterId ? 'work' : 'work'
  );
  const [format, setFormat] = useState<ManuscriptExportFormat>('docx');
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    ordered.map((item) => item.chapter.id)
  );
  const [includeCoverPage, setIncludeCoverPage] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const toggleChapter = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleExport = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (scope === 'chapter' && !activeChapterId) {
      setErrorMsg('Nenhum capítulo ativo selecionado.');
      return;
    }
    if (scope === 'selected' && selectedIds.length === 0) {
      setErrorMsg('Selecione ao menos um capítulo para exportar.');
      return;
    }
    if (ordered.length === 0) {
      setErrorMsg('Esta obra ainda não possui capítulos para exportação.');
      return;
    }

    setIsExporting(true);
    try {
      const options = {
        work,
        parts,
        chapters,
        scope,
        chapterId: activeChapterId,
        selectedChapterIds: selectedIds,
        includeCoverPage,
      };
      if (format === 'docx') {
        await exportManuscriptToDocx(options);
        setSuccessMsg('Arquivo DOCX gerado e baixado com sucesso.');
      } else {
        await exportManuscriptToPdf(options);
        setSuccessMsg('Arquivo PDF gerado e baixado com sucesso.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao exportar o manuscrito.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="codex-modal border w-full max-w-xl max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2.5">
            <Download size={18} className="text-[var(--accent)]" />
            <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
              Exportar Manuscrito
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 text-xs">
          {errorMsg && (
            <div
              className="p-3 rounded-lg border font-medium"
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
              }}
            >
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div
              className="p-3 rounded-lg border font-medium"
              style={{
                backgroundColor: 'var(--semantic-success-bg)',
                borderColor: 'var(--semantic-success-border)',
                color: 'var(--semantic-success-fg)',
              }}
            >
              {successMsg}
            </div>
          )}

          {/* Formato */}
          <div className="space-y-2">
            <label className="block font-semibold text-[var(--text-secondary)]">
              Formato de Saída
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('docx')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  format === 'docx'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <FileText size={15} className="text-[var(--accent)]" />
                  <span>DOCX (.docx)</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Documento editável para Word, Google Docs e LibreOffice.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFormat('pdf')}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  format === 'pdf'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <BookCheck size={15} className="text-[var(--accent)]" />
                  <span>PDF (.pdf)</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1">
                  Diagramação editorial com margens, páginas e quebras de capítulo.
                </p>
              </button>
            </div>
          </div>

          {/* Escopo */}
          <div className="space-y-2">
            <label className="block font-semibold text-[var(--text-secondary)]">
              Conteúdo a Exportar
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setScope('work')}
                className={`px-3 py-2 rounded-lg border text-left font-medium cursor-pointer ${
                  scope === 'work'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Obra completa ({ordered.length})
              </button>

              <button
                type="button"
                disabled={!activeChapterId}
                onClick={() => setScope('chapter')}
                className={`px-3 py-2 rounded-lg border text-left font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  scope === 'chapter'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Capítulo atual
              </button>

              <button
                type="button"
                onClick={() => setScope('selected')}
                className={`px-3 py-2 rounded-lg border text-left font-medium cursor-pointer ${
                  scope === 'selected'
                    ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)] font-semibold'
                    : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                Capítulos selecionados
              </button>
            </div>
          </div>

          {/* Seleção granular de capítulos */}
          {scope === 'selected' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--text-secondary)]">
                  Selecionar capítulos ({selectedIds.length}/{ordered.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedIds(ordered.map((o) => o.chapter.id))}
                    className="text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[var(--text-muted)] hover:underline cursor-pointer"
                  >
                    Limpar
                  </button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 divide-y divide-[var(--border-color)]">
                {ordered.map((item) => {
                  const checked = selectedIds.includes(item.chapter.id);
                  return (
                    <label
                      key={item.chapter.id}
                      className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-[var(--bg-secondary)]"
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChapter(item.chapter.id)}
                          className="accent-[var(--accent)]"
                        />
                        <span className="truncate text-[var(--text-primary)]">
                          {item.part ? `${item.part.title} · ` : ''}
                          Cap. {item.chapterNumber}
                          {item.chapter.title?.trim() ? ` — ${item.chapter.title.trim()}` : ''}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)] shrink-0 ml-2">
                        {item.chapter.wordCount || 0} pal.
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {scope !== 'chapter' && (
            <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={includeCoverPage}
                onChange={(e) => setIncludeCoverPage(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              <span>Incluir página de título (obra, subtítulo e sinopse)</span>
            </label>
          )}

          <div className="flex items-start gap-2.5 p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 text-[11px] text-[var(--text-secondary)]">
            <ShieldCheck size={15} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <span>
              A exportação gera apenas o texto literário publicado (títulos, partes, capítulos e prosa formatada). Notas privadas da obra, planejamento, elenco e fichas da enciclopédia não são incluídos automaticamente.
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--border-color)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleExport}
            className="codex-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download size={14} />
            <span>{isExporting ? 'Gerando...' : `Baixar ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
