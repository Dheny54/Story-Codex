import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  FileUp,
  FolderPlus,
  Loader2,
  X,
} from 'lucide-react';
import {
  BackupImportReport,
  validateBackupFileExtensionAndSize,
} from '../services/exportService';

interface UniverseActionCardProps {
  onCreateNewProject: () => void;
  onImportProjectFile?: (file: File) => Promise<BackupImportReport>;
  onOpenProject?: (projectId: string) => void;
  onOpenExportBackup?: () => void;
  compactEmptyLayout?: boolean;
}

type ImportFeedbackState =
  | {
      kind: 'success';
      projectId: string;
      projectName: string;
      entitiesCount: number;
      nomenRestored: boolean;
      nomenCount: number;
      atlasMapsCount: number;
      atlasTotalCount: number;
    }
  | { kind: 'error'; message: string };

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  if (!dataTransfer) return false;
  if (dataTransfer.types && Array.from(dataTransfer.types).includes('Files')) {
    return true;
  }
  return Boolean(dataTransfer.files && dataTransfer.files.length > 0);
}

export const UniverseActionCard: React.FC<UniverseActionCardProps> = ({
  onCreateNewProject,
  onImportProjectFile,
  onOpenProject,
  onOpenExportBackup,
  compactEmptyLayout = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const [isDragActive, setIsDragActive] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [feedback, setFeedback] = useState<ImportFeedbackState | null>(null);

  useEffect(() => {
    const resetDragState = () => {
      dragDepthRef.current = 0;
      setIsDragActive(false);
    };
    window.addEventListener('dragend', resetDragState);
    window.addEventListener('drop', resetDragState);
    return () => {
      window.removeEventListener('dragend', resetDragState);
      window.removeEventListener('drop', resetDragState);
    };
  }, []);

  const processSelectedFile = async (file: File) => {
    if (isImporting) return;
    setFeedback(null);

    try {
      validateBackupFileExtensionAndSize(file);
    } catch (validationErr: any) {
      setFeedback({
        kind: 'error',
        message:
          validationErr?.message ||
          'Arquivo inválido ou incompatível com os backups do Story Codex.',
      });
      return;
    }

    if (!onImportProjectFile) {
      onOpenExportBackup?.();
      return;
    }

    setIsImporting(true);
    try {
      const report = await onImportProjectFile(file);
      const nomenTotal =
        (report.nomenCounts?.profiles || 0) +
        (report.nomenCounts?.catalog || 0) +
        (report.nomenCounts?.families || 0) +
        (report.nomenCounts?.planetsSystem || 0);
      const atlasTotal =
        (report.atlasCounts?.maps || 0) +
        (report.atlasCounts?.layers || 0) +
        (report.atlasCounts?.regions || 0) +
        (report.atlasCounts?.markers || 0) +
        (report.atlasCounts?.paths || 0) +
        (report.atlasCounts?.mapRelations || 0) +
        (report.atlasCounts?.assets || 0);
      setFeedback({
        kind: 'success',
        projectId: report.project.id,
        projectName: report.project.name,
        entitiesCount: report.codexCounts.entities,
        nomenRestored: report.nomenRestored,
        nomenCount: nomenTotal,
        atlasMapsCount: report.atlasCounts?.maps || 0,
        atlasTotalCount: atlasTotal,
      });
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        message:
          err?.message ||
          'Não foi possível importar o arquivo selecionado. Verifique se o backup é válido.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleOpenFilePicker = () => {
    if (isImporting || isDragActive) return;
    if (!onImportProjectFile && onOpenExportBackup) {
      onOpenExportBackup();
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedFile(file);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isDragActive) {
      setIsDragActive(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e.dataTransfer) && !isDragActive) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0 || e.relatedTarget === null) {
      dragDepthRef.current = 0;
      setIsDragActive(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragActive(false);

    if (isImporting) return;
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;

    if (files.length > 1) {
      setFeedback({
        kind: 'error',
        message: 'Solte apenas um arquivo de backup por vez (.json, .zip ou .storypack).',
      });
      return;
    }

    await processSelectedFile(files[0]);
  };

  return (
    <div
      data-testid="universe-action-card"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      aria-busy={isImporting}
      className={`codex-card codex-universe-hub-card relative flex flex-col border transition-all duration-150 ${
        compactEmptyLayout ? 'w-full max-w-xl mx-auto' : 'min-h-[260px]'
      } ${isDragActive ? 'codex-dropzone-active' : ''}`}
    >
      {/* Drag-and-drop full-container visual feedback overlay */}
      {isDragActive && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center backdrop-blur-[1px]"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--bg-surface) 88%, var(--accent) 12%)',
          }}
        >
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center border mb-3"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--accent) 16%, transparent)',
              borderColor: 'var(--accent)',
              color: 'var(--accent)',
            }}
          >
            <FileUp size={22} />
          </div>
          <p className="codex-theme-heading text-sm sm:text-base font-bold text-[var(--text-primary)]">
            Solte o arquivo aqui para importar
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Backup do Story Codex nos formatos .json · .zip · .storypack
          </p>
        </div>
      )}

      {/* ÁREA SUPERIOR — CRIAR NOVO PROJETO */}
      <button
        type="button"
        onClick={() => {
          if (isDragActive || isImporting) return;
          onCreateNewProject();
        }}
        disabled={isImporting}
        className={`codex-universe-hub-create group flex-1 w-full px-5 py-5 sm:px-6 sm:py-6 flex flex-col items-center justify-center text-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent)] disabled:opacity-60 disabled:cursor-wait ${
          isDragActive ? 'pointer-events-none opacity-35' : ''
        }`}
      >
        <div className="w-12 h-12 rounded-xl bg-[var(--bg-secondary)] group-hover:bg-[var(--accent)]/14 border border-[var(--border-color)] group-hover:border-[var(--accent)]/50 flex items-center justify-center text-[var(--accent)] transition-colors mb-3">
          <FolderPlus size={22} />
        </div>
        <h3 className="codex-theme-heading font-semibold text-base text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors leading-snug">
          Criar Novo Universo
        </h3>
        <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-[260px] leading-relaxed">
          Comece uma nova narrativa do zero
        </p>
      </button>

      {/* ÁREA INFERIOR — ABRIR PROJETO EXISTENTE (COM DIVISÓRIA SUTIL) */}
      <div
        onClick={handleOpenFilePicker}
        className={`codex-universe-hub-import px-5 py-4 sm:px-6 sm:py-4.5 flex flex-col gap-2.5 transition-opacity ${
          isDragActive ? 'pointer-events-none opacity-35' : 'cursor-pointer'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.zip,.storypack,application/json,application/zip"
          onChange={handleFileInputChange}
          aria-label="Selecionar arquivo de backup do computador"
          className="hidden"
        />

        <div className="flex items-start sm:items-center gap-3">
          <div className="w-9 h-9 rounded-lg shrink-0 bg-[var(--bg-surface)] border border-[var(--border-color)] flex items-center justify-center text-[var(--text-muted)]">
            {isImporting ? (
              <Loader2 size={17} className="animate-spin text-[var(--accent)]" />
            ) : (
              <FileText size={17} />
            )}
          </div>

          <div className="flex-1 min-w-0 text-left">
            <p className="text-xs text-[var(--text-primary)] leading-snug">
              {isImporting ? (
                <span className="font-medium text-[var(--text-secondary)]">
                  Validando e importando universo...
                </span>
              ) : (
                <>
                  <span>Arraste um arquivo aqui ou </span>
                  <button
                    type="button"
                    aria-label="Abrir do computador"
                    title="Abrir do computador (.json, .zip, .storypack)"
                    disabled={isImporting}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenFilePicker();
                    }}
                    className="font-semibold text-[var(--accent)] underline decoration-[var(--accent)]/45 underline-offset-2 hover:decoration-[var(--accent)] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] rounded-xs"
                  >
                    abra do computador
                  </button>
                </>
              )}
            </p>
            <p className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5">
              .json · .zip · .storypack
            </p>
          </div>
        </div>

        {/* Inline Validation Error or Import Success Feedback */}
        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            onClick={(e) => e.stopPropagation()}
            className="rounded-lg border px-3 py-2 flex items-start gap-2 text-left text-[11px] leading-relaxed"
            style={
              feedback.kind === 'error'
                ? {
                    backgroundColor: 'var(--semantic-danger-bg)',
                    borderColor: 'var(--semantic-danger-border)',
                    color: 'var(--semantic-danger-fg)',
                  }
                : {
                    backgroundColor: 'var(--semantic-success-bg)',
                    borderColor: 'var(--semantic-success-border)',
                    color: 'var(--semantic-success-fg)',
                  }
            }
          >
            {feedback.kind === 'error' ? (
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
            )}

            <div className="flex-1 min-w-0 text-[var(--text-primary)]">
              {feedback.kind === 'error' ? (
                <span>{feedback.message}</span>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>{feedback.projectName}</strong> importado ({feedback.entitiesCount}{' '}
                    {feedback.entitiesCount === 1 ? 'ficha' : 'fichas'}
                    {feedback.nomenRestored ? ` · NOMEN (${feedback.nomenCount})` : ''}
                    {feedback.atlasTotalCount > 0
                      ? ` · Atlas (${feedback.atlasMapsCount} ${feedback.atlasMapsCount === 1 ? 'mapa' : 'mapas'})`
                      : ''}
                    ).
                  </span>
                  {onOpenProject && (
                    <button
                      type="button"
                      onClick={() => onOpenProject(feedback.projectId)}
                      className="font-semibold text-[var(--accent)] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Abrir universo
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setFeedback(null)}
              aria-label="Dispensar aviso"
              className="shrink-0 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={13} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
