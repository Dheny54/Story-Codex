export type Category =
  | 'personagens'
  | 'sobrenomes'
  | 'lugares'
  | 'nacoes'
  | 'astronomia'
  | 'especies'
  | 'criaturas'
  | 'organizacoes'
  | 'religioes'
  | 'livre';

export type CatalogStatus = 'provisorio' | 'aprovado' | 'descartado' | 'arquivado';

export type SonorityType = 'todas' | 'suave' | 'neutra' | 'marcante' | 'aspera' | string;
export type LengthType = 'todos' | 'curto' | 'medio' | 'longo';
export type StructureType = 'todas' | 'simples' | 'complexa';
export type LetterPreference = 'balanceada' | 'vogais' | 'consoantes';

export interface CustomRule {
  id: string;
  name: string;
  description: string;
  conditionType:
    | 'no_double_consonants_end'
    | 'noble_vowel_ending'
    | 'forbidden_starts'
    | 'syllable_limit'
    | 'letter_ban'
    | 'category_suffix'
    | 'custom_regex';
  conditionValue?: string;
  affectedCategories: Category[];
  priority: number;
  isActive: boolean;
}

export interface PhoneticRules {
  vowels: string[];
  forbiddenVowels: string[];
  predominantVowels: string[];
  vowelSequences: string[];
  diphthongs: string[];
  consonants: string[];
  forbiddenConsonants: string[];
  predominantConsonants: string[];
  permittedClusters: string[];
  forbiddenClusters: string[];
  syllableStructures: string[]; // e.g. ['CV', 'CVC', 'CCV', 'V', 'VC']
  minSyllables: number;
  maxSyllables: number;
  preferredLength: 'curto' | 'medio' | 'longo';
  stressPattern: 'oxitona' | 'paroxitona' | 'proparoxitona' | 'livre';
  allowDoubleLetters: boolean;
  allowHyphens: boolean;
  allowApostrophes: boolean;
  prefixes: string[];
  suffixes: string[];
  endings: string[];
  avoidEndings: string[];
  soundTone: string;
  customSonorities?: string[];
  approvedExamples: string[];
}

export interface LinguisticProfile {
  id: string;
  name: string;
  alternativeName?: string;
  associatedCulture: string;
  description: string;
  realInspirations: string;
  influenceDegree: number; // 0 - 100
  fictionalOrigin: string;
  evolutionNotes: string;
  allowedCategories: Category[];
  isPreset: boolean;
  isFavorite?: boolean;
  ancestralProfileId?: string;
  historicalPeriod?: string;
  rules: PhoneticRules;
  customRules: CustomRule[];
  categorySpecificRules?: Partial<Record<Category, Partial<PhoneticRules>>>;
}

export type NameGenerationSource = 'ia_gemini' | 'motor_procedural';

export type RuleViolationCategory =
  | 'inventario'
  | 'clusters'
  | 'silabas'
  | 'acentuacao'
  | 'ortografia'
  | 'fronteira'
  | 'regra_personalizada'
  | 'filtro_usuario';

export interface RuleViolation {
  ruleId: string;
  ruleName: string;
  ruleCategory: RuleViolationCategory;
  reason: string;
  offendingSegment?: string;
}

export interface ValidationResult {
  valid: boolean;
  violations: RuleViolation[];
  syllableCount?: number;
  syllables?: string[];
}

export interface RejectedCandidateLog {
  candidate: string;
  violations: RuleViolation[];
}

export interface GenerationReport {
  results: GeneratedName[];
  totalAttempts: number;
  acceptedCount: number;
  rejectedCount: number;
  rejections: RejectedCandidateLog[];
  warning?: string;
}

export interface GeneratedName {
  id: string;
  name: string;
  category: Category;
  subCategory?: string;
  linguisticOrigin: string;
  profileId?: string;
  pronunciation: string;
  meaning: string;
  notes?: string;
  generationSource?: NameGenerationSource;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface CatalogRelation {
  id: string;
  targetId: string;
  targetName: string;
  targetCategory: Category;
  relationType: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: Category;
  subCategory?: string;
  linguisticOrigin: string;
  profileId?: string;
  pronunciation: string;
  meaning: string;
  description: string;
  status: CatalogStatus;
  isFavorite: boolean;
  notes: string;
  createdAt: string;
  relations: CatalogRelation[];
  metadata?: Record<string, any>;
}

export interface PlanetRecord {
  orbitPosition: number; // 1 to 7
  officialName: string;
  traditionalNames: { culture: string; name: string }[];
  namingCivilization?: string;
  discoveryPeriod?: string;
  observationMethod?: string;
  physicalTraits?: string;
  habitabilityStatus: 'Desconhecido' | 'Habitado' | 'Hostil' | 'Inabitável' | 'Potencialmente Habitável';
  historicalNotes?: string;
  catalogItemId?: string;
}

export type FamilyType =
  | 'nobre'
  | 'dinastia'
  | 'antiga'
  | 'tribal'
  | 'mercantil'
  | 'decaida'
  | 'popular'
  | 'militar'
  | 'sacerdotal'
  | 'arcana'
  | 'arcaica'
  | string;

export interface FamilyRegistry {
  id: string;
  familyName: string;
  originProfileId: string;
  familyType: FamilyType;
  nobleStatus: boolean;
  motto?: string;
  region?: string;
  status?: 'ativa' | 'extinta' | 'exilada' | 'lendaria' | string;
  notes: string;
  phoneticAnchor: string;
}

export interface GenerationFilterState {
  count: 1 | 5 | 10 | 20 | 50;
  profileId: string;
  length: LengthType;
  sonority: SonorityType;
  structure: StructureType;
  requiredLetters: string;
  excludedLetters: string;
  letterPreference: LetterPreference;
  syllableCount: number | 'qualquer';
  customPrefix: string;
  customSuffix: string;
  subCategory: string;
  // Specific toggles
  characterGender?: 'qualquer' | 'masculino' | 'feminino' | 'neutro';
  characterType?: 'individual' | 'completo' | 'nobre' | 'popular' | 'raro' | 'pseudonimo' | 'codinome' | 'titulo';
  surnameType?: 'isolado' | 'completo' | 'nobre' | 'geografico' | 'oficio' | 'natural' | 'linhagem' | 'hifenizado';
  placeLandscape?: 'qualquer' | 'litoraneo' | 'montanhoso' | 'florestal' | 'desertico' | 'fluvial' | 'subterraneo' | 'místico';
  placeStyle?: 'qualquer' | 'antigo' | 'geografico' | 'religioso' | 'descritivo' | 'popular';
  astronomyOrigin?: 'qualquer' | 'antigo' | 'cientifico' | 'religioso' | 'fenomeno' | 'desconhecido' | 'estudiosos';
  orgStyle?: 'burocratico' | 'cientifico' | 'militar' | 'empresarial' | 'religioso' | 'tradicional' | 'clandestino';
  includeAcronym?: boolean;
}
