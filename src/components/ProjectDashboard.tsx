import React, { useMemo } from 'react';
import {
  Users,
  MapPin,
  Globe,
  Calendar,
  Network,
  Lightbulb,
  Plus,
  Star,
  Clock,
  ArrowRight,
  ShieldAlert,
  Sparkles,
  Edit3,
  FolderPlus,
  Layers,
  Package
} from 'lucide-react';
import { Project, Entity, Relation, TimelineEvent, QuickNote, ContinuityIssue } from '../types/codex';
import { ShareContentModules } from '../types/settingsSyncShare';
import { AuditReport } from '../services/continuityService';
import { ThemeDivider } from './ThemeDecorations';

export interface ProjectDashboardProps {
  project: Project;
  entities: Entity[];
  relations?: Relation[];
  timeline?: TimelineEvent[];
  notes?: QuickNote[];
  continuityIssues?: ContinuityIssue[];
  auditReport?: AuditReport;
  onOpenEntity: (entityId: string) => void;
  onQuickCreate?: (category: string) => void;
  onCreateEntity?: (category: string) => void;
  onNavigateSection?: (section: any) => void;
  onNavigateCategory?: (category: string) => void;
  onNavigateTool?: (tool: string) => void;
  onConvertNote?: (note: QuickNote) => void;
  onOpenEditProjectModal?: () => void;
  onOpenNewProjectModal?: () => void;
  readOnly?: boolean;
  visibleModules?: ShareContentModules;
}

export const ProjectDashboard: React.FC<ProjectDashboardProps> = ({
  project,
  entities = [],
  relations = [],
  timeline = [],
  notes = [],
  continuityIssues,
  auditReport,
  onOpenEntity,
  onQuickCreate,
  onCreateEntity,
  onNavigateSection,
  onNavigateCategory,
  onNavigateTool,
  onConvertNote,
  onOpenEditProjectModal,
  onOpenNewProjectModal,
  readOnly = false,
  visibleModules,
}) => {
  const totalEntities = (entities || []).length;
  const characters = (entities || []).filter((e) => e.type === 'personagem');
  const places = (entities || []).filter((e) => e.type === 'lugar');
  const countries = (entities || []).filter((e) => e.type === 'pais');
  const favorites = (entities || []).filter((e) => e.isFavorite);

  // Group entities by category for accurate breakdown
  const categoryCountsMap = useMemo(() => {
    const map = new Map<string, number>();
    (entities || []).forEach((e) => {
      const t = e.type || 'outros';
      map.set(t, (map.get(t) || 0) + 1);
    });
    return map;
  }, [entities]);

  // Categories beyond personagem, lugar, pais with at least 1 entity
  const otherActiveCategories = useMemo(() => {
    const main = new Set(['personagem', 'lugar', 'pais']);
    const list: { id: string; label: string; count: number }[] = [];
    const catLabels: Record<string, string> = {
      organizacao: 'Organizações',
      objeto: 'Artefatos & Objetos',
      regiao: 'Regiões',
      especie: 'Espécies',
      religiao: 'Religiões',
      evento: 'Eventos Narrativos',
      magia: 'Sistemas de Magia',
      tecnologia: 'Tecnologias',
      idioma: 'Idiomas',
      capitulo: 'Capítulos',
      conceito: 'Conceitos'
    };
    categoryCountsMap.forEach((count, catId) => {
      if (!main.has(catId) && count > 0) {
        list.push({
          id: catId,
          label: catLabels[catId] || catId.charAt(0).toUpperCase() + catId.slice(1),
          count
        });
      }
    });
    return list;
  }, [categoryCountsMap]);

  // Recently updated entities
  const recentEntities = [...(entities || [])]
    .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime())
    .slice(0, 6);

  const pendingNotes = (notes || []).slice(0, 4);

  const issuesList = continuityIssues || auditReport?.issues || [];

  const handleCreate = (cat: string) => {
    if (onCreateEntity) onCreateEntity(cat);
    else if (onQuickCreate) onQuickCreate(cat);
  };

  const handleNavigateCat = (cat: string) => {
    if (onNavigateCategory) onNavigateCategory(cat);
    else if (onNavigateSection) onNavigateSection('category');
  };

  const handleNavigateTool = (tool: string) => {
    if (onNavigateTool) onNavigateTool(tool);
    else if (onNavigateSection) onNavigateSection(tool);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      {/* Project Intro Header */}
      <div className="border-b border-[var(--border-color)] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono tracking-widest text-[var(--text-muted)] uppercase mb-1">
            Painel Geral do Universo
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="codex-theme-heading text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              {project?.name || 'Story Codex'}
            </h1>
            {!readOnly && (
              <div className="flex items-center gap-2">
                {onOpenEditProjectModal && (
                  <button
                    onClick={onOpenEditProjectModal}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                    title="Editar nome e configurações do universo"
                  >
                    <Edit3 size={13} className="text-[var(--accent)]" />
                    <span>Renomear Projeto</span>
                  </button>
                )}
                {onOpenNewProjectModal && (
                  <button
                    onClick={onOpenNewProjectModal}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
                    title="Criar novo universo narrativo"
                  >
                    <FolderPlus size={13} />
                    <span>Novo Universo</span>
                  </button>
                )}
              </div>
            )}
          </div>
          {project?.description && (
            <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-2xl leading-relaxed">
              {project.description}
            </p>
          )}
        </div>

        {/* Quick Create Bar */}
        {!readOnly && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleCreate('personagem')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              <Plus size={13} />
              <span>Personagem</span>
            </button>
            <button
              onClick={() => handleCreate('lugar')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              <Plus size={13} />
              <span>Lugar</span>
            </button>
            <button
              onClick={() => handleCreate('evento')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              <Plus size={13} />
              <span>Evento</span>
            </button>
            <button
              onClick={() => handleCreate('magia')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              <Sparkles size={13} />
              <span>Magia / Lei</span>
            </button>
          </div>
        )}
      </div>

      {/* Continuity Alert Box (if issues present) */}
      {!readOnly && issuesList.length > 0 && (
        <div
          onClick={() => handleNavigateTool('continuity')}
          style={{
            borderColor: 'var(--semantic-warn-border)',
            backgroundColor: 'var(--semantic-warn-bg)',
          }}
          className="p-4 rounded-lg border flex items-start justify-between cursor-pointer hover:opacity-95 transition-opacity"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert size={20} style={{ color: 'var(--semantic-warn-fg)' }} className="mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-semibold" style={{ color: 'var(--semantic-warn-fg)' }}>
                Auditoria de Continuidade ({issuesList.length} itens a revisar)
              </h4>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Foram detectados apontamentos como referências órfãs, dados provisórios ou entidades sem laços.
              </p>
            </div>
          </div>
          <span
            className="text-xs font-medium flex items-center gap-1 shrink-0"
            style={{ color: 'var(--semantic-warn-fg)' }}
          >
            Ver detalhes <ArrowRight size={13} />
          </span>
        </div>
      )}

      {/* SECTION: FICHAS CADASTRADAS (SOMA TOTAL E CATEGORIAS) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
            <Layers size={14} className="text-[var(--accent)]" />
            <span>Fichas Cadastradas ({totalEntities} no Total)</span>
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            Clique na ficha ou categoria para abrir na enciclopédia
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Card: Total de Fichas */}
          <div
            onClick={() => handleNavigateCat('todas')}
            className="codex-card p-3.5 rounded-lg border-2 border-[var(--accent)]/50 bg-[var(--bg-surface)] hover:border-[var(--accent)] transition-all cursor-pointer shadow-xs group"
          >
            <div className="flex items-center justify-between text-[var(--accent)] mb-2">
              <span className="text-[11px] font-mono uppercase font-bold tracking-wider">Total de Fichas</span>
              <Layers size={18} className="group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-2xl font-black text-[var(--text-primary)]">{totalEntities}</div>
            <p className="text-[10px] text-[var(--text-muted)] mt-1">Soma de todas as fichas</p>
          </div>

          {/* Card: Personagens */}
          <div
            onClick={() => handleNavigateCat('personagem')}
            className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[var(--text-muted)] mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider">Personagens</span>
              <Users size={16} className="text-blue-500 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{characters.length}</div>
            <p className="text-[10px] text-[var(--text-muted)] mt-1">Protagonistas & figuras</p>
          </div>

          {/* Card: Lugares */}
          <div
            onClick={() => handleNavigateCat('lugar')}
            className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[var(--text-muted)] mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider">Lugares</span>
              <MapPin size={16} className="text-emerald-500 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{places.length}</div>
            <p className="text-[10px] text-[var(--text-muted)] mt-1">Cidades & locais</p>
          </div>

          {/* Card: Países */}
          <div
            onClick={() => handleNavigateCat('pais')}
            className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between text-[var(--text-muted)] mb-2">
              <span className="text-[11px] font-mono uppercase tracking-wider">Países</span>
              <Globe size={16} className="text-cyan-500 group-hover:scale-110 transition-transform" />
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{countries.length}</div>
            <p className="text-[10px] text-[var(--text-muted)] mt-1">Reinos & nações</p>
          </div>

          {/* Other active category cards if any */}
          {otherActiveCategories.slice(0, 2).map((other) => (
            <div
              key={other.id}
              onClick={() => handleNavigateCat(other.id)}
              className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)] mb-2">
                <span className="text-[11px] font-mono uppercase tracking-wider truncate" title={other.label}>
                  {other.label}
                </span>
                <Package size={16} className="text-purple-500 group-hover:scale-110 transition-transform" />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">{other.count}</div>
              <p className="text-[10px] text-[var(--text-muted)] mt-1">Fichas cadastradas</p>
            </div>
          ))}

          {/* If less than 6 cards, fill with favorite or quick link to create */}
          {otherActiveCategories.length === 0 && (
            <div
              onClick={() => handleNavigateCat('todas')}
              className="p-3.5 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-secondary)]/50 hover:border-[var(--text-muted)] transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)]">
                <span className="text-[11px] font-mono uppercase tracking-wider">Favoritos</span>
                <Star size={16} className="text-amber-500" />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">{favorites.length}</div>
              <p className="text-[10px] text-[var(--text-muted)]">Fichas com estrela</p>
            </div>
          )}

          {!readOnly && otherActiveCategories.length <= 1 && (
            <div
              onClick={() => handleCreate('personagem')}
              className="p-3.5 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer flex flex-col justify-center items-center text-center text-[var(--text-muted)]"
            >
              <Plus size={18} className="mb-0.5" />
              <span className="text-xs font-semibold">Nova Ficha</span>
              <span className="text-[10px]">Cadastrar registro</span>
            </div>
          )}
        </div>
      </div>

      <ThemeDivider />

      {/* SECTION: ESTRUTURA & CONEXÕES NARRATIVAS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(!visibleModules || visibleModules.timeline) && (
        <div
          onClick={() => handleNavigateTool('timeline')}
          className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer flex items-center justify-between group"
        >
          <div>
            <div className="flex items-center gap-2 text-[var(--text-muted)] mb-1">
              <Calendar size={16} className="text-blue-500" />
              <span className="text-xs font-mono uppercase tracking-wider font-semibold">Linha do Tempo</span>
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{(timeline || []).length}</div>
            <p className="text-[11px] text-[var(--text-muted)]">Eventos cronológicos da história</p>
          </div>
          <ArrowRight size={16} className="text-[var(--text-muted)] group-hover:translate-x-1 transition-transform" />
        </div>
        )}

        {(!visibleModules || visibleModules.relations) && (
        <div
          onClick={() => handleNavigateTool('relations')}
          className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer flex items-center justify-between group"
        >
          <div>
            <div className="flex items-center gap-2 text-[var(--text-muted)] mb-1">
              <Network size={16} className="text-emerald-500" />
              <span className="text-xs font-mono uppercase tracking-wider font-semibold">Grafo de Relações</span>
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{(relations || []).length}</div>
            <p className="text-[11px] text-[var(--text-muted)]">Conexões narrativas entre fichas</p>
          </div>
          <ArrowRight size={16} className="text-[var(--text-muted)] group-hover:translate-x-1 transition-transform" />
        </div>
        )}

        {!readOnly && (
        <div
          onClick={() => handleNavigateTool('continuity')}
          className="codex-card p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors cursor-pointer flex items-center justify-between group"
        >
          <div>
            <div className="flex items-center gap-2 text-[var(--text-muted)] mb-1">
              <ShieldAlert
                size={16}
                style={issuesList.length > 0 ? { color: 'var(--semantic-warn-fg)' } : undefined}
                className={issuesList.length > 0 ? '' : 'text-[var(--text-muted)]'}
              />
              <span className="text-xs font-mono uppercase tracking-wider font-semibold">Consistência Narrativa</span>
            </div>
            <div className="text-2xl font-bold text-[var(--text-primary)]">{issuesList.length}</div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {issuesList.length === 0 ? 'Sem inconsistências detectadas' : 'Itens narrativos a revisar'}
            </p>
          </div>
          <ArrowRight size={16} className="text-[var(--text-muted)] group-hover:translate-x-1 transition-transform" />
        </div>
        )}
      </div>

      {/* Main Grid: Favorites + Recent + Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Col 1: Favoritos */}
        <div className="codex-panel border border-[var(--border-color)] rounded-lg bg-[var(--bg-surface)] p-4 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)] mb-3">
            <div className="flex items-center gap-2">
              <Star size={16} className="text-amber-500 fill-amber-500" />
              <h3 className="codex-theme-heading text-sm font-semibold text-[var(--text-primary)]">Favoritos & Centrais</h3>
            </div>
            <span className="text-xs font-mono text-[var(--text-muted)]">{favorites.length}</span>
          </div>

          <div className="space-y-2 flex-1">
            {favorites.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                Marque entidades com a estrela para acesso rápido aqui.
              </p>
            ) : (
              favorites.map((entity) => (
                <div
                  key={entity.id}
                  onClick={() => onOpenEntity(entity.id)}
                  className="flex items-center justify-between p-2 rounded border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <div className="w-7 h-7 rounded bg-[var(--border-color)] flex items-center justify-center text-xs font-bold uppercase text-[var(--text-muted)] shrink-0">
                      {entity.name.slice(0, 2)}
                    </div>
                    <div className="truncate">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">{entity.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)] capitalize">{entity.type}</div>
                    </div>
                  </div>
                  <ArrowRight size={13} className="text-[var(--text-muted)] shrink-0" />
                </div>
              ))
            )}
          </div>
        </div>

        {/* Col 2: Recentemente Editadas */}
        <div className="codex-panel border border-[var(--border-color)] rounded-lg bg-[var(--bg-surface)] p-4 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)] mb-3">
            <div className="flex items-center gap-2">
              <Clock size={16} className="text-[var(--text-muted)]" />
              <h3 className="codex-theme-heading text-sm font-semibold text-[var(--text-primary)]">Edições Recentes</h3>
            </div>
            <span className="text-xs font-mono text-[var(--text-muted)]">{recentEntities.length}</span>
          </div>

          <div className="space-y-2 flex-1">
            {recentEntities.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                Nenhuma ficha criada ainda.
              </p>
            ) : (
              recentEntities.map((entity) => (
                <div
                  key={entity.id}
                  onClick={() => onOpenEntity(entity.id)}
                  className="flex items-center justify-between p-2 rounded border border-transparent hover:border-[var(--border-color)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <div className="w-7 h-7 rounded bg-[var(--border-color)] flex items-center justify-center text-xs font-bold uppercase text-[var(--text-muted)] shrink-0">
                      {entity.name.slice(0, 2)}
                    </div>
                    <div className="truncate">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">{entity.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {entity.subtitle || entity.type}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)] font-mono shrink-0">
                    {new Date(entity.updatedAt).toLocaleDateString('pt-BR')}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Col 3: Ideias Rápidas / Atalhos Rápidos */}
        <div className="codex-panel border border-[var(--border-color)] rounded-lg bg-[var(--bg-surface)] p-4 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)] mb-3">
            <div className="flex items-center gap-2">
              <Lightbulb size={16} style={{ color: 'var(--semantic-warn-fg)' }} />
              <h3 className="codex-theme-heading text-sm font-semibold text-[var(--text-primary)]">Ferramentas de Narrativa</h3>
            </div>
          </div>

          <div className="space-y-2 flex-1 text-xs">
            {(!visibleModules || visibleModules.library) && (
            <div
              onClick={() => handleNavigateTool('library')}
              className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
            >
              <div className="font-semibold text-[var(--text-primary)]">Biblioteca Narrativa & Editor</div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                {readOnly ? 'Leia romances, contos e capítulos publicados deste universo.' : 'Escreva romances, contos e capítulos vinculados à enciclopédia com leitura limpa e exportação DOCX/PDF.'}
              </p>
            </div>
            )}

            {(!visibleModules || visibleModules.timeline) && (
            <div
              onClick={() => handleNavigateTool('timeline')}
              className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
            >
              <div className="font-semibold text-[var(--text-primary)]">Linha do Tempo Multicamadas</div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Explore eras históricas, momentos cruciais e trajetórias em ordem cronológica.
              </p>
            </div>
            )}

            {(!visibleModules || visibleModules.relations) && (
            <div
              onClick={() => handleNavigateTool('relations')}
              className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
            >
              <div className="font-semibold text-[var(--text-primary)]">Grafo Interativo de Relações</div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Visualize alianças, rivalidades e influências políticas em um diagrama SVG interativo.
              </p>
            </div>
            )}

            {(!visibleModules || visibleModules.familyTree) && (
            <div
              onClick={() => handleNavigateTool('family-tree')}
              className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
            >
              <div className="font-semibold text-[var(--text-primary)]">Árvores Genealógicas</div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Explore casas nobres, parentesco, casamentos e linhagens ancestrais deste mundo.
              </p>
            </div>
            )}

            {!readOnly && (
            <div
              onClick={() => handleNavigateTool('continuity')}
              className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)] cursor-pointer transition-colors"
            >
              <div className="font-semibold text-[var(--text-primary)]">Auditoria de Continuidade</div>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                Valide a consistência do cânone e detecte referências perdidas ou dados não canonizados.
              </p>
            </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
export default ProjectDashboard;
