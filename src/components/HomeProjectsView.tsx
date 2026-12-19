import React, { useEffect, useRef, useState } from 'react';
import {
  Edit3,
  Copy,
  Trash2,
  Calendar,
  Layers,
  Settings,
  ArrowRight,
  Search,
  AlertTriangle
} from 'lucide-react';
import { Project } from '../types/codex';
import { getFontOption } from '../utils/fontSystem';
import { ThemeDivider, ThemeEmblem, ThemeHeaderOrnament } from './ThemeDecorations';
import { FullscreenButton } from './FullscreenButton';
import { normalizeThemeId } from '../themes/themeConfig';
import { BackupImportReport } from '../services/exportService';
import { UniverseActionCard } from './UniverseActionCard';

interface HomeProjectsViewProps {
  projects: Project[];
  entityCounts: Record<string, number>;
  activeTheme: string;
  onOpenSettings: () => void;
  onOpenProject: (projectId: string) => void;
  onCreateNewProject: () => void;
  onEditProject: (project: Project) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenExportBackup: () => void;
  onImportProjectFile?: (file: File) => Promise<BackupImportReport>;
}

export const HomeProjectsView: React.FC<HomeProjectsViewProps> = ({
  projects,
  entityCounts,
  activeTheme,
  onOpenSettings,
  onOpenProject,
  onCreateNewProject,
  onEditProject,
  onDuplicateProject,
  onDeleteProject,
  onOpenExportBackup,
  onImportProjectFile
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const deleteTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimeoutRef.current) {
        clearTimeout(deleteTimeoutRef.current);
      }
    };
  }, []);

  const clearDeleteConfirm = () => {
    if (deleteTimeoutRef.current) {
      clearTimeout(deleteTimeoutRef.current);
      deleteTimeoutRef.current = null;
    }
    setDeleteConfirmId(null);
  };

  const armDeleteConfirm = (projectId: string) => {
    if (deleteTimeoutRef.current) {
      clearTimeout(deleteTimeoutRef.current);
    }
    setDeleteConfirmId(projectId);
    deleteTimeoutRef.current = setTimeout(() => {
      setDeleteConfirmId(null);
      deleteTimeoutRef.current = null;
    }, 6000);
  };

  const activeThemeId = normalizeThemeId(activeTheme);

  const filteredProjects = projects.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      (p.description && p.description.toLowerCase().includes(q))
    );
  });

  const formatDate = (isoStr?: string) => {
    if (!isoStr) return null;
    try {
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return null;
      return d.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return null;
    }
  };

  return (
    <div className="min-h-screen text-[var(--text-primary)] flex flex-col">
      {/* Top Navigation Bar on Home */}
      <header className="codex-header h-16 border-b border-[var(--border-color)] px-6 flex items-center justify-between sticky top-0 z-20 relative">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-strong)] text-[var(--accent)] flex items-center justify-center font-bold tracking-wider text-sm shadow-xs">
            <ThemeEmblem themeId={activeThemeId} size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="codex-theme-heading text-sm font-bold tracking-wider uppercase text-[var(--text-primary)]">
                Story Codex
              </span>
              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)]">
                Hub de Universos
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] hidden sm:block">
              Biblioteca de Criação de Mundos &amp; Narrativas
            </p>
          </div>
        </div>

        {/* Global actions: Fullscreen & Settings Gear */}
        <div className="flex items-center gap-2 sm:gap-2.5">
          <FullscreenButton variant="home" />

          {/* Settings button (Top-right corner) */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Abrir configurações"
            title="Configurações da Aplicação e Tema Visual"
            className="flex items-center justify-center p-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Settings size={15} />
          </button>
        </div>
        <ThemeHeaderOrnament theme={activeTheme} />
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col">
        {/* Editorial Greeting Header */}
        <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent)] font-semibold">
                Espaço Criativo
              </span>
              <span className="text-xs text-[var(--text-muted)]">•</span>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {projects.length} {projects.length === 1 ? 'universo registrado' : 'universos registrados'}
              </span>
            </div>
            <h1 className="codex-theme-heading text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              Biblioteca de Projetos
            </h1>
            <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-2xl">
              Selecione um universo para abrir seu Codex e o laboratório NOMEN, crie uma nova narrativa ou importe um backup existente.
            </p>
          </div>

          {/* Search bar */}
          {projects.length > 2 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <div className="w-full sm:w-64 relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrar universos..."
                  className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-md pl-9 pr-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
          )}
        </div>

        <ThemeDivider className="mb-7" theme={activeTheme} />

        {/* Projects Grid */}
        {filteredProjects.length === 0 && projects.length > 0 ? (
          <div className="codex-panel text-center py-16 border border-dashed border-[var(--border-color)] rounded-xl p-8">
            <Search size={32} className="mx-auto text-[var(--text-muted)] mb-3 opacity-60" />
            <h3 className="codex-theme-heading text-base font-semibold text-[var(--text-primary)]">Nenhum universo encontrado</h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Nenhum projeto coincide com o filtro "{searchQuery}".
            </p>
            <button
              onClick={() => setSearchQuery('')}
              className="mt-4 px-3 py-1.5 text-xs rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
            >
              Limpar busca
            </button>
          </div>
        ) : projects.length === 0 ? (
          /* Empty state when zero projects */
          <div className="my-auto py-6 flex flex-col items-center gap-4">
            <UniverseActionCard
              compactEmptyLayout
              onCreateNewProject={onCreateNewProject}
              onImportProjectFile={onImportProjectFile}
              onOpenProject={onOpenProject}
              onOpenExportBackup={onOpenExportBackup}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Unified Card: Create New Universe + Dropzone / Open from Computer */}
            <UniverseActionCard
              onCreateNewProject={onCreateNewProject}
              onImportProjectFile={onImportProjectFile}
              onOpenProject={onOpenProject}
              onOpenExportBackup={onOpenExportBackup}
            />

            {/* Real Project Cards */}
            {filteredProjects.map((p) => {
              const count = entityCounts[p.id] ?? 0;
              const createdDateFormatted = formatDate(p.createdAt);

              return (
                <div
                  key={p.id}
                  className="codex-card group relative rounded-xl border border-[var(--border-color)] hover:border-[var(--accent)]/60 hover:shadow-lg transition-all duration-200 flex flex-col overflow-hidden"
                >
                  {/* Card Banner / Cover */}
                  <div
                    onClick={() => onOpenProject(p.id)}
                    className="h-32 w-full bg-[var(--bg-secondary)] relative overflow-hidden cursor-pointer flex items-center justify-center border-b border-[var(--border-color)]"
                  >
                    {p.coverImage ? (
                      <img
                        src={p.coverImage}
                        alt={p.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-[var(--bg-secondary)] via-[var(--bg-surface)] to-[var(--bg-secondary)] relative">
                        {/* Atmospheric pattern */}
                        <div className="absolute inset-0 opacity-5 pointer-events-none bg-[radial-gradient(circle_at_center,var(--accent)_1px,transparent_1px)] bg-[size:16px_16px]" />
                        <span className="codex-theme-heading text-3xl font-black tracking-widest text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors opacity-30 group-hover:opacity-60">
                          {p.name.substring(0, 2).toUpperCase()}
                        </span>
                      </div>
                    )}

                    {/* Badge: Fichas cadastradas */}
                    <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-surface)]/90 backdrop-blur-xs border border-[var(--border-color)] text-[10px] font-mono text-[var(--text-secondary)] shadow-xs">
                      <Layers size={11} className="text-[var(--accent)]" />
                      <span>{count} {count === 1 ? 'ficha' : 'fichas'}</span>
                    </div>

                    {/* Badge: Font Setting */}
                    {p.fontSetting && (
                      <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[var(--bg-surface)]/80 backdrop-blur-xs border border-[var(--border-color)] text-[10px] font-mono text-[var(--text-secondary)] shadow-xs">
                        {getFontOption(p.fontSetting).name}
                      </div>
                    )}
                  </div>

                  {/* Card Content */}
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h2
                          onClick={() => onOpenProject(p.id)}
                          className="codex-theme-heading font-bold text-base text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors cursor-pointer leading-snug"
                        >
                          {p.name}
                        </h2>
                      </div>

                      <p className="text-xs text-[var(--text-secondary)] mt-2 line-clamp-2 leading-relaxed">
                        {p.description ? p.description : 'Sem descrição definida para este universo.'}
                      </p>
                    </div>

                    {/* Metadata & Actions */}
                    <div className="mt-5 pt-3.5 border-t border-[var(--border-color)] flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                        {createdDateFormatted && (
                          <>
                            <Calendar size={12} />
                            <span>{createdDateFormatted}</span>
                          </>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1">
                        {/* Edit / Rename */}
                        <button
                          type="button"
                          onClick={() => onEditProject(p)}
                          className="p-1.5 rounded hover:bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          title="Renomear / Configurar universo"
                        >
                          <Edit3 size={13} />
                        </button>

                        {/* Duplicate */}
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(p.id)}
                          className="p-1.5 rounded hover:bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          title="Duplicar este universo"
                        >
                          <Copy size={13} />
                        </button>

                        {/* Delete with confirmation */}
                        <button
                          type="button"
                          aria-label={`Excluir universo ${p.name}`}
                          onClick={() => {
                            if (deleteConfirmId === p.id) {
                              clearDeleteConfirm();
                              onDeleteProject(p.id);
                            } else {
                              armDeleteConfirm(p.id);
                            }
                          }}
                          className={`p-1.5 rounded transition-colors cursor-pointer ${
                            deleteConfirmId === p.id
                              ? 'bg-red-500/15 text-red-500 font-bold'
                              : 'hover:bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-red-400'
                          }`}
                          title={deleteConfirmId === p.id ? 'Clique novamente para confirmar exclusão' : 'Excluir universo'}
                        >
                          <Trash2 size={13} />
                        </button>

                        {/* Enter project */}
                        <button
                          type="button"
                          onClick={() => onOpenProject(p.id)}
                          className="ml-1.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] border border-[var(--border-color)] text-xs font-medium text-[var(--text-primary)] transition-all cursor-pointer"
                        >
                          <span>Entrar</span>
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Delete confirmation banner */}
                    {deleteConfirmId === p.id && (
                      <div
                        style={{
                          backgroundColor: 'var(--semantic-danger-bg)',
                          borderColor: 'var(--semantic-danger-border)',
                          color: 'var(--semantic-danger-fg)',
                        }}
                        className="mt-3 p-2 rounded border text-[11px] flex items-center justify-between animate-in fade-in"
                      >
                        <div className="flex items-center gap-1.5">
                          <AlertTriangle size={12} className="shrink-0" />
                          <span>
                            {projects.length === 1
                              ? 'Excluir este último universo? A biblioteca ficará vazia.'
                              : 'Confirmar exclusão definitiva?'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={clearDeleteConfirm}
                            className="px-2 py-0.5 rounded border border-current/30 text-[10px] hover:bg-black/10 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              clearDeleteConfirm();
                              onDeleteProject(p.id);
                            }}
                            className="px-2 py-0.5 rounded bg-red-600 text-white font-medium hover:bg-red-700 text-[10px] cursor-pointer"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-[var(--border-color)] py-4 px-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-surface)]/50">
        <p>Story Codex • Worldbuilding Suite & Laboratório de Nomenclatura NOMEN • Armazenamento Local Seguro</p>
      </footer>
    </div>
  );
};
