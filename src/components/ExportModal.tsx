import React, { useRef, useEffect, useState } from 'react';
import {
  Download,
  Upload,
  FileCode,
  Printer,
  Archive,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { Project, Entity, Relation, TimelineEvent, EntityFolder } from '../types/codex';
import {
  BackupImportReport,
  exportProjectBackupJSON,
  importProjectBackupFile,
  exportFullProjectZip,
  exportAllEntitiesToHTML,
  printEntitySheet,
} from '../services/exportService';
import { NOMEN_DATASET_LABELS, NomenImportMode } from '../nomen/utils/nomenBackupSync';
import { ModalPortal } from './ModalPortal';

interface ExportModalProps {
  project: Project;
  entities: Entity[];
  relations: Relation[];
  timeline: TimelineEvent[];
  folders?: EntityFolder[];
  isAuthorMode?: boolean;
  onClose: () => void;
  onImportComplete: (importedProjectId?: string) => void;
}

type ModalFeedbackState =
  | { kind: 'report'; report: BackupImportReport }
  | { kind: 'export_success'; message: string }
  | { kind: 'error'; title: string; message: string };

export const ExportModal: React.FC<ExportModalProps> = ({
  project,
  entities,
  relations,
  timeline,
  folders = [],
  isAuthorMode = true,
  onClose,
  onImportComplete,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [nomenMode, setNomenMode] = useState<NomenImportMode>('merge');
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<ModalFeedbackState | null>(null);

  const isBusy = isExportingZip || isImporting;

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isBusy]);

  // Safe backdrop click
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && !isBusy) {
      onClose();
    }
  };

  const handleExportZip = async () => {
    setFeedback(null);
    setIsExportingZip(true);
    try {
      await exportFullProjectZip(project.id);
      setFeedback({
        kind: 'export_success',
        message: `Pacote ZIP completo de "${project.name}" (Story Codex + NOMEN + Atlas) gerado para download.`,
      });
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        title: 'Erro ao exportar pacote ZIP',
        message: err?.message || String(err),
      });
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleDownloadOfflineAppZip = () => {
    const isFileProtocol =
      typeof window !== 'undefined' && window.location?.protocol === 'file:';
    const a = document.createElement('a');
    a.href = isFileProtocol ? './story-codex.zip' : `./story-codex.zip?v=${Date.now()}`;
    a.download = 'story-codex.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setFeedback({
      kind: 'export_success',
      message: 'Download do pacote atualizado "story-codex.zip" iniciado.',
    });
  };

  const handleExportBackup = async () => {
    setFeedback(null);
    try {
      await exportProjectBackupJSON(project, entities, relations, timeline, folders);
      setFeedback({
        kind: 'export_success',
        message: `Backup integral JSON (v2) de "${project.name}" exportado com dados do Story Codex, NOMEN e Atlas.`,
      });
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        title: 'Erro ao exportar backup JSON',
        message: err?.message || 'Não foi possível concluir a exportação.',
      });
    }
  };

  const handleExportHTML = async () => {
    setFeedback(null);
    try {
      await exportAllEntitiesToHTML(
        project.name || 'Story Codex',
        entities,
        relations,
        timeline,
        folders,
        isAuthorMode
      );
    } catch (err: any) {
      setFeedback({
        kind: 'error',
        title: 'Erro ao exportar HTML',
        message: err?.message || 'Não foi possível gerar o documento HTML.',
      });
    }
  };

  const executeFileRestore = async (file: File, mode: NomenImportMode) => {
    setIsImporting(true);
    setFeedback(null);
    try {
      const report = await importProjectBackupFile(file, { nomenMode: mode });
      setPendingReplaceFile(null);
      setFeedback({ kind: 'report', report });
      onImportComplete(report.project.id);
    } catch (err: any) {
      setPendingReplaceFile(null);
      setFeedback({
        kind: 'error',
        title: 'Falha ao restaurar backup',
        message: err?.message || 'Formato de arquivo inválido ou corrompido.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (nomenMode === 'replace') {
      // Exige confirmação explícita antes de substituir os dados existentes do NOMEN
      setFeedback(null);
      setPendingReplaceFile(file);
      return;
    }

    await executeFileRestore(file, 'merge');
  };

  const renderFeedbackBanner = () => {
    if (!feedback) return null;

    if (feedback.kind === 'export_success') {
      return (
        <div
          role="status"
          className="p-3.5 rounded-lg border text-[var(--text-primary)] flex items-start gap-2.5"
          style={{
            borderColor: 'var(--semantic-success-border)',
            backgroundColor: 'var(--semantic-success-bg)',
          }}
        >
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-success-fg)' }} />
          <div className="space-y-0.5 flex-1">
            <div className="font-semibold text-xs" style={{ color: 'var(--semantic-success-fg)' }}>
              Exportação concluída
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{feedback.message}</p>
          </div>
        </div>
      );
    }

    if (feedback.kind === 'error') {
      return (
        <div
          role="alert"
          className="p-3.5 rounded-lg border text-[var(--text-primary)] flex items-start gap-2.5"
          style={{
            borderColor: 'var(--semantic-danger-border)',
            backgroundColor: 'var(--semantic-danger-bg)',
          }}
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-danger-fg)' }} />
          <div className="space-y-1 flex-1">
            <div className="font-semibold text-xs" style={{ color: 'var(--semantic-danger-fg)' }}>
              {feedback.title}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{feedback.message}</p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Nenhum dado existente no navegador foi sobrescrito.
            </p>
          </div>
        </div>
      );
    }

    const { report } = feedback;
    const isPartial = report.status === 'partial' || !report.fullyRestored;
    const isLegacy = report.status === 'complete_legacy';

    const semanticPrefix = isPartial ? 'warn' : isLegacy ? 'info' : 'success';

    const headerTitle = isPartial
      ? 'Restauração parcial concluída com avisos'
      : isLegacy
      ? 'Story Codex restaurado (backup compatível v1)'
      : 'Restauração integral concluída (Story Codex + NOMEN + Atlas)';

    const restoredNomenSummary =
      report.restoredNomenDatasets.length > 0
        ? report.restoredNomenDatasets
            .map((key) => `${NOMEN_DATASET_LABELS[key]} (${report.nomenCounts[key]})`)
            .join(' · ')
        : null;

    return (
      <div
        role={isPartial ? 'alert' : 'status'}
        className="p-3.5 rounded-lg border text-[var(--text-primary)] space-y-2"
        style={{
          borderColor: `var(--semantic-${semanticPrefix}-border)`,
          backgroundColor: `var(--semantic-${semanticPrefix}-bg)`,
        }}
      >
        <div className="flex items-start gap-2.5">
          {isPartial ? (
            <AlertTriangle size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-warn-fg)' }} />
          ) : isLegacy ? (
            <Info size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-info-fg)' }} />
          ) : (
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-success-fg)' }} />
          )}
          <div className="space-y-1 flex-1">
            <div className="font-semibold text-xs" style={{ color: `var(--semantic-${semanticPrefix}-fg)` }}>
              {headerTitle}
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {report.summaryMessage}
            </p>
          </div>
        </div>

        <div className="pl-6 space-y-1 text-[11px] text-[var(--text-muted)] border-t border-[var(--border-color)]/60 pt-2">
          <div>
            <strong className="text-[var(--text-primary)]">Story Codex:</strong>{' '}
            <span>{report.project.name}</span>
            <span aria-hidden="true"> · </span>
            <span>{report.codexCounts.entities} fichas</span>
            <span aria-hidden="true"> · </span>
            <span>{report.codexCounts.relations} relações</span>
            <span aria-hidden="true"> · </span>
            <span>{report.codexCounts.timeline} eventos</span>
            <span aria-hidden="true"> · </span>
            <span>{report.codexCounts.folders} pastas</span>
          </div>

          <div>
            <strong className="text-[var(--text-primary)]">NOMEN:</strong>{' '}
            {restoredNomenSummary ? (
              <span>
                {restoredNomenSummary}
                <span aria-hidden="true"> · </span>
                <span>
                  modo {report.nomenMode === 'replace' ? 'substituição' : 'mesclagem sem duplicar'}
                </span>
              </span>
            ) : !report.nomenPresentInBackup ? (
              <span>Ausente neste arquivo de backup; dados locais atuais do NOMEN preservados.</span>
            ) : report.failedNomenDatasets.length > 0 ? (
              <span>
                Nenhum conjunto inválido foi gravado; dados locais anteriores preservados nos itens com falha.
              </span>
            ) : (
              <span>Nenhuma chave ativa do NOMEN constava na origem; dados atuais preservados.</span>
            )}
          </div>

          <div>
            <strong className="text-[var(--text-primary)]">Atlas:</strong>{' '}
            {report.atlasRestored ? (
              <span>
                {report.atlasCounts.maps} {report.atlasCounts.maps === 1 ? 'mapa' : 'mapas'}
                <span aria-hidden="true"> · </span>
                {report.atlasCounts.layers} {report.atlasCounts.layers === 1 ? 'camada' : 'camadas'}
                <span aria-hidden="true"> · </span>
                {report.atlasCounts.regions} {report.atlasCounts.regions === 1 ? 'região' : 'regiões'}
                <span aria-hidden="true"> · </span>
                {report.atlasCounts.markers} {report.atlasCounts.markers === 1 ? 'marcador' : 'marcadores'}
                <span aria-hidden="true"> · </span>
                {report.atlasCounts.paths} {report.atlasCounts.paths === 1 ? 'rota' : 'rotas'}
              </span>
            ) : report.atlasPresentInBackup ? (
              <span>Seção Atlas vazia neste backup; mapas existentes preservados.</span>
            ) : (
              <span>Ausente neste arquivo de backup; mapas locais atuais preservados.</span>
            )}
          </div>

          {report.warnings.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 pt-1" style={{ color: 'var(--semantic-warn-fg)' }}>
              {report.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        onClick={handleBackdropClick}
        className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-50 overflow-y-auto animate-fadeIn"
      >
      <div
        onClick={(e) => e.stopPropagation()}
        className="codex-modal border max-w-2xl w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[85dvh] flex flex-col overflow-hidden my-auto"
      >
        {/* Fixed Header */}
        <div className="p-4 sm:p-5 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)]">
              <Archive size={18} />
            </div>
            <div>
              <h2 id="export-modal-title" className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Backup e Exportação
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Seus dados pertencem a você. Exporte ou restaure o Story Codex, NOMEN e Atlas com segurança.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Fechar janela"
            title="Fechar janela (Esc)"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--text-muted)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors disabled:opacity-50"
          >
            <X size={15} />
            <span className="hidden sm:inline font-medium">Fechar</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 text-xs">
          {renderFeedbackBanner()}

          {/* 1. Baixar Pacote ZIP com Projeto e Aplicativo */}
          <div
            onClick={isBusy ? undefined : handleExportZip}
            className={`p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] cursor-pointer transition-colors flex items-start gap-3 ${
              isBusy ? 'opacity-70 cursor-wait' : ''
            }`}
          >
            <Archive size={20} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="space-y-0.5 flex-1">
              <div className="font-bold text-[var(--text-primary)] text-sm flex items-center gap-2">
                <span>
                  {isExportingZip ? 'Compactando Projeto...' : 'Baixar Projeto Completo em ZIP (.zip)'}
                </span>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Gera um arquivo .zip contendo todas as fichas, pastas, relações narrativas, linha do tempo, todos os dados do NOMEN (perfis linguísticos, catálogo, sistema planetário e famílias) e o executável offline do Story Codex.
              </p>
            </div>
          </div>

          {/* 2. Baixar Pacote Completo do Aplicativo (Offline + Servidor Local) */}
          <div
            onClick={isBusy ? undefined : handleDownloadOfflineAppZip}
            className="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] cursor-pointer transition-colors flex items-start gap-3"
          >
            <Archive size={20} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-success-fg)' }} />
            <div className="space-y-0.5 flex-1">
              <div className="font-bold text-[var(--text-primary)] text-sm">
                Baixar Pacote do Aplicativo Completo (.zip)
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Baixa o pacote `story-codex.zip` atualizado contendo a versão standalone offline (`story-codex.html`), o código-fonte e servidor local (`server.ts`, `src/`, `package.json`), o iniciador `iniciar.bat`, `.env.example` e as instruções locais.
              </p>
            </div>
          </div>

          {/* 3. Baixar em HTML */}
          <div
            onClick={isBusy ? undefined : handleExportHTML}
            className="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] cursor-pointer transition-colors flex items-start gap-3"
          >
            <FileCode size={20} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="space-y-0.5 flex-1">
              <div className="font-bold text-[var(--text-primary)] text-sm">
                Baixar em HTML (.html)
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Gera e baixa um arquivo HTML contendo todas as fichas, linha do tempo e relações para visualização e leitura no navegador.
              </p>
            </div>
          </div>

          {/* 4. Full JSON Backup (Story Codex + NOMEN) */}
          <div
            onClick={isBusy ? undefined : handleExportBackup}
            className="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] cursor-pointer transition-colors flex items-start gap-3"
          >
            <Download size={20} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="space-y-0.5 flex-1">
              <div className="font-bold text-[var(--text-primary)] text-sm">
                Backup Integral em JSON (.json)
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Salva um arquivo JSON único contendo tanto o Story Codex (entidades, pastas, conexões, cronologia, ferramentas de narrativa e notas) quanto todos os dados persistentes do NOMEN (perfis linguísticos personalizados, catálogo de nomes, sistema planetário e famílias).
              </p>
            </div>
          </div>

          {/* 5. Browser Print / PDF */}
          <div
            onClick={isBusy ? undefined : () => printEntitySheet()}
            className="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] cursor-pointer transition-colors flex items-start gap-3"
          >
            <Printer size={20} className="text-[var(--accent)] shrink-0 mt-0.5" />
            <div className="space-y-0.5 flex-1">
              <div className="font-bold text-[var(--text-primary)] text-sm">
                Imprimir / Salvar como PDF
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">
                Abre o diálogo do navegador otimizado com CSS especial para papel A4, escondendo menus e barras de ferramentas.
              </p>
            </div>
          </div>

          {/* 6. Restore / Import (Story Codex + NOMEN) */}
          <div className="p-3.5 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-3">
            <div className="flex items-start gap-3">
              <Upload size={20} className="text-[var(--text-muted)] shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1">
                <div className="font-bold text-[var(--text-primary)] text-sm">
                  Restaurar Backup Anterior (.json ou .zip)
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  Restaura o projeto do Story Codex, os mapas do Atlas e os conjuntos do NOMEN (perfis, catálogo, planetas e famílias) a partir de um arquivo .json ou .zip, mantendo compatibilidade com backups antigos.
                </p>
              </div>
            </div>

            {/* Mode selector for NOMEN data */}
            <div className="pl-8 space-y-2.5">
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-[var(--text-primary)] block">
                  Modo de restauração para os dados do NOMEN:
                </span>
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-color)]">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setNomenMode('merge');
                      setPendingReplaceFile(null);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      nomenMode === 'merge'
                        ? 'codex-btn-primary'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Mesclar sem duplicar (recomendado)
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setNomenMode('replace')}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      nomenMode === 'replace'
                        ? 'bg-amber-600 text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Substituir dados atuais do NOMEN
                  </button>
                </div>
              </div>

              {nomenMode === 'replace' && !pendingReplaceFile && (
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--semantic-warn-fg)' }}>
                  Atenção: no modo de substituição, os perfis linguísticos, catálogo, sistema planetário e famílias presentes no backup substituirão os registros atuais do NOMEN após a sua confirmação. Backups antigos sem dados do NOMEN nunca apagam seus registros atuais.
                </p>
              )}

              {/* Explicit pre-import confirmation when replace mode is chosen */}
              {pendingReplaceFile ? (
                <div
                  className="p-3 rounded-lg border space-y-2.5"
                  style={{
                    borderColor: 'var(--semantic-warn-border)',
                    backgroundColor: 'var(--semantic-warn-bg)',
                  }}
                >
                  <div className="text-xs font-semibold" style={{ color: 'var(--semantic-warn-fg)' }}>
                    Confirmar substituição completa dos dados do NOMEN?
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    Arquivo selecionado: <strong className="text-[var(--text-primary)]">{pendingReplaceFile.name}</strong>. Os conjuntos válidos do NOMEN contidos neste backup substituirão os perfis linguísticos, nomes do catálogo, sistema planetário e famílias atualmente salvos neste navegador.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => executeFileRestore(pendingReplaceFile, 'replace')}
                      className="px-3.5 py-1.5 rounded-md text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isImporting ? 'Restaurando...' : 'Confirmar Substituição e Restaurar'}
                    </button>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => setPendingReplaceFile(null)}
                      className="px-3 py-1.5 rounded-md text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Upload size={14} className="text-[var(--accent)]" />
                    <span>{isImporting ? 'Validando e restaurando backup...' : 'Selecionar arquivo .json ou .zip'}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.storypack,.zip"
                    onChange={handleFileImport}
                    className="hidden"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="p-3.5 sm:p-4 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between shrink-0">
          <span className="text-[11px] text-[var(--text-muted)] hidden sm:inline">
            Pressione <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] font-mono text-[10px]">Esc</kbd> para fechar
          </span>
          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className="codex-btn-primary w-full sm:w-auto px-4 py-2 text-xs cursor-pointer ml-auto disabled:opacity-50"
          >
            Fechar Janela
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
export default ExportModal;
