import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Users,
  Shield,
  MapPin,
  Flag,
  Orbit,
  Dna,
  Ghost,
  Building2,
  Flame,
  BookmarkCheck,
  ArrowLeft,
  AlertTriangle,
  SearchCheck,
  ChevronDown,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  Category,
  GeneratedName,
  GenerationFilterState,
  GenerationReport,
  LinguisticProfile,
  ValidationResult,
} from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { FilterPanel } from '../common/FilterPanel';
import { GeneratedCard } from '../common/GeneratedCard';
import { LinguisticEngine } from '../../engine/linguisticEngine';
import { generateDetailedIPA } from '../../utils/phoneticUtils';
import { AstronomySystemView } from './AstronomySystemView';
import { ModalPortal } from '../../../components/ModalPortal';

interface CategoryGeneratorViewProps {
  category: Category;
}

const CATEGORY_META: Record<
  Category,
  {
    title: string;
    description: string;
    icon: any;
    subCategories: string[];
  }
> = {
  personagens: {
    title: 'Nomes de Personagens',
    description:
      'Geração de nomes próprios, prenomes e identidades individuais para figuras históricas, nobres, cidadãos comuns e andarilhos do seu universo ficcional.',
    icon: Users,
    subCategories: [
      'Nome Individual',
      'Nome Completo',
      'Linhagem Nobre',
      'Nome Popular',
      'Nome Raro / Arcaico',
      'Pseudônimo',
      'Codinome',
      'Título Pessoal',
    ],
  },
  sobrenomes: {
    title: 'Sobrenomes e Nomes de Família',
    description:
      'Geração de patronímicos, toponímicos, casas nobres e linhagens antigas, preservando coerência fonética entre ramos familiares.',
    icon: Shield,
    subCategories: [
      'Sobrenome Isolado',
      'Nome + Sobrenome',
      'Casa Nobre',
      'Origem Geográfica',
      'Derivado de Ofício',
      'Característica Natural',
      'Linhagem Tradicional',
      'Composto / Hifenizado',
    ],
  },
  lugares: {
    title: 'Toponímia e Lugares',
    description:
      'Nomenclatura para assentamentos urbanos, paisagens geográficas, ermos naturais, ruínas esquecidas e sítios sagrados.',
    icon: MapPin,
    subCategories: [
      'Cidades',
      'Capitais',
      'Vilas e Aldeias',
      'Florestas e Bosques',
      'Montanhas e Cordilheiras',
      'Rios e Lagos',
      'Mares e Oceanos',
      'Ilhas e Arquipélagos',
      'Desertos e Vastidões',
      'Cavernas e Abismos',
      'Ruínas Antigas',
      'Locais Sagrados',
      'Lugares Abandonados',
    ],
  },
  nacoes: {
    title: 'Nações, Estados e Regiões',
    description:
      'Denominações oficiais, populares e históricas para corpos soberanos, impérios, repúblicas e províncias, acompanhadas de gentílicos.',
    icon: Flag,
    subCategories: [
      'Reino',
      'Império',
      'República',
      'Confederação',
      'Principado',
      'Estado Soberano',
      'Província / Distrito',
      'Território Livre',
      'Região Histórica',
    ],
  },
  astronomia: {
    title: 'Planetas, Estrelas e Corpos Celestes',
    description:
      'Mapeamento astronômico de estrelas, luas, constelações, nebulosas e o registro do sistema oficial com sete planetas conhecidos.',
    icon: Orbit,
    subCategories: [
      'Planetas',
      'Estrelas',
      'Luas e Satélites',
      'Constelações',
      'Sistemas Planetários',
      'Nebulosas',
      'Asteroides e Cometas',
      'Regiões Astronômicas',
    ],
  },
  especies: {
    title: 'Espécies, Povos e Linhagens Biológicas',
    description:
      'Classificação taxonômica ficcional e termos tradicionais para espécies vivas, subespécies, clãs ancestrais e povos do mundo.',
    icon: Dna,
    subCategories: [
      'Espécie',
      'Subespécie',
      'Linhagem Ancestral',
      'Clã / Povo',
      'Classificação Científica Binominal',
      'Denominação Popular',
      'Forma Alternativa',
    ],
  },
  criaturas: {
    title: 'Criaturas, Entidades e Seres Lendários',
    description:
      'Nomeação de bestas lendárias, espíritos primordiais, entidades astrais, demônios e seres de fronteiras míticas.',
    icon: Ghost,
    subCategories: [
      'Criatura Lendária',
      'Entidade Cósmica',
      'Espírito Primordial',
      'Ser Divino',
      'Entidade do Vazio',
      'Besta Rara',
      'Ser Conhecido Apenas por Título',
    ],
  },
  organizacoes: {
    title: 'Organizações, Conclaves e Ordens',
    description:
      'Criação de academias científicas, ordens marciais, consórcios mercantis, guildas secretas e ministérios, com siglas geradas a partir das iniciais reais.',
    icon: Building2,
    subCategories: [
      'Academia Científica',
      'Conselho Governamental',
      'Ordem Militar',
      'Consórcio Mercantil',
      'Sociedade Secreta',
      'Facção Política',
      'Guilda de Ofício',
    ],
  },
  religioes: {
    title: 'Divindades, Ritos e Teologia',
    description:
      'Nomenclatura para deuses, panteões, rituais litúrgicos, tratados sagrados e correntes teológicas, sem impor doutrinas arbitrárias ao autor.',
    icon: Flame,
    subCategories: [
      'Divindade',
      'Panteão',
      'Ordem Monástica',
      'Rito / Festividade',
      'Texto Sagrado',
      'Conceito Teológico',
      'Epíteto Divino',
    ],
  },
  livre: {
    title: 'Criação Livre',
    description: 'Espaço aberto para interpretar pedidos livres com motor local ou inteligência artificial.',
    icon: Sparkles,
    subCategories: ['Geral'],
  },
};

const SURNAME_SUBCAT_TO_TYPE: Record<string, NonNullable<GenerationFilterState['surnameType']>> = {
  'Sobrenome Isolado': 'isolado',
  'Nome + Sobrenome': 'completo',
  'Casa Nobre': 'nobre',
  'Origem Geográfica': 'geografico',
  'Derivado de Ofício': 'oficio',
  'Característica Natural': 'natural',
  'Linhagem Tradicional': 'linhagem',
  'Composto / Hifenizado': 'hifenizado',
};

const CHAR_SUBCAT_TO_TYPE: Record<string, NonNullable<GenerationFilterState['characterType']>> = {
  'Nome Individual': 'individual',
  'Nome Completo': 'completo',
  'Linhagem Nobre': 'nobre',
  'Nome Popular': 'popular',
  'Nome Raro / Arcaico': 'raro',
  'Pseudônimo': 'pseudonimo',
  'Codinome': 'codinome',
  'Título Pessoal': 'titulo',
};

export const CategoryGeneratorView: React.FC<CategoryGeneratorViewProps> = ({ category }) => {
  const { profiles, addToCatalog, families, showNotification, setActiveSection } = useNomen();
  const meta = CATEGORY_META[category] || CATEGORY_META.personagens;
  const CategoryIcon = meta.icon;

  // View Mode for Astronomy (Switch between 7 Planets System and General Celestial Generator)
  const [astronomyTab, setAstronomyTab] = useState<'gerador' | 'sistema_7_planetas'>('gerador');

  // Filter State
  const [filters, setFilters] = useState<GenerationFilterState>({
    count: 10,
    profileId: profiles[0]?.id || '',
    length: 'todos',
    sonority: 'todas',
    structure: 'todas',
    requiredLetters: '',
    excludedLetters: '',
    letterPreference: 'balanceada',
    syllableCount: 'qualquer',
    customPrefix: '',
    customSuffix: '',
    subCategory: meta.subCategories[0] || 'Geral',
    characterGender: 'qualquer',
    characterType: 'individual',
    surnameType: 'isolado',
    placeLandscape: 'qualquer',
    placeStyle: 'qualquer',
    astronomyOrigin: 'qualquer',
    orgStyle: 'cientifico',
    includeAcronym: true,
  });

  // Reset subcategory cleanly when category switches
  useEffect(() => {
    setFilters((prev) => ({
      ...prev,
      subCategory: (CATEGORY_META[category] || CATEGORY_META.personagens).subCategories[0] || 'Geral',
      characterType: 'individual',
      surnameType: 'isolado',
    }));
    setGeneratedNames([]);
    setGenerationReport(null);
  }, [category]);

  const [generatedNames, setGeneratedNames] = useState<GeneratedName[]>([]);
  const [generationReport, setGenerationReport] = useState<GenerationReport | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Rule Diagnostic & Inspection Drawer State
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [inspectorInput, setInspectorInput] = useState('');
  const [inspectorResult, setInspectorResult] = useState<{
    testedName: string;
    validation: ValidationResult;
    ipa: string;
  } | null>(null);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState<GeneratedName | null>(null);

  const activeProfile: LinguisticProfile | undefined =
    profiles.find((p) => p.id === filters.profileId) || profiles[0];

  useEffect(() => {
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

  const handleSelectSubCategory = (sub: string) => {
    const updates: Partial<GenerationFilterState> = { subCategory: sub };
    if (category === 'sobrenomes' && SURNAME_SUBCAT_TO_TYPE[sub]) {
      updates.surnameType = SURNAME_SUBCAT_TO_TYPE[sub];
    } else if (category === 'personagens' && CHAR_SUBCAT_TO_TYPE[sub]) {
      updates.characterType = CHAR_SUBCAT_TO_TYPE[sub];
    }
    setFilters({ ...filters, ...updates });
  };

  const handleGenerate = () => {
    if (!activeProfile) {
      showNotification('Crie ao menos um perfil linguístico antes de gerar nomes.', 'info');
      return;
    }
    setIsGenerating(true);
    try {
      const report = LinguisticEngine.generateNamesWithDiagnostics(
        category,
        activeProfile,
        filters,
        profiles
      );
      setGeneratedNames(report.results);
      setGenerationReport(report);
      if (report.warning && report.results.length === 0) {
        showNotification(report.warning, 'error');
      }
    } catch (e) {
      console.error(e);
      showNotification('Erro ao gerar nomes. Revise os filtros configurados.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleInspectCandidate = (targetText?: string) => {
    if (!activeProfile) {
      showNotification('Crie ao menos um perfil linguístico para inspecionar regras.', 'info');
      return;
    }
    const raw = (targetText !== undefined ? targetText : inspectorInput).trim();
    if (!raw) return;
    if (targetText !== undefined) setInspectorInput(raw);
    const validation = LinguisticEngine.validateName(raw, activeProfile, filters, category, {
      mode: 'strict',
    });
    const ipa = generateDetailedIPA(raw, activeProfile).ipa;
    setInspectorResult({ testedName: raw, validation, ipa });
  };

  const handleSaveAll = () => {
    let savedCount = 0;
    generatedNames.forEach((item) => {
      addToCatalog(item);
      savedCount++;
    });
    showNotification(`${savedCount} nomes salvos no Catálogo com sucesso!`, 'success');
  };

  const handleSaveEdited = () => {
    if (!editingItem) return;
    setGeneratedNames((prev) =>
      prev.map((item) => (item.id === editingItem.id ? editingItem : item))
    );
    setEditingItem(null);
    showNotification(`Nome editado salvo com sucesso.`, 'info');
  };

  const editValidation =
    editingItem && activeProfile
      ? LinguisticEngine.validateName(editingItem.name, activeProfile, {}, category, { mode: 'ai' })
      : null;

  return (
    <div className="space-y-6">
      {/* Botão de Retorno e Breadcrumbs da Categoria */}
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
          <span className="text-[var(--text-primary)] font-semibold">{meta.title}</span>
        </div>
      </div>

      {/* Category Header Banner */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-[var(--accent-light)] border border-[var(--border-color)] rounded-lg text-[var(--accent)] shrink-0 mt-0.5">
              <CategoryIcon className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
                <span className="font-medium" style={{ color: 'var(--accent)' }}>CATEGORIA</span>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span>{meta.title}</span>
              </div>
              <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
                {meta.title}
              </h2>
              <p className="text-sm text-[var(--text-muted)] mt-1 max-w-3xl leading-relaxed">
                {meta.description}
              </p>
            </div>
          </div>

          {/* If Astronomy, show tabs toggle */}
          {category === 'astronomia' && (
            <div className="flex items-center gap-1 p-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md shrink-0">
              <button
                type="button"
                onClick={() => setAstronomyTab('gerador')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  astronomyTab === 'gerador'
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Gerador Celeste
              </button>
              <button
                type="button"
                onClick={() => setAstronomyTab('sistema_7_planetas')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  astronomyTab === 'sistema_7_planetas'
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sistema dos 7 Planetas
              </button>
            </div>
          )}
        </div>
      </div>

      {/* When astronomy 7 planets tab is active, render the orbital system board! */}
      {category === 'astronomia' && astronomyTab === 'sistema_7_planetas' ? (
        <AstronomySystemView />
      ) : (
        <>
          {/* Subcategory & Specific Category Options */}
          <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-muted)] mb-2">
                Subcategoria de {meta.title}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {meta.subCategories.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => handleSelectSubCategory(sub)}
                    className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                      filters.subCategory === sub
                        ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)] shadow-xs font-semibold'
                        : 'bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-color)]'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            </div>

            {/* Specific extra options tailored to category */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[var(--border-color)] text-xs">
              {category === 'personagens' && (
                <>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Gênero / Convenção</label>
                    <select
                      value={filters.characterGender}
                      onChange={(e) => setFilters({ ...filters, characterGender: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="qualquer" className="bg-[var(--bg-surface)]">Qualquer convenção</option>
                      <option value="masculino" className="bg-[var(--bg-surface)]">Convenção Masculina</option>
                      <option value="feminino" className="bg-[var(--bg-surface)]">Convenção Feminina</option>
                      <option value="neutro" className="bg-[var(--bg-surface)]">Neutro / Invariante</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Caráter Social / Formato</label>
                    <select
                      value={filters.characterType}
                      onChange={(e) => setFilters({ ...filters, characterType: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="individual" className="bg-[var(--bg-surface)]">Nome Individual (Prenome)</option>
                      <option value="completo" className="bg-[var(--bg-surface)]">Nome Completo</option>
                      <option value="nobre" className="bg-[var(--bg-surface)]">Nome com Título Nobre</option>
                      <option value="popular" className="bg-[var(--bg-surface)]">Nome Popular</option>
                      <option value="raro" className="bg-[var(--bg-surface)]">Nome Raro / Arcaico</option>
                      <option value="pseudonimo" className="bg-[var(--bg-surface)]">Pseudônimo entre aspas</option>
                      <option value="codinome" className="bg-[var(--bg-surface)]">Codinome de Operação</option>
                      <option value="titulo" className="bg-[var(--bg-surface)]">Nome com Epíteto Pessoal</option>
                    </select>
                  </div>
                </>
              )}

              {category === 'sobrenomes' && (
                <>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Formato do Sobrenome</label>
                    <select
                      value={filters.surnameType}
                      onChange={(e) => setFilters({ ...filters, surnameType: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="isolado" className="bg-[var(--bg-surface)]">Sobrenome Isolado</option>
                      <option value="completo" className="bg-[var(--bg-surface)]">Nome + Sobrenome</option>
                      <option value="nobre" className="bg-[var(--bg-surface)]">Linhagem Nobre (de/von/d')</option>
                      <option value="geografico" className="bg-[var(--bg-surface)]">Toponímico (Origem Geográfica)</option>
                      <option value="oficio" className="bg-[var(--bg-surface)]">Derivado de Ofício</option>
                      <option value="natural" className="bg-[var(--bg-surface)]">Característica Natural</option>
                      <option value="linhagem" className="bg-[var(--bg-surface)]">Linhagem Tradicional</option>
                      <option value="hifenizado" className="bg-[var(--bg-surface)]">Sobrenome Composto Hifenizado</option>
                    </select>
                  </div>
                  {families.length > 0 && (
                    <div>
                      <label className="block text-[var(--text-muted)] mb-1 font-medium">Vincular a Família Existente</label>
                      <select
                        onChange={(e) => {
                          const fam = families.find((f) => f.id === e.target.value);
                          if (fam) {
                            setFilters({
                              ...filters,
                              profileId: fam.originProfileId,
                              customPrefix: fam.familyName,
                            });
                          }
                        }}
                        className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      >
                        <option value="" className="bg-[var(--bg-surface)]">Nenhuma (gerar nova família)</option>
                        {families.map((f) => (
                          <option key={f.id} value={f.id} className="bg-[var(--bg-surface)]">
                            {f.familyName} ({f.originProfileId})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </>
              )}

              {category === 'lugares' && (
                <>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Bioma / Paisagem</label>
                    <select
                      value={filters.placeLandscape}
                      onChange={(e) => setFilters({ ...filters, placeLandscape: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="qualquer" className="bg-[var(--bg-surface)]">Qualquer bioma</option>
                      <option value="litoraneo" className="bg-[var(--bg-surface)]">Litorâneo / Costeiro</option>
                      <option value="montanhoso" className="bg-[var(--bg-surface)]">Montanhoso / Cordilheiras</option>
                      <option value="florestal" className="bg-[var(--bg-surface)]">Florestal / Bosques</option>
                      <option value="desertico" className="bg-[var(--bg-surface)]">Desértico / Ermos</option>
                      <option value="fluvial" className="bg-[var(--bg-surface)]">Fluvial / Vales</option>
                      <option value="subterraneo" className="bg-[var(--bg-surface)]">Subterrâneo / Cavernas</option>
                      <option value="místico" className="bg-[var(--bg-surface)]">Astral / Místico</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Caráter do Nome</label>
                    <select
                      value={filters.placeStyle}
                      onChange={(e) => setFilters({ ...filters, placeStyle: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="qualquer" className="bg-[var(--bg-surface)]">Qualquer estilo</option>
                      <option value="antigo" className="bg-[var(--bg-surface)]">Arcaico / Ancestral</option>
                      <option value="geografico" className="bg-[var(--bg-surface)]">Descritivo Geográfico</option>
                      <option value="religioso" className="bg-[var(--bg-surface)]">Sagrado / Religioso</option>
                      <option value="popular" className="bg-[var(--bg-surface)]">Popular / Habitual</option>
                    </select>
                  </div>
                </>
              )}

              {category === 'organizacoes' && (
                <>
                  <div>
                    <label className="block text-[var(--text-muted)] mb-1 font-medium">Estilo Organizacional</label>
                    <select
                      value={filters.orgStyle}
                      onChange={(e) => setFilters({ ...filters, orgStyle: e.target.value as any })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="cientifico" className="bg-[var(--bg-surface)]">Científico / Acadêmico</option>
                      <option value="governamental" className="bg-[var(--bg-surface)]">Governamental / Burocrático</option>
                      <option value="militar" className="bg-[var(--bg-surface)]">Militar / Marcial</option>
                      <option value="empresarial" className="bg-[var(--bg-surface)]">Mercantil / Guilda</option>
                      <option value="religioso" className="bg-[var(--bg-surface)]">Religioso / Conclave</option>
                      <option value="clandestino" className="bg-[var(--bg-surface)]">Clandestino / Secreto</option>
                      <option value="tradicional" className="bg-[var(--bg-surface)]">Tradicional</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-5">
                    <input
                      type="checkbox"
                      id="acronymCheck"
                      checked={filters.includeAcronym}
                      onChange={(e) => setFilters({ ...filters, includeAcronym: e.target.checked })}
                      className="rounded border-[var(--border-color)] bg-[var(--bg-secondary)] accent-[var(--accent)]"
                    />
                    <label htmlFor="acronymCheck" className="text-[var(--text-primary)] font-medium">
                      Gerar sigla autêntica correspondente
                    </label>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Configurable Filters Panel */}
          <FilterPanel
            category={category}
            filters={filters}
            onChange={setFilters}
            profiles={profiles}
            onReset={() =>
              setFilters({
                count: 10,
                profileId: profiles[0]?.id || '',
                length: 'todos',
                sonority: 'todas',
                structure: 'todas',
                requiredLetters: '',
                excludedLetters: '',
                letterPreference: 'balanceada',
                syllableCount: 'qualquer',
                customPrefix: '',
                customSuffix: '',
                subCategory: meta.subCategories[0] || 'Geral',
                characterGender: 'qualquer',
                characterType: 'individual',
                surnameType: 'isolado',
                placeLandscape: 'qualquer',
                placeStyle: 'qualquer',
                astronomyOrigin: 'qualquer',
                orgStyle: 'cientifico',
                includeAcronym: true,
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
                  Crie uma identidade linguística (manualmente ou com IA) para habilitar o gerador fonotático desta categoria.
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
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 py-2">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGenerating || !activeProfile}
              className="codex-btn-primary w-full sm:w-auto px-6 py-2.5 font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>Gerar {filters.count} Nomes para {meta.title}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={() => setShowDiagnostics(!showDiagnostics)}
                disabled={!activeProfile}
                className="px-3.5 py-2 text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
                title="Inspecionar candidatos rejeitados e testar nomes contra as regras do perfil"
              >
                <SearchCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>Diagnóstico Fonotático</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showDiagnostics ? 'rotate-180' : ''}`}
                />
              </button>

              {generatedNames.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveAll}
                  className="px-4 py-2 text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Salvar Todos os {generatedNames.length} no Catálogo</span>
                </button>
              )}
            </div>
          </div>

          {/* Warning Banner when restrictive/conflicting rules reduce output */}
          {generationReport?.warning && (
            <div
              className="p-4 rounded-lg border text-xs text-[var(--text-primary)] flex items-start gap-3"
              style={{
                backgroundColor: 'var(--semantic-warn-bg)',
                borderColor: 'var(--semantic-warn-border)',
              }}
            >
              <AlertTriangle
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'var(--semantic-warn-fg)' }}
              />
              <div className="space-y-1">
                <p className="font-semibold">Atenção na validação fonotática</p>
                <p className="text-[var(--text-secondary)] leading-relaxed">{generationReport.warning}</p>
              </div>
            </div>
          )}

          {/* Collapsible Phonotactic Diagnostics & Rule Inspector */}
          {showDiagnostics && activeProfile && (
            <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 space-y-4 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-color)]">
                <div>
                  <h4 className="text-sm font-semibold text-[var(--text-primary)] codex-theme-heading">
                    Diagnóstico Fonotático &amp; Inspeção de Regras — {activeProfile.name}
                  </h4>
                  <p className="text-[var(--text-muted)] mt-0.5">
                    Verifique motivos de rejeição de candidatos e valide qualquer nome diante do inventário, fronteiras silábicas e regras personalizadas.
                  </p>
                </div>
                {generationReport && (
                  <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)] shrink-0">
                    <span>
                      Aceitos: <strong style={{ color: 'var(--semantic-success-fg)' }}>{generationReport.acceptedCount}</strong>
                    </span>
                    <span>·</span>
                    <span>
                      Rejeitados: <strong style={{ color: 'var(--semantic-warn-fg)' }}>{generationReport.rejectedCount}</strong>
                    </span>
                    <span>·</span>
                    <span>Tentativas: {generationReport.totalAttempts}</span>
                  </div>
                )}
              </div>

              {/* Interactive Rule Validator */}
              <div className="space-y-2.5">
                <label className="block font-medium text-[var(--text-secondary)]">
                  Inspecionar um nome específico contra as regras de {activeProfile.name}:
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    placeholder="Digite um nome para verificar conformidade ou motivo de rejeição..."
                    value={inspectorInput}
                    onChange={(e) => setInspectorInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleInspectCandidate();
                      }
                    }}
                    className="flex-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                  <button
                    type="button"
                    onClick={() => handleInspectCandidate()}
                    disabled={!inspectorInput.trim()}
                    className="px-4 py-2 font-semibold rounded border border-[var(--border-strong)] bg-[var(--accent-light)] text-[var(--text-primary)] disabled:opacity-50 transition-colors shrink-0"
                  >
                    Validar Nome
                  </button>
                </div>

                {/* Quick test examples */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                  <span>Exemplos de teste:</span>
                  {['Avekrobzir', 'Pzôrvaetgead', 'Vekbíkdpóstein', 'Elgvakzâ', ...(activeProfile.rules.approvedExamples.slice(0, 2))].map(
                    (sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => handleInspectCandidate(sample)}
                        className="px-2 py-0.5 rounded bg-[var(--bg-secondary)] hover:bg-[var(--bg-primary)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-mono transition-colors"
                      >
                        {sample}
                      </button>
                    )
                  )}
                </div>

                {inspectorResult && (
                  <div
                    className="p-3.5 rounded-lg border space-y-2"
                    style={
                      inspectorResult.validation.valid
                        ? {
                            backgroundColor: 'var(--semantic-success-bg)',
                            borderColor: 'var(--semantic-success-border)',
                          }
                        : {
                            backgroundColor: 'var(--semantic-danger-bg)',
                            borderColor: 'var(--semantic-danger-border)',
                          }
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {inspectorResult.validation.valid ? (
                          <CheckCircle2
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--semantic-success-fg)' }}
                          />
                        ) : (
                          <XCircle
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--semantic-danger-fg)' }}
                          />
                        )}
                        <span className="font-semibold text-[var(--text-primary)]">
                          "{inspectorResult.testedName}" —{' '}
                          {inspectorResult.validation.valid
                            ? 'Aprovado em todas as regras do perfil'
                            : `Rejeitado (${inspectorResult.validation.violations.length} violação/ões)`}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        Sílabas: {(inspectorResult.validation.syllables || []).join('·') || '—'} ({inspectorResult.validation.syllableCount || 0}) · IPA: {inspectorResult.ipa}
                      </span>
                    </div>

                    {!inspectorResult.validation.valid && (
                      <ul className="space-y-1 pl-6 list-disc text-[var(--text-secondary)]">
                        {inspectorResult.validation.violations.map((v, i) => (
                          <li key={i}>
                            <strong className="text-[var(--text-primary)]">{v.ruleName}:</strong> {v.reason}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Recent Rejected Candidates from Last Generation */}
              {generationReport && generationReport.rejections.length > 0 && (
                <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
                  <span className="font-semibold text-[var(--text-secondary)] block">
                    Candidatos descartados automaticamente na última geração ({generationReport.rejections.length}):
                  </span>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {generationReport.rejections.slice(0, 15).map((rej, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5"
                      >
                        <span className="font-mono font-semibold shrink-0" style={{ color: 'var(--semantic-danger-fg)' }}>
                          {rej.candidate}
                        </span>
                        <span className="text-[11px] text-[var(--text-secondary)]">
                          <strong className="text-[var(--text-primary)]">
                            {rej.violations[0]?.ruleName}:
                          </strong>{' '}
                          {rej.violations[0]?.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Results Grid */}
          {generatedNames.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>
                  Resultados gerados (<strong className="text-[var(--text-primary)]">{generatedNames.length}</strong>)
                </span>
                <span className="font-mono text-[var(--text-primary)]">
                  Base fonética: {activeProfile?.name || 'Personalizada'} ({activeProfile?.influenceDegree ?? 0}% influência)
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {generatedNames.map((item) => (
                  <GeneratedCard
                    key={item.id}
                    item={item}
                    onEdit={(cand) => setEditingItem(cand)}
                    onAddVariation={(varName) => {
                      const newCand: GeneratedName = {
                        ...item,
                        id: 'var_' + Math.random().toString(36).substring(2, 9),
                        name: varName,
                        notes: `Variação fonética de ${item.name}`,
                      };
                      setGeneratedNames((prev) => [newCand, ...prev]);
                    }}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Empty State before first generation */}
          {generatedNames.length === 0 && (
            <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-10 text-center space-y-3">
              <div className="inline-flex p-3 rounded-full bg-[var(--accent-light)] text-[var(--accent)] border border-[var(--border-color)]">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                Pronto para Catalogar e Gerar
              </h3>
              <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto leading-relaxed">
                {activeProfile ? (
                  <>
                    Selecione as preferências desejadas acima e clique em <strong className="text-[var(--text-primary)]">Gerar Nomes</strong> para obter resultados baseados nas regras fonotáticas e morfológicas de <span className="font-medium text-[var(--text-primary)]">{activeProfile.name}</span>.
                  </>
                ) : (
                  <>
                    Cadastre ao menos uma identidade em <strong className="text-[var(--text-primary)]">Perfis Linguísticos</strong> para gerar nomes nesta categoria.
                  </>
                )}
              </p>
            </div>
          )}

          {/* Edit Modal */}
          {editingItem && (
            <ModalPortal>
              <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
              <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg max-w-lg w-full p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-color)]">
                  <h3 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                    Editar Nome antes de Salvar
                  </h3>
                  <button
                    onClick={() => setEditingItem(null)}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] text-sm cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">Nome</label>
                    <input
                      type="text"
                      value={editingItem.name}
                      onChange={(e) => {
                        const updatedName = e.target.value;
                        setEditingItem({
                          ...editingItem,
                          name: updatedName,
                          pronunciation: activeProfile
                            ? generateDetailedIPA(updatedName, activeProfile).ipa
                            : editingItem.pronunciation,
                        });
                      }}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] text-sm font-medium focus:outline-none focus:border-[var(--accent)]"
                    />
                    {editValidation && !editValidation.valid && (
                      <p className="mt-1 text-[11px]" style={{ color: 'var(--semantic-warn-fg)' }}>
                        Aviso fonológico ({activeProfile?.name || 'Perfil'}): {editValidation.violations[0]?.reason}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">Pronúncia Aproximada</label>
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
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Significado / Sugestão Ficcional
                    </label>
                    <textarea
                      rows={2}
                      value={editingItem.meaning}
                      onChange={(e) => setEditingItem({ ...editingItem, meaning: e.target.value })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>

                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">Notas e Contexto</label>
                    <input
                      type="text"
                      value={editingItem.notes || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, notes: e.target.value })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-1.5 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="px-3 py-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveEdited}
                    className="codex-btn-primary px-4 py-1.5 text-xs font-semibold rounded transition-all cursor-pointer"
                  >
                    Confirmar Alterações
                  </button>
                </div>
              </div>
              </div>
            </ModalPortal>
          )}
        </>
      )}
    </div>
  );
};
