import React, { useState, useRef, useEffect, useMemo } from 'react';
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
  ArrowRight,
  Loader2,
  BookmarkCheck,
  Zap,
  Clock,
  Languages,
  BookOpen,
  Settings,
  Search,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import {
  Category,
  GeneratedName,
  GenerationFilterState,
  LinguisticProfile,
  NameGenerationSource,
  RejectedCandidateLog,
} from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { GeneratedCard } from '../common/GeneratedCard';
import { FilterPanel } from '../common/FilterPanel';
import { LinguisticEngine } from '../../engine/linguisticEngine';
import { generateDetailedIPA } from '../../utils/phoneticUtils';
import { parseApiJsonResponse } from '../../utils/apiResponse';

type FreeformStatusPhase =
  | 'idle'
  | 'preparing'
  | 'consulting'
  | 'completed_ai'
  | 'completed_procedural'
  | 'ai_unavailable'
  | 'config_error'
  | 'validation_failed'
  | 'cancelled';

interface FreeformDiagnosticState {
  phase: FreeformStatusPhase;
  title: string;
  detail: string;
  code?: string;
  model?: string;
  profileName?: string;
  rejectedCount?: number;
  rejections?: RejectedCandidateLog[];
}

export const DEFAULT_SERVER_GEMINI_TIMEOUT_MS = 90000;
export const CLIENT_TIMEOUT_BUFFER_MS = 10000;
export const DEFAULT_CLIENT_AI_TIMEOUT_MS =
  DEFAULT_SERVER_GEMINI_TIMEOUT_MS + CLIENT_TIMEOUT_BUFFER_MS; // 100000 ms (100s)

export const HubGenerator: React.FC = () => {
  const { profiles, setActiveSection, addToCatalog, showNotification, catalog, families } = useNomen();

  // Mode: Hub of 14 Categories or Freeform AI Creation
  const [activeTab, setActiveTab] = useState<'categorias' | 'livre'>('categorias');
  const [categoryFilterGroup, setCategoryFilterGroup] = useState<'todas' | 'geracao' | 'ferramentas'>('todas');
  const [searchTerm, setSearchTerm] = useState('');

  // Fast inline generation option state (if author wants quick generation directly on hub)
  const [showFastGenerator, setShowFastGenerator] = useState(false);
  const [selectedFastCategory, setSelectedFastCategory] = useState<Category>('personagens');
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
    subCategory: 'Geral',
  });

  // Freeform prompt & contextual controls
  const [freeformPrompt, setFreeformPrompt] = useState('');
  const [freeformProfileSelection, setFreeformProfileSelection] = useState<string>('auto');
  const [freeformCategorySelection, setFreeformCategorySelection] = useState<'auto' | Category>('auto');
  const [isFreeformLoading, setIsFreeformLoading] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [freeformStatus, setFreeformStatus] = useState<FreeformDiagnosticState>({
    phase: 'idle',
    title: '',
    detail: '',
  });
  const [serverAvailability, setServerAvailability] = useState<{
    checked: boolean;
    fileProtocol: boolean;
    serverOnline: boolean;
    aiAvailable: boolean;
    htmlFallbackDetected?: boolean;
    model?: string;
    serverTimeoutMs: number;
    clientTimeoutMs: number;
  }>({
    checked: false,
    fileProtocol: typeof window !== 'undefined' && window.location.protocol === 'file:',
    serverOnline: false,
    aiAvailable: false,
    htmlFallbackDetected: false,
    serverTimeoutMs: DEFAULT_SERVER_GEMINI_TIMEOUT_MS,
    clientTimeoutMs: DEFAULT_CLIENT_AI_TIMEOUT_MS,
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const clientTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightLockRef = useRef<boolean>(false);
  const cancelledByUserRef = useRef<boolean>(false);
  const didClientTimeoutRef = useRef<boolean>(false);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Results & provenance tracking
  const [generatedResults, setGeneratedResults] = useState<GeneratedName[]>([]);
  const [resultsSource, setResultsSource] = useState<NameGenerationSource | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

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

  // Ensure timers and in-flight requests are cleaned up if component unmounts
  useEffect(() => {
    return () => {
      if (clientTimeoutRef.current) {
        clearTimeout(clientTimeoutRef.current);
        clientTimeoutRef.current = null;
      }
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (abortControllerRef.current) {
        cancelledByUserRef.current = true;
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      inFlightLockRef.current = false;
    };
  }, []);

  // Check server & Gemini availability (and synchronize configured server timeout) when entering Freeform tab
  useEffect(() => {
    if (activeTab !== 'livre') return;
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      setServerAvailability({
        checked: true,
        fileProtocol: true,
        serverOnline: false,
        aiAvailable: false,
        serverTimeoutMs: DEFAULT_SERVER_GEMINI_TIMEOUT_MS,
        clientTimeoutMs: DEFAULT_CLIENT_AI_TIMEOUT_MS,
      });
      return;
    }

    let cancelled = false;
    fetch('/api/status', { method: 'GET', headers: { Accept: 'application/json' } })
      .then(async (res) => {
        const data = await parseApiJsonResponse<any>(res, '/api/status');
        if (!res.ok || data?.ok === false) throw new Error('status not ok');
        if (!cancelled) {
          const reportedServerTimeout =
            Number.isFinite(Number(data.serverTimeoutMs)) && Number(data.serverTimeoutMs) >= 1000
              ? Number(data.serverTimeoutMs)
              : DEFAULT_SERVER_GEMINI_TIMEOUT_MS;
          const synchronizedClientTimeout = Math.max(
            reportedServerTimeout + CLIENT_TIMEOUT_BUFFER_MS,
            Number(data.recommendedClientTimeoutMs) || 0
          );

          setServerAvailability({
            checked: true,
            fileProtocol: false,
            serverOnline: true,
            aiAvailable: Boolean(data.aiAvailable),
            htmlFallbackDetected: false,
            model: data.model,
            serverTimeoutMs: reportedServerTimeout,
            clientTimeoutMs: synchronizedClientTimeout,
          });
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setServerAvailability((prev) => ({
            ...prev,
            checked: true,
            fileProtocol: false,
            serverOnline: false,
            aiAvailable: false,
            htmlFallbackDetected: Boolean(err?.isHtmlFallback),
          }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  // Live timer effect during freeform AI loading (500ms cadence keeps UI smooth and responsive)
  useEffect(() => {
    if (isFreeformLoading) {
      setElapsedSeconds(0);
      const start = Date.now();
      timerIntervalRef.current = setInterval(() => {
        const secs = (Date.now() - start) / 1000;
        setElapsedSeconds(secs);
        if (secs >= 0.5) {
          setFreeformStatus((prev) =>
            prev.phase === 'preparing'
              ? {
                  phase: 'consulting',
                  title: 'O Gemini está elaborando os nomes. Isso pode levar alguns segundos.',
                  detail: `Aplicando o perfil fonológico ${prev.profileName || activeProfile?.name || 'livre'} e validando sílabas, acentuação e restrições fonotáticas no servidor.`,
                  profileName: prev.profileName,
                }
              : prev
          );
        }
      }, 500);
    } else if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    };
  }, [isFreeformLoading, activeProfile?.name]);

  // Helper to detect category & profile from prompt + explicit selectors
  const resolveFreeformContext = (
    promptText: string
  ): { category: Category; subCategory: string; profile: LinguisticProfile | null } => {
    const lowerPrompt = promptText.toLowerCase();
    let detectedCategory: Category = 'personagens';
    let subCategory = 'Criação Livre';

    if (
      lowerPrompt.includes('sobrenome') ||
      lowerPrompt.includes('família') ||
      lowerPrompt.includes('familia') ||
      lowerPrompt.includes('nobre') ||
      lowerPrompt.includes('casa') ||
      lowerPrompt.includes('linhagem')
    ) {
      detectedCategory = 'sobrenomes';
      subCategory = lowerPrompt.includes('nobre') ? 'Casas Nobres e Linhagens' : 'Sobrenomes de Família';
    } else if (
      lowerPrompt.includes('cidade') ||
      lowerPrompt.includes('lugar') ||
      lowerPrompt.includes('porto') ||
      lowerPrompt.includes('floresta') ||
      lowerPrompt.includes('ilha') ||
      lowerPrompt.includes('vila') ||
      lowerPrompt.includes('montanha') ||
      lowerPrompt.includes('rio')
    ) {
      detectedCategory = 'lugares';
      subCategory = 'Geografia e Assentamentos';
    } else if (
      lowerPrompt.includes('reino') ||
      lowerPrompt.includes('nação') ||
      lowerPrompt.includes('nacao') ||
      lowerPrompt.includes('império') ||
      lowerPrompt.includes('imperio') ||
      lowerPrompt.includes('país') ||
      lowerPrompt.includes('pais')
    ) {
      detectedCategory = 'nacoes';
      subCategory = 'Reinos e Impérios';
    } else if (
      lowerPrompt.includes('planeta') ||
      lowerPrompt.includes('estrela') ||
      lowerPrompt.includes('lua') ||
      lowerPrompt.includes('astronom') ||
      lowerPrompt.includes('órbita') ||
      lowerPrompt.includes('orbita')
    ) {
      detectedCategory = 'astronomia';
      subCategory = 'Corpos Celestes';
    } else if (
      lowerPrompt.includes('espécie') ||
      lowerPrompt.includes('especie') ||
      lowerPrompt.includes('povo') ||
      lowerPrompt.includes('clã') ||
      lowerPrompt.includes('cla')
    ) {
      detectedCategory = 'especies';
      subCategory = 'Espécies e Povos';
    } else if (
      lowerPrompt.includes('criatura') ||
      lowerPrompt.includes('entidade') ||
      lowerPrompt.includes('demônio') ||
      lowerPrompt.includes('demonio') ||
      lowerPrompt.includes('monstro') ||
      lowerPrompt.includes('fera') ||
      lowerPrompt.includes('abissal')
    ) {
      detectedCategory = 'criaturas';
      subCategory = 'Entidades Cósmicas e Bestas';
    } else if (
      lowerPrompt.includes('organização') ||
      lowerPrompt.includes('organizacao') ||
      lowerPrompt.includes('ordem') ||
      lowerPrompt.includes('instituto') ||
      lowerPrompt.includes('academia') ||
      lowerPrompt.includes('guilda')
    ) {
      detectedCategory = 'organizacoes';
      subCategory = 'Ordens e Instituições';
    } else if (
      lowerPrompt.includes('deus') ||
      lowerPrompt.includes('divindade') ||
      lowerPrompt.includes('religião') ||
      lowerPrompt.includes('religiao') ||
      lowerPrompt.includes('rito')
    ) {
      detectedCategory = 'religioes';
      subCategory = 'Divindades e Cultos';
    }

    const finalCategory =
      freeformCategorySelection !== 'auto' ? freeformCategorySelection : detectedCategory;

    let resolvedProfile: LinguisticProfile | null = activeProfile || null;
    if (freeformProfileSelection !== 'auto') {
      resolvedProfile = profiles.find((p) => p.id === freeformProfileSelection) || activeProfile || null;
    } else {
      for (const p of profiles) {
        if (
          lowerPrompt.includes(p.name.toLowerCase()) ||
          (p.alternativeName && lowerPrompt.includes(p.alternativeName.toLowerCase()))
        ) {
          resolvedProfile = p;
          break;
        }
      }
    }

    return { category: finalCategory, subCategory, profile: resolvedProfile };
  };

  // COMPLETE LIST OF ALL 14 CATEGORIES AND TOOLS
  const ALL_14_CATEGORIES = useMemo(
    () => [
      {
        id: 'personagens',
        number: '01',
        title: 'Personagens',
        icon: Users,
        desc: 'Nomes próprios, prenomes nobres, populares, epítetos e títulos pessoais.',
        group: 'geracao' as const,
        badge: '8 Subcategorias',
        action: () => setActiveSection('personagens'),
      },
      {
        id: 'sobrenomes',
        number: '02',
        title: 'Sobrenomes & Linhagens',
        icon: Shield,
        desc: 'Toponímicos, patronímicos, casas nobres, ofícios e ramos familiares.',
        group: 'geracao' as const,
        badge: '8 Estilos',
        action: () => setActiveSection('sobrenomes'),
      },
      {
        id: 'lugares',
        number: '03',
        title: 'Lugares & Toponímia',
        icon: MapPin,
        desc: 'Cidades, capitais, rios, florestas, relevos, ruínas e sítios sagrados.',
        group: 'geracao' as const,
        badge: '13 Geografias',
        action: () => setActiveSection('lugares'),
      },
      {
        id: 'nacoes',
        number: '04',
        title: 'Nações & Regiões',
        icon: Flag,
        desc: 'Reinos, impérios, repúblicas, confederações, províncias e gentílicos.',
        group: 'geracao' as const,
        badge: 'Com Gentílicos',
        action: () => setActiveSection('nacoes'),
      },
      {
        id: 'astronomia',
        number: '05',
        title: 'Planetas & Astronomia',
        icon: Orbit,
        desc: 'Corpos celestes, estrelas, luas, constelações e o sistema oficial de 7 órbitas.',
        group: 'geracao' as const,
        badge: '7 Órbitas & Astrologia',
        action: () => setActiveSection('astronomia'),
      },
      {
        id: 'especies',
        number: '06',
        title: 'Espécies & Linhagens',
        icon: Dna,
        desc: 'Povos, clãs ancestrais, etnias e taxonomia biológica binomial ficcional.',
        group: 'geracao' as const,
        badge: 'Taxonomia & Clãs',
        action: () => setActiveSection('especies'),
      },
      {
        id: 'criaturas',
        number: '07',
        title: 'Criaturas & Entidades',
        icon: Ghost,
        desc: 'Bestas míticas, espíritos primordiais, demônios e seres com Nome Verdadeiro.',
        group: 'geracao' as const,
        badge: 'Nomes Verdadeiros',
        action: () => setActiveSection('criaturas'),
      },
      {
        id: 'organizacoes',
        number: '08',
        title: 'Organizações & Ordens',
        icon: Building2,
        desc: 'Academias, ordens marciais, guildas, corporações e siglas calculadas.',
        group: 'geracao' as const,
        badge: 'Siglas Automáticas',
        action: () => setActiveSection('organizacoes'),
      },
      {
        id: 'religioes',
        number: '09',
        title: 'Religiões & Divindades',
        icon: Flame,
        desc: 'Deuses, panteões sagrados, ritos litúrgicos, festividades e tratados teológicos.',
        group: 'geracao' as const,
        badge: 'Panteões & Ritos',
        action: () => setActiveSection('religioes'),
      },
      {
        id: 'perfis',
        number: '10',
        title: 'Perfis Linguísticos',
        icon: Languages,
        desc: 'Matrizes fonológicas, regras de sonoridade, encontros consonantais e culturas.',
        group: 'ferramentas' as const,
        badge: `${profiles.length} identidades`,
        action: () => setActiveSection('perfis'),
      },
      {
        id: 'familias',
        number: '11',
        title: 'Casas & Famílias',
        icon: Shield,
        desc: 'Registro heráldico de dinastias, lemas ancestrais, brasões e âncoras fonéticas.',
        group: 'ferramentas' as const,
        badge: `${families.length} registradas`,
        action: () => setActiveSection('familias'),
      },
      {
        id: 'catalogo',
        number: '12',
        title: 'Meu Catálogo',
        icon: BookOpen,
        desc: 'Termos aprovados, relações semânticas, pronúncia falada e exportações.',
        group: 'ferramentas' as const,
        badge: `${catalog.length} itens salvos`,
        action: () => setActiveSection('catalogo'),
      },
      {
        id: 'configuracoes',
        number: '13',
        title: 'Configurações & Backups',
        icon: Settings,
        desc: 'Backup completo JSON/CSV, restauração de matrizes padrão e ajustes globais.',
        group: 'ferramentas' as const,
        badge: 'Backup & Dados',
        action: () => setActiveSection('configuracoes'),
      },
      {
        id: 'livre',
        number: '14',
        title: 'Criação Livre & IA',
        icon: Sparkles,
        desc: 'Geração por prompt aberto em linguagem natural com motor instantâneo ou IA.',
        group: 'ferramentas' as const,
        badge: 'Prompt Aberto & IA',
        action: () => setActiveTab('livre'),
      },
    ],
    [profiles.length, families.length, catalog.length, setActiveSection]
  );

  // Filtered list based on group and search term
  const filteredCategories = useMemo(() => {
    return ALL_14_CATEGORIES.filter((cat) => {
      if (categoryFilterGroup === 'geracao' && cat.group !== 'geracao') return false;
      if (categoryFilterGroup === 'ferramentas' && cat.group !== 'ferramentas') return false;
      if (!searchTerm.trim()) return true;

      const q = searchTerm.toLowerCase();
      return (
        cat.title.toLowerCase().includes(q) ||
        cat.desc.toLowerCase().includes(q) ||
        cat.number.includes(q) ||
        cat.badge.toLowerCase().includes(q)
      );
    });
  }, [ALL_14_CATEGORIES, categoryFilterGroup, searchTerm]);

  const handleGenerateFast = () => {
    if (!activeProfile) {
      showNotification('Crie ao menos um perfil linguístico antes de gerar nomes.', 'info');
      return;
    }
    setIsGenerating(true);
    try {
      const results = LinguisticEngine.generateNames(
        selectedFastCategory,
        activeProfile,
        filters,
        profiles
      );
      setGeneratedResults(results);
      setResultsSource('motor_procedural');
    } catch (e) {
      console.error(e);
      showNotification('Erro na geração. Ajuste os filtros.', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  /**
   * Local procedural engine generator (100% offline, deterministic syllable phonotactics)
   */
  const generateWithProceduralEngine = (
    promptText: string,
    count: 1 | 5 | 10 | 20 | 50 = filters.count
  ) => {
    const { category: detectedCategory, subCategory, profile: detectedProfile } =
      resolveFreeformContext(promptText);

    if (!detectedProfile) {
      setFreeformStatus({
        phase: 'config_error',
        code: 'NO_PROFILE',
        title: 'Nenhum perfil linguístico cadastrado',
        detail:
          'O Motor Procedural local precisa de ao menos um Perfil Linguístico configurado para sintetizar sílabas. Crie uma identidade na seção "Perfis Linguísticos" ou utilize "Gerar com IA (Gemini)".',
      });
      showNotification('Crie um perfil linguístico para usar o Motor Procedural local.', 'info');
      setIsFreeformLoading(false);
      return;
    }

    const report = LinguisticEngine.generateNamesWithDiagnostics(
      detectedCategory,
      detectedProfile,
      {
        ...filters,
        profileId: detectedProfile.id,
        count,
        subCategory,
      },
      profiles
    );

    const enhanced: GeneratedName[] = report.results.map((item) => ({
      ...item,
      category: detectedCategory,
      generationSource: 'motor_procedural',
      notes: `Motor Procedural Local · Perfil: ${detectedProfile.name} · "${promptText}"`,
    }));

    setGeneratedResults(enhanced);
    setResultsSource('motor_procedural');
    setFreeformStatus({
      phase: 'completed_procedural',
      title: 'Geração concluída pelo Motor Procedural Local',
      detail:
        report.warning ||
        `${enhanced.length} nomes sintetizados localmente segundo as regras silábicas e fonotáticas de ${detectedProfile.name}.`,
      profileName: detectedProfile.name,
    });
    showNotification(
      `${enhanced.length} nomes gerados pelo Motor Procedural (${detectedProfile.name})!`,
      'success'
    );
    setIsFreeformLoading(false);
  };

  /**
   * Action: Generate instantly using local procedural engine (explicit user choice)
   */
  const handleInstantSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!freeformPrompt.trim()) return;
    if (clientTimeoutRef.current) {
      clearTimeout(clientTimeoutRef.current);
      clientTimeoutRef.current = null;
    }
    if (abortControllerRef.current) {
      cancelledByUserRef.current = true;
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightLockRef.current = false;
    setIsFreeformLoading(false);
    generateWithProceduralEngine(freeformPrompt, filters.count);
  };

  const handleCancelAIRequest = () => {
    if (clientTimeoutRef.current) {
      clearTimeout(clientTimeoutRef.current);
      clientTimeoutRef.current = null;
    }
    if (abortControllerRef.current) {
      cancelledByUserRef.current = true;
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    inFlightLockRef.current = false;
    setIsFreeformLoading(false);
    setFreeformStatus({
      phase: 'cancelled',
      title: 'Solicitação à IA cancelada',
      detail:
        'A consulta ao Gemini foi interrompida manualmente. O seu pedido e os resultados anteriores foram preservados.',
    });
  };

  /**
   * Action: Generate with AI (Gemini via server proxy) — NO silent procedural fallback, NO automatic retries!
   */
  const handleAISubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedPrompt = freeformPrompt.trim();
    if (!trimmedPrompt || isFreeformLoading || inFlightLockRef.current) return;

    // Immediate protocol check when opened directly as file:// without server
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      setFreeformStatus({
        phase: 'ai_unavailable',
        code: 'FILE_PROTOCOL_NO_SERVER',
        title: 'IA indisponível em modo arquivo direto (sem servidor local)',
        detail:
          'O Story Codex foi aberto diretamente via arquivo HTML (file://), onde não há servidor backend ativo para acessar a rota segura /api/generate-freeform. Para usar o Gemini, inicie o projeto com servidor Node/Express (npm run dev ou iniciar.bat na pasta do projeto). A Geração Instantânea (Motor Procedural) continua 100% funcional offline.',
      });
      showNotification('IA indisponível sem servidor local ativo.', 'error');
      return;
    }

    const { category: targetCategory, subCategory, profile: targetProfile } =
      resolveFreeformContext(trimmedPrompt);

    const effectiveClientTimeoutMs =
      serverAvailability.clientTimeoutMs || DEFAULT_CLIENT_AI_TIMEOUT_MS;

    inFlightLockRef.current = true;
    cancelledByUserRef.current = false;
    didClientTimeoutRef.current = false;
    setIsFreeformLoading(true);
    const targetProfileName = targetProfile?.name || 'Criação Livre';
    setFreeformStatus({
      phase: 'consulting',
      title: 'O Gemini está elaborando os nomes. Isso pode levar alguns segundos.',
      detail: `Solicitando ${filters.count} nome(s) com o perfil ${targetProfileName} e validando sílabas, acentuação e restrições fonotáticas...`,
      profileName: targetProfileName,
    });

    if (clientTimeoutRef.current) {
      clearTimeout(clientTimeoutRef.current);
      clientTimeoutRef.current = null;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    clientTimeoutRef.current = setTimeout(() => {
      didClientTimeoutRef.current = true;
      controller.abort();
    }, effectiveClientTimeoutMs);

    try {
      const res = await fetch('/api/generate-freeform', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: trimmedPrompt,
          count: filters.count,
          category: targetCategory,
          subCategory,
          profileId: targetProfile?.id,
          profile: targetProfile || undefined,
          filters: {
            length: filters.length,
            sonority: filters.sonority,
            syllableCount: filters.syllableCount,
            requiredLetters: filters.requiredLetters,
            excludedLetters: filters.excludedLetters,
            customPrefix: filters.customPrefix,
            customSuffix: filters.customSuffix,
          },
        }),
      });

      // Read and validate the complete response payload before disarming the timer
      let data: any;
      try {
        data = await parseApiJsonResponse(res, '/api/generate-freeform');
      } finally {
        if (clientTimeoutRef.current) {
          clearTimeout(clientTimeoutRef.current);
          clientTimeoutRef.current = null;
        }
      }

      if (!res.ok || data?.ok === false) {
        const errCode: string = data?.code || `HTTP_${res.status}`;
        const errMessage: string =
          data?.error || `Não foi possível concluir a geração com IA (status ${res.status}).`;

        let phase: FreeformStatusPhase = 'ai_unavailable';
        let title = 'IA indisponível no momento';

        if (errCode === 'MISSING_API_KEY' || errCode === 'INVALID_API_KEY') {
          phase = 'config_error';
          title = 'Erro de configuração da chave Gemini no servidor';
        } else if (errCode === 'VALIDATION_FAILED') {
          phase = 'validation_failed';
          title = `Falha de validação fonotática (${targetProfileName})`;
        } else if (errCode === 'MODEL_UNAVAILABLE') {
          phase = 'config_error';
          title = 'Modelo Gemini indisponível';
        } else if (errCode === 'API_ROUTE_NOT_FOUND') {
          phase = 'ai_unavailable';
          title = 'Rota de geração com IA não encontrada no servidor';
        } else if (errCode === 'QUOTA_EXCEEDED') {
          phase = 'ai_unavailable';
          title = 'Limite de uso (cota) da API Gemini atingido';
        } else if (errCode === 'TIMEOUT') {
          phase = 'ai_unavailable';
          title = 'Tempo limite esgotado na consulta ao Gemini';
        } else if (errCode === 'INVALID_MODEL_RESPONSE') {
          phase = 'ai_unavailable';
          title = 'Resposta inválida recebida do modelo Gemini';
        }

        setFreeformStatus({
          phase,
          code: errCode,
          title,
          detail: errMessage,
          profileName: targetProfileName,
          rejections: Array.isArray(data?.rejections) ? data.rejections : undefined,
        });
        showNotification(title, 'error');
        return;
      }

      if (!Array.isArray(data?.results) || data.results.length === 0) {
        setFreeformStatus({
          phase: 'ai_unavailable',
          code: 'EMPTY_RESULTS',
          title: 'Nenhum nome retornado pela IA',
          detail: 'O serviço Gemini respondeu sem itens válidos para exibir.',
        });
        showNotification('Nenhum nome válido retornado pela IA.', 'error');
        return;
      }

      const requestedCount = Number(filters.count) || 10;
      const seenBatchNames = new Set<string>();
      const formatted: GeneratedName[] = [];

      for (const r of data.results) {
        if (formatted.length >= requestedCount) break;
        const cleanName = typeof r?.name === 'string' ? r.name.trim() : '';
        if (!cleanName) continue;
        const normalized = cleanName.toLowerCase();
        if (seenBatchNames.has(normalized)) continue;
        seenBatchNames.add(normalized);

        formatted.push({
          id: r.id || 'ai_' + Math.random().toString(36).substring(2, 9),
          name: cleanName,
          category: ((r.category || targetCategory).toLowerCase() as Category) || 'livre',
          subCategory: r.subCategory || subCategory || 'Criação com IA',
          linguisticOrigin: r.linguisticOrigin || targetProfileName,
          profileId: r.profileId || targetProfile?.id,
          pronunciation:
            r.pronunciation || (targetProfile ? generateDetailedIPA(cleanName, targetProfile).ipa : ''),
          meaning: r.meaning || 'Sugestão interpretativa ficcional gerada por IA.',
          notes: r.notes || `IA Gemini · Perfil: ${targetProfileName} · "${trimmedPrompt}"`,
          generationSource: 'ia_gemini',
          createdAt: r.createdAt || new Date().toISOString(),
        });
      }

      if (formatted.length === 0) {
        setFreeformStatus({
          phase: 'ai_unavailable',
          code: 'EMPTY_RESULTS',
          title: 'Nenhum nome válido retornado pela IA',
          detail: 'Os itens retornados pelo serviço Gemini estavam vazios ou inválidos.',
        });
        showNotification('Nenhum nome válido retornado pela IA.', 'error');
        return;
      }

      const rejectedByRules = Number(data.validationSummary?.rejectedByRules || 0);
      setGeneratedResults(formatted);
      setResultsSource('ia_gemini');
      setServerAvailability((prev) => ({
        ...prev,
        checked: true,
        serverOnline: true,
        aiAvailable: true,
        model: data.model || prev.model,
      }));
      const countSummary =
        formatted.length < requestedCount
          ? `${formatted.length} de ${requestedCount} nome(s) gerado(s)`
          : `${formatted.length} nome(s) gerado(s)`;
      setFreeformStatus({
        phase: 'completed_ai',
        title: 'Geração concluída por IA (Gemini)',
        detail: `${countSummary} com ${data.model || 'Gemini'} e validados nas regras fonológicas de ${targetProfileName}${
          rejectedByRules > 0
            ? ` (${rejectedByRules} candidato(s) fora do padrão foram filtrados automaticamente).`
            : '.'
        }`,
        model: data.model,
        profileName: targetProfileName,
        rejectedCount: rejectedByRules,
        rejections: data.validationSummary?.rejections,
      });
      showNotification(
        formatted.length < requestedCount
          ? `${formatted.length} de ${requestedCount} nomes gerados com IA Gemini.`
          : `${formatted.length} nomes gerados com IA Gemini!`,
        'success'
      );
    } catch (err: any) {
      if (cancelledByUserRef.current) {
        return;
      }

      if (err?.isStructured) {
        setFreeformStatus({
          phase: err.phase || 'ai_unavailable',
          code: err.code,
          title: err.title,
          detail: err.detail,
        });
        showNotification(err.title, 'error');
        return;
      }

      if (err?.name === 'AbortError' || didClientTimeoutRef.current) {
        const timeoutSeconds = Math.round(effectiveClientTimeoutMs / 1000);
        setFreeformStatus({
          phase: 'ai_unavailable',
          code: 'CLIENT_TIMEOUT',
          title: 'Tempo esgotado na comunicação com o Gemini',
          detail: `A solicitação excedeu o limite de espera do cliente (${timeoutSeconds} segundos) sem resposta conclusiva do servidor. O seu pedido e eventuais resultados anteriores foram preservados — você pode tentar novamente com a IA ou optar manualmente pelo Motor Procedural.`,
          profileName: targetProfileName,
        });
        showNotification('Tempo esgotado ao consultar o Gemini.', 'error');
        return;
      }

      let serverStillReachable = false;
      try {
        const probeCtrl = new AbortController();
        const probeTimer = setTimeout(() => probeCtrl.abort(), 2500);
        const probeRes = await fetch('/api/status', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: probeCtrl.signal,
        });
        clearTimeout(probeTimer);
        if (probeRes.ok) {
          serverStillReachable = true;
        }
      } catch {
        serverStillReachable = false;
      }

      setServerAvailability((prev) => ({ ...prev, checked: true, serverOnline: serverStillReachable }));
      setFreeformStatus({
        phase: 'ai_unavailable',
        code: 'NETWORK_CONNECTION_FAILED',
        title: serverStillReachable
          ? 'Conexão interrompida durante a geração com IA'
          : 'Falha de conexão com o servidor local',
        detail: serverStillReachable
          ? 'O servidor do Story Codex está ativo, mas a conexão com /api/generate-freeform foi interrompida antes da resposta. Tente novamente em instantes ou use o Motor Procedural Local offline.'
          : 'Não foi possível conectar à rota /api/generate-freeform. Verifique se o servidor local do Story Codex está em execução (npm run dev ou iniciar.bat). O seu pedido permanece salvo e o Motor Procedural Local está disponível offline.',
      });
      showNotification(
        serverStillReachable
          ? 'Conexão interrompida durante a consulta à IA.'
          : 'Falha de conexão com o servidor local.',
        'error'
      );
    } finally {
      if (clientTimeoutRef.current) {
        clearTimeout(clientTimeoutRef.current);
        clientTimeoutRef.current = null;
      }
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      inFlightLockRef.current = false;
      setIsFreeformLoading(false);
    }
  };

  const handleSaveAll = () => {
    generatedResults.forEach((item) => addToCatalog(item));
    showNotification(`${generatedResults.length} nomes salvos no Catálogo!`, 'success');
  };

  const previewResolvedContext = useMemo(
    () => resolveFreeformContext(freeformPrompt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [freeformPrompt, freeformProfileSelection, freeformCategorySelection, profiles, activeProfile]
  );

  return (
    <div className="space-y-6">
      {/* Welcome Banner Principal — Utiliza 100% da largura disponível */}
      <div className="codex-panel border rounded-xl p-5 sm:p-6 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              <span>NOMENCLATURA &amp; WORLDBUILDING LINGUÍSTICO</span>
              <span aria-hidden="true" className="opacity-50">·</span>
              <span>14 CATEGORIAS INTEGRADAS</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              NOMEN — Laboratório de Nomenclatura
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-3xl leading-relaxed">
              Sistema unificado de design onomástico, regras fonéticas e catalogação para universos ficcionais. Selecione qualquer um dos 14 módulos abaixo para abrir sua bancada funcional completa, ou utilize a criação livre com linguagem natural e inteligência artificial.
            </p>

            {/* Quick summary chips */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] font-mono text-[11px]">
                <strong className="text-[var(--text-primary)]">{catalog.length}</strong> itens no catálogo
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] font-mono text-[11px]">
                <strong className="text-[var(--text-primary)]">{profiles.length}</strong> identidades fonéticas
              </span>
              <span className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] font-mono text-[11px]">
                <strong className="text-[var(--text-primary)]">{families.length}</strong> casas e dinastias
              </span>
            </div>
          </div>

          {/* Segmented Control Principal: Categorias vs Criação Livre */}
          <div className="flex flex-wrap max-w-full p-1 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg shrink-0 self-start lg:self-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('categorias')}
              className={`px-3 sm:px-4 py-2 text-xs font-medium rounded-md transition-all cursor-pointer ${
                activeTab === 'categorias'
                  ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Visão Geral das 14 Categorias
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('livre')}
              className={`px-3 sm:px-4 py-2 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'livre'
                  ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Criação Livre &amp; IA</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: VISÃO GERAL DAS 14 CATEGORIAS (Grid Responsiva de Cartões) */}
      {activeTab === 'categorias' && (
        <div className="space-y-6">
          {/* Sub-Header com Filtros de Categoria e Campo de Busca */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-xl">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setCategoryFilterGroup('todas')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilterGroup === 'todas'
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                }`}
              >
                Todas as 14 Seções ({ALL_14_CATEGORIES.length})
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilterGroup('geracao')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilterGroup === 'geracao'
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                }`}
              >
                Geração Temática (9)
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilterGroup('ferramentas')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilterGroup === 'ferramentas'
                    ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                }`}
              >
                Gestão &amp; Ferramentas (5)
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-64 min-w-0">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                placeholder="Buscar categoria..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-md text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
              />
            </div>
          </div>

          {/* GRADE RESPONSIVA COM OS 14 CARTÕES */}
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 sm:gap-4">
              {filteredCategories.map((cat) => {
                const Icon = cat.icon;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={cat.action}
                    className="codex-card group relative p-4 rounded-xl border hover:border-[var(--accent)] transition-all duration-200 cursor-pointer flex flex-col justify-between text-left"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div
                          className="p-2.5 rounded-lg border border-[var(--border-color)] group-hover:border-[var(--border-strong)] transition-colors shrink-0"
                          style={{
                            backgroundColor: 'var(--accent-light)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>

                        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:border-[var(--accent)] transition-colors">
                          {cat.number}
                        </span>
                      </div>

                      <h3 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors mb-1.5 codex-theme-heading tracking-wide">
                        {cat.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                        {cat.desc}
                      </p>
                    </div>

                    <div className="pt-3 mt-3 border-t border-[var(--border-color)] flex items-center justify-between text-xs">
                      <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors">
                        {cat.badge}
                      </span>

                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all">
                        <span>Acessar</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {filteredCategories.length === 0 && (
              <div className="p-8 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl space-y-2">
                <Search className="w-8 h-8 mx-auto text-[var(--text-muted)]" />
                <p className="text-sm font-semibold text-[var(--text-primary)]">Nenhuma categoria encontrada</p>
                <p className="text-xs text-[var(--text-muted)]">Tente alterar o termo de busca "{searchTerm}".</p>
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="mt-2 px-3 py-1.5 text-xs rounded bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)]"
                >
                  Limpar busca
                </button>
              </div>
            )}
          </div>

          {/* Quick inline generation drawer toggle */}
          <div className="codex-panel border rounded-xl p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Painel de Geração Rápida Direta no Hub</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Deseja sintetizar uma lista rápida de nomes sem sair desta tela? Abra os controles compactos abaixo.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowFastGenerator(!showFastGenerator)}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
              >
                <span>{showFastGenerator ? 'Ocultar Painel Rápido' : 'Abrir Geração Rápida no Hub'}</span>
                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${showFastGenerator ? 'rotate-90' : ''}`} />
              </button>
            </div>

            {showFastGenerator && (
              <div className="mt-4 pt-4 border-t border-[var(--border-color)] space-y-5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-[var(--text-muted)]">Categoria:</span>
                  {(['personagens', 'sobrenomes', 'lugares', 'nacoes', 'astronomia', 'especies', 'criaturas', 'organizacoes', 'religioes'] as Category[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedFastCategory(cat)}
                      className={`px-2.5 py-1 text-xs rounded transition-colors capitalize ${
                        selectedFastCategory === cat
                          ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)]'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <FilterPanel
                  category={selectedFastCategory}
                  filters={filters}
                  onChange={setFilters}
                  profiles={profiles}
                />

                {!activeProfile && (
                  <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="text-[var(--text-secondary)]">
                      Nenhum perfil linguístico cadastrado. Crie um perfil para habilitar a geração rápida.
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveSection('perfis')}
                      className="px-3 py-1.5 rounded bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-strong)] font-semibold shrink-0 cursor-pointer"
                    >
                      Criar Perfil Linguístico
                    </button>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleGenerateFast}
                    disabled={isGenerating || !activeProfile}
                    className="codex-btn-primary w-full sm:w-auto px-6 py-2.5 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Gerar {filters.count} Nomes para {selectedFastCategory.toUpperCase()}</span>
                  </button>

                  {generatedResults.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSaveAll}
                      className="w-full sm:w-auto px-4 py-2 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <BookmarkCheck className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>Salvar Todos no Catálogo</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: CRIAÇÃO LIVRE & IA (Prompt Aberto + Motor Procedural Local Independente) */}
      {activeTab === 'livre' && (
        <div className="space-y-6">
          <div className="codex-panel border rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold mb-1" style={{ color: 'var(--accent)' }}>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>MODO DE CRIAÇÃO LIVRE &amp; SÍNTESE CONTEXTUAL</span>
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] codex-theme-heading">
                  Descreva em Linguagem Natural o que Deseja Criar
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1 max-w-3xl leading-relaxed">
                  Digite um pedido aberto, como <em>"Nome de uma floresta antiga e misteriosa"</em> ou <em>"Sobrenome para uma família aristocrática"</em>. Você pode gerar localmente em modo offline com o <strong>Motor Procedural</strong> ou consultar a <strong>IA Gemini</strong> com validação fonotática determinística.
                </p>
              </div>

              {/* Discreet Service Availability Indicator */}
              {serverAvailability.checked && (
                <div className="text-[11px] font-mono px-3 py-1.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] shrink-0">
                  {serverAvailability.fileProtocol ? (
                    <span>Modo Arquivo Offline · Motor Procedural ativo</span>
                  ) : serverAvailability.aiAvailable ? (
                    <span style={{ color: 'var(--semantic-success-fg)' }}>
                      IA Gemini pronta ({serverAvailability.model || 'gemini-3.5-flash-lite'})
                    </span>
                  ) : serverAvailability.serverOnline ? (
                    <span style={{ color: 'var(--semantic-warn-fg)' }}>
                      Servidor ativo · IA sem chave no .env
                    </span>
                  ) : serverAvailability.htmlFallbackDetected ? (
                    <span style={{ color: 'var(--semantic-danger-fg)' }}>
                      Rota /api interceptada por HTML · Procedural ativo
                    </span>
                  ) : (
                    <span style={{ color: 'var(--semantic-warn-fg)' }}>
                      Servidor local desconectado · Procedural ativo
                    </span>
                  )}
                </div>
              )}
            </div>

            <form onSubmit={handleInstantSubmit} className="space-y-4">
              {/* Linguistic Profile & Target Category Context Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Identidade Linguística Aplicada
                  </label>
                  <select
                    value={freeformProfileSelection}
                    onChange={(e) => setFreeformProfileSelection(e.target.value)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="auto" className="bg-[var(--bg-surface)]">
                      Detectar pelo texto (atual: {previewResolvedContext.profile ? previewResolvedContext.profile.name : 'Criação livre sem perfil'})
                    </option>
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
                        {p.name} — {p.associatedCulture} ({p.influenceDegree}% infl.)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Categoria Semântica Alvo
                  </label>
                  <select
                    value={freeformCategorySelection}
                    onChange={(e) => setFreeformCategorySelection(e.target.value as 'auto' | Category)}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="auto" className="bg-[var(--bg-surface)]">
                      Detectar pelo pedido (atual: {previewResolvedContext.category})
                    </option>
                    <option value="personagens" className="bg-[var(--bg-surface)]">Personagens</option>
                    <option value="sobrenomes" className="bg-[var(--bg-surface)]">Sobrenomes e Linhagens</option>
                    <option value="lugares" className="bg-[var(--bg-surface)]">Lugares e Toponímia</option>
                    <option value="nacoes" className="bg-[var(--bg-surface)]">Nações e Regiões</option>
                    <option value="astronomia" className="bg-[var(--bg-surface)]">Astronomia e Corpos Celestes</option>
                    <option value="especies" className="bg-[var(--bg-surface)]">Espécies e Povos</option>
                    <option value="criaturas" className="bg-[var(--bg-surface)]">Criaturas e Entidades</option>
                    <option value="organizacoes" className="bg-[var(--bg-surface)]">Organizações e Ordens</option>
                    <option value="religioes" className="bg-[var(--bg-surface)]">Religiões e Divindades</option>
                    <option value="livre" className="bg-[var(--bg-surface)]">Criação Livre Geral</option>
                  </select>
                </div>
              </div>

              {/* Active profile phonotactic summary bar */}
              {previewResolvedContext.profile ? (
                <div className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-3 gap-y-1 font-mono">
                  <span>
                    Matriz ativa: <strong className="text-[var(--text-primary)]">{previewResolvedContext.profile.name}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Sílabas: {previewResolvedContext.profile.rules.minSyllables}–{previewResolvedContext.profile.rules.maxSyllables} ({previewResolvedContext.profile.rules.syllableStructures.join(', ')})
                  </span>
                  <span>·</span>
                  <span>Acento: {previewResolvedContext.profile.rules.stressPattern}</span>
                  {previewResolvedContext.profile.rules.forbiddenConsonants.length > 0 && (
                    <>
                      <span>·</span>
                      <span>
                        Consoantes proibidas: [{previewResolvedContext.profile.rules.forbiddenConsonants.join(', ')}]
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <div className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Nenhum perfil linguístico cadastrado. O modo <strong className="text-[var(--text-primary)]">IA Gemini</strong> funciona livremente; para usar o Motor Procedural local, crie um perfil.
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveSection('perfis')}
                    className="px-2.5 py-1 rounded bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-color)] font-semibold cursor-pointer"
                  >
                    Ir para Perfis Linguísticos
                  </button>
                </div>
              )}

              <div className="relative">
                <textarea
                  rows={3}
                  placeholder="Ex: Nome de uma floresta antiga e misteriosa envolta em neblina..."
                  value={freeformPrompt}
                  onChange={(e) => setFreeformPrompt(e.target.value)}
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
                />
              </div>

              {/* Quick suggestions */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span className="text-[11px] text-[var(--text-muted)]">Exemplos rápidos:</span>
                {[
                  'Nome de uma floresta antiga e misteriosa',
                  'Sobrenome para uma família aristocrática',
                  'Nome de um planeta recém-descoberto',
                  'Organização científica fictícia de pesquisa',
                  'Criatura lendária das profundezas abissais',
                ].map((sug, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setFreeformPrompt(sug)}
                    className="px-2.5 py-1 bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] border border-[var(--border-color)] rounded text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  >
                    {sug}
                  </button>
                ))}
              </div>

              {/* Explicit Status Cards: Loading / Completed / Error (No Silent Fallback) */}
              {isFreeformLoading && (
                <div
                  role="status"
                  aria-live="polite"
                  className="p-4 bg-[var(--bg-secondary)] border border-[var(--border-strong)] rounded-lg space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs gap-2">
                    <div className="flex items-center gap-2 font-semibold" style={{ color: 'var(--accent)' }}>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>
                        {freeformStatus.title ||
                          'O Gemini está elaborando os nomes. Isso pode levar alguns segundos.'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[var(--text-muted)] font-mono text-[11px] shrink-0">
                      <Clock className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>{elapsedSeconds.toFixed(1)}s</span>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">{freeformStatus.detail}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-color)]">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Aguardando conclusão validada do servidor (limite até{' '}
                      {Math.round(
                        (serverAvailability.serverTimeoutMs || DEFAULT_SERVER_GEMINI_TIMEOUT_MS) / 1000
                      )}
                      s)...
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCancelAIRequest}
                        className="px-2.5 py-1 text-[11px] bg-[var(--bg-surface)] hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded border border-[var(--border-color)] transition-colors cursor-pointer"
                      >
                        Cancelar solicitação
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInstantSubmit()}
                        className="px-2.5 py-1 text-[11px] bg-[var(--accent-light)] text-[var(--text-primary)] rounded border border-[var(--border-color)] hover:border-[var(--accent)] transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        <Zap className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                        <span>Cancelar e usar Motor Procedural</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!isFreeformLoading && freeformStatus.phase !== 'idle' && (
                <div
                  className={`p-4 rounded-lg border text-xs space-y-2.5 ${
                    freeformStatus.phase === 'completed_procedural' || freeformStatus.phase === 'cancelled'
                      ? 'bg-[var(--bg-secondary)] border-[var(--border-color)]'
                      : ''
                  }`}
                  style={
                    freeformStatus.phase === 'completed_ai'
                      ? {
                          backgroundColor: 'var(--semantic-success-bg)',
                          borderColor: 'var(--semantic-success-border)',
                        }
                      : freeformStatus.phase !== 'completed_procedural' && freeformStatus.phase !== 'cancelled'
                      ? {
                          backgroundColor: 'var(--semantic-danger-bg)',
                          borderColor: 'var(--semantic-danger-border)',
                        }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      {freeformStatus.phase === 'completed_ai' ? (
                        <CheckCircle2
                          className="w-4 h-4 shrink-0 mt-0.5"
                          style={{ color: 'var(--semantic-success-fg)' }}
                        />
                      ) : freeformStatus.phase === 'completed_procedural' ? (
                        <Zap className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                      ) : freeformStatus.phase === 'cancelled' ? (
                        <AlertTriangle
                          className="w-4 h-4 shrink-0 mt-0.5"
                          style={{ color: 'var(--semantic-warn-fg)' }}
                        />
                      ) : (
                        <XCircle
                          className="w-4 h-4 shrink-0 mt-0.5"
                          style={{ color: 'var(--semantic-danger-fg)' }}
                        />
                      )}
                      <div className="space-y-1">
                        <p className="font-semibold text-[var(--text-primary)]">{freeformStatus.title}</p>
                        <p className="text-[var(--text-secondary)] leading-relaxed">{freeformStatus.detail}</p>
                      </div>
                    </div>
                    {freeformStatus.code && (
                      <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                        {freeformStatus.code}
                      </span>
                    )}
                  </div>

                  {/* Show specific rule violations if AI candidates failed linguistic validation */}
                  {freeformStatus.phase === 'validation_failed' &&
                    freeformStatus.rejections &&
                    freeformStatus.rejections.length > 0 && (
                      <div
                        className="pt-2 border-t space-y-1"
                        style={{ borderColor: 'var(--semantic-danger-border)' }}
                      >
                        <span className="text-[11px] font-semibold text-[var(--text-primary)] block">
                          Exemplos rejeitados pelo validador fonotático:
                        </span>
                        <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                          {freeformStatus.rejections.slice(0, 4).map((rej, idx) => (
                            <li key={idx}>
                              <span
                                className="font-mono"
                                style={{ color: 'var(--semantic-danger-fg)' }}
                              >
                                {rej.candidate}
                              </span>
                              : {rej.violations[0]?.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  {/* Explicit manual recovery actions on AI failure — never automatic */}
                  {(freeformStatus.phase === 'ai_unavailable' ||
                    freeformStatus.phase === 'config_error' ||
                    freeformStatus.phase === 'validation_failed' ||
                    freeformStatus.phase === 'cancelled') && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-color)]">
                      <button
                        type="button"
                        onClick={() => handleAISubmit()}
                        disabled={!freeformPrompt.trim()}
                        className="px-3 py-1.5 rounded bg-[var(--bg-surface)] hover:bg-[var(--bg-primary)] text-[var(--text-primary)] border border-[var(--border-color)] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Tentar novamente com IA</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInstantSubmit()}
                        disabled={!freeformPrompt.trim()}
                        className="px-3 py-1.5 rounded bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-strong)] font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        <span>Gerar com Motor Procedural Local</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                {/* Count selector */}
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Quantidade:</span>
                  {[5, 10, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setFilters({ ...filters, count: n as any })}
                      className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer ${
                        filters.count === n
                          ? 'bg-[var(--accent-light)] text-[var(--text-primary)] font-semibold border border-[var(--border-strong)]'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)]'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>

                {/* Dual Action Buttons: Local Procedural vs Server Gemini AI */}
                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleInstantSubmit()}
                    disabled={!freeformPrompt.trim()}
                    className="flex-1 sm:flex-none px-4 py-2.5 bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] disabled:opacity-50 text-[var(--text-primary)] font-medium rounded-lg border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all flex items-center justify-center gap-2 text-xs cursor-pointer"
                    title="Gera nomes localmente offline pelo motor fonotático silábico"
                  >
                    <Zap className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                    <span>Geração Instantânea (Procedural)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleAISubmit()}
                    disabled={isFreeformLoading || !freeformPrompt.trim()}
                    aria-busy={isFreeformLoading}
                    className="codex-btn-primary flex-1 sm:flex-none px-4 py-2.5 disabled:opacity-50 disabled:cursor-not-allowed font-semibold rounded-lg shadow-sm transition-all flex items-center justify-center gap-2 text-xs cursor-pointer"
                    title="Consulta a API Gemini no servidor aplicando o perfil linguístico e validação fonotática"
                  >
                    {isFreeformLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Elaborando com Gemini ({elapsedSeconds.toFixed(1)}s)...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>Gerar com IA (Gemini)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Grid de Resultados Gerados */}
      {generatedResults.length > 0 && (
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-2">
              <span>
                Resultados exibidos (<strong className="text-[var(--text-primary)]">{generatedResults.length}</strong>)
              </span>
              {resultsSource && (
                <>
                  <span>·</span>
                  <span className="font-mono text-[var(--text-primary)]">
                    Origem:{' '}
                    <strong style={{ color: resultsSource === 'ia_gemini' ? 'var(--accent)' : undefined }}>
                      {resultsSource === 'ia_gemini' ? 'IA Gemini' : 'Motor Procedural Local'}
                    </strong>
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={handleSaveAll}
              className="px-3.5 py-1.5 text-xs font-medium bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Salvar Todos no Catálogo</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {generatedResults.map((item) => (
              <GeneratedCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default HubGenerator;
