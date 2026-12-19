import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  Printer,
  FileCode,
  FileDown,
  Image as ImageIcon,
  ChevronDown,
  FileJson,
  Loader2,
  Check
} from 'lucide-react';
import { Entity, Relation } from '../types/codex';
import { exportEntityToHTML, exportEntityToPNG, printEntitySheet, exportEntityToJSON } from '../services/exportService';
import { generateObsidianMarkdown, downloadMarkdownFile } from '../utils/markdownExport';

interface EntityExportMenuProps {
  entity: Entity;
  allEntities?: Entity[];
  relations?: Relation[];
  printableElementId?: string;
  buttonVariant?: 'default' | 'compact' | 'primary';
  className?: string;
}

export const EntityExportMenu: React.FC<EntityExportMenuProps> = ({
  entity,
  allEntities = [],
  relations = [],
  printableElementId = 'printable-sheet',
  buttonVariant = 'default',
  className = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isExportingPNG, setIsExportingPNG] = useState(false);
  const [lastExported, setLastExported] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const triggerExportFeedback = (type: string) => {
    setLastExported(type);
    setTimeout(() => setLastExported(null), 2500);
  };

  // 1. PDF / Print
  const handlePrint = () => {
    setIsOpen(false);
    triggerExportFeedback('pdf');
    printEntitySheet(entity, allEntities);
  };

  // 2. Obsidian Markdown (.md)
  const handleExportObsidian = () => {
    setIsOpen(false);
    triggerExportFeedback('md');
    const md = generateObsidianMarkdown(entity, relations);
    const cleanName = (entity.name || 'ficha').replace(/[/\\?%*:|"<>]/g, '-');
    downloadMarkdownFile(`${cleanName}.md`, md);
  };

  // 3. Autonomous HTML (.html)
  const handleExportHTML = async () => {
    setIsOpen(false);
    triggerExportFeedback('html');
    await exportEntityToHTML(entity, allEntities);
  };

  // 4. PNG Image (.png)
  const handleExportPNG = async () => {
    try {
      setIsExportingPNG(true);
      await exportEntityToPNG(printableElementId, `${entity.name || 'ficha'}_ficha`);
      triggerExportFeedback('png');
    } catch (err) {
      console.error('Erro ao exportar PNG:', err);
      // Fallback: try capturing the main article sheet if printableElementId was not found
      try {
        await exportEntityToPNG('wikipedia-editor-sheet', `${entity.name || 'ficha'}_ficha`);
        triggerExportFeedback('png');
      } catch (innerErr) {
        alert('Não foi possível gerar a imagem PNG. Certifique-se de que a ficha esteja visível na tela.');
      }
    } finally {
      setIsExportingPNG(false);
      setIsOpen(false);
    }
  };

  // 5. Raw JSON (.json)
  const handleExportJSON = () => {
    setIsOpen(false);
    triggerExportFeedback('json');
    exportEntityToJSON(entity);
  };

  return (
    <div ref={menuRef} className={`relative inline-block text-left ${className}`}>
      {/* Consolidated Single Export Trigger Button */}
      <button
        type="button"
        id="entity-export-dropdown-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={isExportingPNG}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-all cursor-pointer shadow-2xs select-none ${
          buttonVariant === 'primary'
            ? 'bg-[var(--accent)] text-white border-transparent hover:opacity-90 font-semibold'
            : buttonVariant === 'compact'
            ? 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] text-xs font-medium'
            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] text-xs font-semibold'
        }`}
        title="Exportar esta ficha em múltiplos formatos (PDF, Markdown, HTML, PNG, JSON)"
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        {isExportingPNG ? (
          <Loader2 size={14} className="animate-spin text-[var(--accent)]" />
        ) : lastExported ? (
          <Check size={14} className="text-emerald-500" />
        ) : (
          <Download size={14} className="text-[var(--accent)]" />
        )}
        <span>{isExportingPNG ? 'Exportando PNG...' : lastExported ? 'Exportado!' : 'Exportar'}</span>
        <ChevronDown
          size={13}
          className={`text-[var(--text-muted)] transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Export Options Dropdown Menu */}
      {isOpen && (
        <div
          id="entity-export-menu-dropdown"
          className="absolute right-0 mt-1.5 w-72 sm:w-80 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl z-50 overflow-hidden divide-y divide-[var(--border-color)] animate-in fade-in zoom-in-95 duration-100"
        >
          {/* Menu Header */}
          <div className="p-3 bg-[var(--bg-secondary)]/70">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-[var(--text-primary)] flex items-center gap-1.5">
                <Download size={14} className="text-[var(--accent)]" />
                <span>Exportar Artigo / Ficha</span>
              </span>
              <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
                Formatos
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">
              Selecione o tipo de arquivo para salvar no seu computador:
            </p>
          </div>

          {/* Formats Options */}
          <div className="p-1.5 space-y-1">
            {/* 1. PDF / Impressão */}
            <button
              type="button"
              id="export-opt-pdf"
              onClick={handlePrint}
              className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-md bg-red-500/10 text-red-500 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <Printer size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                    Salvar PDF / Imprimir
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-red-500/10 text-red-600 font-bold shrink-0">
                    .PDF
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">
                  Diagramação enciclopédica limpa pronta para salvar em PDF ou imprimir.
                </p>
              </div>
            </button>

            {/* 2. Obsidian Markdown */}
            <button
              type="button"
              id="export-opt-obsidian"
              onClick={handleExportObsidian}
              className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-md bg-purple-500/10 text-purple-400 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <FileDown size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-purple-400 transition-colors">
                    Markdown (Obsidian)
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-400 font-bold shrink-0">
                    .MD
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">
                  Com frontmatter YAML, callout de infobox e links [[wikilinks]].
                </p>
              </div>
            </button>

            {/* 3. HTML Autônomo */}
            <button
              type="button"
              id="export-opt-html"
              onClick={handleExportHTML}
              className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-md bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <FileCode size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-blue-500 transition-colors">
                    Página HTML Autônoma
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 font-bold shrink-0">
                    .HTML
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">
                  Arquivo offline autossuficiente com ficha lateral que abre em qualquer navegador.
                </p>
              </div>
            </button>

            {/* 4. Imagem PNG */}
            <button
              type="button"
              id="export-opt-png"
              onClick={handleExportPNG}
              disabled={isExportingPNG}
              className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer group disabled:opacity-50"
            >
              <div className="w-8 h-8 rounded-md bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <ImageIcon size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-emerald-500 transition-colors">
                    {isExportingPNG ? 'Renderizando Imagem...' : 'Imagem Gráfica'}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-bold shrink-0">
                    .PNG
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">
                  Captura visual em alta resolução da ficha técnica para compartilhamento rápido.
                </p>
              </div>
            </button>

            {/* 5. Dados Brutos JSON */}
            <button
              type="button"
              id="export-opt-json"
              onClick={handleExportJSON}
              className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-md bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0 mt-0.5 group-hover:scale-105 transition-transform">
                <FileJson size={16} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-amber-500 transition-colors">
                    Backup de Dados Brutos
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-600 font-bold shrink-0">
                    .JSON
                  </span>
                </div>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-tight mt-0.5">
                  Arquivo estruturado JSON contendo todos os campos, valores e metadados.
                </p>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
