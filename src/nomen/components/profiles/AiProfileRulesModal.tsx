import React, { useEffect, useMemo, useRef, useState } from 'react';
// Portalizado via ModalPortal (encapsula createPortal do react-dom)
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  GitBranch,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { LinguisticProfile, PhoneticRules } from '../../types/nomen';
import {
  analyzeProfileEvolution,
  ProfileEvolutionSummary,
  validateProfileRules,
} from '../../engine/profileRuleValidator';
import { LinguisticEngine } from '../../engine/linguisticEngine';
import { parseApiJsonResponse } from '../../utils/apiResponse';
import { ModalPortal } from '../../../components/ModalPortal';

export type AiProfileMode = 'new' | 'modify' | 'evolve';

interface AiProfileRulesModalProps {
  profiles: LinguisticProfile[];
  initialMode?: AiProfileMode;
  initialReferenceProfile?: LinguisticProfile | null;
  targetEditProfile?: LinguisticProfile | null;
  onApplyToExisting?: (updated: LinguisticProfile) => void;
  onCreateNewProfile: (created: LinguisticProfile) => void;
  onClose: () => void;
}

function parseList(raw: string, upper = false): string[] {
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((s) => {
          const normalized = s.trim().normalize('NFC');
          return upper ? normalized.toUpperCase() : normalized.toLowerCase();
        })
        .filter(Boolean)
    )
  );
}

function parseDisplayList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  raw
    .split(',')
    .map((s) => s.trim().normalize('NFC'))
    .filter(Boolean)
    .forEach((item) => {
      const k = item.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(item);
      }
    });
  return out;
}

interface RawRuleInputs {
  vowels: string;
  forbiddenVowels: string;
  consonants: string;
  forbiddenConsonants: string;
  permittedClusters: string;
  forbiddenClusters: string;
  syllableStructures: string;
  diphthongs: string;
  prefixes: string;
  suffixes: string;
  endings: string;
}

function buildRawInputsFromProfile(profile: LinguisticProfile): RawRuleInputs {
  const r = profile.rules;
  const mergedDiphthongs = Array.from(
    new Set([...(r.diphthongs || []), ...(r.vowelSequences || [])].filter(Boolean))
  );
  return {
    vowels: (r.vowels || []).join(', '),
    forbiddenVowels: (r.forbiddenVowels || []).join(', '),
    consonants: (r.consonants || []).join(', '),
    forbiddenConsonants: (r.forbiddenConsonants || []).join(', '),
    permittedClusters: (r.permittedClusters || []).join(', '),
    forbiddenClusters: (r.forbiddenClusters || []).join(', '),
    syllableStructures: (r.syllableStructures || []).join(', '),
    diphthongs: mergedDiphthongs.join(', '),
    prefixes: (r.prefixes || []).join(', '),
    suffixes: (r.suffixes || []).join(', '),
    endings: (r.endings || []).join(', '),
  };
}

const MODE_PRESETS: Record<AiProfileMode, string[]> = {
  new: [
    'Língua marítima melódica com vogais longas, consoantes líquidas (l, r, v) e sufixos suaves para navegadores arquipelágicos.',
    'Idioma imperial severo com encontros consonantais fortes (kr, dr, st), oclusivas marcantes e terminações majestosas.',
    'Dialeto subterrâneo sibilante e conciso, rico em fricativas (s, z, sh, kh), poucas sílabas e pausas glotais ocasionais.',
  ],
  modify: [
    'Suavizar o inventário consonantal, ampliar vogais abertas e adicionar terminações líricas para nomes de lugares.',
    'Tornar a fonologia mais aristocrática e formal, acrescentando prefixos nobres e regra de terminação vocálica.',
    'Simplificar os encontros consonantais pesados para sílabas mais curtas e fáceis de pronunciar.',
  ],
  evolve: [
    'Evoluir 400 anos após migração para ilhas tropicais: suavização de oclusivas entre vogais, queda de consoantes finais e surgimento de ditongos fluidos.',
    'Evoluir sob contato militar com povos do norte: endurecimento consonantal, novos encontros iniciais e sufixos curtos e incisivos.',
    'Derivar um dialeto litúrgico arcaizante que preserva consoantes antigas, alonga vogais e favorece terminações solenes.',
  ],
};

export const AiProfileRulesModal: React.FC<AiProfileRulesModalProps> = ({
  profiles,
  initialMode = 'new',
  initialReferenceProfile = null,
  targetEditProfile = null,
  onApplyToExisting,
  onCreateNewProfile,
  onClose,
}) => {
  const defaultRef =
    initialReferenceProfile || targetEditProfile || (profiles.length > 0 ? profiles[0] : null);

  const [step, setStep] = useState<'prompt' | 'review'>('prompt');
  const [mode, setMode] = useState<AiProfileMode>(initialMode);
  const [referenceProfileId, setReferenceProfileId] = useState<string>(defaultRef?.id || '');
  const [prompt, setPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<{
    code?: string;
    title: string;
    detail: string;
  } | null>(null);

  const DEFAULT_SERVER_TIMEOUT_MS = 90000;
  const CLIENT_TIMEOUT_BUFFER_MS = 10000;

  const [usedModel, setUsedModel] = useState<string>('gemini-3.5-flash-lite');
  const [clientTimeoutMs, setClientTimeoutMs] = useState<number>(
    DEFAULT_SERVER_TIMEOUT_MS + CLIENT_TIMEOUT_BUFFER_MS
  );
  const [aiRationale, setAiRationale] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<LinguisticProfile | null>(null);
  const [rawInputs, setRawInputs] = useState<RawRuleInputs>({
    vowels: '',
    forbiddenVowels: '',
    consonants: '',
    forbiddenConsonants: '',
    permittedClusters: '',
    forbiddenClusters: '',
    syllableStructures: '',
    diphthongs: '',
    prefixes: '',
    suffixes: '',
    endings: '',
  });
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [sampleSeedCounter, setSampleSeedCounter] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const clientTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didClientTimeoutRef = useRef<boolean>(false);
  const unmountedRef = useRef<boolean>(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (clientTimeoutRef.current) {
        clearTimeout(clientTimeoutRef.current);
        clientTimeoutRef.current = null;
      }
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      return;
    }

    let cancelled = false;
    fetch('/api/status', { method: 'GET', headers: { Accept: 'application/json' } })
      .then(async (res) => {
        const data = await parseApiJsonResponse<any>(res, '/api/status');
        if (!res.ok || data?.ok === false) {
          throw new Error(data?.error || `Erro HTTP ${res.status} ao verificar /api/status.`);
        }
        if (cancelled || unmountedRef.current) return;

        const reportedServerTimeout =
          Number.isFinite(Number(data.serverTimeoutMs)) && Number(data.serverTimeoutMs) >= 1000
            ? Number(data.serverTimeoutMs)
            : DEFAULT_SERVER_TIMEOUT_MS;
        const synchronizedTimeout = Math.max(
          reportedServerTimeout + CLIENT_TIMEOUT_BUFFER_MS,
          Number(data.recommendedClientTimeoutMs) || 0
        );
        setClientTimeoutMs(synchronizedTimeout);
        if (data.model) {
          setUsedModel(data.model);
        }
        if (data.aiAvailable === false) {
          setErrorBanner((prev) =>
            prev || {
              code: data.reasonCode || 'MISSING_API_KEY',
              title: 'Chave Gemini não configurada no servidor',
              detail:
                'O backend Node/Express está ativo, mas a variável GEMINI_API_KEY não foi configurada no arquivo .env.',
            }
          );
        }
      })
      .catch((err: any) => {
        if (cancelled || unmountedRef.current) return;
        if (err?.isStructured) {
          setErrorBanner((prev) =>
            prev || {
              code: err.code,
              title: err.title,
              detail: err.detail,
            }
          );
        } else {
          setErrorBanner((prev) =>
            prev || {
              code: 'BACKEND_UNAVAILABLE',
              title: 'Servidor de IA inacessível',
              detail:
                'Não foi possível conectar ao backend Node/Express em /api/status. Verifique se o servidor do Story Codex está em execução.',
            }
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const referenceProfile = useMemo(
    () => profiles.find((p) => p.id === referenceProfileId) || null,
    [profiles, referenceProfileId]
  );

  const applyTargetProfile = useMemo(() => {
    if (targetEditProfile) return targetEditProfile;
    if (mode === 'modify' && referenceProfile) return referenceProfile;
    return null;
  }, [targetEditProfile, mode, referenceProfile]);

  const validation = useMemo(() => {
    if (!draft) return null;
    // sampleSeedCounter forces local example refresh on click
    void sampleSeedCounter;
    return validateProfileRules(draft);
  }, [draft, sampleSeedCounter]);

  const evolutionSummary: ProfileEvolutionSummary | null = useMemo(() => {
    if (!draft) return null;
    if (mode === 'new' && !targetEditProfile) return null;
    const baseRef = mode === 'new' ? targetEditProfile : referenceProfile;
    if (!baseRef) return null;
    return analyzeProfileEvolution(baseRef, draft, aiRationale);
  }, [draft, mode, referenceProfile, targetEditProfile, aiRationale]);

  const [localSamples, setLocalSamples] = useState<string[]>([]);

  const handleRefreshLocalSamples = (profileToSample: LinguisticProfile) => {
    try {
      const cat = profileToSample.allowedCategories?.[0] || 'personagens';
      const resolvedCat = cat === 'livre' ? 'personagens' : cat;
      const report = LinguisticEngine.generateNamesWithDiagnostics(
        resolvedCat,
        profileToSample,
        {
          count: 5,
          profileId: profileToSample.id,
          length: 'todos',
          sonority: 'todas',
          structure: 'todas',
          requiredLetters: '',
          excludedLetters: '',
          letterPreference: 'balanceada',
          syllableCount: 'qualquer',
          customPrefix: '',
          customSuffix: '',
          subCategory: '',
        },
        [profileToSample]
      );
      setLocalSamples(report.results.map((r) => r.name));
    } catch {
      setLocalSamples([]);
    }
    setSampleSeedCounter((c) => c + 1);
  };

  const handleGenerate = async () => {
    const trimmed = prompt.trim();
    if (!trimmed) {
      setErrorBanner({
        title: 'Descrição obrigatória',
        detail: 'Descreva a estética linguística, ajuste ou direção evolutiva desejada.',
      });
      return;
    }
    if ((mode === 'modify' || mode === 'evolve') && !referenceProfile) {
      setErrorBanner({
        title: 'Perfil de referência necessário',
        detail: 'Selecione um perfil existente como base para modificação ou evolução.',
      });
      return;
    }
    if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
      setErrorBanner({
        code: 'FILE_PROTOCOL',
        title: 'Modo arquivo offline detectado',
        detail:
          'A criação de regras com IA requer o servidor local Node/Express em execução (npm run dev ou iniciar.bat).',
      });
      return;
    }

    if (clientTimeoutRef.current) {
      clearTimeout(clientTimeoutRef.current);
      clientTimeoutRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    didClientTimeoutRef.current = false;

    const effectiveTimeoutMs = Math.max(15000, clientTimeoutMs);
    clientTimeoutRef.current = setTimeout(() => {
      didClientTimeoutRef.current = true;
      controller.abort();
    }, effectiveTimeoutMs);

    setIsLoading(true);
    setErrorBanner(null);
    setConfirmOverwrite(false);

    try {
      const res = await fetch('/api/generate-profile-rules', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: trimmed,
          mode,
          referenceProfileId: referenceProfile?.id,
          referenceProfile: referenceProfile || undefined,
        }),
      });

      const data = await parseApiJsonResponse<any>(res, '/api/generate-profile-rules');

      if (!res.ok || data?.ok === false) {
        const errCode = data?.code || `HTTP_${res.status}`;
        const errMsg = data?.error || `Falha ao consultar o serviço de IA (HTTP ${res.status}).`;

        let title = 'Não foi possível gerar as regras com IA';
        if (errCode === 'MISSING_API_KEY' || errCode === 'INVALID_API_KEY') {
          title = 'Chave Gemini não configurada ou inválida';
        } else if (errCode === 'MODEL_UNAVAILABLE') {
          title = 'Modelo Gemini indisponível';
        } else if (errCode === 'QUOTA_EXCEEDED') {
          title = 'Limite de cota da API Gemini atingido';
        } else if (errCode === 'TIMEOUT') {
          title = 'Tempo limite esgotado na consulta à IA';
        } else if (errCode === 'API_ROUTE_NOT_FOUND') {
          title = 'Rota de geração de regras não encontrada no servidor';
        } else if (errCode === 'INVALID_REQUEST') {
          title = 'Pedido inválido enviado ao servidor';
        } else if (errCode === 'INVALID_MODEL_RESPONSE') {
          title = 'Resposta inválida recebida do modelo Gemini';
        } else if (errCode === 'UPSTREAM_UNAVAILABLE') {
          title = 'Serviço Gemini temporariamente indisponível';
        }

        setErrorBanner({
          code: errCode,
          title,
          detail: errMsg,
        });
        return;
      }

      const proposal = data?.proposal;
      if (!proposal?.profile || !proposal.profile.rules) {
        setErrorBanner({
          code: 'INVALID_MODEL_RESPONSE',
          title: 'Proposta incompleta recebida da IA',
          detail: 'A resposta do servidor não incluiu o bloco completo de regras do perfil.',
        });
        return;
      }

      setUsedModel(data.model || 'gemini-3.5-flash-lite');
      setAiRationale(proposal.evolutionAnalysis?.rationale);
      setDraft(proposal.profile);
      setRawInputs(buildRawInputsFromProfile(proposal.profile));
      setLocalSamples(
        Array.isArray(proposal.sampleNames) && proposal.sampleNames.length > 0
          ? proposal.sampleNames
          : proposal.validation?.sampleNames || []
      );
      setStep('review');
    } catch (err: any) {
      if (unmountedRef.current) return;
      if (didClientTimeoutRef.current) {
        const timeoutSeconds = Math.round(effectiveTimeoutMs / 1000);
        setErrorBanner({
          code: 'CLIENT_TIMEOUT',
          title: 'Tempo limite esgotado aguardando a IA',
          detail: `A solicitação excedeu o limite de ${timeoutSeconds} segundos sem resposta conclusiva do servidor. Tente novamente ou simplifique a descrição.`,
        });
        return;
      }
      if (err?.name === 'AbortError') return;
      if (err?.isStructured) {
        setErrorBanner({
          code: err.code,
          title: err.title,
          detail: err.detail,
        });
      } else {
        setErrorBanner({
          code: 'NETWORK_CONNECTION_FAILED',
          title: 'Falha de comunicação com o servidor local',
          detail:
            'Não foi possível alcançar /api/generate-profile-rules. Verifique se o servidor do Story Codex está ativo.',
        });
      }
    } finally {
      if (clientTimeoutRef.current) {
        clearTimeout(clientTimeoutRef.current);
        clientTimeoutRef.current = null;
      }
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      if (!unmountedRef.current) {
        setIsLoading(false);
      }
    }
  };

  const updateDraftRules = (patch: Partial<PhoneticRules>) => {
    setDraft((prev) => (prev ? { ...prev, rules: { ...prev.rules, ...patch } } : prev));
    setConfirmOverwrite(false);
  };

  const handleToggleRule = (ruleId: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        customRules: prev.customRules.map((r) =>
          r.id === ruleId ? { ...r, isActive: !r.isActive } : r
        ),
      };
    });
  };

  const handleUpdateRuleValue = (ruleId: string, conditionValue: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        customRules: prev.customRules.map((r) =>
          r.id === ruleId ? { ...r, conditionValue } : r
        ),
      };
    });
    setConfirmOverwrite(false);
  };

  const handleRemoveRule = (ruleId: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        customRules: prev.customRules.filter((r) => r.id !== ruleId),
      };
    });
    setConfirmOverwrite(false);
  };

  const canApply = Boolean(validation?.canApply ?? validation?.valid);

  const handleApplyToProfile = () => {
    if (!draft || !canApply || !applyTargetProfile || !onApplyToExisting) return;
    if (!confirmOverwrite) {
      setConfirmOverwrite(true);
      return;
    }

    const updated: LinguisticProfile = {
      ...draft,
      id: applyTargetProfile.id,
      isPreset: applyTargetProfile.isPreset,
      isFavorite: applyTargetProfile.isFavorite,
      ancestralProfileId:
        mode === 'evolve' && referenceProfile && referenceProfile.id !== applyTargetProfile.id
          ? referenceProfile.id
          : applyTargetProfile.ancestralProfileId,
    };
    onApplyToExisting(updated);
  };

  const handleCreateNew = () => {
    if (!draft || !canApply) return;
    const created: LinguisticProfile = {
      ...draft,
      id: 'prof_' + Math.random().toString(36).substring(2, 10),
      isPreset: false,
      isFavorite: false,
      ancestralProfileId:
        mode === 'evolve' && referenceProfile
          ? referenceProfile.id
          : draft.ancestralProfileId,
    };
    onCreateNewProfile(created);
  };

  const modalContent = (
    <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-hidden">
      <div className="nomen-scope codex-modal relative bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-5xl w-full shadow-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[min(90dvh,calc(100dvh-2rem))] overflow-hidden min-h-0 flex flex-col">
        {/* Header (Pinned) */}
        <div className="relative z-[2] flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-[var(--border-color)] shrink-0">
          <div>
            <div
              className="flex items-center gap-2 text-xs font-semibold mb-1"
              style={{ color: 'var(--accent)' }}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>ARQUITETURA FONOLÓGICA COM IA · REVISÃO OBRIGATÓRIA</span>
            </div>
            <h3 className="text-xl font-semibold text-[var(--text-primary)] codex-theme-heading">
              {step === 'prompt'
                ? 'Criar ou Evoluir Regras Linguísticas com IA'
                : `Revisar Regras Propostas: ${draft?.name || ''}`}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {step === 'prompt'
                ? 'Descreva uma nova língua, refine um perfil existente ou derive uma língua descendente com análise de mudanças.'
                : `Gerado com ${usedModel}. Edite qualquer campo, confira a validação determinística e decida se deseja aplicar ou criar um novo perfil.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body (Independent Vertical Scroll) */}
        <div className="relative z-[2] flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-5 px-4 py-4 sm:px-6 sm:py-5">
          {errorBanner && (
            <div
              className="p-3.5 rounded-lg border text-xs space-y-1"
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
              }}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{errorBanner.title}</span>
                </span>
                {errorBanner.code && (
                  <span className="font-mono text-[10px] opacity-80">{errorBanner.code}</span>
                )}
              </div>
              <p className="opacity-95 leading-relaxed">{errorBanner.detail}</p>
            </div>
          )}

          {step === 'prompt' && (
            <div className="space-y-5">
              {/* Mode selector */}
              <div>
                <label className="block text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
                  Modo de Operação
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('new')}
                    className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      mode === 'new'
                        ? 'bg-[var(--accent-light)] border-[var(--border-strong)] text-[var(--text-primary)] shadow-xs'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold mb-1">
                      <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>Criar Nova Língua</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      Sintetiza um inventário fonológico completo do zero a partir da sua descrição estética.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('modify')}
                    className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      mode === 'modify'
                        ? 'bg-[var(--accent-light)] border-[var(--border-strong)] text-[var(--text-primary)] shadow-xs'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold mb-1">
                      <Wand2 className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>Modificar / Expandir</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      Ajusta ou expande um perfil já cadastrado preservando sua base e comparando o que mudou.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMode('evolve')}
                    className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
                      mode === 'evolve'
                        ? 'bg-[var(--accent-light)] border-[var(--border-strong)] text-[var(--text-primary)] shadow-xs'
                        : 'bg-[var(--bg-secondary)] border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold mb-1">
                      <GitBranch className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                      <span>Evoluir Língua Descendente</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                      Analisa uma língua ancestral e cria uma descendente historicamente coerente vinculada à raiz.
                    </p>
                  </button>
                </div>
              </div>

              {/* Reference Profile Selector */}
              {(mode === 'modify' || mode === 'evolve') && (
                <div className="p-4 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg space-y-2 text-xs">
                  <label className="block font-semibold text-[var(--text-primary)]">
                    {mode === 'evolve'
                      ? 'Língua Ancestral de Referência *'
                      : 'Perfil Existente a Modificar / Expandir *'}
                  </label>
                  <select
                    value={referenceProfileId}
                    onChange={(e) => setReferenceProfileId(e.target.value)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[var(--bg-surface)]">
                        {p.name} — {p.associatedCulture} ({p.rules.vowels.join('')} / {p.rules.soundTone})
                      </option>
                    ))}
                  </select>
                  {referenceProfile && (
                    <p className="text-[11px] text-[var(--text-muted)] font-mono pt-1">
                      Base: vogais [{referenceProfile.rules.vowels.join(', ')}] · sílabas [
                      {referenceProfile.rules.syllableStructures.join(', ')}] · {referenceProfile.rules.minSyllables}–
                      {referenceProfile.rules.maxSyllables} síl. · acento {referenceProfile.rules.stressPattern}
                    </p>
                  )}
                </div>
              )}

              {/* Prompt input */}
              <div className="space-y-2 text-xs">
                <label className="block font-semibold text-[var(--text-primary)]">
                  {mode === 'evolve'
                    ? 'Contexto Histórico e Direção Evolutiva *'
                    : mode === 'modify'
                    ? 'Alterações e Expansões Desejadas *'
                    : 'Descrição da Identidade Linguística *'}
                </label>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    mode === 'evolve'
                      ? 'Ex: Evoluir 500 anos após a queda do império: suavizar consoantes finais, simplificar clusters e adotar terminações em vogal aberta.'
                      : mode === 'modify'
                      ? 'Ex: Tornar o idioma mais solene para casas nobres, adicionar encontros consonantais fluidos e proibir letras ásperas.'
                      : 'Ex: Idioma lunar etéreo com vogais abertas, fricativas suaves, sílabas curtas e nomes elegantes para observadores de estrelas.'
                  }
                  className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg px-3.5 py-2.5 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] leading-relaxed"
                />

                {/* Quick inspiration presets */}
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    Sugestões rápidas para este modo:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {MODE_PRESETS[mode].map((presetText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPrompt(presetText)}
                        className="px-2.5 py-1 text-[11px] text-left bg-[var(--bg-secondary)] hover:bg-[var(--accent-light)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] rounded transition-colors cursor-pointer"
                      >
                        {presetText.length > 82 ? presetText.slice(0, 82) + '…' : presetText}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 'review' && draft && (
            <div className="space-y-5 text-xs">
              {/* Validation Banner & Live Sample Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  {/* Status / Critical Blockers */}
                  <div
                    className="p-3.5 rounded-lg border space-y-2"
                    style={
                      canApply
                        ? {
                            backgroundColor: 'var(--semantic-success-bg)',
                            borderColor: 'var(--semantic-success-border)',
                            color: 'var(--semantic-success-fg)',
                          }
                        : {
                            backgroundColor: 'var(--semantic-danger-bg)',
                            borderColor: 'var(--semantic-danger-border)',
                            color: 'var(--semantic-danger-fg)',
                          }
                    }
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {canApply ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {canApply
                          ? 'Validação fonotática aprovada — pronto para aplicar ou criar perfil'
                          : `${validation?.errors.length || 0} erro(s) crítico(s) impedindo a criação/aplicação`}
                      </span>
                    </div>

                    {validation && validation.errors.length > 0 && (
                      <div className="space-y-1">
                        <span className="font-semibold text-[11px] uppercase tracking-wider block opacity-90">
                          Erros Críticos (corrija abaixo antes de prosseguir)
                        </span>
                        <ul className="list-disc pl-4 space-y-1 opacity-95">
                          {validation.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {/* Non-blocking Warnings */}
                  {validation && validation.warnings.length > 0 && (
                    <div
                      className="p-3 rounded-lg border space-y-1.5"
                      style={{
                        backgroundColor: 'var(--semantic-warn-bg)',
                        borderColor: 'var(--semantic-warn-border)',
                        color: 'var(--semantic-warn-fg)',
                      }}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Avisos de compatibilidade ({validation.warnings.length}) — não impede a criação
                        </span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 opacity-95">
                        {validation.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Informational Phonological Recommendations */}
                  {validation && validation.recommendations && validation.recommendations.length > 0 && (
                    <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] space-y-1.5">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span>Recomendações fonológicas (opcional)</span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {validation.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Live samples powered by LinguisticEngine */}
                <div className="p-3.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] space-y-2 h-fit">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-[var(--text-primary)]">
                      Amostras Geradas com as Regras Revisadas
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRefreshLocalSamples(draft)}
                      className="px-2 py-1 text-[11px] bg-[var(--bg-surface)] hover:bg-[var(--accent-light)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] rounded flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Testar Novos Exemplos</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(localSamples.length > 0 ? localSamples : validation?.sampleNames || []).map(
                      (sample, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] font-editorial text-xs"
                        >
                          {sample}
                        </span>
                      )
                    )}
                    {localSamples.length === 0 &&
                      (!validation?.sampleNames || validation.sampleNames.length === 0) && (
                        <span className="text-[var(--text-muted)] italic">
                          {canApply
                            ? 'Nenhuma amostra gerada com os parâmetros atuais; clique em Testar Novos Exemplos ou ajuste as regras abaixo.'
                            : 'Corrija os erros críticos ao lado para testar nomes no motor.'}
                        </span>
                      )}
                  </div>
                </div>
              </div>

              {/* Evolution / Diff Comparison Summary */}
              {evolutionSummary && (
                <div className="p-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-secondary)] space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <GitBranch className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      <span>
                        {mode === 'evolve'
                          ? `Análise Evolutiva a partir de ${referenceProfile?.name || 'Ancestral'}`
                          : `Comparação com o Perfil Atual (${applyTargetProfile?.name || referenceProfile?.name || ''})`}
                      </span>
                    </div>
                  </div>
                  {evolutionSummary.rationale && (
                    <p className="text-[var(--text-secondary)] leading-relaxed">
                      {evolutionSummary.rationale}
                    </p>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                    {evolutionSummary.preservedTraits.length > 0 && (
                      <div className="p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
                        <span className="font-semibold text-[var(--text-primary)] block">
                          Traços Preservados
                        </span>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                          {evolutionSummary.preservedTraits.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {(evolutionSummary.modifiedTraits.length > 0 ||
                      evolutionSummary.addedTraits.length > 0 ||
                      evolutionSummary.removedTraits.length > 0) && (
                      <div className="p-2.5 rounded bg-[var(--bg-surface)] border border-[var(--border-color)] space-y-1">
                        <span className="font-semibold text-[var(--text-primary)] block">
                          Alterações, Adições e Remoções
                        </span>
                        <ul className="list-disc pl-4 space-y-0.5 text-[var(--text-secondary)]">
                          {evolutionSummary.modifiedTraits.map((t, i) => (
                            <li key={`m_${i}`}>{t}</li>
                          ))}
                          {evolutionSummary.addedTraits.map((t, i) => (
                            <li key={`a_${i}`} style={{ color: 'var(--semantic-success-fg)' }}>
                              + {t}
                            </li>
                          ))}
                          {evolutionSummary.removedTraits.map((t, i) => (
                            <li key={`r_${i}`} style={{ color: 'var(--semantic-warn-fg)' }}>
                              − {t}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Editable Fields Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Nome do Perfil *
                  </label>
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Cultura / Povo Associado
                  </label>
                  <input
                    type="text"
                    value={draft.associatedCulture}
                    onChange={(e) => setDraft({ ...draft, associatedCulture: e.target.value })}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Descrição Fonológica e Estética
                  </label>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                {(mode === 'evolve' || draft.evolutionNotes) && (
                  <div className="md:col-span-2">
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Notas Evolutivas / Origem Histórica
                    </label>
                    <textarea
                      rows={2}
                      value={draft.evolutionNotes}
                      onChange={(e) => setDraft({ ...draft, evolutionNotes: e.target.value })}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Vogais Permitidas (vírgula) *
                  </label>
                  <input
                    type="text"
                    value={rawInputs.vowels}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, vowels: val }));
                      updateDraftRules({ vowels: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Vogais Proibidas
                  </label>
                  <input
                    type="text"
                    value={rawInputs.forbiddenVowels}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, forbiddenVowels: val }));
                      updateDraftRules({ forbiddenVowels: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Consoantes Permitidas (vírgula) *
                  </label>
                  <input
                    type="text"
                    value={rawInputs.consonants}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, consonants: val }));
                      updateDraftRules({ consonants: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Consoantes Proibidas
                  </label>
                  <input
                    type="text"
                    value={rawInputs.forbiddenConsonants}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, forbiddenConsonants: val }));
                      updateDraftRules({ forbiddenConsonants: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Encontros Consonantais Permitidos
                  </label>
                  <input
                    type="text"
                    value={rawInputs.permittedClusters}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, permittedClusters: val }));
                      updateDraftRules({ permittedClusters: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Encontros Consonantais Proibidos
                  </label>
                  <input
                    type="text"
                    value={rawInputs.forbiddenClusters}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, forbiddenClusters: val }));
                      updateDraftRules({ forbiddenClusters: parseList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Estruturas Silábicas (ex: CV, CVC, V) *
                  </label>
                  <input
                    type="text"
                    value={rawInputs.syllableStructures}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, syllableStructures: val }));
                      updateDraftRules({ syllableStructures: parseList(val, true) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Mín. Sílabas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={draft.rules.minSyllables}
                      onChange={(e) =>
                        updateDraftRules({ minSyllables: parseInt(e.target.value, 10) || 1 })
                      }
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Máx. Sílabas
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={draft.rules.maxSyllables}
                      onChange={(e) =>
                        updateDraftRules({ maxSyllables: parseInt(e.target.value, 10) || 2 })
                      }
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2.5 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Acentuação
                    </label>
                    <select
                      value={draft.rules.stressPattern}
                      onChange={(e) =>
                        updateDraftRules({
                          stressPattern: e.target.value as PhoneticRules['stressPattern'],
                        })
                      }
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    >
                      <option value="paroxitona" className="bg-[var(--bg-surface)]">
                        Paroxítona
                      </option>
                      <option value="oxitona" className="bg-[var(--bg-surface)]">
                        Oxítona
                      </option>
                      <option value="proparoxitona" className="bg-[var(--bg-surface)]">
                        Proparoxítona
                      </option>
                      <option value="livre" className="bg-[var(--bg-surface)]">
                        Livre
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Ditongos e Sequências Vocálicas
                  </label>
                  <input
                    type="text"
                    value={rawInputs.diphthongs}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, diphthongs: val }));
                      const vals = parseList(val);
                      updateDraftRules({ diphthongs: vals, vowelSequences: vals });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Sonoridade Predominante
                  </label>
                  <input
                    type="text"
                    value={draft.rules.soundTone}
                    onChange={(e) => updateDraftRules({ soundTone: e.target.value.trim() })}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-[var(--text-muted)] font-medium mb-1">
                    Prefixos Recorrentes
                  </label>
                  <input
                    type="text"
                    value={rawInputs.prefixes}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRawInputs((prev) => ({ ...prev, prefixes: val }));
                      updateDraftRules({ prefixes: parseDisplayList(val) });
                    }}
                    className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Sufixos Recorrentes
                    </label>
                    <input
                      type="text"
                      value={rawInputs.suffixes}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRawInputs((prev) => ({ ...prev, suffixes: val }));
                        updateDraftRules({ suffixes: parseDisplayList(val) });
                      }}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[var(--text-muted)] font-medium mb-1">
                      Terminações Características
                    </label>
                    <input
                      type="text"
                      value={rawInputs.endings}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRawInputs((prev) => ({ ...prev, endings: val }));
                        updateDraftRules({ endings: parseDisplayList(val) });
                      }}
                      className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </div>

                <div className="md:col-span-2 flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={draft.rules.allowDoubleLetters}
                      onChange={(e) =>
                        updateDraftRules({ allowDoubleLetters: e.target.checked })
                      }
                    />
                    <span>Permitir letras duplas</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={draft.rules.allowHyphens}
                      onChange={(e) => updateDraftRules({ allowHyphens: e.target.checked })}
                    />
                    <span>Permitir hífens</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={draft.rules.allowApostrophes}
                      onChange={(e) => updateDraftRules({ allowApostrophes: e.target.checked })}
                    />
                    <span>Permitir apóstrofos</span>
                  </label>
                </div>
              </div>

              {/* Proposed Custom Rules Review */}
              <div className="space-y-2">
                <span className="text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-wider block">
                  Regras Fonológicas Personalizadas Propostas ({draft.customRules.length})
                </span>
                {draft.customRules.length === 0 ? (
                  <p className="text-[var(--text-muted)] italic">
                    Nenhuma regra adicional extra — todas as restrições estão no inventário acima.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {draft.customRules.map((cr) => {
                      const needsParam =
                        cr.conditionType === 'forbidden_starts' ||
                        cr.conditionType === 'syllable_limit' ||
                        cr.conditionType === 'letter_ban' ||
                        cr.conditionType === 'category_suffix' ||
                        cr.conditionType === 'custom_regex';
                      return (
                        <div
                          key={cr.id}
                          className="p-2.5 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {cr.name}
                              </span>
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-light)] border border-[var(--border-strong)] text-[var(--text-primary)]">
                                {cr.conditionType}
                              </span>
                            </div>
                            {cr.description && (
                              <p className="text-[11px] text-[var(--text-muted)]">
                                {cr.description}
                              </p>
                            )}
                            {needsParam && (
                              <div className="flex items-center gap-2 pt-0.5">
                                <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                                  Parâmetro:
                                </span>
                                <input
                                  type="text"
                                  value={cr.conditionValue || ''}
                                  onChange={(e) => handleUpdateRuleValue(cr.id, e.target.value)}
                                  placeholder="Valor da regra"
                                  className="flex-1 min-w-0 max-w-xs bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1 text-[11px] font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                                />
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => handleToggleRule(cr.id)}
                              className="px-2 py-0.5 text-[10px] rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
                            >
                              {cr.isActive ? 'Ativa' : 'Inativa'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveRule(cr.id)}
                              className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                              title="Remover regra"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Explicit overwrite confirmation banner (Pinned above Footer) */}
        {step === 'review' && confirmOverwrite && applyTargetProfile && (
          <div
            className="relative z-[2] mx-4 sm:mx-6 mt-2 p-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 text-xs"
            style={{
              backgroundColor: 'var(--semantic-warn-bg)',
              borderColor: 'var(--semantic-warn-border)',
              color: 'var(--semantic-warn-fg)',
            }}
          >
            <div>
              <span className="font-semibold block">
                Confirmar substituição das regras em &ldquo;{applyTargetProfile.name}&rdquo;?
              </span>
              <span className="text-[11px] opacity-90">
                Esta ação atualizará o perfil existente com os parâmetros revisados acima.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmOverwrite(false)}
                className="px-3 py-1.5 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleApplyToProfile}
                className="codex-btn-primary px-3.5 py-1.5 text-xs font-semibold rounded cursor-pointer flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirmar Aplicação</span>
              </button>
            </div>
          </div>
        )}

        {/* Footer (Pinned) */}
        <div className="relative z-[2] flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4 border-t border-[var(--border-color)] shrink-0 text-xs bg-[var(--bg-surface)]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            {step === 'review' && (
              <button
                type="button"
                onClick={() => {
                  setConfirmOverwrite(false);
                  setStep('prompt');
                }}
                className="px-3 py-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded transition-colors flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Editar Pedido</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {step === 'prompt' ? (
              <button
                type="button"
                disabled={isLoading}
                onClick={handleGenerate}
                className="codex-btn-primary px-5 py-2 font-semibold rounded-lg shadow-sm flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sintetizando Regras...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Gerar Regras com IA</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleGenerate}
                  className="px-3.5 py-2 bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] rounded-lg flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Regenerar sugestões</span>
                </button>

                {applyTargetProfile && onApplyToExisting && (
                  <button
                    type="button"
                    disabled={!canApply}
                    onClick={handleApplyToProfile}
                    className="px-4 py-2 bg-[var(--bg-secondary)] hover:bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-strong)] rounded-lg font-semibold flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Aplicar ao perfil</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canApply}
                  onClick={handleCreateNew}
                  className="codex-btn-primary px-4 py-2 font-semibold rounded-lg shadow-sm flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Criar novo perfil com essas regras</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return <ModalPortal>{modalContent}</ModalPortal>;
};
