import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  FileText,
  CheckCircle2,
  Edit3,
  Copy,
  Trash2,
  Download,
  Eye,
  TrendingUp,
  Target,
} from 'lucide-react';
import { Chapter, LiteraryWork, WorkPart } from '../../../types/codex';
import {
  CHAPTER_STATUS_LABELS,
  computeWorkProgress,
  sanitizeCoverImageUrl,
  WORK_STATUS_LABELS,
  WORK_TYPE_LABELS,
} from '../../../utils/manuscriptUtils';

interface WorkProgressOverviewProps {
  work: LiteraryWork;
  parts: WorkPart[];
  chapters: Chapter[];
  onOpenChapterInEditor: (chapterId: string) => void;
  onOpenManuscript: () => void;
  onOpenReadingMode: () => void;
  onOpenExport: () => void;
  onEditWork: () => void;
  onDuplicateWork: () => void;
  onDeleteWork: () => void;
  readOnly?: boolean;
}

export const WorkProgressOverview: React.FC<WorkProgressOverviewProps> = ({
  work,
  parts,
  chapters,
  onOpenChapterInEditor,
  onOpenManuscript,
  onOpenReadingMode,
  onOpenExport,
  onEditWork,
  onDuplicateWork,
  onDeleteWork,
  readOnly = false,
}) => {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const progress = useMemo(
    () => computeWorkProgress(chapters, parts),
    [chapters, parts]
  );

  const safeCover = sanitizeCoverImageUrl(work.coverImage);

  const targetPercentage = useMemo(() => {
    if (!work.wordTarget || work.wordTarget <= 0) return null;
    return Math.min(100, Math.round((progress.totalWords / work.wordTarget) * 100));
  }, [work.wordTarget, progress.totalWords]);

  const chartData = useMemo(() => {
    const history = Array.isArray(work.writingHistory) ? [...work.writingHistory] : [];
    const todayKey = new Date().toISOString().slice(0, 10);
    if (history.length === 0) {
      return [{ date: todayKey, words: progress.totalWords }];
    }
    return history.sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  }, [work.writingHistory, progress.totalWords]);

  const svgPoints = useMemo(() => {
    const width = 560;
    const height = 136;
    const padX = 16;
    const padY = 16;
    const maxWords = Math.max(100, ...chartData.map((d) => d.words));
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    return chartData.map((d, idx) => {
      const x =
        chartData.length === 1
          ? padX + innerW / 2
          : padX + (idx / (chartData.length - 1)) * innerW;
      const y = padY + innerH - (d.words / maxWords) * innerH;
      return { ...d, x, y };
    });
  }, [chartData]);

  const polylineStr = svgPoints.map((p) => `${p.x},${p.y}`).join(' ');
  const areaStr =
    svgPoints.length > 0
      ? `${svgPoints[0].x},120 ${polylineStr} ${svgPoints[svgPoints.length - 1].x},120`
      : '';

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-6">
      {/* Work Hero / Summary Strip */}
      <div className="codex-panel border p-5 sm:p-6 flex flex-col md:flex-row gap-6 justify-between">
        <div className="flex flex-col sm:flex-row gap-5 min-w-0">
          {safeCover ? (
            <img
              src={safeCover}
              alt={work.title}
              className="w-28 h-40 object-cover rounded-lg border border-[var(--border-color)] shrink-0 shadow-xs"
            />
          ) : (
            <div className="w-28 h-40 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/70 flex flex-col justify-between p-3 shrink-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] truncate">
                {WORK_TYPE_LABELS[work.type]}
              </span>
              <span className="text-xs font-bold codex-theme-heading text-[var(--text-primary)] line-clamp-3 leading-snug">
                {work.title}
              </span>
              <span className="text-[10px] font-mono text-[var(--accent)]">
                {progress.totalChapters} cap.
              </span>
            </div>
          )}

          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)] font-mono">
              <span>{WORK_TYPE_LABELS[work.type]}</span>
              <span>·</span>
              <span>{WORK_STATUS_LABELS[work.status]}</span>
              {work.isPrimary && (
                <>
                  <span>·</span>
                  <span className="text-[var(--accent)] font-semibold">Obra Principal</span>
                </>
              )}
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)] leading-tight">
              {work.title}
            </h2>

            {work.subtitle && (
              <p className="text-sm italic text-[var(--text-secondary)]">{work.subtitle}</p>
            )}

            {work.synopsis && (
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed max-w-2xl">
                {work.synopsis}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={onOpenManuscript}
                className="codex-btn-primary px-3.5 py-2 rounded-lg font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen size={14} />
                <span>{readOnly ? 'Abrir Manuscrito' : 'Escrever no Manuscrito'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenReadingMode}
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1.5 cursor-pointer font-medium"
              >
                <Eye size={14} />
                <span>Modo de Leitura</span>
              </button>

              {!readOnly && (
                <button
                  type="button"
                  onClick={onOpenExport}
                  className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] flex items-center gap-1.5 cursor-pointer font-medium"
                >
                  <Download size={14} />
                  <span>Exportar</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Work Meta Actions */}
        {!readOnly && (
          <div className="flex md:flex-col items-start md:items-end justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={onEditWork}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] flex items-center gap-1 cursor-pointer"
              >
                <Edit3 size={13} />
                <span>Editar</span>
              </button>
              <button
                type="button"
                onClick={onDuplicateWork}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] flex items-center gap-1 cursor-pointer"
              >
                <Copy size={13} />
                <span>Duplicar</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="px-2.5 py-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] hover:border-[var(--semantic-danger-border)] flex items-center gap-1 cursor-pointer"
                title="Excluir obra"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Banner */}
      {!readOnly && confirmDeleteOpen && (
        <div
          className="p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          style={{
            backgroundColor: 'var(--semantic-danger-bg)',
            borderColor: 'var(--semantic-danger-border)',
          }}
        >
          <div className="space-y-1">
            <div className="font-bold text-[var(--semantic-danger-fg)]">
              Confirmar exclusão de "{work.title}"
            </div>
            <p className="text-[var(--text-secondary)]">
              Apenas os capítulos, partes e notas exclusivas desta obra serão removidos. Personagens, lugares, cronologia e demais dados do Universo serão preservados.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer font-medium"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(false);
                onDeleteWork();
              }}
              className="px-3 py-1.5 rounded-md bg-rose-600 text-white font-semibold cursor-pointer"
            >
              Excluir Obra
            </button>
          </div>
        </div>
      )}

      {/* Key Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="codex-card border p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            Palavras Escritas
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--text-primary)]">
            {progress.totalWords.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
            {progress.totalChars.toLocaleString('pt-BR')} caracteres
          </div>
        </div>

        <div className="codex-card border p-4 space-y-1">
          <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            Capítulos
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--text-primary)]">
            {progress.totalChapters}
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
            {parts.length} {parts.length === 1 ? 'parte' : 'partes'} · {progress.inProgressChapters} em curso
          </div>
        </div>

        <div className="codex-card border p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            <span>Conclusão</span>
            <CheckCircle2 size={14} className="text-[var(--accent)]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[var(--accent)]">
            {progress.completionPercentage}%
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-300"
              style={{ width: `${progress.completionPercentage}%` }}
            />
          </div>
          <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
            {progress.completedChapters}/{progress.totalChapters} concluídos · {progress.notStartedChapters} não iniciados
          </div>
        </div>

        <div className="codex-card border p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            <span>Meta Editorial</span>
            <Target size={14} className="text-[var(--text-muted)]" />
          </div>
          {work.wordTarget && work.wordTarget > 0 ? (
            <>
              <div className="text-2xl font-bold font-mono tabular-nums text-[var(--text-primary)]">
                {targetPercentage}%
              </div>
              <div className="w-full h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] transition-all duration-300"
                  style={{ width: `${targetPercentage || 0}%` }}
                />
              </div>
              <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                Meta: {work.wordTarget.toLocaleString('pt-BR')} palavras
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-semibold text-[var(--text-secondary)]">
                Sem meta definida
              </div>
              {!readOnly && (
                <button
                  type="button"
                  onClick={onEditWork}
                  className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Definir meta de palavras
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Progress Evolution & Per-Chapter Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Writing Progress Chart */}
        <div className="codex-panel border p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold codex-theme-heading text-[var(--text-primary)] flex items-center gap-2">
                <TrendingUp size={15} className="text-[var(--accent)]" />
                <span>Evolução da Escrita</span>
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Total acumulado de palavras ao longo das sessões recentes.
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
              {chartData.length} {chartData.length === 1 ? 'registro' : 'registros'}
            </span>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 p-3">
            <svg
              viewBox="0 0 560 136"
              className="w-full h-36 overflow-visible"
              role="img"
              aria-label="Gráfico de evolução da escrita"
            >
              <line
                x1="16"
                y1="120"
                x2="544"
                y2="120"
                stroke="var(--border-color)"
                strokeDasharray="3 3"
              />
              {svgPoints.length > 1 && (
                <>
                  <polygon
                    points={areaStr}
                    fill="var(--accent)"
                    fillOpacity="0.12"
                  />
                  <polyline
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={polylineStr}
                  />
                </>
              )}
              {svgPoints.map((pt) => (
                <g key={pt.date}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    fill="var(--bg-surface)"
                    stroke="var(--accent)"
                    strokeWidth="2"
                  >
                    <title>{`${pt.date}: ${pt.words.toLocaleString('pt-BR')} palavras`}</title>
                  </circle>
                </g>
              ))}
            </svg>
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] px-1 pt-1">
              <span>{chartData[0]?.date}</span>
              <span>{chartData[chartData.length - 1]?.date}</span>
            </div>
          </div>
        </div>

        {/* Per-chapter word breakdown */}
        <div className="codex-panel border p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold codex-theme-heading text-[var(--text-primary)] flex items-center gap-2">
              <FileText size={15} className="text-[var(--accent)]" />
              <span>Capítulos da Obra</span>
            </h3>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {readOnly ? 'Clique para ler' : 'Clique para abrir no editor'}
            </span>
          </div>

          {progress.perChapter.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-[var(--border-color)] rounded-lg text-xs text-[var(--text-muted)]">
              {readOnly
                ? 'Nenhum capítulo publicado nesta obra.'
                : 'Nenhum capítulo adicionado ainda. Abra o Manuscrito para começar a escrever.'}
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-[var(--border-color)] border border-[var(--border-color)] rounded-lg">
              {progress.perChapter.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onOpenChapterInEditor(ch.id)}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-secondary)]/65 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      <span className="font-mono text-[var(--accent)] mr-1.5">
                        {ch.chapterNumber}.
                      </span>
                      {ch.title}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {CHAPTER_STATUS_LABELS[ch.status]}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {ch.wordCount.toLocaleString('pt-BR')} pal.
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {ch.charCount.toLocaleString('pt-BR')} car.
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
