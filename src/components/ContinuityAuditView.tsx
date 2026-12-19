import React from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Info,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { AuditReport } from '../services/continuityService';

interface ContinuityAuditViewProps {
  report?: AuditReport;
  onOpenEntity: (entityId: string) => void;
  onRefresh: () => void;
}

export const ContinuityAuditView: React.FC<ContinuityAuditViewProps> = ({
  report,
  onOpenEntity,
  onRefresh
}) => {
  const issues = report?.issues || [];
  const score = report?.score ?? 100;
  const errorsCount = report?.errorsCount ?? 0;
  const warningsCount = report?.warningsCount ?? 0;
  const infoCount = report?.infoCount ?? 0;

  const getSeverityBadge = (severity: string) => {
    if (severity === 'error' || severity === 'alerta') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--semantic-danger-bg)] text-[var(--semantic-danger-fg)] border border-[var(--semantic-danger-border)] font-bold">
          <ShieldAlert size={12} /> Erro
        </span>
      );
    }
    if (severity === 'warning' || severity === 'aviso') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--semantic-warn-bg)] text-[var(--semantic-warn-fg)] border border-[var(--semantic-warn-border)] font-bold">
          <AlertTriangle size={12} /> Aviso
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[var(--semantic-info-bg)] text-[var(--semantic-info-fg)] border border-[var(--semantic-info-border)] font-bold">
        <Info size={12} /> Sugestão
      </span>
    );
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
        <div>
          <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
            Auditoria de Coerência
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)] codex-theme-heading flex items-center gap-2">
            <ShieldAlert size={22} className="text-[var(--accent)]" />
            <span>Verificador de Continuidade</span>
          </h1>
        </div>

        <button
          onClick={onRefresh}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
        >
          <RefreshCw size={13} />
          <span>Reexaminar Projeto</span>
        </button>
      </div>

      {/* Score and Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="codex-card p-4 border space-y-1">
          <span className="text-[10px] font-mono uppercase text-[var(--text-muted)]">Pontuação de Saúde</span>
          <div className="text-2xl font-extrabold text-[var(--text-primary)]">{score}%</div>
          <div className="text-[11px] text-[var(--text-secondary)]">Consistência estrutural</div>
        </div>

        <div className="codex-card p-4 border space-y-1">
          <span className="text-[10px] font-mono uppercase text-[var(--semantic-danger-fg)]">Erros Críticos</span>
          <div className="text-2xl font-extrabold text-[var(--semantic-danger-fg)]">{errorsCount}</div>
          <div className="text-[11px] text-[var(--text-muted)]">Links e referências quebradas</div>
        </div>

        <div className="codex-card p-4 border space-y-1">
          <span className="text-[10px] font-mono uppercase text-[var(--semantic-warn-fg)]">Avisos</span>
          <div className="text-2xl font-extrabold text-[var(--semantic-warn-fg)]">{warningsCount}</div>
          <div className="text-[11px] text-[var(--text-muted)]">Fichas incompletas ou órfãs</div>
        </div>

        <div className="codex-card p-4 border space-y-1">
          <span className="text-[10px] font-mono uppercase text-[var(--semantic-info-fg)]">Sugestões</span>
          <div className="text-2xl font-extrabold text-[var(--semantic-info-fg)]">{infoCount}</div>
          <div className="text-[11px] text-[var(--text-muted)]">Oportunidades de expansão</div>
        </div>
      </div>

      {/* Issues List */}
      <div className="codex-panel border p-6 space-y-4">
        <h2 className="text-xs font-mono uppercase tracking-widest text-[var(--text-muted)] border-b border-[var(--border-color)] pb-2">
          Relatório de Itens Auditados ({issues.length})
        </h2>

        {issues.length === 0 ? (
          <div className="text-center py-10 space-y-2">
            <CheckCircle2 size={32} className="mx-auto text-[var(--semantic-success-fg)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)] codex-theme-heading">Universo Perfeitamente Coerente!</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
              Nenhuma referência quebrada, incongruência temporal ou ficha órfã foi detectada.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-color)]">
            {issues.map((issue) => (
              <div key={issue.id} className="py-3.5 flex items-start justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {getSeverityBadge(issue.severity)}
                    <span className="font-bold text-[var(--text-primary)]">{issue.title}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-relaxed pl-1">
                    {issue.description}
                  </p>
                </div>

                {issue.entityId && (
                  <button
                    onClick={() => onOpenEntity(issue.entityId!)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--accent)] font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    <span>Abrir Ficha</span>
                    <ExternalLink size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
export default ContinuityAuditView;
