import React, { useState } from 'react';
import {
  Ghost,
  Sparkles,
  SlidersHorizontal,
  BookmarkCheck,
  RotateCcw,
  BookOpen,
  EyeOff,
  Flame,
  Volume2,
  ArrowLeft,
} from 'lucide-react';
import { GeneratedName, GenerationFilterState, LinguisticProfile } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { FilterPanel } from '../common/FilterPanel';
import { GeneratedCard } from '../common/GeneratedCard';
import { LinguisticEngine } from '../../engine/linguisticEngine';
import { generateDetailedIPA } from '../../utils/phoneticUtils';
import { ModalPortal } from '../../../components/ModalPortal';

export const CreaturesView: React.FC = () => {
  const { profiles, addToCatalog, showNotification, setActiveSection } = useNomen();

  // Creature types requested in user prompt
  const CREATURE_TYPES = [
    { id: 'sobrenatural', label: 'Seres Sobrenaturais' },
    { id: 'cosmica', label: 'Entidades Cósmicas' },
    { id: 'divindade', label: 'Divindades Arcanas' },
    { id: 'demonio', label: 'Demônios e Horrores' },
    { id: 'espirito', label: 'Espíritos Primordiais' },
    { id: 'lendaria', label: 'Criaturas Lendárias' },
    { id: 'vazio', label: 'Entidades do Vazio / Abissais' },
    { id: 'titulo_apenas', label: 'Seres Apenas por Título' },
    { id: 'sem_classificacao', label: 'Criaturas Sem Classificação' },
  ];

  const [creatureType, setCreatureType] = useState<string>('cosmica');
  const [untranslatable, setUntranslatable] = useState<boolean>(true);

  // Optional manual fields for tailoring generation
  const [optionalFields, setOptionalFields] = useState({
    trueNameSeed: '',
    popularNameSeed: '',
    titleSeed: '',
    epithetSeed: '',
  });

  const [filters, setFilters] = useState<GenerationFilterState>({
    count: 10,
    profileId: profiles[0]?.id || '',
    length: 'medio',
    sonority: 'aspera',
    structure: 'todas',
    requiredLetters: '',
    excludedLetters: '',
    letterPreference: 'balanceada',
    syllableCount: 'qualquer',
    customPrefix: '',
    customSuffix: '',
    subCategory: 'Entidade Cósmica',
  });

  const [generatedItems, setGeneratedItems] = useState<GeneratedName[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editingItem, setEditingItem] = useState<GeneratedName | null>(null);

  const activeProfile: LinguisticProfile | undefined =
    profiles.find((p) => p.id === filters.profileId) || profiles[0];

  React.useEffect(() => {
    if (profiles.length === 0) {
      if (filters.profileId !== '') {
        setFilters((prev) => ({ ...prev, profileId: '' }));
      }
      return;
    }
    if (!profiles.some((p) => p.id === filters.profileId)) {
      setFilters((prev) => ({ ...prev, profileId: profiles[0].id }));
    }
  }, [profiles, filters.profileId]);

  const EPITHET_TEMPLATES = [
    'Aquele Que Observa nas Frestas',
    'A Sombra Sem Rosto',
    'O Tecedor do Vazio Primordial',
    'A Voz Antes das Estrelas',
    'Guardião das Ruínas Submersas',
    'O Devorador de Linhagens',
    'A Presença Primordial',
    'O Sussurro nas Rochas Antigas',
    'Aquele Que Não Possui Despertar',
    'Senhora das Cinzas Estelares',
  ];

  const POPULAR_NAME_TEMPLATES = [
    'O Terror dos Vales',
    'A Dama Noturna',
    'A Coisa nas Brumas',
    'O Devorador Silencioso',
    'Vigia dos Penhascos',
    'O Peregrino da Noite',
  ];

  const handleGenerate = () => {
    if (!activeProfile) {
      showNotification('Crie ao menos um perfil linguístico antes de gerar criaturas.', 'info');
      return;
    }
    setIsGenerating(true);
    try {
      const baseGenerated = LinguisticEngine.generateNames(
        'criaturas',
        activeProfile,
        filters,
        profiles
      );

      // Enhance with the creature-specific fields and untranslatable status
      const enhanced: GeneratedName[] = baseGenerated.map((item, idx) => {
        const trueName = optionalFields.trueNameSeed
          ? `${optionalFields.trueNameSeed}-${item.name}`
          : item.name;

        const popularName = optionalFields.popularNameSeed
          ? optionalFields.popularNameSeed
          : POPULAR_NAME_TEMPLATES[idx % POPULAR_NAME_TEMPLATES.length];

        const epithet = optionalFields.epithetSeed
          ? optionalFields.epithetSeed
          : EPITHET_TEMPLATES[idx % EPITHET_TEMPLATES.length];

        let displayName = item.name;
        if (creatureType === 'titulo_apenas') {
          displayName = epithet;
        } else if (optionalFields.titleSeed) {
          displayName = `${optionalFields.titleSeed} ${item.name}`;
        }

        const ipaInfo = generateDetailedIPA(displayName, activeProfile);

        return {
          ...item,
          name: displayName,
          subCategory: CREATURE_TYPES.find((c) => c.id === creatureType)?.label || 'Criatura',
          pronunciation: ipaInfo.ipa,
          meaning: untranslatable
            ? 'Denominação arcaica considerada intraduzível pelos escribas do universo (Sugestão ficcional).'
            : item.meaning,
          notes: `Tipo: ${CREATURE_TYPES.find((c) => c.id === creatureType)?.label} · Origem: ${activeProfile.name}`,
          metadata: {
            trueName: creatureType === 'titulo_apenas' ? 'Oculto / Proibido' : trueName,
            popularName,
            epithet,
            creatureType,
            isUntranslatable: untranslatable,
          },
        };
      });

      setGeneratedItems(enhanced);
    } catch (e) {
      console.error(e);
      showNotification('Erro ao gerar criaturas. Verifique as configurações.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveAll = () => {
    generatedItems.forEach((item) => addToCatalog(item));
    showNotification(`${generatedItems.length} criaturas salvas no Catálogo!`, 'success');
  };

  const handleSaveEdited = () => {
    if (!editingItem) return;
    setGeneratedItems((prev) =>
      prev.map((item) => (item.id === editingItem.id ? editingItem : item))
    );
    setEditingItem(null);
    showNotification('Criatura atualizada com sucesso!', 'info');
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
          <span>Categorias</span>
          <span>/</span>
          <span className="text-[var(--text-primary)] font-semibold">Criaturas e Entidades</span>
        </div>
      </div>

      {/* Header Banner */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-[var(--accent-light)] border border-[var(--border-color)] rounded-lg text-[var(--accent)] shrink-0 mt-0.5">
            <Ghost className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
              <span className="font-medium" style={{ color: 'var(--accent)' }}>LABORATÓRIO ONTOLÓGICO</span>
              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
              <span>Criaturas e Entidades do Universo</span>
            </div>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              Criaturas, Divindades e Entidades Cósmicas
            </h2>
            <p className="text-sm text-[var(--text-muted)] mt-1 max-w-3xl leading-relaxed">
              Desenvolva denominações para seres primordiais, demônios, divindades veladas e entidades arcanas do seu universo ficcional. Inclui campos opcionais para nome verdadeiro, nome popular, títulos e epítetos, preservando formas que não admitem tradução literal.
            </p>
          </div>
        </div>
      </div>

      {/* Creature Types Selector */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--text-muted)] mb-2">
            Natureza da Entidade ou Criatura
          </label>
          <div className="flex flex-wrap gap-2">
            {CREATURE_TYPES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setCreatureType(t.id);
                  setFilters({ ...filters, subCategory: t.label });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  creatureType === t.id
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xs font-semibold'
                    : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-color)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Context Fields */}
        <div className="pt-3 border-t border-[var(--border-color)]">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[var(--text-primary)]">
              Campos Opcionais de Caracterização da Entidade
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              (Deixe em branco para permitir geração totalmente livre)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[var(--text-muted)] mb-1">Raiz do Nome Verdadeiro</label>
              <input
                type="text"
                placeholder="Ex: Xur, Oth, Cael..."
                value={optionalFields.trueNameSeed}
                onChange={(e) =>
                  setOptionalFields({ ...optionalFields, trueNameSeed: e.target.value })
                }
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] mb-1">Nome Popular / Vulgar</label>
              <input
                type="text"
                placeholder="Ex: O Vigia da Noite..."
                value={optionalFields.popularNameSeed}
                onChange={(e) =>
                  setOptionalFields({ ...optionalFields, popularNameSeed: e.target.value })
                }
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] mb-1">Prefixo ou Título</label>
              <input
                type="text"
                placeholder="Ex: O Primordial, Grande..."
                value={optionalFields.titleSeed}
                onChange={(e) =>
                  setOptionalFields({ ...optionalFields, titleSeed: e.target.value })
                }
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] mb-1">Epíteto Sagrado / Temido</label>
              <input
                type="text"
                placeholder="Ex: Que Dorme no Vazio..."
                value={optionalFields.epithetSeed}
                onChange={(e) =>
                  setOptionalFields({ ...optionalFields, epithetSeed: e.target.value })
                }
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 pt-3 mt-1">
            <input
              type="checkbox"
              id="untranslatableCheck"
              checked={untranslatable}
              onChange={(e) => setUntranslatable(e.target.checked)}
              className="rounded bg-[var(--bg-secondary)] border-[var(--border-color)] accent-[var(--accent)]"
            />
            <label htmlFor="untranslatableCheck" className="text-xs text-[var(--text-primary)] font-medium cursor-pointer">
              Considerar como denominação não-traduzível (evitar atribuir falsos significados literais)
            </label>
          </div>
        </div>
      </div>

      {/* Reusable Filters Panel with Sonority and Origin */}
      <FilterPanel
        category="criaturas"
        filters={filters}
        onChange={setFilters}
        profiles={profiles}
        onReset={() =>
          setFilters({
            count: 10,
            profileId: profiles[0]?.id || '',
            length: 'medio',
            sonority: 'aspera',
            structure: 'todas',
            requiredLetters: '',
            excludedLetters: '',
            letterPreference: 'balanceada',
            syllableCount: 'qualquer',
            customPrefix: '',
            customSuffix: '',
            subCategory: 'Entidade Cósmica',
          })
        }
      />

      {!activeProfile && (
        <div className="codex-panel p-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-semibold text-[var(--text-primary)]">
              Nenhum perfil linguístico cadastrado ainda
            </p>
            <p className="text-[var(--text-muted)]">
              Crie uma identidade linguística para habilitar a geração fonotática de criaturas e entidades.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveSection('perfis')}
            className="codex-btn-primary px-3.5 py-2 rounded-lg font-semibold text-xs shrink-0 cursor-pointer"
          >
            Criar Perfil Linguístico
          </button>
        </div>
      )}

      {/* Action Trigger */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-1">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={isGenerating || !activeProfile}
          className="codex-btn-primary w-full sm:w-auto px-6 py-2.5 font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>Gerar {filters.count} Criaturas e Entidades</span>
        </button>

        {generatedItems.length > 0 && (
          <button
            type="button"
            onClick={handleSaveAll}
            className="w-full sm:w-auto px-4 py-2 text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center justify-center gap-1.5"
          >
            <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
            <span>Salvar Todos no Catálogo</span>
          </button>
        )}
      </div>

      {/* Generated Cards Grid */}
      {generatedItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              Entidades geradas (<strong className="text-[var(--text-primary)]">{generatedItems.length}</strong>)
            </span>
            <span className="font-mono text-[var(--text-primary)]">
              Origem fonética: {activeProfile?.name || 'Personalizada'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {generatedItems.map((item) => (
              <GeneratedCard
                key={item.id}
                item={item}
                onEdit={(cand) => setEditingItem(cand)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {generatedItems.length === 0 && (
        <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-10 text-center space-y-3">
          <div className="inline-flex p-3 rounded-full bg-[var(--accent-light)] text-[var(--accent)] border border-[var(--border-color)]">
            <Ghost className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
            Nenhuma Entidade Convocada Ainda
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
            Configure a natureza do ser e a sonoridade desejada acima. Clique em <strong className="text-[var(--text-primary)]">Gerar Criaturas e Entidades</strong> para produzir nomes e epítetos enigmáticos com transcrição fonética precisa.
          </p>
        </div>
      )}

      {/* Inline Edit Modal */}
      {editingItem && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg max-w-lg w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
              <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                Editar Registro da Entidade
              </h3>
              <button
                onClick={() => setEditingItem(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-sm"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Nome Principal / Título</label>
                <input
                  type="text"
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Nome Verdadeiro (Arcano)</label>
                <input
                  type="text"
                  value={editingItem.metadata?.trueName || ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      metadata: { ...editingItem.metadata, trueName: e.target.value },
                    })
                  }
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Epíteto ou Denominação</label>
                <input
                  type="text"
                  value={editingItem.metadata?.epithet || ''}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      metadata: { ...editingItem.metadata, epithet: e.target.value },
                    })
                  }
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] italic focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Pronúncia IPA</label>
                <input
                  type="text"
                  value={editingItem.pronunciation}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, pronunciation: e.target.value })
                  }
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block text-[var(--text-muted)] font-medium mb-1">Significado / Observação Ficcional</label>
                <textarea
                  rows={2}
                  value={editingItem.meaning}
                  onChange={(e) => setEditingItem({ ...editingItem, meaning: e.target.value })}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdited}
                className="codex-btn-primary px-4 py-1.5 text-xs font-semibold rounded transition-all cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
};
