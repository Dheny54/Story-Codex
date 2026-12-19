import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Copy,
  Edit3,
  Trash2,
  Bookmark,
  BookmarkCheck,
  Download,
  Upload,
  Sparkles,
  Layers,
  ChevronRight,
  ArrowLeft,
  Wand2,
  GitBranch,
} from 'lucide-react';
import { LinguisticProfile } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { ProfileEditorModal } from './ProfileEditorModal';
import { AiProfileMode, AiProfileRulesModal } from './AiProfileRulesModal';

export const ProfilesView: React.FC = () => {
  const {
    profiles,
    addProfile,
    updateProfile,
    deleteProfile,
    duplicateProfile,
    toggleFavoriteProfile,
    showNotification,
    setActiveSection,
  } = useNomen();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'todos' | 'favoritos' | 'personalizados'>('todos');
  const [editingProfile, setEditingProfile] = useState<LinguisticProfile | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [aiModalConfig, setAiModalConfig] = useState<{
    mode: AiProfileMode;
    referenceProfile: LinguisticProfile | null;
  } | null>(null);

  // Filtered list
  const filteredProfiles = profiles.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.associatedCulture.toLowerCase().includes(search.toLowerCase()) ||
      p.realInspirations.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;

    if (filterType === 'favoritos') return p.isFavorite;
    if (filterType === 'personalizados') return !p.isPreset;
    return true;
  });

  const handleExportProfilesJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(profiles, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `nomen_identidades_linguisticas_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    showNotification('Arquivo JSON de identidades linguísticas exportado!', 'success');
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (Array.isArray(parsed)) {
          parsed.forEach((item) => {
            if (item.name && item.rules) {
              const newProf: LinguisticProfile = {
                ...item,
                id: 'prof_' + Math.random().toString(36).substring(2, 9),
                isPreset: false,
              };
              addProfile(newProf);
            }
          });
          showNotification('Identidades importadas com êxito!', 'success');
        } else {
          showNotification('Formato de arquivo JSON inválido.', 'error');
        }
      } catch (err: any) {
        showNotification(`Erro ao ler JSON: ${err.message}`, 'error');
      }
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
          <span className="text-[var(--text-primary)] font-semibold">Perfis Linguísticos</span>
        </div>
      </div>

      {/* Top Banner */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
              <span>SISTEMA ABERTO E MODULAR</span>
              <span aria-hidden="true" className="opacity-50">·</span>
              <span>BIBLIOTECA DE LÍNGUAS</span>
            </div>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              Perfis de Identidade Linguística
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-3xl leading-relaxed">
              O NOMEN é totalmente aberto: nenhuma língua ou regra é engessada no código. Crie novas identidades linguísticas, duplique matrizes existentes, configure fonotática, vogais, consoantes e regras customizadas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAiModalConfig({ mode: 'new', referenceProfile: profiles[0] || null })}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] border border-[var(--border-strong)] shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
              title="Gerar novas regras linguísticas, expandir um perfil ou evoluir uma língua com IA"
            >
              <Wand2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <span>Criar regras com IA</span>
            </button>

            <button
              onClick={() => setIsCreatingNew(true)}
              className="codex-btn-primary px-4 py-2 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Nova Identidade Linguística</span>
            </button>

            <button
              onClick={handleExportProfilesJSON}
              className="px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5"
              title="Exportar todas as identidades em JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>

            <label className="px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Importar</span>
              <input
                type="file"
                accept=".json"
                className="hidden"
                onChange={handleImportJSON}
              />
            </label>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar identidade por nome, cultura ou inspiração..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-9 pr-3 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
          />
        </div>

        {/* Filter Pills / Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md">
          <button
            type="button"
            onClick={() => setFilterType('todos')}
            className={`px-3 py-1 rounded transition-colors ${
              filterType === 'todos'
                ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Todos ({profiles.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterType('favoritos')}
            className={`px-3 py-1 rounded transition-colors ${
              filterType === 'favoritos'
                ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Favoritos
          </button>
          <button
            type="button"
            onClick={() => setFilterType('personalizados')}
            className={`px-3 py-1 rounded transition-colors ${
              filterType === 'personalizados'
                ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            Criados pelo Autor
          </button>
        </div>
      </div>

      {/* Profiles Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {filteredProfiles.map((p) => {
          return (
            <div
              key={p.id}
              className="codex-card bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 flex flex-col justify-between hover:border-[var(--border-strong)] transition-all shadow-xs"
            >
              <div>
                {/* Header line */}
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] mb-1">
                      <span className="font-semibold uppercase tracking-wider text-[11px]" style={{ color: 'var(--accent)' }}>
                        {p.isPreset ? 'Matriz Inicial' : 'Identidade Personalizada'}
                      </span>
                      {p.ancestralProfileId && (
                        <>
                          <span aria-hidden="true" className="opacity-50">·</span>
                          <span className="text-[var(--text-secondary)] font-medium">Derivada</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-xl font-semibold text-[var(--text-primary)] codex-theme-heading">
                      {p.name}
                      {p.alternativeName && (
                        <span className="text-sm font-editorial text-[var(--text-muted)] italic ml-2">
                          ({p.alternativeName})
                        </span>
                      )}
                    </h3>
                  </div>

                  <button
                    onClick={() => toggleFavoriteProfile(p.id)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
                    title={p.isFavorite ? 'Remover dos favoritos' : 'Favoritar perfil'}
                  >
                    {p.isFavorite ? (
                      <BookmarkCheck className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    ) : (
                      <Bookmark className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-3">
                  {p.description}
                </p>

                {/* Cultural & phonetic metadata unboxed */}
                <div className="space-y-1.5 text-xs text-[var(--text-muted)] pb-3 border-b border-[var(--border-color)] mb-3">
                  {p.associatedCulture && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[var(--text-muted)]">Cultura:</span>
                      <span className="text-[var(--text-primary)]">{p.associatedCulture}</span>
                    </div>
                  )}
                  {p.realInspirations && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[var(--text-muted)]">Inspiração de referência:</span>
                      <span className="text-[var(--text-primary)]">{p.realInspirations}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-3 text-[11px] font-mono text-[var(--text-secondary)] pt-1">
                    <span>Vogais: {p.rules.vowels.slice(0, 6).join(' ')}</span>
                    <span>·</span>
                    <span>Sílabas: {p.rules.syllableStructures.slice(0, 4).join('/')}</span>
                    <span>·</span>
                    <span>Tom: {p.rules.soundTone}</span>
                  </div>
                </div>

                {/* Approved examples */}
                {p.rules.approvedExamples.length > 0 && (
                  <div className="mb-4">
                    <span className="text-[11px] text-[var(--text-muted)] block mb-1">
                      Exemplos aprovados pelo autor:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {p.rules.approvedExamples.map((ex, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 text-[11px] bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-primary)] rounded font-editorial"
                        >
                          {ex}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons Row */}
              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-color)] text-xs">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => duplicateProfile(p.id)}
                    className="px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1"
                    title="Criar cópia independente desta identidade"
                  >
                    <Copy className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Duplicar</span>
                  </button>

                  <button
                    onClick={() => setEditingProfile(p)}
                    className="px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1"
                    title="Editar regras fonéticas desta identidade"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Editar Regras</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAiModalConfig({ mode: 'evolve', referenceProfile: p })}
                    className="px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1 cursor-pointer"
                    title="Modificar regras ou evoluir uma língua descendente com IA"
                  >
                    <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>IA / Evoluir</span>
                  </button>
                </div>

                <div>
                  {deleteConfirmId === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-medium" style={{ color: 'var(--semantic-danger-fg)' }}>Confirmar?</span>
                      <button
                        onClick={() => {
                          deleteProfile(p.id);
                          setDeleteConfirmId(null);
                        }}
                        style={{
                          backgroundColor: 'var(--semantic-danger-bg)',
                          color: 'var(--semantic-danger-fg)',
                          borderColor: 'var(--semantic-danger-border)',
                        }}
                        className="px-2 py-0.5 border rounded text-[11px] font-semibold cursor-pointer"
                      >
                        Sim
                      </button>
                      <button
                        onClick={() => setDeleteConfirmId(null)}
                        className="px-2 py-0.5 bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded text-[11px] cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setDeleteConfirmId(p.id)}
                      className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] p-1 cursor-pointer"
                      title="Excluir identidade"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredProfiles.length === 0 && (
        <div className="codex-panel p-12 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg space-y-4">
          <BookOpen className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
          <div className="space-y-1">
            <h4 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
              {profiles.length === 0 ? 'Nenhuma identidade linguística cadastrada' : 'Nenhuma identidade encontrada'}
            </h4>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              {profiles.length === 0
                ? 'Crie uma identidade linguística manualmente ou gere regras personalizadas com IA para começar a gerar nomes consistentes.'
                : 'Tente ajustar o termo de busca ou o filtro selecionado.'}
            </p>
          </div>
          {profiles.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsCreatingNew(true)}
                className="codex-btn-primary px-4 py-2 text-xs font-semibold rounded-lg shadow-sm transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Identidade Linguística</span>
              </button>
              <button
                type="button"
                onClick={() => setAiModalConfig({ mode: 'new', referenceProfile: null })}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] border border-[var(--border-strong)] transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wand2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <span>Criar regras com IA</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Editor Modal for New or Existing Profile */}
      {(editingProfile || isCreatingNew) && (
        <ProfileEditorModal
          initialProfile={editingProfile || undefined}
          allProfiles={profiles}
          onCreateNewFromAi={(created) => {
            addProfile(created);
            showNotification(`Perfil "${created.name}" criado a partir de regras IA!`, 'success');
          }}
          onSave={(saved) => {
            if (editingProfile) {
              updateProfile(saved);
            } else {
              addProfile(saved);
            }
            setEditingProfile(null);
            setIsCreatingNew(false);
          }}
          onClose={() => {
            setEditingProfile(null);
            setIsCreatingNew(false);
          }}
        />
      )}

      {/* AI Linguistic Rule Builder & Profile Evolution Modal */}
      {aiModalConfig && (
        <AiProfileRulesModal
          profiles={profiles}
          initialMode={aiModalConfig.mode}
          initialReferenceProfile={aiModalConfig.referenceProfile}
          onApplyToExisting={(updated) => {
            updateProfile(updated);
            showNotification(`Regras aplicadas ao perfil "${updated.name}".`, 'success');
            setAiModalConfig(null);
          }}
          onCreateNewProfile={(created) => {
            addProfile(created);
            showNotification(`Novo perfil linguístico "${created.name}" criado!`, 'success');
            setAiModalConfig(null);
          }}
          onClose={() => setAiModalConfig(null)}
        />
      )}
    </div>
  );
};
