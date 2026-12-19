import express, { Request, Response, Router } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  Category,
  CustomRule,
  GeneratedName,
  GenerationFilterState,
  LinguisticProfile,
  RejectedCandidateLog,
} from '../nomen/types/nomen';
import { INITIAL_PROFILES } from '../nomen/data/initialProfiles';
import { validateNameDetailed } from '../nomen/engine/phonotactics';
import { generateDetailedIPA } from '../nomen/utils/phoneticUtils';
import {
  analyzeProfileEvolution,
  normalizeAiProfileProposal,
  ProfileEvolutionSummary,
  ProfileValidationReport,
  validateProfileRules,
} from '../nomen/engine/profileRuleValidator';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const LEGACY_DEPRECATED_MODELS = new Set(['gemini-3.8-flash']);

export function resolveGeminiModel(explicitGetModel?: () => string): string {
  if (explicitGetModel) {
    const custom = explicitGetModel()?.trim();
    if (custom) return custom;
  }
  const envModel = process.env.GEMINI_MODEL?.trim();
  if (!envModel || LEGACY_DEPRECATED_MODELS.has(envModel.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return envModel;
}
export const DEFAULT_GEMINI_TIMEOUT_MS = 90000;
export const CLIENT_TIMEOUT_BUFFER_MS = 10000;
export const DEFAULT_CLIENT_AI_TIMEOUT_MS = DEFAULT_GEMINI_TIMEOUT_MS + CLIENT_TIMEOUT_BUFFER_MS;
// A API Gemini rejeita X-Server-Timeout < 10s com HTTP 400 INVALID_ARGUMENT; limites menores continuam impostos localmente via AbortController
export const MIN_SDK_HTTP_DEADLINE_MS = 10000;

export function resolveGeminiTimeoutMs(rawValue?: number | string | null): number {
  const candidate = rawValue !== undefined && rawValue !== null ? rawValue : process.env.GEMINI_TIMEOUT_MS;
  if (candidate === undefined || candidate === null || String(candidate).trim() === '') {
    return DEFAULT_GEMINI_TIMEOUT_MS;
  }
  const parsed = Number(String(candidate).trim());
  if (!Number.isFinite(parsed) || parsed < 50) {
    return DEFAULT_GEMINI_TIMEOUT_MS;
  }
  return Math.min(600000, Math.round(parsed));
}

export type GeminiErrorCode =
  | 'INVALID_REQUEST'
  | 'API_ROUTE_NOT_FOUND'
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'MODEL_UNAVAILABLE'
  | 'QUOTA_EXCEEDED'
  | 'TIMEOUT'
  | 'INVALID_MODEL_RESPONSE'
  | 'VALIDATION_FAILED'
  | 'UPSTREAM_UNAVAILABLE';

export class NomenAiServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: GeminiErrorCode;
  public readonly rejections?: RejectedCandidateLog[];

  constructor(
    statusCode: number,
    code: GeminiErrorCode,
    message: string,
    rejections?: RejectedCandidateLog[]
  ) {
    super(message);
    this.name = 'NomenAiServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.rejections = rejections;
  }
}

export interface GeminiGenerateContentLike {
  generateContent: (params: {
    model: string;
    contents: string;
    config?: Record<string, any>;
  }) => Promise<{ text?: string }>;
}

export interface GeminiInteractionsLike {
  create: (
    params: {
      model: string;
      input: string;
      system_instruction?: string;
      generation_config?: Record<string, any>;
      response_format?: Record<string, any>;
      store?: boolean;
    },
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ) => Promise<{ output_text?: string }>;
}

export interface NomenServiceConfig {
  getApiKey?: () => string | undefined;
  getModel?: () => string;
  getTimeoutMs?: () => number;
  modelsClientFactory?: (apiKey: string) => GeminiGenerateContentLike;
  interactionsClientFactory?: (apiKey: string) => GeminiInteractionsLike;
  abortSignal?: AbortSignal;
}

export interface FreeformAiRequestPayload {
  prompt?: string;
  count?: number;
  category?: Category | string;
  subCategory?: string;
  profile?: LinguisticProfile | null;
  profileId?: string;
  filters?: Partial<GenerationFilterState>;
  profileContext?: {
    availableProfiles?: { id: string; name: string; culture?: string }[];
  };
}

export interface FreeformAiResponsePayload {
  ok: true;
  source: 'ia_gemini';
  model: string;
  profileUsed: string | null;
  requestedCount?: number;
  returnedCount?: number;
  results: GeneratedName[];
  validationSummary: {
    accepted: number;
    rejectedByRules: number;
    retried: boolean;
    rejections: RejectedCandidateLog[];
  };
}

export type ProfileRulesAiMode = 'new' | 'modify' | 'evolve';

export interface ProfileRulesAiRequestPayload {
  prompt?: string;
  mode?: ProfileRulesAiMode;
  referenceProfile?: LinguisticProfile | null;
  referenceProfileId?: string;
}

export interface ProfileRulesAiResponsePayload {
  ok: true;
  source: 'ia_gemini';
  model: string;
  mode: ProfileRulesAiMode;
  proposal: {
    profile: LinguisticProfile;
    evolutionAnalysis: ProfileEvolutionSummary;
    validation: ProfileValidationReport;
    sampleNames: string[];
  };
}

const VALID_CATEGORIES: Category[] = [
  'personagens',
  'sobrenomes',
  'lugares',
  'nacoes',
  'astronomia',
  'especies',
  'criaturas',
  'organizacoes',
  'religioes',
  'livre',
];

const PLACEHOLDER_KEYS = new Set([
  '',
  'my_gemini_api_key',
  'your_gemini_api_key',
  'sua_chave_aqui',
  'sua_chave_gemini_aqui',
  'insira_sua_chave_aqui',
]);

export function isConfiguredApiKey(rawKey: string | undefined): rawKey is string {
  if (!rawKey || typeof rawKey !== 'string') return false;
  const trimmed = rawKey.trim();
  if (trimmed.length < 8) return false;
  if (PLACEHOLDER_KEYS.has(trimmed.toLowerCase())) return false;
  return true;
}

function sanitizeSecretFromMessage(rawMsg: string, apiKey?: string): string {
  if (!rawMsg) return '';
  let clean = rawMsg;
  if (apiKey && apiKey.trim().length >= 6) {
    clean = clean.split(apiKey.trim()).join('[REDACTED]');
  }
  clean = clean.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED]');
  return clean;
}

function normalizeCategory(raw: string | undefined, promptText: string): Category {
  if (raw && VALID_CATEGORIES.includes(raw.toLowerCase().trim() as Category)) {
    const normalized = raw.toLowerCase().trim() as Category;
    if (normalized !== 'livre') return normalized;
  }

  const lower = promptText.toLowerCase();
  if (/(sobrenome|fam[ií]lia|linhagem|dinastia|casa nobre)/.test(lower)) return 'sobrenomes';
  if (/(cidade|vila|porto|floresta|montanha|rio|ilha|ru[ií]na|lugar|capital)/.test(lower)) return 'lugares';
  if (/(reino|imp[eé]rio|na[cç][aã]o|rep[uú]blica|prov[ií]ncia|pa[ií]s)/.test(lower)) return 'nacoes';
  if (/(planeta|estrela|lua|constela[cç][aã]o|nebulosa|[oó]rbita|astro)/.test(lower)) return 'astronomia';
  if (/(esp[eé]cie|povo|cl[aã]|etnia|linhagem biol)/.test(lower)) return 'especies';
  if (/(criatura|entidade|monstro|besta|dem[oô]nio|abissal|primordial)/.test(lower)) return 'criaturas';
  if (/(ordem|guilda|academia|organiza[cç][aã]o|conclave|conselho|instituto)/.test(lower)) return 'organizacoes';
  if (/(deus|divindade|religi[aã]o|pante[aã]o|rito|culto|sagrado)/.test(lower)) return 'religioes';
  if (/(personagem|her[oó]i|rainha|rei|mago|guerreir|prenome)/.test(lower)) return 'personagens';

  return (raw && VALID_CATEGORIES.includes(raw.toLowerCase().trim() as Category)
    ? (raw.toLowerCase().trim() as Category)
    : 'livre');
}

function resolveProfileForRequest(payload: FreeformAiRequestPayload, promptText: string): LinguisticProfile | null {
  if (payload.profile && payload.profile.rules && Array.isArray(payload.profile.rules.vowels)) {
    return payload.profile;
  }

  if (payload.profileId) {
    const byId = INITIAL_PROFILES.find((p) => p.id === payload.profileId);
    if (byId) return byId;
  }

  const lower = promptText.toLowerCase();
  for (const preset of INITIAL_PROFILES) {
    if (
      lower.includes(preset.name.toLowerCase()) ||
      (preset.alternativeName && lower.includes(preset.alternativeName.toLowerCase()))
    ) {
      return preset;
    }
  }

  return null;
}

function describeCustomRule(rule: CustomRule): string {
  switch (rule.conditionType) {
    case 'no_double_consonants_end':
      return `${rule.name}: proibido terminar palavras em consoante dupla ou encontro consonantal pesado (${rule.description})`;
    case 'noble_vowel_ending':
      return `${rule.name}: nomes nobres devem terminar em vogal (${rule.description})`;
    case 'forbidden_starts':
      return `${rule.name}: proibido iniciar palavras com [${rule.conditionValue || 'k, x, z'}] (${rule.description})`;
    case 'syllable_limit':
      return `${rule.name}: limite máximo estrito de ${rule.conditionValue || '3'} sílabas por raiz (${rule.description})`;
    case 'letter_ban':
      return `${rule.name}: letras estritamente banidas [${rule.conditionValue || ''}] (${rule.description})`;
    case 'category_suffix':
      return `${rule.name}: sufixo obrigatório "${rule.conditionValue || ''}" (${rule.description})`;
    case 'custom_regex':
      return `${rule.name}: deve corresponder à expressão regular /${rule.conditionValue || ''}/i (${rule.description})`;
    default:
      return `${rule.name}: ${rule.description}`;
  }
}

export function resolveFreeformCount(rawCount: unknown): number {
  if (rawCount === undefined || rawCount === null || rawCount === '') {
    return 5;
  }
  const parsed = Number(rawCount);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 50) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'A quantidade de nomes solicitada deve ser um número inteiro entre 1 e 50.'
    );
  }
  return parsed;
}

export function resolveFreeformMaxOutputTokens(askCount: number): number {
  const safeCount = Math.max(1, Math.min(50, Math.round(askCount)));
  // Gemini 4 contabiliza thinkingTokens + outputTokens em maxOutputTokens; garante folga para raciocínio + JSON compacto
  return Math.min(8192, Math.max(2800, 2200 + safeCount * 140));
}

export function buildFreeformResponseSchema(
  askCount: number,
  hasActiveProfile: boolean = false
): Record<string, any> {
  const safeCount = Math.max(1, Math.min(50, Math.round(askCount)));
  const itemProperties: Record<string, any> = {
    name: {
      type: Type.STRING,
      description: 'O nome ficcional gerado, fiel ao perfil fonológico.',
    },
    ...(hasActiveProfile
      ? {}
      : {
          pronunciation: {
            type: Type.STRING,
            description: 'Transcrição fonética IPA curta entre barras (ex: /ka.e.ˈlo.ris/).',
          },
        }),
    meaning: {
      type: Type.STRING,
      description: 'Significado ficcional conciso (máx. 6 palavras).',
    },
  };

  const orderedKeys = hasActiveProfile ? ['name', 'meaning'] : ['name', 'pronunciation', 'meaning'];

  return {
    type: Type.OBJECT,
    properties: {
      results: {
        type: Type.ARRAY,
        minItems: String(safeCount),
        maxItems: String(safeCount),
        description: `Lista contendo EXATAMENTE ${safeCount} nomes ficcionais originais e distintos entre si.`,
        items: {
          type: Type.OBJECT,
          properties: itemProperties,
          propertyOrdering: orderedKeys,
          required: orderedKeys,
        },
      },
    },
    required: ['results'],
  };
}

export function toInteractionsJsonSchema(schema: any): Record<string, any> {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) {
    return schema.map((item) => toInteractionsJsonSchema(item));
  }

  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'propertyOrdering') continue;
    if (key === 'type' && typeof value === 'string') {
      out[key] = value.toLowerCase();
      continue;
    }
    if ((key === 'minItems' || key === 'maxItems') && (typeof value === 'string' || typeof value === 'number')) {
      const n = Number(value);
      if (Number.isFinite(n)) {
        out[key] = Math.round(n);
        continue;
      }
    }
    out[key] = toInteractionsJsonSchema(value);
  }
  return out;
}

export function buildContextualPrompts(
  promptText: string,
  count: number,
  targetCategory: Category,
  subCategory: string | undefined,
  profile: LinguisticProfile | null,
  filters: Partial<GenerationFilterState> | undefined,
  retryFeedback?: RejectedCandidateLog[],
  alreadyAcceptedNames?: string[]
): { systemInstruction: string; userMessage: string } {
  const systemLines: string[] = [
    'Você é o motor onomástico e fonológico especialista do laboratório NOMEN, integrado ao Story Codex.',
    'Sua função é criar nomes ficcionais originais, pronunciáveis, esteticamente coesos e rigorosamente fiéis ao perfil linguístico informado.',
    '',
    'DIRETRIZES INEGOCIÁVEIS:',
    '1. Nomes 100% originais para ficção. Nunca utilize nomes de personalidades reais ou marcas existentes.',
    '2. Nunca apresente etimologias como fatos históricos absolutos; redija o campo "meaning" como sugestão interpretativa ficcional concisa (ex: "Sugestão interpretativa ficcional: ...").',
    '3. Construa cada nome a partir de sílabas naturais e eufônicas. NUNCA concatene consoantes incompatíveis nas fronteiras silábicas (como kb, kd, kdp, bz, kz, pz, tg, lgv).',
    '4. Forneça transcrição fonética IPA coerente entre barras no campo "pronunciation" (ex: /va.le.ˈmont/).',
    '5. Nunca copie literalmente os exemplos aprovados do perfil; use-os apenas como referência estética e rítmica.',
    '6. GERE EM LOTE ÚNICO COM QUANTIDADE EXATA: preencha o array "results" com EXATAMENTE o número de nomes solicitado na requisição, mesmo que o pedido do autor esteja escrito no singular (ex: "Nome de uma cidade..." significa gerar N opções distintas para esse tema).',
    '7. DIVERSIDADE E CONCISÃO: varie inícios, radicais, padrões silábicos e terminações entre os itens (evite variações quase idênticas). Mantenha "meaning" curto (máx. 14 palavras) e "notes" brevíssimo (máx. 8 palavras) para evitar respostas longas.',
  ];

  if (profile) {
    const r = profile.rules;
    const activeCustomRules = (profile.customRules || []).filter(
      (cr) => cr.isActive && (cr.affectedCategories.length === 0 || cr.affectedCategories.includes(targetCategory))
    );

    systemLines.push(
      '',
      `PERFIL LINGUÍSTICO OBRIGATÓRIO: ${profile.name}${profile.alternativeName ? ` (${profile.alternativeName})` : ''}`,
      `- Cultura / Região associada: ${profile.associatedCulture}`,
      `- Descrição fonética: ${profile.description}`,
      `- Referências de inspiração real: ${profile.realInspirations} (Grau de influência fonética: ${profile.influenceDegree}%)`,
      `- Sonoridade predominante: ${r.soundTone}`,
      `- Vogais PERMITIDAS: [${r.vowels.join(', ')}]`,
      `- Vogais PROIBIDAS (NUNCA USE): [${r.forbiddenVowels.length > 0 ? r.forbiddenVowels.join(', ') : 'nenhuma'}]`,
      `- Sequências vocálicas / ditongos autorizados: [${[...(r.vowelSequences || []), ...(r.diphthongs || [])].join(', ')}]`,
      `- Consoantes PERMITIDAS: [${r.consonants.join(', ')}]`,
      `- Consoantes PROIBIDAS (NUNCA USE EM NENHUMA POSIÇÃO): [${r.forbiddenConsonants.length > 0 ? r.forbiddenConsonants.join(', ') : 'nenhuma'}]`,
      `- Encontros consonantais PERMITIDOS: [${r.permittedClusters.join(', ')}]`,
      `- Encontros consonantais PROIBIDOS (nem no início, nem entre sílabas, nem no fim): [${r.forbiddenClusters.join(', ')}]`,
      `- Estruturas silábicas válidas: [${r.syllableStructures.join(', ')}]`,
      `- Limite de sílabas por raiz lexical: mínimo ${r.minSyllables}, máximo ${Math.max(r.maxSyllables, r.minSyllables)}`,
      `- Padrão de acentuação tônica: ${r.stressPattern} (não adicione acentos gráficos aleatórios em múltiplas sílabas; use acento gráfico apenas se a vogal acentuada pertencer às vogais permitidas do perfil)`,
      `- Duplicação de letras iguais (ex: ll, aa, nn): ${r.allowDoubleLetters ? 'PERMITIDA (apenas quando natural ao perfil)' : 'ESTRITAMENTE PROIBIDA (nunca duplique letras consecutivas como ll, ss, nn, aa, ee)'}`,
      `- Uso de hífens (-): ${r.allowHyphens ? 'Permitido em compostos' : 'ESTRITAMENTE PROIBIDO (nunca use hífen)'}`,
      `- Uso de apóstrofos ('): ${r.allowApostrophes ? 'Permitido com parcimônia em fronteira silábica' : 'ESTRITAMENTE PROIBIDO (nunca use apóstrofo)'}`,
      `- Terminações a evitar: [${(r.avoidEndings || []).join(', ') || 'nenhuma'}]`,
      `- Prefixos tradicionais de referência: [${(r.prefixes || []).join(', ') || 'nenhum'}]`,
      `- Sufixos/terminações de referência: [${[...(r.suffixes || []), ...(r.endings || [])].join(', ') || 'nenhum'}]`,
      `- Exemplos aprovados do perfil (apenas referência sonora, NÃO repita estes nomes): [${(r.approvedExamples || []).join(', ')}]`
    );

    if (profile.id === 'kuun-juuret') {
      systemLines.push(
        '- Harmonia vocálica uraliana obrigatória: não misture vogais posteriores (a, o, u) com vogais anteriores trema (ä, ö) na mesma raiz simples.'
      );
    }

    if (activeCustomRules.length > 0) {
      systemLines.push('', 'REGRAS PERSONALIZADAS ATIVAS (VALIDADAS AUTOMATICAMENTE SOBRE O NOME INTEIRO):');
      for (const cr of activeCustomRules) {
        systemLines.push(`- ${describeCustomRule(cr)}`);
      }
    }
  }

  if (filters) {
    const filterNotes: string[] = [];
    if (filters.requiredLetters?.trim()) {
      filterNotes.push(`Letras obrigatórias exigidas pelo usuário: ${filters.requiredLetters}`);
    }
    if (filters.excludedLetters?.trim()) {
      filterNotes.push(`Letras excluídas pelo usuário (proibidas): ${filters.excludedLetters}`);
    }
    if (filters.customPrefix?.trim()) {
      filterNotes.push(`Deve iniciar obrigatoriamente com: "${filters.customPrefix.trim()}"`);
    }
    if (filters.customSuffix?.trim()) {
      filterNotes.push(`Deve terminar obrigatoriamente com: "${filters.customSuffix.trim()}"`);
    }
    if (filters.syllableCount && filters.syllableCount !== 'qualquer') {
      filterNotes.push(`Contagem exata de sílabas desejada: ${filters.syllableCount}`);
    }
    if (filterNotes.length > 0) {
      systemLines.push('', 'FILTROS ADICIONAIS DA SESSÃO:', ...filterNotes.map((fn) => `- ${fn}`));
    }
  }

  const userLines: string[] = [
    `Pedido do autor: "${promptText}"`,
    `Categoria alvo: ${targetCategory}${subCategory ? ` (${subCategory})` : ''}`,
    `Quantidade exata de nomes originais solicitada: ${count}`,
    `Instrução de lote: preencha o array "results" com exatamente ${count} nomes distintos entre si e significados breves.`,
  ];

  if (alreadyAcceptedNames && alreadyAcceptedNames.length > 0) {
    userLines.push(
      '',
      'COMPLEMENTO DE LOTE OBRIGATÓRIO:',
      `Os seguintes nomes já foram aceitos e NÃO podem ser repetidos nem copiados com alterações mínimas: [${alreadyAcceptedNames.join(', ')}]`,
      `Gere agora EXATAMENTE ${count} NOVOS nomes completamente inéditos para completar o lote.`
    );
  }

  if (retryFeedback && retryFeedback.length > 0) {
    userLines.push(
      '',
      'ATENÇÃO — CORREÇÃO FONOTÁTICA OBRIGATÓRIA:',
      'Na tentativa anterior, os seguintes candidatos foram REJEITADOS pelo validador fonológico determinístico por violarem regras do perfil:',
      ...retryFeedback.slice(0, 6).map(
        (rej) => `- "${rej.candidate}" -> Rejeitado por [${rej.violations.map((v) => `${v.ruleName}: ${v.reason}`).join('; ')}]`
      ),
      `Gere agora ${count} NOVOS nomes completamente distintos que obedeçam 100% ao inventário de vogais/consoantes, clusters, sílabas e regras personalizadas sem cometer essas violações.`
    );
  }

  return {
    systemInstruction: systemLines.join('\n'),
    userMessage: userLines.join('\n'),
  };
}

const RESPONSE_SCHEMA = buildFreeformResponseSchema(5);

function classifyUpstreamError(err: unknown, apiKey?: string): NomenAiServiceError {
  if (err instanceof NomenAiServiceError) {
    return err;
  }

  const rawMessage = err instanceof Error ? err.message : String(err || 'Erro desconhecido');
  const safeMessage = sanitizeSecretFromMessage(rawMessage, apiKey);
  const lower = safeMessage.toLowerCase();
  const errName = (err as any)?.name || '';
  const statusHint = (err as any)?.status || (err as any)?.statusCode || (err as any)?.code;

  if (
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    lower.includes('tempo limite') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('gemini_timeout') ||
    lower.includes('this operation was aborted') ||
    statusHint === 504 ||
    statusHint === 408 ||
    statusHint === 'ETIMEDOUT' ||
    statusHint === 'UND_ERR_HEADERS_TIMEOUT' ||
    statusHint === 'UND_ERR_BODY_TIMEOUT'
  ) {
    return new NomenAiServiceError(
      504,
      'TIMEOUT',
      'A consulta à API Gemini excedeu o tempo limite de resposta configurado no servidor. Tente novamente ou reduza a quantidade solicitada.'
    );
  }

  if (
    statusHint === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthenticated') ||
    (statusHint === 403 && (lower.includes('key') || lower.includes('permission_denied') || lower.includes('credential')))
  ) {
    return new NomenAiServiceError(
      401,
      'INVALID_API_KEY',
      'A chave GEMINI_API_KEY configurada no servidor foi recusada pela API Gemini (inválida ou sem permissão).'
    );
  }

  if (
    statusHint === 404 ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('model not found') ||
    lower.includes('not supported for generatecontent')
  ) {
    return new NomenAiServiceError(
      404,
      'MODEL_UNAVAILABLE',
      'O modelo Gemini configurado não está disponível ou não é compatível com generateContent.'
    );
  }

  if (
    statusHint === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return new NomenAiServiceError(
      429,
      'QUOTA_EXCEEDED',
      'O limite de requisições ou cota da API Gemini foi atingido no momento. Aguarde alguns instantes antes de tentar novamente.'
    );
  }

  if (
    statusHint === 503 ||
    lower.includes('experiencing high demand') ||
    lower.includes('"code":503') ||
    lower.includes('"status":"unavailable"')
  ) {
    return new NomenAiServiceError(
      503,
      'UPSTREAM_UNAVAILABLE',
      'O modelo Gemini está temporariamente sobrecarregado (alta demanda no serviço da Google). Aguarde alguns instantes e tente novamente.'
    );
  }

  return new NomenAiServiceError(
    502,
    'UPSTREAM_UNAVAILABLE',
    `Não foi possível concluir a comunicação com o serviço Gemini (${safeMessage.slice(0, 160)}).`
  );
}

function isTransientHighDemandError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  const statusHint = (err as any)?.status || (err as any)?.statusCode || (err as any)?.code;
  return (
    statusHint === 503 ||
    raw.includes('experiencing high demand') ||
    raw.includes('"code":503') ||
    raw.includes('"status":"unavailable"')
  );
}

function parseJsonObjectOrArray(rawText: string | undefined): any {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    throw new NomenAiServiceError(
      502,
      'INVALID_MODEL_RESPONSE',
      'O modelo Gemini retornou uma resposta vazia.'
    );
  }

  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt extracting outermost JSON object/array if model included brief commentary
    const firstObj = cleaned.indexOf('{');
    const lastObj = cleaned.lastIndexOf('}');
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(cleaned.slice(firstObj, lastObj + 1));
      } catch {
        // fall through
      }
    }
    const firstArr = cleaned.indexOf('[');
    const lastArr = cleaned.lastIndexOf(']');
    if (firstArr !== -1 && lastArr > firstArr) {
      try {
        return JSON.parse(cleaned.slice(firstArr, lastArr + 1));
      } catch {
        // fall through
      }
    }
    throw new NomenAiServiceError(
      502,
      'INVALID_MODEL_RESPONSE',
      'O modelo Gemini retornou um conteúdo que não pôde ser interpretado como JSON válido.'
    );
  }
}

function parseModelJson(rawText: string | undefined): Array<Record<string, any>> {
  const parsed = parseJsonObjectOrArray(rawText);

  const list = Array.isArray(parsed) ? parsed : parsed?.results;
  if (!Array.isArray(list) || list.length === 0) {
    throw new NomenAiServiceError(
      502,
      'INVALID_MODEL_RESPONSE',
      'A resposta JSON do modelo Gemini não contém uma lista válida de nomes em "results".'
    );
  }

  const validStructureItems = list.filter(
    (item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim().length > 0
  );

  if (validStructureItems.length === 0) {
    throw new NomenAiServiceError(
      502,
      'INVALID_MODEL_RESPONSE',
      'Os itens retornados pelo modelo Gemini não possuem o campo obrigatório "name".'
    );
  }

  return validStructureItems;
}

type GeminiBackendClient =
  | { kind: 'models'; client: GeminiGenerateContentLike }
  | { kind: 'interactions'; client: GeminiInteractionsLike };

async function callModelWithTimeout(
  backend: GeminiBackendClient,
  primaryModel: string,
  _allowFlashAliasFallback: boolean,
  userMessage: string,
  systemInstruction: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
  schema: Record<string, any> = RESPONSE_SCHEMA,
  maxOutputTokens?: number
): Promise<{ rawText: string | undefined; usedModel: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let didTimeout = false;
  const abortController = new AbortController();

  const onExternalAbort = () => {
    abortController.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      abortController.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutError = new NomenAiServiceError(
    504,
    'TIMEOUT',
    `A consulta à API Gemini excedeu o tempo limite configurado no servidor (${Math.round(timeoutMs / 1000)}s).`
  );

  try {
    let generatePromise: Promise<{ text?: string }>;

    if (backend.kind === 'interactions') {
      const generationConfig: Record<string, any> = {};
      if (typeof maxOutputTokens === 'number' && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
        generationConfig.max_output_tokens = Math.round(maxOutputTokens);
      }
      if (primaryModel === 'gemini-3.5-flash-lite') {
        generationConfig.thinking_level = 'minimal';
      } else if (primaryModel.startsWith('gemini-3') || primaryModel.startsWith('gemini-4')) {
        generationConfig.thinking_level = 'low';
      }

      generatePromise = backend.client
        .create(
          {
            model: primaryModel,
            input: userMessage,
            system_instruction: systemInstruction,
            ...(Object.keys(generationConfig).length > 0 ? { generation_config: generationConfig } : {}),
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: toInteractionsJsonSchema(schema),
            },
            store: false,
          },
          {
            signal: abortController.signal,
            timeout: Math.max(MIN_SDK_HTTP_DEADLINE_MS, timeoutMs),
          }
        )
        .then((res) => ({ text: res?.output_text }));
    } else {
      const config: Record<string, any> = {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: schema,
        abortSignal: abortController.signal,
        httpOptions: {
          timeout: Math.max(MIN_SDK_HTTP_DEADLINE_MS, timeoutMs),
          retryOptions: {
            attempts: 1,
          },
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      };

      if (typeof maxOutputTokens === 'number' && Number.isFinite(maxOutputTokens) && maxOutputTokens > 0) {
        config.maxOutputTokens = Math.round(maxOutputTokens);
      }

      // Modelos Gemini 4 rejeitam/desaconselham parâmetros legados como temperature/topP/topK
      if (!primaryModel.startsWith('gemini-4')) {
        config.temperature = 0.85;
      }

      if (primaryModel.startsWith('gemini-3') || primaryModel.startsWith('gemini-4')) {
        config.thinkingConfig = {
          thinkingLevel: primaryModel === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
        };
      }

      generatePromise = backend.client.generateContent({
        model: primaryModel,
        contents: userMessage,
        config,
      });
    }

    // Evita unhandled rejection caso o timeout vença a corrida e o fetch subjacente seja abortado logo depois
    generatePromise.catch(() => {});

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        didTimeout = true;
        reject(timeoutError);
        abortController.abort();
      }, timeoutMs);
    });

    const response = await Promise.race([generatePromise, timeoutPromise]);
    return { rawText: response?.text, usedModel: primaryModel };
  } catch (err) {
    if (didTimeout) {
      throw timeoutError;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function createBackendClient(
  apiKey: string,
  totalTimeoutMs: number,
  serviceConfig: NomenServiceConfig
): GeminiBackendClient {
  if (serviceConfig.modelsClientFactory) {
    return { kind: 'models', client: serviceConfig.modelsClientFactory(apiKey.trim()) };
  }
  if (serviceConfig.interactionsClientFactory) {
    return { kind: 'interactions', client: serviceConfig.interactionsClientFactory(apiKey.trim()) };
  }
  const ai = new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      timeout: Math.max(MIN_SDK_HTTP_DEADLINE_MS, totalTimeoutMs),
      retryOptions: {
        attempts: 1,
      },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return {
    kind: 'interactions',
    client: ai.interactions as unknown as GeminiInteractionsLike,
  };
}

export async function generateFreeformWithGemini(
  payload: FreeformAiRequestPayload,
  serviceConfig: NomenServiceConfig = {}
): Promise<FreeformAiResponsePayload> {
  const promptText = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (!promptText) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'Informe uma descrição ou pedido válido antes de solicitar geração com IA.'
    );
  }

  if (promptText.length > 2000) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'O pedido excede o tamanho máximo permitido de 2000 caracteres.'
    );
  }

  const getApiKey = serviceConfig.getApiKey || (() => process.env.GEMINI_API_KEY);
  const apiKey = getApiKey();

  if (!isConfiguredApiKey(apiKey)) {
    throw new NomenAiServiceError(
      503,
      'MISSING_API_KEY',
      'A chave GEMINI_API_KEY não está configurada no servidor. Defina GEMINI_API_KEY no arquivo .env (ou no painel Secrets) e reinicie o servidor.'
    );
  }

  const model = resolveGeminiModel(serviceConfig.getModel);

  const totalTimeoutMs = serviceConfig.getTimeoutMs
    ? resolveGeminiTimeoutMs(serviceConfig.getTimeoutMs())
    : resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);

  const requestedCount = resolveFreeformCount(payload.count);
  const targetCategory = normalizeCategory(payload.category, promptText);
  const activeProfile = resolveProfileForRequest(payload, promptText);
  const effectiveFilters: Partial<GenerationFilterState> = payload.filters || {};

  const backend = createBackendClient(apiKey, totalTimeoutMs, serviceConfig);

  const startTime = Date.now();
  const accepted: GeneratedName[] = [];
  const rejectedLogs: RejectedCandidateLog[] = [];
  const seenNormalized = new Set<string>();
  const approvedExampleLower = new Set(
    (activeProfile?.rules.approvedExamples || []).map((ex) => ex.toLowerCase().trim())
  );

  const normalizeKey = (rawName: string) =>
    rawName
      .trim()
      .toLowerCase()
      .replace(/\s+/g, ' ');

  const evaluateBatch = (rawItems: Array<Record<string, any>>) => {
    for (const raw of rawItems) {
      if (accepted.length >= requestedCount) break;
      const candidateName = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
      if (!candidateName) continue;

      const normalizedKey = normalizeKey(candidateName);
      if (seenNormalized.has(normalizedKey)) continue;

      if (approvedExampleLower.has(normalizedKey)) {
        rejectedLogs.push({
          candidate: candidateName,
          violations: [
            {
              ruleId: 'no_verbatim_example',
              ruleName: 'Originalidade diante dos exemplos',
              ruleCategory: 'ortografia',
              reason: `"${candidateName}" já consta como exemplo de referência do perfil e não pode ser repetido como criação inédita.`,
            },
          ],
        });
        continue;
      }

      if (activeProfile) {
        const validation = validateNameDetailed(
          candidateName,
          activeProfile,
          effectiveFilters,
          targetCategory,
          { mode: 'ai' }
        );
        if (!validation.valid) {
          rejectedLogs.push({
            candidate: candidateName,
            violations: validation.violations,
          });
          continue;
        }
      }

      seenNormalized.add(normalizedKey);

      const itemCatRaw = typeof raw.category === 'string' ? raw.category.toLowerCase().trim() : '';
      const resolvedItemCat: Category = VALID_CATEGORIES.includes(itemCatRaw as Category)
        ? (itemCatRaw as Category)
        : targetCategory;

      const computedIpa = activeProfile
        ? generateDetailedIPA(candidateName, activeProfile).ipa
        : '';
      const rawPron = typeof raw.pronunciation === 'string' ? raw.pronunciation.trim() : '';
      const finalPronunciation =
        rawPron && rawPron.startsWith('/') ? rawPron : computedIpa || rawPron;

      const rawMeaning = typeof raw.meaning === 'string' ? raw.meaning.trim() : '';
      const formattedMeaning = rawMeaning
        ? rawMeaning.toLowerCase().includes('sugestão') || rawMeaning.toLowerCase().includes('ficcional')
          ? rawMeaning
          : `Sugestão interpretativa ficcional: ${rawMeaning}`
        : `Sugestão interpretativa ficcional associada à tradição de ${activeProfile?.name || 'criação livre'}.`;

      accepted.push({
        id: 'ai_' + Math.random().toString(36).substring(2, 10),
        name: candidateName,
        category: resolvedItemCat,
        subCategory:
          (typeof raw.subCategory === 'string' && raw.subCategory.trim()) ||
          payload.subCategory ||
          'Criação com IA',
        linguisticOrigin:
          activeProfile?.name ||
          (typeof raw.linguisticOrigin === 'string' && raw.linguisticOrigin.trim()) ||
          'Criação Livre',
        profileId: activeProfile?.id,
        pronunciation: finalPronunciation,
        meaning: formattedMeaning,
        notes:
          (typeof raw.notes === 'string' && raw.notes.trim()) ||
          `Síntese contextual via IA Gemini (${model}) · Pedido: "${promptText}"`,
        generationSource: 'ia_gemini',
        createdAt: new Date().toISOString(),
      });
    }
  };

  const explicitConfiguredModel = (
    serviceConfig.getModel ? serviceConfig.getModel() : process.env.GEMINI_MODEL
  )?.trim();
  const allowFlashAliasFallback = !explicitConfiguredModel && !serviceConfig.modelsClientFactory;
  let effectiveModelUsed = model;
  let retried = false;

  const runModelCall = async (
    userMsg: string,
    sysInstr: string,
    budgetMs: number,
    schema: Record<string, any>,
    maxTokens: number
  ) => {
    const attemptStart = Date.now();
    try {
      return await callModelWithTimeout(
        backend,
        effectiveModelUsed,
        allowFlashAliasFallback,
        userMsg,
        sysInstr,
        budgetMs,
        serviceConfig.abortSignal,
        schema,
        maxTokens
      );
    } catch (firstErr) {
      const usedMs = Date.now() - attemptStart;
      const leftMs = budgetMs - usedMs;
      if (
        isTransientHighDemandError(firstErr) &&
        leftMs > 6000 &&
        !serviceConfig.abortSignal?.aborted
      ) {
        await new Promise((r) => setTimeout(r, 600));
        return await callModelWithTimeout(
          backend,
          effectiveModelUsed,
          allowFlashAliasFallback,
          userMsg,
          sysInstr,
          Math.max(1000, budgetMs - (Date.now() - attemptStart)),
          serviceConfig.abortSignal,
          schema,
          maxTokens
        );
      }
      throw firstErr;
    }
  };

  try {
    const initialAskCount = requestedCount;
    const { systemInstruction, userMessage } = buildContextualPrompts(
      promptText,
      initialAskCount,
      targetCategory,
      payload.subCategory,
      activeProfile,
      effectiveFilters
    );

    const { rawText, usedModel } = await runModelCall(
      userMessage,
      systemInstruction,
      totalTimeoutMs,
      buildFreeformResponseSchema(initialAskCount, Boolean(activeProfile)),
      resolveFreeformMaxOutputTokens(initialAskCount)
    );
    effectiveModelUsed = usedModel;
    const firstBatch = parseModelJson(rawText);
    evaluateBatch(firstBatch);

    // No máximo 1 chamada complementar limitada caso ainda faltem nomes válidos após a primeira resposta (seja por rejeições ou lote incompleto)
    const elapsedMs = Date.now() - startTime;
    const remainingMs = totalTimeoutMs - elapsedMs;
    if (
      accepted.length < requestedCount &&
      remainingMs > 1800 &&
      !serviceConfig.abortSignal?.aborted
    ) {
      retried = true;
      const missingCount = requestedCount - accepted.length;
      const complementBuffer =
        activeProfile && missingCount >= 1
          ? Math.min(4, Math.max(2, Math.ceil(missingCount * 0.5)))
          : 0;
      const complementAskCount = Math.min(50, missingCount + complementBuffer);
      const retryPrompts = buildContextualPrompts(
        promptText,
        complementAskCount,
        targetCategory,
        payload.subCategory,
        activeProfile,
        effectiveFilters,
        rejectedLogs,
        accepted.map((item) => item.name)
      );

      try {
        const retryCall = await runModelCall(
          retryPrompts.userMessage,
          retryPrompts.systemInstruction,
          remainingMs,
          buildFreeformResponseSchema(complementAskCount, Boolean(activeProfile)),
          resolveFreeformMaxOutputTokens(complementAskCount)
        );
        effectiveModelUsed = retryCall.usedModel;
        const retryBatch = parseModelJson(retryCall.rawText);
        evaluateBatch(retryBatch);
      } catch (retryErr) {
        // Se já houver nomes válidos aceitos na primeira chamada, preserva-os; caso contrário propaga o erro
        if (accepted.length === 0) {
          throw retryErr;
        }
      }
    }
  } catch (err) {
    throw classifyUpstreamError(err, apiKey);
  }

  if (accepted.length === 0) {
    throw new NomenAiServiceError(
      422,
      'VALIDATION_FAILED',
      `Os nomes sugeridos pelo modelo violaram as regras fonotáticas obrigatórias do perfil "${activeProfile?.name || 'selecionado'}". Nenhum resultado inválido foi exibido.`,
      rejectedLogs.slice(0, 10)
    );
  }

  const finalResults = accepted.slice(0, requestedCount);

  return {
    ok: true,
    source: 'ia_gemini',
    model: effectiveModelUsed,
    profileUsed: activeProfile?.name || null,
    requestedCount,
    returnedCount: finalResults.length,
    results: finalResults,
    validationSummary: {
      accepted: finalResults.length,
      rejectedByRules: rejectedLogs.length,
      retried,
      rejections: rejectedLogs.slice(0, 8),
    },
  };
}

const PROFILE_RULES_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    alternativeName: { type: Type.STRING },
    associatedCulture: { type: Type.STRING },
    description: { type: Type.STRING },
    realInspirations: { type: Type.STRING },
    influenceDegree: { type: Type.INTEGER },
    fictionalOrigin: { type: Type.STRING },
    evolutionNotes: { type: Type.STRING },
    historicalPeriod: { type: Type.STRING },
    allowedCategories: { type: Type.ARRAY, items: { type: Type.STRING } },
    rules: {
      type: Type.OBJECT,
      properties: {
        vowels: { type: Type.ARRAY, items: { type: Type.STRING } },
        forbiddenVowels: { type: Type.ARRAY, items: { type: Type.STRING } },
        predominantVowels: { type: Type.ARRAY, items: { type: Type.STRING } },
        vowelSequences: { type: Type.ARRAY, items: { type: Type.STRING } },
        diphthongs: { type: Type.ARRAY, items: { type: Type.STRING } },
        consonants: { type: Type.ARRAY, items: { type: Type.STRING } },
        forbiddenConsonants: { type: Type.ARRAY, items: { type: Type.STRING } },
        predominantConsonants: { type: Type.ARRAY, items: { type: Type.STRING } },
        permittedClusters: { type: Type.ARRAY, items: { type: Type.STRING } },
        forbiddenClusters: { type: Type.ARRAY, items: { type: Type.STRING } },
        syllableStructures: { type: Type.ARRAY, items: { type: Type.STRING } },
        minSyllables: { type: Type.INTEGER },
        maxSyllables: { type: Type.INTEGER },
        stressPattern: { type: Type.STRING },
        allowDoubleLetters: { type: Type.BOOLEAN },
        allowHyphens: { type: Type.BOOLEAN },
        allowApostrophes: { type: Type.BOOLEAN },
        prefixes: { type: Type.ARRAY, items: { type: Type.STRING } },
        suffixes: { type: Type.ARRAY, items: { type: Type.STRING } },
        endings: { type: Type.ARRAY, items: { type: Type.STRING } },
        avoidEndings: { type: Type.ARRAY, items: { type: Type.STRING } },
        soundTone: { type: Type.STRING },
        approvedExamples: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['vowels', 'consonants', 'syllableStructures', 'minSyllables', 'maxSyllables', 'stressPattern', 'soundTone'],
    },
    customRules: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          conditionType: { type: Type.STRING },
          conditionValue: { type: Type.STRING },
          affectedCategories: { type: Type.ARRAY, items: { type: Type.STRING } },
          priority: { type: Type.INTEGER },
          isActive: { type: Type.BOOLEAN },
        },
        required: ['name', 'conditionType'],
      },
    },
    evolutionRationale: { type: Type.STRING },
  },
  required: ['name', 'description', 'rules'],
};

function buildProfileRulesPrompts(
  promptText: string,
  mode: ProfileRulesAiMode,
  referenceProfile: LinguisticProfile | null
): { systemInstruction: string; userMessage: string } {
  const systemLines: string[] = [
    'Você é um linguista histórico e arquiteto fonológico do laboratório NOMEN (Story Codex).',
    'Sua tarefa é projetar, refinar ou evoluir historicamente um conjunto completo e coerente de regras linguísticas para o motor fonotático do NOMEN.',
    '',
    'REGRAS TÉCNICAS DO MOTOR NOMEN:',
    '1. vowels e consonants devem conter apenas grafemas individuais ou dígrafos válidos (ex: a, e, i, o, u, ä, ë, ï, ö, ü, á, é; l, m, n, r, s, š, ž, th, ch, kh).',
    '2. Nunca inclua o mesmo fonema em permitted e forbidden (vowels vs forbiddenVowels, consonants vs forbiddenConsonants, permittedClusters vs forbiddenClusters).',
    '3. syllableStructures deve conter apenas templates válidos usando C e V com pelo menos um V (ex: CV, CVC, V, VC, CCV, CCVC, CVV).',
    '4. stressPattern deve ser exatamente um de: "oxitona", "paroxitona", "proparoxitona", "livre".',
    '5. minSyllables >= 1 e maxSyllables >= minSyllables (recomendado entre 1 e 5).',
    '6. soundTone pode ser "suave", "neutra", "marcante", "aspera" ou um descritor conciso (ex: "sibilante", "lírica", "gutural").',
    '7. customRules.conditionType deve usar somente: "no_double_consonants_end", "noble_vowel_ending", "forbidden_starts", "syllable_limit", "letter_ban", "category_suffix", "custom_regex".',
    '8. Crie exemplos reais em approvedExamples que sigam estritamente as próprias vogais, consoantes e sílabas propostas.',
    '9. allowedCategories deve usar somente: "personagens", "sobrenomes", "lugares", "nacoes", "astronomia", "especies", "criaturas", "organizacoes", "religioes".',
  ];

  const userLines: string[] = [];
  if (mode === 'evolve' && referenceProfile) {
    systemLines.push(
      '',
      'MODO EVOLUÇÃO LINGUÍSTICA DIACRÔNICA:',
      'Você está derivando uma LÍNGUA DESCENDENTE a partir de um idioma ancestral existente.',
      '- Preserve traços estruturais da língua-mãe quando fizer sentido histórico, mas aplique mudanças diacrônicas coerentes (ex: mutação vocálica, lenição/sonorização de consoantes, perda ou surgimento de clusters, mudança na acentuação, novos sufixos/terminações).',
      '- Documente claramente no campo "evolutionNotes" e em "evolutionRationale" o que foi preservado, modificado, perdido ou introduzido em relação ao ancestral.'
    );
    userLines.push(
      `LÍNGUA ANCESTRAL DE REFERÊNCIA: ${referenceProfile.name}`,
      JSON.stringify(
        {
          name: referenceProfile.name,
          associatedCulture: referenceProfile.associatedCulture,
          description: referenceProfile.description,
          realInspirations: referenceProfile.realInspirations,
          rules: referenceProfile.rules,
          customRules: referenceProfile.customRules,
        },
        null,
        2
      ),
      '',
      `Direção evolutiva solicitada pelo autor: "${promptText}"`
    );
  } else if (mode === 'modify' && referenceProfile) {
    systemLines.push(
      '',
      'MODO EXPANSÃO / REFINAMENTO DE PERFIL EXISTENTE:',
      'Você está ajustando ou expandindo um perfil linguístico existente mantendo sua identidade base, salvo onde o pedido do autor solicitar alterações.'
    );
    userLines.push(
      `PERFIL ATUAL DE REFERÊNCIA: ${referenceProfile.name}`,
      JSON.stringify(
        {
          name: referenceProfile.name,
          associatedCulture: referenceProfile.associatedCulture,
          description: referenceProfile.description,
          realInspirations: referenceProfile.realInspirations,
          rules: referenceProfile.rules,
          customRules: referenceProfile.customRules,
        },
        null,
        2
      ),
      '',
      `Ajustes e expansões solicitados pelo autor: "${promptText}"`
    );
  } else {
    userLines.push(
      'MODO CRIAÇÃO DE NOVA IDENTIDADE LINGUÍSTICA:',
      `Descrição e estética desejada pelo autor: "${promptText}"`
    );
  }

  return {
    systemInstruction: systemLines.join('\n'),
    userMessage: userLines.join('\n'),
  };
}

export async function generateProfileRulesWithGemini(
  payload: ProfileRulesAiRequestPayload,
  serviceConfig: NomenServiceConfig = {}
): Promise<ProfileRulesAiResponsePayload> {
  const promptText = typeof payload?.prompt === 'string' ? payload.prompt.trim() : '';
  if (!promptText) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'Descreva a estética linguística ou evolução desejada antes de gerar regras com IA.'
    );
  }
  if (promptText.length > 2500) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'A descrição excede o limite de 2500 caracteres.'
    );
  }

  const mode: ProfileRulesAiMode =
    payload.mode === 'modify' || payload.mode === 'evolve' ? payload.mode : 'new';

  let referenceProfile: LinguisticProfile | null =
    payload.referenceProfile && payload.referenceProfile.rules
      ? payload.referenceProfile
      : null;
  if (!referenceProfile && payload.referenceProfileId) {
    referenceProfile =
      INITIAL_PROFILES.find((p) => p.id === payload.referenceProfileId) || null;
  }

  if ((mode === 'modify' || mode === 'evolve') && !referenceProfile) {
    throw new NomenAiServiceError(
      400,
      'INVALID_REQUEST',
      'Selecione um perfil de referência existente para modificar ou evoluir.'
    );
  }

  const getApiKey = serviceConfig.getApiKey || (() => process.env.GEMINI_API_KEY);
  const apiKey = getApiKey();
  if (!isConfiguredApiKey(apiKey)) {
    throw new NomenAiServiceError(
      503,
      'MISSING_API_KEY',
      'A chave GEMINI_API_KEY não está configurada no servidor. Defina GEMINI_API_KEY no arquivo .env (ou no painel Secrets) e reinicie o servidor.'
    );
  }

  const model = resolveGeminiModel(serviceConfig.getModel);

  const totalTimeoutMs = serviceConfig.getTimeoutMs
    ? resolveGeminiTimeoutMs(serviceConfig.getTimeoutMs())
    : resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);

  const backend = createBackendClient(apiKey, totalTimeoutMs, serviceConfig);

  const { systemInstruction, userMessage } = buildProfileRulesPrompts(
    promptText,
    mode,
    referenceProfile
  );

  let rawResponseText: string | undefined;
  let usedModel = model;
  try {
    const res = await callModelWithTimeout(
      backend,
      model,
      false,
      userMessage,
      systemInstruction,
      totalTimeoutMs,
      serviceConfig.abortSignal,
      PROFILE_RULES_RESPONSE_SCHEMA
    );
    rawResponseText = res.rawText;
    usedModel = res.usedModel;
  } catch (err) {
    throw classifyUpstreamError(err, apiKey);
  }

  const parsed = parseJsonObjectOrArray(rawResponseText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !parsed.rules) {
    throw new NomenAiServiceError(
      502,
      'INVALID_MODEL_RESPONSE',
      'A resposta do modelo Gemini não retornou a estrutura esperada de regras linguísticas ("rules").'
    );
  }

  const profile = normalizeAiProfileProposal(parsed, mode, referenceProfile);
  const validation = validateProfileRules(profile);
  const evolutionAnalysis = analyzeProfileEvolution(
    referenceProfile,
    profile,
    typeof parsed.evolutionRationale === 'string' ? parsed.evolutionRationale.trim() : undefined
  );

  return {
    ok: true,
    source: 'ia_gemini',
    model: usedModel,
    mode,
    proposal: {
      profile,
      evolutionAnalysis,
      validation,
      sampleNames: validation.sampleNames,
    },
  };
}

export function createNomenApiRouter(serviceConfig: NomenServiceConfig = {}): Router {
  const router = Router();

  router.get('/status', (_req: Request, res: Response) => {
    const getApiKey = serviceConfig.getApiKey || (() => process.env.GEMINI_API_KEY);
    const keyConfigured = isConfiguredApiKey(getApiKey());
    const model = resolveGeminiModel(serviceConfig.getModel);
    const serverTimeoutMs = serviceConfig.getTimeoutMs
      ? resolveGeminiTimeoutMs(serviceConfig.getTimeoutMs())
      : resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);

    res.json({
      ok: true,
      serverOnline: true,
      aiAvailable: keyConfigured,
      reasonCode: keyConfigured ? undefined : 'MISSING_API_KEY',
      model,
      serverTimeoutMs,
      recommendedClientTimeoutMs: serverTimeoutMs + CLIENT_TIMEOUT_BUFFER_MS,
      environment: process.env.NODE_ENV || 'development',
    });
  });

  router.post('/generate-freeform', async (req: Request, res: Response) => {
    const effectiveTimeoutMs = serviceConfig.getTimeoutMs
      ? resolveGeminiTimeoutMs(serviceConfig.getTimeoutMs())
      : resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);

    const socketBudgetMs = Math.max(120000, effectiveTimeoutMs + 15000);
    req.setTimeout(socketBudgetMs);
    res.setTimeout(socketBudgetMs);

    const requestAbortController = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        requestAbortController.abort();
      }
    });

    try {
      const responsePayload = await generateFreeformWithGemini(req.body || {}, {
        ...serviceConfig,
        abortSignal: requestAbortController.signal,
      });
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      return res.status(200).json(responsePayload);
    } catch (err) {
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      const classified = classifyUpstreamError(
        err,
        serviceConfig.getApiKey ? serviceConfig.getApiKey() : process.env.GEMINI_API_KEY
      );
      return res.status(classified.statusCode).json({
        ok: false,
        code: classified.code,
        error: classified.message,
        ...(classified.rejections && classified.rejections.length > 0
          ? { rejections: classified.rejections }
          : {}),
      });
    }
  });

  router.post('/generate-profile-rules', async (req: Request, res: Response) => {
    const effectiveTimeoutMs = serviceConfig.getTimeoutMs
      ? resolveGeminiTimeoutMs(serviceConfig.getTimeoutMs())
      : resolveGeminiTimeoutMs(process.env.GEMINI_TIMEOUT_MS);

    const socketBudgetMs = Math.max(120000, effectiveTimeoutMs + 15000);
    req.setTimeout(socketBudgetMs);
    res.setTimeout(socketBudgetMs);

    const requestAbortController = new AbortController();
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
        requestAbortController.abort();
      }
    });

    try {
      const responsePayload = await generateProfileRulesWithGemini(req.body || {}, {
        ...serviceConfig,
        abortSignal: requestAbortController.signal,
      });
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      return res.status(200).json(responsePayload);
    } catch (err) {
      if (clientDisconnected || res.headersSent || res.writableEnded) return;
      const classified = classifyUpstreamError(
        err,
        serviceConfig.getApiKey ? serviceConfig.getApiKey() : process.env.GEMINI_API_KEY
      );
      return res.status(classified.statusCode).json({
        ok: false,
        code: classified.code,
        error: classified.message,
      });
    }
  });

  // Garante que nenhuma rota /api/* inexistente ou método inválido caia no fallback HTML do Vite/SPA
  router.use((req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      code: 'API_ROUTE_NOT_FOUND',
      error: `Rota de API não encontrada: ${req.method} /api${req.path}`,
    });
  });

  return router;
}

export function createNomenExpressApp(serviceConfig: NomenServiceConfig = {}) {
  const app = express();
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', (err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) {
      return next();
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      return res.status(413).json({
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'O corpo enviado para a API excede o limite permitido de 1 MB.',
      });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_REQUEST',
        error: 'O corpo enviado para a API não é um JSON válido.',
      });
    }
    return res.status(Number(err?.status) || 500).json({
      ok: false,
      code: 'INTERNAL_API_ERROR',
      error: err?.message || 'Erro interno ao processar a requisição da API.',
    });
  });
  app.use('/api', createNomenApiRouter(serviceConfig));
  app.use('/api', (req: express.Request, res: express.Response) => {
    res.status(404).json({
      ok: false,
      code: 'API_ROUTE_NOT_FOUND',
      error: `Rota de API não encontrada: ${req.method} ${req.originalUrl || req.path}`,
    });
  });
  return app;
}
