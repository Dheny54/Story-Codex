import {
  Category,
  CustomRule,
  GenerationFilterState,
  LinguisticProfile,
  PhoneticRules,
} from '../types/nomen';
import { LinguisticEngine } from './linguisticEngine';
import {
  containsNumericChar,
  isAlphabeticPhoneme,
  splitGraphemes,
  tokenizeWordUnits,
} from './phonotactics';

export type ValidationSeverity = 'critical' | 'warning' | 'recommendation';

export interface ProfileValidationIssue {
  id: string;
  severity: ValidationSeverity;
  title: string;
  detail: string;
  field?: string;
  suggestion?: string;
}

export interface ProfileValidationReport {
  valid: boolean;
  canApply: boolean;
  errors: string[];
  warnings: string[];
  recommendations: string[];
  issues: ProfileValidationIssue[];
  sampleNames: string[];
}

export interface ProfileEvolutionSummary {
  preservedTraits: string[];
  modifiedTraits: string[];
  removedTraits: string[];
  addedTraits: string[];
  rationale?: string;
}

const VALID_STRESS_PATTERNS = new Set(['oxitona', 'paroxitona', 'proparoxitona', 'livre']);
const VALID_CATEGORIES = new Set<Category>([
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
]);

const VALID_RULE_TYPES = new Set<CustomRule['conditionType']>([
  'no_double_consonants_end',
  'noble_vowel_ending',
  'forbidden_starts',
  'syllable_limit',
  'letter_ban',
  'category_suffix',
  'custom_regex',
]);

function normalizeTokenList(list: unknown, upper = false): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().normalize('NFC');
    const cleaned = upper ? normalized.toUpperCase() : normalized.toLowerCase();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

function normalizeDisplayList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().normalize('NFC');
    const key = cleaned.toLowerCase();
    if (!cleaned || seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

export function sanitizeCustomRules(rawRules: unknown): CustomRule[] {
  if (!Array.isArray(rawRules)) return [];
  const seenIds = new Set<string>();
  const out: CustomRule[] = [];

  rawRules.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const r = raw as Record<string, any>;
    const rawType = String(r.conditionType || '').trim() as CustomRule['conditionType'];
    if (!VALID_RULE_TYPES.has(rawType)) return;

    let id = String(r.id || '').trim() || `rule_ai_${idx + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${idx + 1}`;
    }
    seenIds.add(id);

    const affectedRaw = Array.isArray(r.affectedCategories) ? r.affectedCategories : [];
    const affectedCategories = affectedRaw
      .map((c: any) => String(c || '').trim().toLowerCase() as Category)
      .filter((c: Category) => VALID_CATEGORIES.has(c));

    out.push({
      id,
      name: String(r.name || 'Regra Fonológica').trim(),
      description: String(r.description || '').trim(),
      conditionType: rawType,
      conditionValue:
        r.conditionValue !== undefined && r.conditionValue !== null
          ? String(r.conditionValue).trim()
          : undefined,
      affectedCategories,
      priority: Number.isFinite(Number(r.priority)) ? Number(r.priority) : 1,
      isActive: r.isActive === undefined ? true : Boolean(r.isActive),
    });
  });

  return out;
}

/**
 * Computes a deterministic structural & phonological comparison between an ancestor profile and an evolved/modified profile.
 */
export function analyzeProfileEvolution(
  ancestor: LinguisticProfile | null | undefined,
  candidate: LinguisticProfile,
  aiRationale?: string
): ProfileEvolutionSummary {
  if (!ancestor) {
    return {
      preservedTraits: [],
      modifiedTraits: [],
      removedTraits: [],
      addedTraits: [
        `Inventário vocálico (${candidate.rules.vowels.join(', ')})`,
        `Estruturas silábicas (${candidate.rules.syllableStructures.join(', ')})`,
        `Sonoridade ${candidate.rules.soundTone}`,
      ],
      rationale: aiRationale,
    };
  }

  const preservedTraits: string[] = [];
  const modifiedTraits: string[] = [];
  const removedTraits: string[] = [];
  const addedTraits: string[] = [];

  const diffSet = (label: string, prevArr: string[], nextArr: string[]) => {
    const prevSet = new Set(prevArr.map((x) => x.toLowerCase()));
    const nextSet = new Set(nextArr.map((x) => x.toLowerCase()));
    const added = nextArr.filter((x) => !prevSet.has(x.toLowerCase()));
    const removed = prevArr.filter((x) => !nextSet.has(x.toLowerCase()));
    const kept = nextArr.filter((x) => prevSet.has(x.toLowerCase()));

    if (added.length === 0 && removed.length === 0) {
      if (kept.length > 0) {
        preservedTraits.push(`${label} mantidos: [${kept.join(', ')}]`);
      }
      return;
    }

    if (kept.length > 0) {
      preservedTraits.push(`${label} preservados: [${kept.join(', ')}]`);
    }
    if (added.length > 0) {
      addedTraits.push(`${label} adicionados: [${added.join(', ')}]`);
    }
    if (removed.length > 0) {
      removedTraits.push(`${label} removidos: [${removed.join(', ')}]`);
    }
  };

  diffSet('Vogais', ancestor.rules.vowels, candidate.rules.vowels);
  diffSet('Consoantes', ancestor.rules.consonants, candidate.rules.consonants);
  diffSet('Encontros permitidos', ancestor.rules.permittedClusters, candidate.rules.permittedClusters);
  diffSet('Estruturas silábicas', ancestor.rules.syllableStructures, candidate.rules.syllableStructures);

  if (ancestor.rules.stressPattern === candidate.rules.stressPattern) {
    preservedTraits.push(`Acentuação tônica (${candidate.rules.stressPattern})`);
  } else {
    modifiedTraits.push(
      `Acentuação tônica: ${ancestor.rules.stressPattern} → ${candidate.rules.stressPattern}`
    );
  }

  if (ancestor.rules.soundTone === candidate.rules.soundTone) {
    preservedTraits.push(`Sonoridade predominante (${candidate.rules.soundTone})`);
  } else {
    modifiedTraits.push(
      `Sonoridade predominante: ${ancestor.rules.soundTone} → ${candidate.rules.soundTone}`
    );
  }

  if (
    ancestor.rules.minSyllables !== candidate.rules.minSyllables ||
    ancestor.rules.maxSyllables !== candidate.rules.maxSyllables
  ) {
    modifiedTraits.push(
      `Extensão silábica: ${ancestor.rules.minSyllables}–${ancestor.rules.maxSyllables} → ${candidate.rules.minSyllables}–${candidate.rules.maxSyllables} sílabas`
    );
  } else {
    preservedTraits.push(
      `Extensão silábica (${candidate.rules.minSyllables}–${candidate.rules.maxSyllables} sílabas)`
    );
  }

  if (ancestor.rules.allowDoubleLetters !== candidate.rules.allowDoubleLetters) {
    modifiedTraits.push(
      `Duplicação de letras: ${ancestor.rules.allowDoubleLetters ? 'permitida' : 'proibida'} → ${
        candidate.rules.allowDoubleLetters ? 'permitida' : 'proibida'
      }`
    );
  }
  if (ancestor.rules.allowApostrophes !== candidate.rules.allowApostrophes) {
    modifiedTraits.push(
      `Pausas glotais (apóstrofo): ${ancestor.rules.allowApostrophes ? 'permitidas' : 'proibidas'} → ${
        candidate.rules.allowApostrophes ? 'permitidas' : 'proibidas'
      }`
    );
  }

  const prevRuleNames = new Set((ancestor.customRules || []).map((r) => r.name.toLowerCase()));
  const nextRuleNames = new Set((candidate.customRules || []).map((r) => r.name.toLowerCase()));
  for (const r of candidate.customRules || []) {
    if (!prevRuleNames.has(r.name.toLowerCase())) {
      addedTraits.push(`Regra fonológica: ${r.name}`);
    }
  }
  for (const r of ancestor.customRules || []) {
    if (!nextRuleNames.has(r.name.toLowerCase())) {
      removedTraits.push(`Regra removida: ${r.name}`);
    }
  }

  return {
    preservedTraits,
    modifiedTraits,
    removedTraits,
    addedTraits,
    rationale: aiRationale,
  };
}

/**
 * Normalizes a raw AI proposal or draft into a structurally clean LinguisticProfile compatible with NomenContext and backups.
 */
export function normalizeAiProfileProposal(
  raw: Record<string, any>,
  mode: 'new' | 'modify' | 'evolve',
  referenceProfile?: LinguisticProfile | null
): LinguisticProfile {
  const rawRules = (raw.rules && typeof raw.rules === 'object' ? raw.rules : raw) as Record<string, any>;
  const refRules = referenceProfile?.rules;

  const preserveOnModify = mode === 'modify' && Boolean(refRules);

  let vowels = normalizeTokenList(rawRules.vowels);
  if (vowels.length === 0) vowels = refRules?.vowels ? [...refRules.vowels] : ['a', 'e', 'i', 'o', 'u'];

  let forbiddenVowels =
    rawRules.forbiddenVowels === undefined && preserveOnModify
      ? [...(refRules?.forbiddenVowels || [])]
      : normalizeTokenList(rawRules.forbiddenVowels);
  const vowelSet = new Set(vowels);
  // If AI listed a vowel in both allowed and forbidden, remove from forbidden if vowels only came from fallback, or remove from vowels if present
  forbiddenVowels = forbiddenVowels.filter((v) => !vowelSet.has(v));

  let consonants = normalizeTokenList(rawRules.consonants);
  if (consonants.length === 0) {
    consonants = refRules?.consonants
      ? [...refRules.consonants]
      : ['l', 'm', 'n', 'r', 's', 't', 'v', 'd', 'k'];
  }
  const consSet = new Set(consonants);
  const forbiddenConsonants = (
    rawRules.forbiddenConsonants === undefined && preserveOnModify
      ? [...(refRules?.forbiddenConsonants || [])]
      : normalizeTokenList(rawRules.forbiddenConsonants)
  ).filter((c) => !consSet.has(c));

  const permittedClusters =
    rawRules.permittedClusters === undefined && preserveOnModify
      ? [...(refRules?.permittedClusters || [])]
      : normalizeTokenList(rawRules.permittedClusters);
  const permittedSet = new Set(permittedClusters);
  const forbiddenClusters = (
    rawRules.forbiddenClusters === undefined && preserveOnModify
      ? [...(refRules?.forbiddenClusters || [])]
      : normalizeTokenList(rawRules.forbiddenClusters)
  ).filter((cl) => !permittedSet.has(cl));

  let syllableStructures = normalizeTokenList(rawRules.syllableStructures, true).filter((s) =>
    /^[CV]{1,6}$/.test(s) && s.includes('V')
  );
  if (syllableStructures.length === 0) {
    syllableStructures = refRules?.syllableStructures
      ? [...refRules.syllableStructures]
      : ['CV', 'CVC', 'V'];
  }

  const minSyllablesRaw = Number(rawRules.minSyllables);
  const maxSyllablesRaw = Number(rawRules.maxSyllables);
  const minSyllables = Number.isFinite(minSyllablesRaw)
    ? Math.max(1, Math.min(5, Math.round(minSyllablesRaw)))
    : refRules?.minSyllables ?? 2;
  const maxSyllables = Number.isFinite(maxSyllablesRaw)
    ? Math.max(minSyllables, Math.min(7, Math.round(maxSyllablesRaw)))
    : Math.max(minSyllables, refRules?.maxSyllables ?? 3);

  const rawStress = String(rawRules.stressPattern || '').trim().toLowerCase();
  const stressPattern = VALID_STRESS_PATTERNS.has(rawStress)
    ? (rawStress as PhoneticRules['stressPattern'])
    : refRules?.stressPattern || 'paroxitona';

  const predominantVowels = (
    rawRules.predominantVowels === undefined && preserveOnModify
      ? [...(refRules?.predominantVowels || [])]
      : normalizeTokenList(rawRules.predominantVowels)
  ).filter((v) => vowelSet.has(v));
  const predominantConsonants = (
    rawRules.predominantConsonants === undefined && preserveOnModify
      ? [...(refRules?.predominantConsonants || [])]
      : normalizeTokenList(rawRules.predominantConsonants)
  ).filter((c) => consSet.has(c));

  const rawTone = String(rawRules.soundTone || '').trim().toLowerCase() || refRules?.soundTone || 'neutra';
  const standardTones = new Set(['suave', 'neutra', 'marcante', 'aspera']);
  const customSonorities =
    rawRules.customSonorities === undefined && preserveOnModify
      ? [...(refRules?.customSonorities || [])]
      : normalizeTokenList(rawRules.customSonorities);
  if (!standardTones.has(rawTone) && !customSonorities.includes(rawTone)) {
    customSonorities.push(rawTone);
  }

  const allowedCategoriesRaw = Array.isArray(raw.allowedCategories)
    ? raw.allowedCategories
        .map((c: any) => String(c || '').trim().toLowerCase() as Category)
        .filter((c: Category) => VALID_CATEGORIES.has(c))
    : [];
  const allowedCategories: Category[] =
    allowedCategoriesRaw.length > 0
      ? Array.from(new Set(allowedCategoriesRaw))
      : referenceProfile?.allowedCategories?.length
      ? [...referenceProfile.allowedCategories]
      : ['personagens', 'sobrenomes', 'lugares', 'nacoes', 'organizacoes', 'religioes'];

  const sanitizedRules: PhoneticRules = {
    vowels,
    forbiddenVowels,
    predominantVowels: predominantVowels.length > 0 ? predominantVowels : vowels.slice(0, 3),
    vowelSequences:
      rawRules.vowelSequences === undefined && preserveOnModify
        ? [...(refRules?.vowelSequences || [])]
        : normalizeTokenList(rawRules.vowelSequences),
    diphthongs:
      rawRules.diphthongs === undefined && preserveOnModify
        ? [...(refRules?.diphthongs || [])]
        : normalizeTokenList(rawRules.diphthongs),
    consonants,
    forbiddenConsonants,
    predominantConsonants:
      predominantConsonants.length > 0 ? predominantConsonants : consonants.slice(0, 4),
    permittedClusters,
    forbiddenClusters,
    syllableStructures,
    minSyllables,
    maxSyllables,
    preferredLength: minSyllables <= 2 ? 'curto' : maxSyllables >= 4 ? 'longo' : 'medio',
    stressPattern,
    allowDoubleLetters:
      rawRules.allowDoubleLetters !== undefined
        ? Boolean(rawRules.allowDoubleLetters)
        : refRules?.allowDoubleLetters ?? false,
    allowHyphens:
      rawRules.allowHyphens !== undefined
        ? Boolean(rawRules.allowHyphens)
        : refRules?.allowHyphens ?? false,
    allowApostrophes:
      rawRules.allowApostrophes !== undefined
        ? Boolean(rawRules.allowApostrophes)
        : refRules?.allowApostrophes ?? false,
    prefixes:
      rawRules.prefixes === undefined && preserveOnModify
        ? [...(refRules?.prefixes || [])]
        : normalizeDisplayList(rawRules.prefixes),
    suffixes:
      rawRules.suffixes === undefined && preserveOnModify
        ? [...(refRules?.suffixes || [])]
        : normalizeDisplayList(rawRules.suffixes),
    endings:
      rawRules.endings === undefined && preserveOnModify
        ? [...(refRules?.endings || [])]
        : normalizeDisplayList(rawRules.endings),
    avoidEndings:
      rawRules.avoidEndings === undefined && preserveOnModify
        ? [...(refRules?.avoidEndings || [])]
        : normalizeTokenList(rawRules.avoidEndings),
    soundTone: rawTone,
    customSonorities,
    approvedExamples:
      rawRules.approvedExamples === undefined && preserveOnModify
        ? [...(refRules?.approvedExamples || [])]
        : normalizeDisplayList(rawRules.approvedExamples).slice(0, 8),
  };

  const customRules =
    raw.customRules === undefined && preserveOnModify && referenceProfile
      ? JSON.parse(JSON.stringify(referenceProfile.customRules || []))
      : sanitizeCustomRules(raw.customRules);

  const id =
    mode === 'modify' && referenceProfile
      ? referenceProfile.id
      : 'prof_' + Math.random().toString(36).substring(2, 10);

  const name =
    String(raw.name || '').trim() ||
    (mode === 'evolve' && referenceProfile
      ? `${referenceProfile.name} Tardio`
      : mode === 'modify' && referenceProfile
      ? referenceProfile.name
      : 'Nova Identidade Linguística');

  const ancestralProfileId =
    mode === 'evolve' && referenceProfile
      ? referenceProfile.id
      : mode === 'modify'
      ? referenceProfile?.ancestralProfileId
      : undefined;

  return {
    id,
    name,
    alternativeName:
      String(raw.alternativeName || '').trim() ||
      (mode === 'modify' ? referenceProfile?.alternativeName : undefined),
    associatedCulture:
      String(raw.associatedCulture || '').trim() ||
      referenceProfile?.associatedCulture ||
      'Cultura ficcional original',
    description:
      String(raw.description || '').trim() ||
      referenceProfile?.description ||
      'Perfil fonológico sintetizado com assistência de IA.',
    realInspirations:
      String(raw.realInspirations || '').trim() ||
      referenceProfile?.realInspirations ||
      'Estética fonológica original',
    influenceDegree: Number.isFinite(Number(raw.influenceDegree))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.influenceDegree))))
      : referenceProfile?.influenceDegree ?? 60,
    fictionalOrigin:
      String(raw.fictionalOrigin || '').trim() ||
      referenceProfile?.fictionalOrigin ||
      '',
    evolutionNotes:
      String(raw.evolutionNotes || '').trim() ||
      referenceProfile?.evolutionNotes ||
      '',
    allowedCategories,
    isPreset: mode === 'modify' && referenceProfile ? referenceProfile.isPreset : false,
    isFavorite: mode === 'modify' && referenceProfile ? referenceProfile.isFavorite : false,
    ancestralProfileId,
    historicalPeriod:
      String(raw.historicalPeriod || '').trim() || referenceProfile?.historicalPeriod,
    rules: sanitizedRules,
    customRules,
  };
}

/**
 * Deterministically validates a LinguisticProfile before saving or applying AI-generated rules,
 * separating critical structural blockers from non-blocking warnings and phonological recommendations.
 */
export function validateProfileRules(profile: LinguisticProfile): ProfileValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const recommendations: string[] = [];
  const issues: ProfileValidationIssue[] = [];
  const r = profile.rules;

  const pushIssue = (
    severity: ValidationSeverity,
    id: string,
    title: string,
    detail: string,
    field?: string,
    suggestion?: string
  ) => {
    issues.push({ id, severity, title, detail, field, suggestion });
    if (severity === 'critical') errors.push(detail);
    else if (severity === 'warning') warnings.push(detail);
    else recommendations.push(detail);
  };

  if (!profile.name || !profile.name.trim()) {
    pushIssue(
      'critical',
      'missing_profile_name',
      'Nome do perfil ausente',
      'O perfil precisa ter um nome identificador.',
      'name',
      'Informe um nome para identificar o perfil linguístico.'
    );
  }

  // Parse syllable structures first so consonant requirements know whether 'C' is used
  const structures = (r.syllableStructures || [])
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const validStructures = structures.filter((s) => /^[CV]{1,6}$/.test(s) && s.includes('V'));
  const structuresNeedConsonant =
    validStructures.length === 0 || validStructures.some((s) => s.includes('C'));

  // 1. Vowels & conflicts (Unicode-aware: accepts ä, ë, ï, ö, ü, á, é, í, ó, ú, phonetic vowels, etc.)
  const vowelsLower = (r.vowels || [])
    .map((v) => v.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);
  const forbiddenVowelsLower = (r.forbiddenVowels || [])
    .map((v) => v.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);

  if (vowelsLower.length === 0) {
    pushIssue(
      'critical',
      'missing_vowels',
      'Nenhuma vogal permitida',
      'É obrigatório definir pelo menos 1 vogal permitida.',
      'vowels',
      'Adicione ao menos uma vogal (ex: a, e, i, o, u, ä, ë, ï).'
    );
  }
  if (new Set(vowelsLower).size !== vowelsLower.length) {
    pushIssue(
      'warning',
      'duplicate_vowels',
      'Vogais duplicadas',
      'Há vogais duplicadas na lista de vogais permitidas.',
      'vowels',
      'Remova entradas repetidas para manter o inventário limpo.'
    );
  }

  for (const v of vowelsLower) {
    if (containsNumericChar(v)) {
      pushIssue(
        'critical',
        `numeric_vowel_${v}`,
        'Número em vogais',
        `Caractere numérico inválido em vogais: "${v}". Use apenas letras ou símbolos vocálicos fonéticos.`,
        'vowels',
        'Substitua dígitos por vogais alfabéticas ou fonéticas.'
      );
    } else if (!isAlphabeticPhoneme(v, 2)) {
      pushIssue(
        'critical',
        `invalid_symbol_vowel_${v}`,
        'Símbolo inválido em vogais',
        `Vogal inválida detectada: "${v}". Use apenas caracteres alfabéticos ou fonéticos (sem pontuação ou símbolos).`,
        'vowels'
      );
    } else if (splitGraphemes(v).length === 2 && !v.endsWith('ː')) {
      pushIssue(
        'recommendation',
        `digraph_in_vowels_${v}`,
        'Sequência vocálica em vogais',
        `O item "${v}" em Vogais Permitidas tem dois grafemas; considere movê-lo para Ditongos e Sequências Vocálicas.`,
        'vowels'
      );
    }
  }

  for (const fv of forbiddenVowelsLower) {
    if (containsNumericChar(fv) || !isAlphabeticPhoneme(fv, 2)) {
      pushIssue(
        'critical',
        `invalid_forbidden_vowel_${fv}`,
        'Caractere inválido em vogais proibidas',
        `Caractere inválido em Vogais Proibidas: "${fv}". Use apenas letras alfabéticas ou fonéticas.`,
        'forbiddenVowels'
      );
    }
  }

  const vowelConflicts = vowelsLower.filter((v) => forbiddenVowelsLower.includes(v));
  if (vowelConflicts.length > 0) {
    pushIssue(
      'critical',
      'vowel_conflict',
      'Conflito vocálico direto',
      `Conflito vocálico: [${vowelConflicts.join(', ')}] aparece simultaneamente em Vogais Permitidas e Vogais Proibidas.`,
      'vowels',
      'Remova o caractere de uma das listas para resolver a contradição.'
    );
  }

  // 2. Consonants & conflicts (Unicode-aware: accepts ç, ñ, š, ž, þ, ð, ŋ, ʃ, th, ch, etc.)
  const consonantsLower = (r.consonants || [])
    .map((c) => c.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);
  const forbiddenConsonantsLower = (r.forbiddenConsonants || [])
    .map((c) => c.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);

  if (consonantsLower.length === 0) {
    if (structuresNeedConsonant) {
      pushIssue(
        'critical',
        'missing_consonants',
        'Nenhuma consoante permitida',
        'É obrigatório definir pelo menos 1 consoante permitida para estruturas silábicas com C.',
        'consonants',
        'Adicione consoantes ao inventário ou use apenas estruturas vocálicas (V, VV).'
      );
    } else {
      pushIssue(
        'recommendation',
        'pure_vocalic_profile',
        'Perfil puramente vocálico',
        'Nenhuma consoante foi definida; o perfil gerará formas baseadas apenas em sílabas vocálicas.',
        'consonants'
      );
    }
  }
  if (new Set(consonantsLower).size !== consonantsLower.length) {
    pushIssue(
      'warning',
      'duplicate_consonants',
      'Consoantes duplicadas',
      'Há consoantes duplicadas na lista de consoantes permitidas.',
      'consonants'
    );
  }

  for (const c of consonantsLower) {
    if (containsNumericChar(c)) {
      pushIssue(
        'critical',
        `numeric_consonant_${c}`,
        'Número em consoantes',
        `Caractere numérico inválido em consoantes: "${c}". Use apenas caracteres alfabéticos ou fonéticos.`,
        'consonants'
      );
    } else if (!isAlphabeticPhoneme(c, 3)) {
      const gLen = splitGraphemes(c).length;
      const onlyLetters = /^(\p{L}\p{M}*)+$/u.test(c);
      if (onlyLetters && gLen > 3) {
        pushIssue(
          'warning',
          `long_consonant_${c}`,
          'Dígrafo consonantal extenso',
          `Consoante ou grupo "${c}" tem ${gLen} grafemas; grupos com mais de 3 letras funcionam melhor em Encontros Consonantais Permitidos.`,
          'consonants'
        );
      } else {
        pushIssue(
          'critical',
          `invalid_consonant_${c}`,
          'Símbolo inválido em consoantes',
          `Consoante ou dígrafo inválido detectado: "${c}". Use apenas letras Unicode ou sinais fonéticos válidos.`,
          'consonants'
        );
      }
    }
  }

  for (const fc of forbiddenConsonantsLower) {
    if (containsNumericChar(fc) || !isAlphabeticPhoneme(fc, 3)) {
      pushIssue(
        'critical',
        `invalid_forbidden_consonant_${fc}`,
        'Caractere inválido em consoantes proibidas',
        `Caractere inválido em Consoantes Proibidas: "${fc}". Use apenas letras alfabéticas ou fonéticas.`,
        'forbiddenConsonants'
      );
    }
  }

  const consConflicts = consonantsLower.filter((c) => forbiddenConsonantsLower.includes(c));
  if (consConflicts.length > 0) {
    pushIssue(
      'critical',
      'consonant_conflict',
      'Conflito consonantal direto',
      `Conflito consonantal: [${consConflicts.join(', ')}] aparece simultaneamente em Consoantes Permitidas e Proibidas.`,
      'consonants',
      'Remova o fonema conflitante de uma das listas.'
    );
  }

  // 3. Clusters & Diphthongs validation and conflicts
  const permittedClustersLower = (r.permittedClusters || [])
    .map((cl) => cl.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);
  const forbiddenClustersLower = (r.forbiddenClusters || [])
    .map((cl) => cl.trim().normalize('NFC').toLowerCase())
    .filter(Boolean);

  for (const cl of permittedClustersLower) {
    const cleanCl = cl.replace(/['’]/g, '');
    if (containsNumericChar(cl) || !isAlphabeticPhoneme(cleanCl, 5)) {
      pushIssue(
        'critical',
        `invalid_cluster_${cl}`,
        'Encontro consonantal inválido',
        `Encontro consonantal inválido: "${cl}". Use apenas caracteres alfabéticos.`,
        'permittedClusters'
      );
    }
  }

  const clusterConflicts = permittedClustersLower.filter((cl) =>
    forbiddenClustersLower.includes(cl)
  );
  if (clusterConflicts.length > 0) {
    pushIssue(
      'critical',
      'cluster_conflict',
      'Conflito de encontros consonantais',
      `Conflito de encontros consonantais: [${clusterConflicts.join(', ')}] está tanto nos permitidos quanto nos proibidos.`,
      'permittedClusters'
    );
  }

  const diphthongsAndSeqs = Array.from(
    new Set([
      ...(r.diphthongs || []).map((d) => d.trim().normalize('NFC').toLowerCase()).filter(Boolean),
      ...(r.vowelSequences || []).map((d) => d.trim().normalize('NFC').toLowerCase()).filter(Boolean),
    ])
  );

  const vowelSet = new Set(vowelsLower);
  const forbiddenVowelSet = new Set(forbiddenVowelsLower);
  for (const seq of diphthongsAndSeqs) {
    if (containsNumericChar(seq) || !isAlphabeticPhoneme(seq, 4)) {
      pushIssue(
        'critical',
        `invalid_diphthong_${seq}`,
        'Sequência vocálica inválida',
        `Sequência vocálica inválida: "${seq}". Use apenas caracteres vocálicos alfabéticos.`,
        'diphthongs'
      );
      continue;
    }
    const seqChars = splitGraphemes(seq);
    const missingFromVowels = seqChars.filter((ch) => !vowelSet.has(ch) || forbiddenVowelSet.has(ch));
    if (missingFromVowels.length > 0 && vowelsLower.length > 0) {
      pushIssue(
        'warning',
        `diphthong_outside_alphabet_${seq}`,
        'Ditongo fora do inventário vocálico',
        `O ditongo "${seq}" usa vogal ausente ou proibida no perfil ([${Array.from(new Set(missingFromVowels)).join(', ')}]); ele será ignorado até essas vogais serem incluídas.`,
        'diphthongs',
        'Adicione essas vogais ao inventário ou ajuste o ditongo.'
      );
    }
  }

  // 4. Syllable structures & range
  if (structures.length === 0) {
    pushIssue(
      'critical',
      'missing_syllable_structures',
      'Estruturas silábicas ausentes',
      'Defina pelo menos uma estrutura silábica válida (ex: CV, CVC, V).',
      'syllableStructures'
    );
  } else {
    for (const s of structures) {
      if (!/^[CV]{1,6}$/.test(s) || !s.includes('V')) {
        pushIssue(
          'critical',
          `invalid_syllable_structure_${s}`,
          'Estrutura silábica inválida',
          `Estrutura silábica inválida "${s}". Use apenas combinações de C e V contendo ao menos uma vogal V (ex: CV, CVC, CCV).`,
          'syllableStructures'
        );
      }
    }
    const onlyComplexClusters =
      validStructures.length > 0 && validStructures.every((s) => s.includes('CC'));
    if (onlyComplexClusters && permittedClustersLower.length === 0) {
      pushIssue(
        'warning',
        'complex_structures_without_clusters',
        'Estruturas complexas sem encontros configurados',
        'Todas as estruturas silábicas usam encontros (CC), mas nenhum encontro consonantal foi listado; o motor usará CV/CVC como alternativa segura.',
        'permittedClusters',
        'Adicione encontros permitidos (ex: br, dr, st) ou inclua estruturas simples como CV e CVC.'
      );
    }
  }

  if (!Number.isFinite(r.minSyllables) || r.minSyllables < 1) {
    pushIssue(
      'critical',
      'invalid_min_syllables',
      'Mínimo de sílabas inválido',
      'O mínimo de sílabas deve ser pelo menos 1.',
      'minSyllables'
    );
  }
  if (!Number.isFinite(r.maxSyllables) || r.maxSyllables < r.minSyllables) {
    pushIssue(
      'critical',
      'invalid_max_syllables',
      'Intervalo silábico invertido',
      'O máximo de sílabas não pode ser menor que o mínimo de sílabas.',
      'maxSyllables'
    );
  }
  if (r.maxSyllables > 8) {
    pushIssue(
      'critical',
      'excessive_max_syllables',
      'Máximo de sílabas excedido',
      'O máximo de sílabas não pode ultrapassar 8.',
      'maxSyllables'
    );
  }

  if (!VALID_STRESS_PATTERNS.has(r.stressPattern)) {
    pushIssue(
      'critical',
      'invalid_stress_pattern',
      'Padrão de acentuação inválido',
      `Padrão de acentuação inválido: "${r.stressPattern}".`,
      'stressPattern'
    );
  } else if (r.stressPattern === 'proparoxitona' && r.maxSyllables <= 2) {
    pushIssue(
      'recommendation',
      'proparoxitona_short_words',
      'Acentuação proparoxítona em palavras curtas',
      'O padrão proparoxítono pede ao menos 3 sílabas para recair na antepenúltima; considere ampliar Máx. Sílabas para 3+ ou usar paroxítona.',
      'stressPattern'
    );
  }

  // 5. Affix compatibility warnings (non-blocking — engine skips incompatible affixes safely)
  const consSet = new Set(consonantsLower);
  const allAffixes = [
    ...(r.prefixes || []).map((val) => ({ kind: 'Prefixo', val })),
    ...(r.suffixes || []).map((val) => ({ kind: 'Sufixo', val })),
    ...(r.endings || []).map((val) => ({ kind: 'Terminação', val })),
  ];
  const incompatibleAffixes: string[] = [];
  if (vowelsLower.length > 0 && (consonantsLower.length > 0 || !structuresNeedConsonant)) {
    for (const aff of allAffixes) {
      const cleanAff = aff.val.trim().normalize('NFC').toLowerCase();
      if (!cleanAff) continue;
      if (!r.allowApostrophes && /['’]/.test(cleanAff)) {
        incompatibleAffixes.push(`${aff.val} (usa apóstrofo)`);
        continue;
      }
      if (!r.allowHyphens && /-/.test(cleanAff)) {
        incompatibleAffixes.push(`${aff.val} (usa hífen)`);
        continue;
      }
      const toks = tokenizeWordUnits(cleanAff, profile).filter((t) => t.kind !== 'SEP');
      const badTok = toks.find((t) =>
        t.kind === 'V'
          ? forbiddenVowelSet.has(t.text) || !vowelSet.has(t.text)
          : (t.text !== 'y' || !vowelSet.has('y')) &&
            (forbiddenConsonantsLower.includes(t.text) || (consSet.size > 0 && !consSet.has(t.text)))
      );
      if (badTok) {
        incompatibleAffixes.push(`${aff.val} (usa "${badTok.text}")`);
      }
    }
  }
  if (incompatibleAffixes.length > 0) {
    const preview = incompatibleAffixes.slice(0, 4).join(', ');
    const extra = incompatibleAffixes.length > 4 ? ` (+${incompatibleAffixes.length - 4})` : '';
    pushIssue(
      'warning',
      'affix_alphabet_mismatch',
      'Afixos fora do alfabeto do perfil',
      `Alguns prefixos/sufixos usam caracteres não listados no inventário atual (${preview}${extra}) e serão ignorados automaticamente até serem ajustados.`,
      'prefixes',
      'Revise os prefixos/sufixos ou inclua esses caracteres no alfabeto permitido.'
    );
  }

  // 6. Custom rules check & contradictory letter_ban check
  const seenRuleSig = new Set<string>();
  const bannedLetters = new Set<string>();

  for (const cr of profile.customRules || []) {
    if (!VALID_RULE_TYPES.has(cr.conditionType)) {
      pushIssue(
        'warning',
        `unknown_rule_type_${cr.id}`,
        'Tipo de regra personalizada desconhecido',
        `Tipo de regra personalizada desconhecido "${cr.conditionType}" em "${cr.name}". Esta regra será ignorada.`,
        'customRules'
      );
      continue;
    }

    const sig = `${cr.conditionType}::${(cr.conditionValue || '').toLowerCase().trim()}`;
    if (seenRuleSig.has(sig)) {
      pushIssue(
        'warning',
        `duplicate_rule_${cr.id}`,
        'Regra personalizada duplicada',
        `Regra duplicada detectada: "${cr.name}" (${cr.conditionType}).`,
        'customRules'
      );
    }
    seenRuleSig.add(sig);

    if (cr.conditionType === 'custom_regex') {
      if (!cr.conditionValue?.trim()) {
        pushIssue(
          'critical',
          `empty_regex_${cr.id}`,
          'Expressão regular vazia',
          `A regra regex "${cr.name}" precisa de uma expressão regular válida.`,
          'customRules'
        );
      } else {
        try {
          new RegExp(cr.conditionValue.trim(), 'i');
        } catch {
          pushIssue(
            'critical',
            `invalid_regex_${cr.id}`,
            'Expressão regular inválida',
            `Expressão regular inválida na regra "${cr.name}": /${cr.conditionValue}/`,
            'customRules'
          );
        }
      }
    }

    if (cr.conditionType === 'syllable_limit' && cr.isActive) {
      const rawVal = (cr.conditionValue ?? '').trim();
      if (rawVal !== '') {
        const limit = Number(rawVal);
        if (!Number.isFinite(limit) || limit < 1) {
          pushIssue(
            'critical',
            `invalid_syllable_limit_${cr.id}`,
            'Limite de sílabas inválido',
            `A regra de limite de sílabas "${cr.name}" requer um número válido (>= 1).`,
            'customRules'
          );
        } else if (limit < r.minSyllables) {
          pushIssue(
            'warning',
            `syllable_limit_mismatch_${cr.id}`,
            'Limite silábico restritivo',
            `A regra "${cr.name}" limita o máximo a ${limit} sílaba(s), abaixo do mínimo geral do perfil (${r.minSyllables}).`,
            'customRules',
            'Desative ou ajuste o limite da regra se desejar gerar nomes nessa faixa.'
          );
        }
      }
    }

    if (cr.conditionType === 'letter_ban' && cr.isActive && cr.conditionValue) {
      cr.conditionValue
        .split(/[,;\s]+/)
        .map((x) => x.trim().normalize('NFC').toLowerCase())
        .filter(Boolean)
        .forEach((l) => bannedLetters.add(l));
    }
  }

  if (bannedLetters.size > 0) {
    const remainingVowels = vowelsLower.filter((v) => !bannedLetters.has(v));
    const remainingCons = consonantsLower.filter((c) => !bannedLetters.has(c));
    if (vowelsLower.length > 0 && remainingVowels.length === 0) {
      pushIssue(
        'critical',
        'all_vowels_banned',
        'Todas as vogais banidas',
        'Contradição: as regras de banimento de letras bloqueiam todas as vogais permitidas do perfil.',
        'customRules'
      );
    }
    if (structuresNeedConsonant && consonantsLower.length > 0 && remainingCons.length === 0) {
      pushIssue(
        'critical',
        'all_consonants_banned',
        'Todas as consoantes banidas',
        'Contradição: as regras de banimento de letras bloqueiam todas as consoantes permitidas do perfil.',
        'customRules'
      );
    }
  }

  // 7. Helpful phonological recommendations
  if (vowelsLower.length > 0 && vowelsLower.length < 3) {
    pushIssue(
      'recommendation',
      'few_vowels',
      'Inventário vocálico enxuto',
      `O perfil possui apenas ${vowelsLower.length} vogal(is); adicionar mais variações vocálicas aumenta a diversidade dos nomes.`,
      'vowels'
    );
  }
  if (structuresNeedConsonant && consonantsLower.length > 0 && consonantsLower.length < 4) {
    pushIssue(
      'recommendation',
      'few_consonants',
      'Inventário consonantal enxuto',
      `O perfil possui apenas ${consonantsLower.length} consoante(s); isso gera uma sonoridade bem específica e repetitiva.`,
      'consonants'
    );
  }

  // 8. Motor compatibility smoke test (only when critical structural rules passed; never hard-blocks unconventional AI rules)
  let sampleNames: string[] = [];
  if (errors.length === 0) {
    const testCategory: Category =
      profile.allowedCategories?.[0] && profile.allowedCategories[0] !== 'livre'
        ? profile.allowedCategories[0]
        : 'personagens';

    const smokeFilters: GenerationFilterState = {
      count: 5,
      profileId: profile.id,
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
    };

    try {
      const report = LinguisticEngine.generateNamesWithDiagnostics(
        testCategory,
        profile,
        smokeFilters,
        [profile]
      );
      sampleNames = report.results.map((item) => item.name);
      if (sampleNames.length === 0) {
        pushIssue(
          'warning',
          'procedural_smoke_empty',
          'Motor procedural sem amostras automáticas',
          'A combinação atual de restrições está muito rigorosa para o gerador procedural automático produzir exemplos agora, mas você ainda pode revisar e salvar o perfil ou usá-lo com IA.',
          undefined,
          'Se desejar amostras procedurais imediatas, revise regras personalizadas restritivas ou amplie o inventário.'
        );
      } else if (sampleNames.length < 3) {
        pushIssue(
          'recommendation',
          'procedural_smoke_few',
          'Poucas combinações geradas no teste rápido',
          `As restrições atuais estão rígidas (apenas ${sampleNames.length} exemplo(s) gerado(s) no teste rápido).`,
          undefined,
          'Ampliar sílabas ou flexibilizar regras personalizadas gera maior variedade.'
        );
      }
    } catch (err: any) {
      pushIssue(
        'warning',
        'procedural_smoke_error',
        'Aviso no teste rápido do motor',
        `O teste rápido do motor procedural encontrou uma limitação (${err?.message || 'combinação incomum'}), mas a estrutura do perfil pode ser salva após revisão.`
      );
    }
  }

  return {
    valid: errors.length === 0,
    canApply: errors.length === 0,
    errors,
    warnings,
    recommendations,
    issues,
    sampleNames,
  };
}
