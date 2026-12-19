import React, { useState } from 'react';
import {
  Download,
  Upload,
  RotateCcw,
  Shield,
  Plus,
  Trash2,
  BookOpen,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  FileCode,
  ArrowLeft,
} from 'lucide-react';
import { useNomen } from '../../context/NomenContext';

export const SettingsView: React.FC = () => {
  const {
    profiles,
    catalog,
    families,
    deleteFamily,
    exportFullJSON,
    importFullJSON,
    exportCatalogCSV,
    importCatalogCSV,
    resetPlanetsSystem,
    setActiveSection,
    showNotification,
  } = useNomen();

  // Import mode
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const handleDownloadFullJSON = () => {
    const json = exportFullJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nomen_universo_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('Backup completo em JSON exportado com sucesso!', 'success');
  };

  const handleDownloadCSV = () => {
    const csv = exportCatalogCSV();
    if (!csv) {
      showNotification('O catálogo está vazio.', 'error');
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nomen_catalogo_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('Catálogo em CSV exportado com sucesso!', 'success');
  };

  const handleImportJSONFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const res = importFullJSON(text, importMode);
      setImportStatus(res.message);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportCSVFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const res = importCatalogCSV(text);
      setImportStatus(res.message);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      {/* Botão de Retorno e Breadcrumbs */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveSection('gerador')}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all shadow-xs cursor-pointer"
          title="Retornar à visão geral das categorias"
        >
          <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          <span>← Voltar às Categorias</span>
        </button>

        <div className="text-xs text-[var(--text-muted)] hidden sm:flex items-center gap-1.5 font-mono">
          <span className="cursor-pointer hover:text-[var(--text-primary)]" onClick={() => setActiveSection('gerador')}>NOMEN</span>
          <span>/</span>
          <span>Ferramentas</span>
          <span>/</span>
          <span className="text-[var(--text-primary)] font-semibold">Configurações & Backups</span>
        </div>
      </div>

      {/* Header */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
          Configurações e Preservação de Dados
        </h2>
        <p className="text-sm text-[var(--text-muted)] mt-1 max-w-3xl leading-relaxed">
          Gerenciamento do ecossistema de dados, exportação e importação em formatos universais JSON e CSV, restauração de estados e princípios ontológicos.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card: Exportação e Importação */}
        <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
            <FileCode className="w-4 h-4" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
              Preservação e Backup de Dados
            </h3>
          </div>

          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Seus registros e identidades linguísticas são persistidos no armazenamento local do navegador (<code className="text-[var(--accent)]">localStorage</code>). Utilize os botões abaixo para criar cópias de segurança em arquivos que podem ser guardados ou transferidos para outros computadores.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              onClick={handleDownloadFullJSON}
              className="px-4 py-2.5 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <span>Exportar Backup (JSON)</span>
            </button>

            <button
              onClick={handleDownloadCSV}
              className="px-4 py-2.5 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" style={{ color: 'var(--semantic-success-fg)' }} />
              <span>Exportar Catálogo (CSV)</span>
            </button>
          </div>

          {/* Import CSV */}
          <div className="pt-4 border-t border-[var(--border-color)] space-y-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)] block">
              1. Importar Catálogo via Planilha CSV:
            </span>
            <label className="block">
              <span className="sr-only">Escolher arquivo CSV</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={handleImportCSVFile}
                className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:py-2 file:px-4 file:rounded-md file:border file:border-[var(--border-color)] file:text-xs file:font-medium file:bg-[var(--bg-secondary)] file:text-[var(--text-primary)] hover:file:bg-[var(--bg-primary)] cursor-pointer"
              />
            </label>
            <p className="text-[11px] text-[var(--text-muted)]">
              Aceita planilhas geradas pelo NOMEN ou arquivos externos com coluna de nomes (separados por vírgula ou ponto-e-vírgula).
            </p>
          </div>

          {/* Import JSON */}
          <div className="pt-4 border-t border-[var(--border-color)] space-y-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)] block">
              2. Importar Backup Completo (JSON):
            </span>

            <div className="flex items-center gap-4 text-[var(--text-muted)]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                  className="accent-[var(--accent)]"
                />
                <span>Mesclar com dados existentes</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="importMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="accent-[var(--accent)]"
                />
                <span className="font-medium" style={{ color: 'var(--semantic-warn-fg)' }}>Substituir tudo</span>
              </label>
            </div>

            <label className="block mt-2">
              <span className="sr-only">Escolher arquivo JSON</span>
              <input
                type="file"
                accept=".json"
                onChange={handleImportJSONFile}
                className="block w-full text-xs text-[var(--text-muted)] file:mr-3 file:py-2 file:px-4 file:rounded-md file:border file:border-[var(--border-color)] file:text-xs file:font-medium file:bg-[var(--bg-secondary)] file:text-[var(--text-primary)] hover:file:bg-[var(--bg-primary)] cursor-pointer"
              />
            </label>

            {importStatus && (
              <div className="p-2.5 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded text-[var(--text-primary)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--semantic-success-fg)' }} />
                <span>{importStatus}</span>
              </div>
            )}
          </div>

          {/* Reset Planets */}
          <div className="pt-4 border-t border-[var(--border-color)] flex flex-wrap gap-3">
            <button
              onClick={resetPlanetsSystem}
              className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reiniciar Sistema dos 7 Planetas</span>
            </button>
          </div>
        </div>

        {/* Card: Dedicated Casas e Famílias Tab Pointer */}
        <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[var(--border-color)]">
              <Shield className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
                Registro de Casas e Famílias
              </h3>
            </div>

            <div className="p-4 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  Aba Dedicada de Acesso Rápido
                </span>
                <span className="text-xs font-mono px-2 py-0.5 rounded border border-[var(--border-color)] bg-[var(--accent-light)] text-[var(--text-primary)]">
                  {families.length} casas registradas
                </span>
              </div>
              <p className="text-xs text-[var(--text-primary)] leading-relaxed">
                O Registro de Casas e Famílias possui uma aba dedicada exclusiva com mais de <strong>17 tipos de linhagens</strong> (Casas Nobres, Dinastias Reais, Clãs Arcanos, Casas Mercantis, Linhagens Marciais, Clãs Nômades, Famílias Plebeias, Mestres Artesãos, Navegadores e Linhagens Feéricas).
              </p>
              <ul className="text-xs text-[var(--text-muted)] space-y-1 pl-4 list-disc">
                <li>Geração automática de membros e variantes por raiz fonética</li>
                <li>Lemas, regiões de origem, status histórico e brasões textuais</li>
                <li>Filtros refinados por tipo de casa e perfil linguístico</li>
              </ul>
            </div>

            {/* Quick list of current families */}
            {families.length > 0 && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
                  Casas cadastradas recentemente:
                </span>
                {families.slice(0, 5).map((fam) => (
                  <div
                    key={fam.id}
                    className="p-2 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{fam.familyName}</span>
                      <span className="text-[10px] font-mono px-1 rounded bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)]">
                        [{fam.familyType || 'nobre'}]
                      </span>
                    </div>
                    <button
                      onClick={() => deleteFamily(fam.id)}
                      className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] p-1 cursor-pointer"
                      title="Excluir casa"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveSection('familias')}
            className="codex-btn-primary w-full py-2.5 px-4 font-semibold rounded-lg text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Shield className="w-4 h-4" />
            <span>Abrir Aba Registro de Casas e Famílias</span>
          </button>
        </div>
      </div>

      {/* Principles of Nomenclature */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 space-y-3">
        <h3 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
          Princípios de Qualidade do Sistema NOMEN
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--text-muted)] leading-relaxed">
          <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded space-y-1">
            <span className="font-semibold text-[var(--text-primary)] block">1. Não Invenção de Fatos Históricos</span>
            <p>O gerador foca estritamente na nomenclatura. Estruturas políticas e fatos canônicos permanecem sempre sob controle do autor.</p>
          </div>
          <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded space-y-1">
            <span className="font-semibold text-[var(--text-primary)] block">2. Separação de Sugestão e Canone</span>
            <p>Significados e etimologias são claramente identificados como sugestões interpretativas ficcionais, sem alegações de traduções definitivas.</p>
          </div>
          <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded space-y-1">
            <span className="font-semibold text-[var(--text-primary)] block">3. Idiomas Reais como Inspiração Fonética</span>
            <p>Referências a línguas como finlandês ou eslavo servem apenas de balizas sonoras. Não se supõe gramática real no universo.</p>
          </div>
          <div className="p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded space-y-1">
            <span className="font-semibold text-[var(--text-primary)] block">4. Preservação Intocada de Aprovados</span>
            <p>Registros salvos e aprovados pelo autor nunca são sobrescritos ou alterados por gerações automáticas futuras.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
