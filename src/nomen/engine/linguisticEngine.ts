import {
  Category,
  GenerationFilterState,
  GenerationReport,
  LinguisticProfile,
  GeneratedName,
  RejectedCandidateLog,
  ValidationResult,
} from '../types/nomen';
import {
  ACCENT_TO_BASE_VOWEL,
  buildPhonotacticInventory,
  checkBoundaryTransition,
  countPhonologicalSyllables,
  getExpectedStressedSyllableIndex,
  isVowelChar,
  PhonotacticInventory,
  PROSODIC_ACCENT_VOWELS,
  satisfiesKuunJuuretVowelHarmony,
  splitGraphemes,
  splitPhonologicalSyllables,
  tokenizeWordUnits,
  ValidateNameOptions,
  validateNameDetailed,
} from './phonotactics';
import { generateDetailedIPA } from '../utils/phoneticUtils';

// Fictional morpheme semantic anchors to construct plausible interpretive meanings
const MORPHEMIC_ROOTS: Record<string, string> = {
  // Avenir-style roots
  val: 'vale fértil ou abrigo',
  aur: 'alvorada dourada ou claridade',
  mar: 'águas profundas ou maré',
  bel: 'graça ou harmonia visual',
  ald: 'ancestralidade ou sabedoria antiga',
  cor: 'coração ou núcleo central',
  ren: 'renascimento ou juramento',
  gis: 'penhor ou lança velada',
  eld: 'chama ou legado primordial',
  sil: 'bosque silencioso ou sombra',
  mont: 'elevação rochosa ou pico',
  court: 'corte ou recinto protegido',
  stein: 'pedra firme ou esteio',
  ard: 'resolução firme ou guardião',
  ian: 'aquele que caminha ou descendente',
  elis: 'promessa ou santuário',

  // Zenith-style roots
  zev: 'trovão boreal ou comando',
  rad: 'alegria austera ou zelo',
  vor: 'corvo, vigia ou vigília',
  kraz: 'borda escarpada ou escudo de ferro',
  vost: 'leste ou vento cortante',
  mir: 'paz solene ou mundo visível',
  svet: 'luz fria das estrelas',
  bran: 'defensor das portas',
  yar: 'fogo ardente ou sol da primavera',
  groz: 'tempestade iminente',
  grad: 'cidadela fortificada',
  vyr: 'corrente rápida ou abismo',
  ska: 'terra ou morada',
  dran: 'caminho longo da marcha',
  kov: 'forja ancestral ou linhagem',

  // Kuun Juuret roots
  kuu: 'lua ou reflexo sobre a água',
  maa: 'terra primordial ou musgo',
  tuul: 'vento que sussurra entre os pinheiros',
  ilma: 'ar elevado ou abóbada celeste',
  vesi: 'água límpida ou nascente',
  puu: 'árvore sagrada ou tronco fundador',
  kari: 'recife ou pedra submersa',
  saar: 'ilha isolada pelo lago',
  nen: 'pequena linhagem ou rebento',
  kannas: 'istmo entre lagos silenciosos',
  vaara: 'colina coberta de pinheiros',
  la: 'morada coletiva ou clã',
  to: 'lugar de repouso',
  joki: 'rio sinuoso',
  salmi: 'estreito de águas calmas',
  kallio: 'rochedo exposto',
  mieli: 'memória ou espírito sereno',

  // Etéreo roots
  ely: 'esfera celeste ou serenidade',
  thaen: 'pensamento velado ou cântico',
  ael: 'luz translúcida ou sopro',
  oryn: 'fronteira do visível ou crepúsculo',
  cael: 'abóbada infinita',
  myr: 'espelho d’água imóvel',
  lys: 'dissolução ou pureza',
  zely: 'brisa astral ou alvor',
  aeth: 'essência incorpórea',
  yris: 'arco prismático ou visão',
  anth: 'emanação ou desabrochar',
  oris: 'hino eterno ou murmúrio',

  // Arcaico roots
  xur: 'abismo que observa',
  oth: 'silêncio de antes das estrelas',
  noth: 'o que não tem forma',
  vhol: 'fogo negro subterrâneo',
  zul: 'peso das rochas ancestrais',
  khor: 'fenda no tecido do mundo',
  moth: 'entidade que aguarda',
  khe: 'eco na escuridão',
};

const NOBLE_TITLES = ['Lorde', 'Dama', 'Arquiduque', 'Pretor', 'Patrício', 'Viscondessa', 'Barão', 'Legado'];
const PERSONAL_TITLES = [
  'O Incólume',
  'O Sentinela',
  'O Observador das Brumas',
  'A Guardiã do Silêncio',
  'O Andarilho do Vazio',
  'A Mensageira da Aurora',
];
const EPITHETS_CREATURES = [
  'Devorador de Distâncias',
  'Voz da Neblina',
  'Sombra Sem Fim',
  'Pastor dos Abismos',
  'Tecedor das Marés Negras',
  'Sentinela do Limiar',
];

const PLACE_PREFIXES: Record<string, string[]> = {
  cidade: ['Porto de', 'Cidadela de', 'Alto', 'Nova', 'Vale de', 'Vila'],
  capital: ['Grande', 'Metrópole de', 'Alta Cidadela de', 'Baluarte de'],
  floresta: ['Bosque de', 'Matas de', 'Selva de', 'Floresta Escura de'],
  montanha: ['Pico de', 'Cordilheira de', 'Monte', 'Cume de', 'Espinhaço de'],
  rio: ['Rio', 'Corrente de', 'Águas de', 'Torrente'],
  lago: ['Lago de', 'Espelho de', 'Águas Calmas de'],
  mar: ['Mar de', 'Golfo de', 'Enseada de'],
  oceano: ['Oceano de', 'Mar Profundo de'],
  ilha: ['Ilha de', 'Atol de', 'Arquipélago de'],
  deserto: ['Areias de', 'Ermos de', 'Deserto de', 'Vastidão de'],
  caverna: ['Garganta de', 'Gruta de', 'Abismo de', 'Cavernas de'],
  ruinas: ['Ruínas de', 'Vestígios de', 'Cripta de', 'Arcos Caídos de'],
  sagrado: ['Santuário de', 'Colina Sagrada de', 'Altar de', 'Vale das Preces de'],
};

const ORG_TYPE_WORDS: Record<string, { terms: string[]; acronymPool: string[] }> = {
  cientifico: {
    terms: [
      'Instituto de Pesquisa de',
      'Academia de Estudos de',
      'Observatório Central de',
      'Colégio de Ciências de',
      'Laboratório Astral de',
    ],
    acronymPool: ['IPC', 'AEC', 'OCA', 'LCA', 'CEA'],
  },
  governamental: {
    terms: [
      'Conselho Supremo de',
      'Ministério de Assuntos de',
      'Tribunal Superior de',
      'Chancelaria de',
      'Comissão Geral de',
    ],
    acronymPool: ['CSC', 'MSA', 'TSC', 'CGC', 'CGA'],
  },
  militar: {
    terms: [
      'Guarda Pretoriana de',
      'Legião de Ferro de',
      'Companhia das Lanças de',
      'Vanguarda Alada de',
      'Ordem Marcial de',
    ],
    acronymPool: ['GPC', 'LFC', 'CLZ', 'VAC', 'OMZ'],
  },
  empresarial: {
    terms: [
      'Consórcio Mercantil de',
      'Guilda dos Comerciantes de',
      'Companhia de Navegação de',
      'Sindicato Mineiro de',
    ],
    acronymPool: ['CMC', 'GMC', 'CNC', 'SMC'],
  },
  religioso: {
    terms: [
      'Irmandade Sagrada de',
      'Ordem do Círculo de',
      'Conclave dos Clérigos de',
      'Sodalício da Luz de',
    ],
    acronymPool: ['ISC', 'OCC', 'CCC', 'SLC'],
  },
  clandestino: {
    terms: [
      'Pacto Oculto de',
      'Círculo das Sombras de',
      'Irmandade Velada de',
      'Liga dos Renegados de',
    ],
    acronymPool: ['POC', 'COS', 'IVC', 'LRC'],
  },
  tradicional: {
    terms: ['Sociedade Livre de', 'Assembleia dos Notáveis de', 'Câmara Tradicional de'],
    acronymPool: ['SLC', 'ALN', 'CTC'],
  },
};

export interface StructuredVariationItem {
  type: string;
  name: string;
  ipa: string;
  description: string;
}

const DEFAULT_FILTER_STATE: GenerationFilterState = {
  count: 10,
  profileId: 'avenir',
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
};

interface RootSynthesisOptions {
  targetSyllablesOverride?: number;
  forceVowelEnding?: boolean;
  forbidDoubleConsonantEnd?: boolean;
  mandatorySuffix?: string;
  forbiddenStarts?: string[];
  preferredGender?: 'qualquer' | 'masculino' | 'feminino' | 'neutro';
}

/**
 * Syllable-based, phonotactically validated linguistic generation engine for NOMEN.
 */
export class LinguisticEngine {
  private static lastReport: GenerationReport | null = null;

  public static getLastGenerationReport(): GenerationReport | null {
    return this.lastReport;
  }

  /**
   * Public deterministic validator to inspect whether any name conforms to a profile's rules
   * and retrieve exact violations when rejected.
   */
  public static validateName(
    name: string,
    profile: LinguisticProfile,
    filters: Partial<GenerationFilterState> = {},
    category: Category = 'livre',
    options: ValidateNameOptions = {}
  ): ValidationResult {
    return validateNameDetailed(name, profile, { ...DEFAULT_FILTER_STATE, ...filters }, category, options);
  }

  /**
   * Selects a single onset consonant weighted by sonority tone and profile influenceDegree.
   */
  private static pickOnsetConsonant(
    inv: PhonotacticInventory,
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    influenceFactor: number,
    isWordInitial: boolean,
    forbiddenStarts: string[]
  ): string {
    let pool = inv.onsetSingleConsonants;
    if (isWordInitial && forbiddenStarts.length > 0) {
      const filtered = pool.filter((c) => !forbiddenStarts.some((fs) => c.startsWith(fs)));
      if (filtered.length > 0) pool = filtered;
    }

    const tone = (
      filters.sonority && filters.sonority !== 'todas' ? filters.sonority : profile.rules.soundTone || ''
    ).toLowerCase();

    let tonePreferred: string[] = [];
    if (tone.includes('suav') || tone.includes('liri') || tone.includes('melod') || tone.includes('feer')) {
      tonePreferred = pool.filter((c) => ['l', 'r', 'm', 'n', 's', 'v', 'th', 'j'].includes(c));
    } else if (tone.includes('marcant') || tone.includes('firm')) {
      tonePreferred = pool.filter((c) => ['z', 'v', 'r', 'k', 't', 'd', 'p', 'b', 'g', 'ch'].includes(c));
    } else if (tone.includes('asper') || tone.includes('gutur') || tone.includes('sombr') || tone.includes('abis')) {
      tonePreferred = pool.filter((c) => ['k', 'x', 'z', 'th', 'kh', 'ch', 'q', 'r', 'g', 'v'].includes(c));
    } else if (tone.includes('sibil')) {
      tonePreferred = pool.filter((c) => ['s', 'z', 'x', 'sh', 'c', 'th'].includes(c));
    }

    if (tonePreferred.length > 0 && Math.random() < 0.35 + 0.35 * influenceFactor) {
      return this.randomChoice(tonePreferred);
    }

    const predPool = isWordInitial
      ? inv.predominantOnsetConsonants.filter((c) => !forbiddenStarts.some((fs) => c.startsWith(fs)))
      : inv.predominantOnsetConsonants;

    if (predPool.length > 0 && Math.random() < 0.15 + 0.45 * influenceFactor) {
      return this.randomChoice(predPool);
    }

    return this.randomChoice(pool);
  }

  /**
   * Selects a vocalic nucleus respecting vowel harmony (for Kuun Juuret) and stress accent rules.
   */
  private static pickVowelNucleus(
    slotKind: 'V' | 'VV',
    inv: PhonotacticInventory,
    profile: LinguisticProfile,
    influenceFactor: number,
    harmonyMode: 'back' | 'front' | 'none',
    useStressAccent: boolean
  ): string {
    const filterByHarmony = (list: string[]): string[] => {
      if (harmonyMode === 'none') return list;
      if (harmonyMode === 'back') {
        const res = list.filter((v) => !/[äö]/.test(v));
        return res.length > 0 ? res : list;
      }
      // front harmony: exclude back vowels a, o, u
      const res = list.filter((v) => !/[aou]/.test(v));
      return res.length > 0 ? res : list;
    };

    if (slotKind === 'VV' && inv.complexNuclei.length > 0) {
      const harmComplex = filterByHarmony(inv.complexNuclei);
      if (harmComplex.length > 0) {
        return this.randomChoice(harmComplex);
      }
    }

    // Even in a 'V' slot, profiles with rich diphthongs/long vowels (like Kuun Juuret or Etéreo)
    // use complex nuclei proportionally to influenceDegree
    if (
      slotKind === 'V' &&
      !useStressAccent &&
      inv.complexNuclei.length > 0 &&
      Math.random() < 0.02 + 0.34 * influenceFactor
    ) {
      const harmComplex = filterByHarmony(inv.complexNuclei);
      if (harmComplex.length > 0) {
        return this.randomChoice(harmComplex);
      }
    }

    // If this is the designated stressed syllable AND the author configured accented vowels in the profile
    if (useStressAccent && inv.accentedVowels.length > 0) {
      return this.randomChoice(inv.accentedVowels);
    }

    const plainPool = filterByHarmony(inv.plainVowels);
    const predPool = filterByHarmony(inv.predominantPlainVowels);

    if (predPool.length > 0 && Math.random() < 0.15 + 0.45 * influenceFactor) {
      return this.randomChoice(predPool);
    }

    return this.randomChoice(plainPool);
  }

  /**
   * Selects a syllable coda ('C' or 'CC') distinguishing internal syllable transitions (preferring sonorants)
   * from word-final codas.
   */
  private static pickCoda(
    codaKind: 'C' | 'CC',
    inv: PhonotacticInventory,
    isFinalSyllable: boolean,
    forbidDoubleEnd: boolean
  ): string {
    if (codaKind === 'CC' && inv.codaClusters.length > 0 && !(isFinalSyllable && forbidDoubleEnd)) {
      return this.randomChoice(inv.codaClusters);
    }

    if (!isFinalSyllable) {
      // Internal syllable codas strongly favor sonorants (r, l, n, m, s) so syllable seams are smooth
      const internalSonorants = inv.codaSingleConsonants.filter((c) =>
        ['r', 'l', 'n', 'm', 's'].includes(c)
      );
      if (internalSonorants.length > 0) {
        return this.randomChoice(internalSonorants);
      }
    }

    return this.randomChoice(inv.codaSingleConsonants);
  }

  /**
   * Synthesizes a single valid syllable from an explicit syllable structure template
   * (e.g. 'CV', 'CVC', 'CCV', 'CCVC', 'V', 'VC', 'CVV', 'VCC', 'CVCC')
   * using separated onset clusters, vocalic nuclei, and final codas.
   */
  private static synthesizeSingleSyllable(
    structure: string,
    inv: PhonotacticInventory,
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    options: {
      influenceFactor: number;
      harmonyMode: 'back' | 'front' | 'none';
      isWordInitial: boolean;
      isWordFinal: boolean;
      useStressAccent: boolean;
      forbidDoubleEnd: boolean;
      forbiddenStarts: string[];
    }
  ): string {
    const upper = structure.toUpperCase();
    let onset = '';
    let nucleus = '';
    let coda = '';

    // Parse structure into Onset + Nucleus + Coda
    const match = upper.match(/^(C*)(V+)(C*)$/);
    const onsetTemplate = match ? match[1] : 'C';
    const nucleusTemplate = match ? match[2] : 'V';
    const codaTemplate = match ? match[3] : '';

    // 1. Onset
    if (onsetTemplate.length >= 2 && inv.onsetClusters.length > 0) {
      let clusterPool = inv.onsetClusters;
      if (options.isWordInitial && options.forbiddenStarts.length > 0) {
        const filtered = clusterPool.filter(
          (cl) => !options.forbiddenStarts.some((fs) => cl.startsWith(fs))
        );
        if (filtered.length > 0) clusterPool = filtered;
      }
      onset = this.randomChoice(clusterPool);
    } else if (onsetTemplate.length >= 1) {
      onset = this.pickOnsetConsonant(
        inv,
        profile,
        filters,
        options.influenceFactor,
        options.isWordInitial,
        options.forbiddenStarts
      );
    }

    // 2. Nucleus
    const slotKind: 'V' | 'VV' = nucleusTemplate.length >= 2 ? 'VV' : 'V';
    nucleus = this.pickVowelNucleus(
      slotKind,
      inv,
      profile,
      options.influenceFactor,
      options.harmonyMode,
      options.useStressAccent
    );

    // Avoid accidental identical C+V (e.g. 'y' + 'y') or awkward velar + 'y'/'ye' in Zenith
    if (
      onset.endsWith(nucleus[0]) ||
      (profile.id === 'zenith' && (onset.endsWith('k') || onset.endsWith('g') || onset === 'ch') && nucleus.startsWith('y'))
    ) {
      const altPlain = inv.plainVowels.filter((v) => v !== onset[onset.length - 1] && v !== 'y');
      if (altPlain.length > 0) nucleus = this.randomChoice(altPlain);
    }

    // 3. Coda
    if (codaTemplate.length >= 2) {
      coda = this.pickCoda('CC', inv, options.isWordFinal, options.forbidDoubleEnd);
    } else if (codaTemplate.length === 1) {
      coda = this.pickCoda('C', inv, options.isWordFinal, options.forbidDoubleEnd);
    }

    return onset + nucleus + coda;
  }

  /**
   * Builds a complete, phonotactically harmonious lexical root word for a profile.
   */
  private static generateLexicalRoot(
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    inv: PhonotacticInventory,
    synthOpts: RootSynthesisOptions = {}
  ): string {
    const rules = profile.rules;
    const influenceFactor = Math.max(0, Math.min(1, (profile.influenceDegree ?? 75) / 100));

    // Determine target syllable count within profile & filter bounds
    let minSyl = Math.max(1, rules.minSyllables || 2);
    let maxSyl = Math.max(minSyl, rules.maxSyllables || 4);

    let targetSyllables: number;
    if (synthOpts.targetSyllablesOverride && synthOpts.targetSyllablesOverride > 0) {
      targetSyllables = synthOpts.targetSyllablesOverride;
    } else if (typeof filters.syllableCount === 'number' && filters.syllableCount > 0) {
      targetSyllables = filters.syllableCount;
    } else if (filters.length === 'curto') {
      targetSyllables = Math.max(1, Math.min(2, maxSyl));
    } else if (filters.length === 'longo') {
      targetSyllables = Math.max(Math.min(3, maxSyl), maxSyl);
    } else {
      targetSyllables = Math.floor(Math.random() * (maxSyl - minSyl + 1)) + minSyl;
    }
    targetSyllables = Math.max(1, Math.min(targetSyllables, 6));

    // Choose Uralic vowel harmony mode for Kuun Juuret
    let harmonyMode: 'back' | 'front' | 'none' = 'none';
    if (profile.id === 'kuun-juuret') {
      const hasFrontUmlauts = inv.plainVowels.some((v) => v === 'ä' || v === 'ö');
      harmonyMode = hasFrontUmlauts && Math.random() < 0.25 ? 'front' : 'back';
    }

    const forbiddenStarts = synthOpts.forbiddenStarts || [];
    const forbidDoubleEnd = Boolean(synthOpts.forbidDoubleConsonantEnd);
    const forceVowelEnd = Boolean(synthOpts.forceVowelEnding);

    // Decide optional prefix & suffix weighted by influenceDegree
    const parts: string[] = [];
    let currentSylCount = 0;

    // Select optional suffix/ending BEFORE building core syllables so we budget exact syllable counts!
    let plannedClosing = '';
    let plannedClosingSyls = 0;

    if (synthOpts.mandatorySuffix) {
      plannedClosing = synthOpts.mandatorySuffix.replace(/^-/, '').toLowerCase();
      plannedClosingSyls = Math.max(1, countPhonologicalSyllables(plannedClosing, profile));
    } else if (synthOpts.preferredGender === 'feminino') {
      const femCandidates = [...inv.validEndings, ...inv.validSuffixes]
        .map((s) => s.toLowerCase())
        .filter((s) => /[aei]$/.test(s) && !rules.avoidEndings.some((ae) => s.endsWith(ae.toLowerCase())))
        .filter((s) => satisfiesKuunJuuretVowelHarmony(s, profile));
      if (femCandidates.length > 0 && targetSyllables >= 2 && Math.random() < 0.65) {
        const picked = this.randomChoice(femCandidates);
        const pSyls = Math.max(1, countPhonologicalSyllables(picked, profile));
        if (pSyls < targetSyllables) {
          plannedClosing = picked;
          plannedClosingSyls = pSyls;
        }
      }
    } else if (synthOpts.preferredGender === 'masculino') {
      const endsWithTwoConsonants = (word: string) => {
        const toks = tokenizeWordUnits(word, profile).filter((t) => t.kind !== 'SEP');
        return (
          toks.length >= 2 &&
          toks[toks.length - 1].kind === 'C' &&
          toks[toks.length - 2].kind === 'C'
        );
      };
      const mascCandidates = [...inv.validEndings, ...inv.validSuffixes]
        .map((s) => s.toLowerCase())
        .filter((s) => !rules.avoidEndings.some((ae) => s.endsWith(ae.toLowerCase())))
        .filter((s) => {
          const g = splitGraphemes(s);
          return forceVowelEnd ? isVowelChar(g[g.length - 1] || '', profile) : true;
        })
        .filter((s) => (forbidDoubleEnd ? !endsWithTwoConsonants(s) || s.endsWith('th') : true));
      if (mascCandidates.length > 0 && targetSyllables >= 2 && Math.random() < 0.6) {
        const picked = this.randomChoice(mascCandidates);
        const pSyls = Math.max(1, countPhonologicalSyllables(picked, profile));
        if (pSyls < targetSyllables) {
          plannedClosing = picked;
          plannedClosingSyls = pSyls;
        }
      }
    } else if (targetSyllables >= 2 && Math.random() < 0.05 + 0.58 * influenceFactor) {
      const pool = Math.random() < 0.55 ? inv.validSuffixes : inv.validEndings;
      const endsWithTwoConsonants = (word: string) => {
        const toks = tokenizeWordUnits(word, profile).filter((t) => t.kind !== 'SEP');
        return (
          toks.length >= 2 &&
          toks[toks.length - 1].kind === 'C' &&
          toks[toks.length - 2].kind === 'C'
        );
      };
      const compatible = pool
        .map((s) => s.toLowerCase())
        .filter((s) => !rules.avoidEndings.some((ae) => s.endsWith(ae.toLowerCase())))
        .filter((s) => {
          const g = splitGraphemes(s);
          return forceVowelEnd ? isVowelChar(g[g.length - 1] || '', profile) : true;
        })
        .filter((s) => {
          if (!forbidDoubleEnd) return true;
          return !endsWithTwoConsonants(s) || inv.activeDigraphs.some((dg) => s.endsWith(dg));
        })
        .filter((s) => {
          if (harmonyMode === 'none') return true;
          if (harmonyMode === 'back') return !/[äö]/.test(s);
          return !/[aou]/.test(s);
        });

      if (compatible.length > 0) {
        const picked = this.randomChoice(compatible);
        const pSyls = Math.max(1, countPhonologicalSyllables(picked, profile));
        if (pSyls < targetSyllables) {
          plannedClosing = picked;
          plannedClosingSyls = pSyls;
        }
      }
    }

    // Optional prefix weighted by influenceDegree
    const remainingForPrefixAndCore = targetSyllables - plannedClosingSyls;
    if (
      inv.validPrefixes.length > 0 &&
      remainingForPrefixAndCore >= 2 &&
      Math.random() < 0.10 + 0.42 * influenceFactor
    ) {
      const compatiblePrefixes = inv.validPrefixes.filter((p) => {
        const pLow = p.toLowerCase();
        if (forbiddenStarts.some((fs) => pLow.startsWith(fs))) return false;
        const pSyls = Math.max(1, countPhonologicalSyllables(pLow, profile));
        if (pSyls > remainingForPrefixAndCore - (plannedClosing ? 0 : 1)) return false;
        if (harmonyMode === 'back' && /[äö]/.test(pLow)) return false;
        if (harmonyMode === 'front' && /[aou]/.test(pLow)) return false;
        return true;
      });

      if (compatiblePrefixes.length > 0) {
        const chosenPrefix = this.randomChoice(compatiblePrefixes).toLowerCase();
        parts.push(chosenPrefix);
        currentSylCount += Math.max(1, countPhonologicalSyllables(chosenPrefix, profile));
      }
    }

    // Generate core syllables to reach (targetSyllables - plannedClosingSyls)
    const coreTarget = Math.max(parts.length === 0 && !plannedClosing ? 1 : 0, targetSyllables - plannedClosingSyls);
    const shouldPlaceStressAccent =
      inv.accentedVowels.length > 0 && !plannedClosing && parts.length === 0 && Math.random() < 0.5;
    const expectedStressIdx = getExpectedStressedSyllableIndex(targetSyllables, profile);

    let guard = 0;
    while (currentSylCount < coreTarget && guard < 24) {
      guard++;
      const isInitial = parts.length === 0;
      const isLastOverall = !plannedClosing && currentSylCount + 1 >= coreTarget;

      // Filter structures appropriate for position and previous part boundary
      let candidateStructures = [...inv.validStructures];
      const prevPart = parts.length > 0 ? parts[parts.length - 1] : '';
      const prevGraphemes = splitGraphemes(prevPart);
      const lastPrevGrapheme = prevGraphemes[prevGraphemes.length - 1] || '';
      const prevEndsWithConsonant = prevPart.length > 0 && !isVowelChar(lastPrevGrapheme, profile);
      const prevEndsWithVowel = prevPart.length > 0 && isVowelChar(lastPrevGrapheme, profile);

      if (prevEndsWithConsonant) {
        // Avoid CC onset right after a consonant coda to keep syllable boundaries fluid
        const nonClusterOnsets = candidateStructures.filter((s) => !s.startsWith('CC'));
        if (nonClusterOnsets.length > 0) candidateStructures = nonClusterOnsets;
      } else if (prevEndsWithVowel) {
        // Prefer consonant onset after vowel to prevent 3-vowel hiatuses
        const consonantOnsets = candidateStructures.filter((s) => s.startsWith('C'));
        if (consonantOnsets.length > 0) candidateStructures = consonantOnsets;
      }

      if (isLastOverall) {
        if (forceVowelEnd || synthOpts.preferredGender === 'feminino') {
          const openSyllables = candidateStructures.filter((s) => s.endsWith('V'));
          if (openSyllables.length > 0) {
            candidateStructures = openSyllables;
          } else {
            candidateStructures = ['CV'];
          }
        } else if (forbidDoubleEnd) {
          const safeEnd = candidateStructures.filter((s) => !s.endsWith('CC'));
          if (safeEnd.length > 0) candidateStructures = safeEnd;
        }
      } else {
        // Internal syllable: avoid heavy VCC/CVCC codas mid-word
        const lightCodas = candidateStructures.filter((s) => !s.endsWith('CC'));
        if (lightCodas.length > 0) candidateStructures = lightCodas;
      }

      // Weight marked structures (CVV, CCV, CCVC) by influenceFactor vs neutral CV/CVC
      let structPool = candidateStructures;
      if (influenceFactor < 0.3) {
        const neutralStructs = candidateStructures.filter((s) => s === 'CV' || s === 'CVC' || s === 'V');
        if (neutralStructs.length > 0 && Math.random() < 0.85) {
          structPool = neutralStructs;
        }
      } else if (influenceFactor > 0.75) {
        const markedStructs = candidateStructures.filter((s) => s.includes('VV') || s.startsWith('CC'));
        if (markedStructs.length > 0 && Math.random() < 0.45 * influenceFactor) {
          structPool = markedStructs;
        }
      }

      const struct = this.randomChoice(structPool);
      const useAccentNow = shouldPlaceStressAccent && currentSylCount === expectedStressIdx;

      const candidateSyl = this.synthesizeSingleSyllable(struct, inv, profile, filters, {
        influenceFactor,
        harmonyMode,
        isWordInitial: isInitial,
        isWordFinal: isLastOverall,
        useStressAccent: useAccentNow,
        forbidDoubleEnd,
        forbiddenStarts,
      });

      if (!prevPart) {
        parts.push(candidateSyl);
        currentSylCount += Math.max(1, countPhonologicalSyllables(candidateSyl, profile));
      } else {
        const check = checkBoundaryTransition(prevPart, candidateSyl, profile, inv);
        if (check.ok) {
          parts.push(candidateSyl);
          currentSylCount += Math.max(1, countPhonologicalSyllables(candidateSyl, profile));
        }
      }
    }

    // Attach plannedClosing safely across the syllable boundary
    if (plannedClosing) {
      const currentStem = parts.join('');
      if (!currentStem) {
        parts.push(plannedClosing);
      } else {
        const seamCheck = checkBoundaryTransition(currentStem, plannedClosing, profile, inv);
        if (seamCheck.ok) {
          parts.push(plannedClosing);
        } else {
          // Insert a single harmonious bridging vowel if two consonants clashed, or a bridging consonant if vowels clashed
          const stemGraphemes = splitGraphemes(currentStem);
          const closeGraphemes = splitGraphemes(plannedClosing);
          const stemEndsC = !isVowelChar(stemGraphemes[stemGraphemes.length - 1] || '', profile);
          const closeStartsC = !isVowelChar(closeGraphemes[0] || '', profile);
          if (stemEndsC && closeStartsC) {
            const bridgeVowel = this.pickVowelNucleus('V', inv, profile, influenceFactor, harmonyMode, false);
            if (
              countPhonologicalSyllables(currentStem + bridgeVowel + plannedClosing, profile) <= maxSyl &&
              checkBoundaryTransition(currentStem, bridgeVowel, profile, inv).ok &&
              checkBoundaryTransition(bridgeVowel, plannedClosing, profile, inv).ok
            ) {
              parts.push(bridgeVowel, plannedClosing);
            } else {
              // Replace trailing consonant(s) of stem cleanly with open syllable + closing (preserving any Unicode vowel)
              let endIdx = stemGraphemes.length;
              while (endIdx > 0 && !isVowelChar(stemGraphemes[endIdx - 1], profile)) {
                endIdx--;
              }
              const trimmedStem = stemGraphemes.slice(0, endIdx).join('');
              if (trimmedStem && checkBoundaryTransition(trimmedStem, plannedClosing, profile, inv).ok) {
                parts.length = 0;
                parts.push(trimmedStem, plannedClosing);
              }
            }
          } else if (!stemEndsC && !closeStartsC) {
            const bridgeCons = this.pickOnsetConsonant(inv, profile, filters, influenceFactor, false, []);
            if (
              checkBoundaryTransition(currentStem, bridgeCons, profile, inv).ok &&
              checkBoundaryTransition(bridgeCons, plannedClosing, profile, inv).ok
            ) {
              parts.push(bridgeCons, plannedClosing);
            }
          }
        }
      }
    }

    // Optional apostrophe ONLY at an actual syllable/morpheme boundary when explicitly allowed by profile
    let assembled = '';
    if (rules.allowApostrophes && parts.length >= 2 && !parts.some((p) => /['’]/.test(p)) && Math.random() < 0.18) {
      const seamIndex = 1; // Between first and second morpheme/syllable
      const left = parts.slice(0, seamIndex).join('');
      const right = parts.slice(seamIndex).join('');
      if (left.length >= 2 && right.length >= 2) {
        assembled = `${left}’${right}`;
      } else {
        assembled = parts.join('');
      }
    } else {
      assembled = parts.join('');
    }

    return this.capitalize(assembled);
  }

  /**
   * Generates approximate phonetic pronunciation (delegates to IPA engine)
   */
  public static generatePronunciation(word: string, profile: LinguisticProfile): string {
    return generateDetailedIPA(word, profile).ipa;
  }

  /**
   * Builds an interpretative fictional meaning based on detected phonetic morphemes
   */
  public static deriveInterpretativeMeaning(word: string, profile: LinguisticProfile): string {
    const lower = word.toLowerCase();
    const foundMeanings: string[] = [];
    const usedRoots: string[] = [];

    for (const [root, meaning] of Object.entries(MORPHEMIC_ROOTS)) {
      if (lower.includes(root)) {
        foundMeanings.push(meaning);
        usedRoots.push(root);
        if (foundMeanings.length >= 2) break;
      }
    }

    if (foundMeanings.length === 0) {
      return `Sugestão interpretativa ficcional: "Origem evocativa ligada à tradição de ${profile.name}"`;
    }

    if (foundMeanings.length === 1) {
      return `Sugestão interpretativa ficcional: "Associado à raiz '${usedRoots[0]}' (${foundMeanings[0]})"`;
    }

    return `Sugestão interpretativa ficcional: "Conjunção das raízes '${usedRoots[0]}' e '${usedRoots[1]}' (${foundMeanings.join(' e ')})"`;
  }

  /**
   * Generates names with full phonotactic validation and rejection diagnostic logs.
   */
  public static generateNamesWithDiagnostics(
    category: Category,
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    allProfiles: LinguisticProfile[]
  ): GenerationReport {
    const count = filters.count || 10;
    const results: GeneratedName[] = [];
    const rejections: RejectedCandidateLog[] = [];
    const inv = buildPhonotacticInventory(profile, filters);

    // Extract active custom rule hints so synthesis cooperates with rules instead of blind trial
    const activeRules = (profile.customRules || []).filter(
      (r) => r.isActive && (r.affectedCategories.length === 0 || r.affectedCategories.includes(category))
    );

    const isNobleContext =
      filters.surnameType === 'nobre' ||
      filters.characterType === 'nobre' ||
      (filters.subCategory || '').toLowerCase().includes('nobre');

    const forceVowelEnding = activeRules.some(
      (r) =>
        r.conditionType === 'noble_vowel_ending' &&
        (isNobleContext || (r.id !== 'rule_avenir_1' && (r.conditionValue || '').toLowerCase() !== 'apenas_nobre'))
    );

    const forbidDoubleConsonantEnd = activeRules.some((r) => r.conditionType === 'no_double_consonants_end');

    const suffixRule = activeRules.find((r) => r.conditionType === 'category_suffix' && r.conditionValue?.trim());
    const mandatorySuffix = suffixRule?.conditionValue?.trim();

    const syllableLimitRule = activeRules.find((r) => r.conditionType === 'syllable_limit');
    const ruleMaxSyllables = syllableLimitRule
      ? parseInt(syllableLimitRule.conditionValue || String(profile.rules.maxSyllables || 3), 10)
      : undefined;

    const forbiddenStarts: string[] = [];
    activeRules
      .filter((r) => r.conditionType === 'forbidden_starts')
      .forEach((r) => {
        (r.conditionValue || 'k,x,z')
          .toLowerCase()
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((f) => forbiddenStarts.push(f));
      });

    let attempts = 0;
    const maxAttempts = Math.max(180, count * 60);

    while (results.length < count && attempts < maxAttempts) {
      attempts++;

      let targetSylOverride: number | undefined;
      if (ruleMaxSyllables && !isNaN(ruleMaxSyllables)) {
        const minS = Math.min(Math.max(1, profile.rules.minSyllables || 1), ruleMaxSyllables);
        targetSylOverride = Math.floor(Math.random() * (ruleMaxSyllables - minS + 1)) + minS;
      }

      const synthOpts: RootSynthesisOptions = {
        targetSyllablesOverride: targetSylOverride,
        forceVowelEnding,
        forbidDoubleConsonantEnd,
        mandatorySuffix,
        forbiddenStarts,
        preferredGender: category === 'personagens' ? filters.characterGender : undefined,
      };

      const baseWord = this.generateLexicalRoot(profile, filters, inv, synthOpts);
      const { item: candidateItem, lexicalRoots } = this.formatByCategory(
        baseWord,
        category,
        profile,
        filters,
        inv,
        synthOpts,
        allProfiles
      );

      // Final whole-name + lexical-parts validation BEFORE presentation
      const validation = validateNameDetailed(candidateItem.name, profile, filters, category, {
        mode: 'strict',
        explicitLexicalRoots: lexicalRoots,
      });

      if (!validation.valid) {
        if (rejections.length < 100) {
          rejections.push({
            candidate: candidateItem.name,
            violations: validation.violations,
          });
        }
        continue;
      }

      if (results.some((r) => r.name.toLowerCase() === candidateItem.name.toLowerCase())) {
        continue;
      }

      results.push(candidateItem);
    }

    let warning: string | undefined;
    if (results.length < count) {
      const topReason = rejections[0]?.violations[0]?.reason || 'restrições conflitantes nos filtros ou regras';
      warning =
        results.length === 0
          ? `Nenhum nome pôde atender simultaneamente a todas as regras configuradas (${topReason}). Revise os filtros ou regras personalizadas.`
          : `Foram gerados ${results.length} de ${count} nomes válidos dentro do limite de tentativas (${topReason}).`;
    }

    const report: GenerationReport = {
      results,
      totalAttempts: attempts,
      acceptedCount: results.length,
      rejectedCount: rejections.length,
      rejections,
      warning,
    };

    this.lastReport = report;
    return report;
  }

  /**
   * Standard name generator entrypoint preserving full compatibility across all Nomen views.
   */
  public static generateNames(
    category: Category,
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    allProfiles: LinguisticProfile[]
  ): GeneratedName[] {
    const report = this.generateNamesWithDiagnostics(category, profile, filters, allProfiles);
    return report.results;
  }

  /**
   * Formats the base word into its category-specific expression, generating any secondary compound
   * roots through the same phonotactic engine and returning explicit lexical roots for validation.
   */
  private static formatByCategory(
    base: string,
    category: Category,
    profile: LinguisticProfile,
    filters: GenerationFilterState,
    inv: PhonotacticInventory,
    synthOpts: RootSynthesisOptions,
    _allProfiles: LinguisticProfile[]
  ): { item: GeneratedName; lexicalRoots: string[] } {
    let formattedName = base;
    const lexicalRoots: string[] = [base];
    let subCategory = filters.subCategory || 'Geral';
    let notes = `Origem fonética: ${profile.name}`;
    const metadata: Record<string, any> = {};

    const subLow = (filters.subCategory || '').toLowerCase();

    switch (category) {
      case 'personagens': {
        subCategory = filters.subCategory || filters.characterType || 'Nome Próprio';
        if (filters.characterGender === 'masculino') {
          notes += ' · Convenção masculina tradicional';
        } else if (filters.characterGender === 'feminino') {
          notes += ' · Convenção feminina tradicional';
        } else if (filters.characterGender === 'neutro') {
          notes += ' · Forma neutra ou invariante';
        }

        const effectiveCharType =
          subLow.includes('completo')
            ? 'completo'
            : subLow.includes('nobre')
              ? 'nobre'
              : subLow.includes('pseudônimo') || subLow.includes('pseudonimo')
                ? 'pseudonimo'
                : subLow.includes('codinome')
                  ? 'codinome'
                  : subLow.includes('título') || subLow.includes('titulo')
                    ? 'titulo'
                    : filters.characterType || 'individual';

        if (effectiveCharType === 'completo') {
          const surnameRoot = this.generateLexicalRoot(profile, filters, inv, {
            ...synthOpts,
            preferredGender: undefined,
          });
          formattedName = `${formattedName} ${surnameRoot}`;
          lexicalRoots.push(surnameRoot);
        } else if (effectiveCharType === 'nobre') {
          formattedName = `${this.randomChoice(NOBLE_TITLES)} ${formattedName}`;
        } else if (effectiveCharType === 'pseudonimo') {
          formattedName = `"${formattedName}"`;
        } else if (effectiveCharType === 'codinome') {
          formattedName = `Código: ${formattedName.toUpperCase()}`;
        } else if (effectiveCharType === 'titulo') {
          formattedName = `${formattedName}, ${this.randomChoice(PERSONAL_TITLES)}`;
        }
        break;
      }

      case 'sobrenomes': {
        subCategory = filters.subCategory || filters.surnameType || 'Sobrenome Isolado';
        const effectiveSurnameType =
          subLow.includes('nobre')
            ? 'nobre'
            : subLow.includes('hifenizado') || subLow.includes('composto')
              ? 'hifenizado'
              : subLow.includes('nome + sobrenome')
                ? 'completo'
                : subLow.includes('geográfica') || subLow.includes('geografica')
                  ? 'geografico'
                  : filters.surnameType || 'isolado';

        if (effectiveSurnameType === 'nobre') {
          if (profile.id === 'avenir') {
            formattedName = `de ${formattedName}`;
          } else if (profile.id === 'etereo' && profile.rules.allowApostrophes) {
            formattedName = `d’${formattedName}`;
          } else {
            formattedName = `Casa ${formattedName}`;
          }
          notes += ' · Linhagem nobre registrada';
        } else if (effectiveSurnameType === 'hifenizado') {
          const second = this.generateLexicalRoot(profile, { ...filters, length: 'curto' }, inv, {
            ...synthOpts,
            targetSyllablesOverride: Math.max(1, Math.min(2, profile.rules.maxSyllables || 2)),
          });
          if (profile.rules.allowHyphens) {
            const compound = `${formattedName}-${second}`;
            formattedName = compound;
            lexicalRoots.length = 0;
            lexicalRoots.push(compound);
          } else {
            // Profile forbids hyphens: form a two-root compound surname separated by space
            formattedName = `${formattedName} ${second}`;
            lexicalRoots.push(second);
          }
        } else if (effectiveSurnameType === 'completo') {
          const first = this.generateLexicalRoot(profile, filters, inv, synthOpts);
          formattedName = `${first} ${formattedName}`;
          lexicalRoots.unshift(first);
        } else if (effectiveSurnameType === 'geografico') {
          const regionAnchor = this.generateLexicalRoot(profile, { ...filters, length: 'curto' }, inv, {
            ...synthOpts,
            targetSyllablesOverride: Math.max(2, profile.rules.minSyllables || 2),
          });
          formattedName = `${formattedName} de ${regionAnchor}`;
          lexicalRoots.push(regionAnchor);
        }
        break;
      }

      case 'lugares': {
        subCategory = filters.subCategory || 'Cidade';
        const lowerSub = subCategory.toLowerCase();
        let prefixList: string[] = [];

        for (const [key, list] of Object.entries(PLACE_PREFIXES)) {
          if (lowerSub.includes(key)) {
            prefixList = list;
            break;
          }
        }

        if (prefixList.length > 0 && Math.random() < 0.6) {
          const prefix = this.randomChoice(prefixList);
          formattedName = `${prefix} ${formattedName}`;
        }

        if (filters.placeLandscape && filters.placeLandscape !== 'qualquer') {
          notes += ` · Bioma: ${filters.placeLandscape}`;
        }
        if (filters.placeStyle && filters.placeStyle !== 'qualquer') {
          notes += ` · Estilo: ${filters.placeStyle}`;
        }
        break;
      }

      case 'nacoes': {
        subCategory = filters.subCategory || 'Reino';
        const polityTypes = [
          'Reino de',
          'Império de',
          'República de',
          'Confederação de',
          'Província de',
          'Principado de',
          'Território Livre de',
        ];
        const pType = this.randomChoice(polityTypes);
        const coreName = formattedName;
        formattedName = `${pType} ${coreName}`;

        metadata.officialName = formattedName;
        metadata.popularName = coreName;
        metadata.demonym = `${coreName.toLowerCase()}iano / ${coreName.toLowerCase()}iana`;
        notes += ` · Gentílico sugerido: ${metadata.demonym}`;
        break;
      }

      case 'astronomia': {
        subCategory = filters.subCategory || 'Planeta';
        if (filters.astronomyOrigin === 'cientifico') {
          const num = Math.floor(Math.random() * 899) + 100;
          formattedName = `${formattedName}-${num}`;
          notes += ' · Nomenclatura astronômica catalogada';
        } else if (filters.astronomyOrigin === 'antigo') {
          formattedName = `${formattedName} Primeva`;
          notes += ' · Designação astromítica de civilizações pretéritas';
        }
        break;
      }

      case 'especies': {
        subCategory = filters.subCategory || 'Espécie';
        if (subCategory.toLowerCase().includes('científica') || subCategory.toLowerCase().includes('binominal')) {
          const secondWord = this.generateLexicalRoot(profile, { ...filters, length: 'curto' }, inv, synthOpts).toLowerCase();
          formattedName = `${formattedName} ${secondWord}`;
          lexicalRoots.push(secondWord);
          notes += ' · Classificação taxonômica binominal fictícia';
        } else if (subCategory.toLowerCase().includes('clã') || subCategory.toLowerCase().includes('linhagem')) {
          formattedName = `Linhagem ${formattedName}`;
        }
        break;
      }

      case 'criaturas': {
        subCategory = filters.subCategory || 'Criatura Lendária';
        if (Math.random() < 0.5) {
          const epithet = this.randomChoice(EPITHETS_CREATURES);
          metadata.epithet = epithet;
          formattedName = `${formattedName}, ${epithet}`;
        }
        break;
      }

      case 'organizacoes': {
        subCategory = filters.subCategory || 'Instituição';
        const orgStyle = filters.orgStyle || 'cientifico';
        const conf = ORG_TYPE_WORDS[orgStyle] || ORG_TYPE_WORDS['cientifico'];
        const titleLead = this.randomChoice(conf.terms);
        const fullName = `${titleLead} ${formattedName}`;

        const words = fullName
          .split(' ')
          .filter((w) => w.length > 2 && !['de', 'dos', 'das', 'do', 'da'].includes(w.toLowerCase()));
        const acronym = words.map((w) => w[0].toUpperCase()).join('');

        metadata.acronym = acronym;
        metadata.fullName = fullName;
        formattedName = filters.includeAcronym ? `${fullName} (${acronym})` : fullName;
        notes += ` · Sigla derivada: ${acronym} · Estilo: ${orgStyle}`;
        break;
      }

      case 'religioes': {
        subCategory = filters.subCategory || 'Divindade';
        if (subCategory.toLowerCase().includes('panteão')) {
          formattedName = `Panteão de ${formattedName}`;
        } else if (subCategory.toLowerCase().includes('ritual') || subCategory.toLowerCase().includes('rito')) {
          formattedName = `Rito de ${formattedName}`;
        } else if (subCategory.toLowerCase().includes('divindade')) {
          const divTitles = ['O Tecedor', 'A Luz Velada', 'O Silencioso', 'A Senhora das Marés', 'O Vigia'];
          metadata.epithet = this.randomChoice(divTitles);
          formattedName = `${formattedName} (${metadata.epithet})`;
        }
        break;
      }

      case 'livre': {
        subCategory = 'Criação Livre';
        break;
      }
    }

    // Apply custom user prefixes and suffixes if provided
    if (filters.customPrefix.trim()) {
      const cleanPref = filters.customPrefix.trim();
      if (cleanPref.endsWith('-')) {
        const joined = `${cleanPref}${formattedName}`;
        formattedName = joined;
      } else {
        formattedName = `${cleanPref} ${formattedName}`;
      }
    }
    if (filters.customSuffix.trim()) {
      const cleanSuf = filters.customSuffix.trim();
      if (cleanSuf.startsWith('-')) {
        const rawSuf = cleanSuf.slice(1);
        const lastRoot = lexicalRoots[lexicalRoots.length - 1];
        const mergedLast = `${lastRoot}${rawSuf}`;
        formattedName = formattedName.replace(new RegExp(`${this.escapeRegExp(lastRoot)}$`), mergedLast);
        lexicalRoots[lexicalRoots.length - 1] = mergedLast;
      } else {
        formattedName = `${formattedName} ${cleanSuf}`;
      }
    }

    const pronunciation = this.generatePronunciation(lexicalRoots.join(' '), profile);
    const meaning = this.deriveInterpretativeMeaning(lexicalRoots.join(' '), profile);

    return {
      item: {
        id: 'gen_' + Math.random().toString(36).substring(2, 9),
        name: formattedName,
        category,
        subCategory,
        linguisticOrigin: profile.name,
        profileId: profile.id,
        pronunciation,
        meaning,
        notes,
        generationSource: 'motor_procedural',
        metadata,
        createdAt: new Date().toISOString(),
      },
      lexicalRoots,
    };
  }

  /**
   * Generates structured, phonotactically validated morphological variations of a given name
   * for VariationsModal and derivative workflows.
   */
  public static generateStructuredVariations(
    baseItem: GeneratedName,
    profile: LinguisticProfile
  ): StructuredVariationItem[] {
    const inv = buildPhonotacticInventory(profile);
    const extracted = validateNameDetailed(baseItem.name, profile, {}, baseItem.category);
    void extracted;

    // Extract primary lexical stem
    const cleanWords = baseItem.name
      .replace(/\([^)]*\)/g, '')
      .replace(/,\s+.*$/, '')
      .replace(/["""«»]/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const rawCore = cleanWords[cleanWords.length - 1] || baseItem.name.trim();
    const syllables = splitPhonologicalSyllables(rawCore, profile);

    const results: StructuredVariationItem[] = [];
    const seen = new Set<string>([rawCore.toLowerCase()]);

    const tryAdd = (type: string, candidateRaw: string, description: string) => {
      const candidate = this.capitalize(candidateRaw.trim());
      if (!candidate || seen.has(candidate.toLowerCase())) return;
      const check = validateNameDetailed(candidate, profile, {}, baseItem.category, {
        mode: 'ai', // Validate inventory, clusters, orthography & rules while allowing derived lengths
        explicitLexicalRoots: [candidate],
      });
      if (check.valid) {
        seen.add(candidate.toLowerCase());
        results.push({
          type,
          name: candidate,
          ipa: generateDetailedIPA(candidate, profile).ipa,
          description,
        });
      }
    };

    // 1. Apophony / Vowel Shift (respecting vowel harmony & plain vowels)
    if (syllables.length > 0) {
      const shiftedSyls = syllables.map((s, idx) => {
        if (idx === syllables.length - 1 || Math.random() < 0.6) {
          const sylGraphemes = splitGraphemes(s);
          let replaced = false;
          return sylGraphemes
            .map((g) => {
              if (replaced || !isVowelChar(g, profile)) return g;
              replaced = true;
              const lowerG = g.toLowerCase();
              const baseV = ACCENT_TO_BASE_VOWEL[lowerG] || lowerG;
              const candidates = inv.plainVowels.filter(
                (pv) => pv !== baseV && pv !== lowerG && (profile.id !== 'kuun-juuret' || !/[äö]/.test(pv))
              );
              return candidates.length > 0 ? this.randomChoice(candidates) : g;
            })
            .join('');
        }
        return s;
      });
      tryAdd(
        'Alternância Fonética (Apofonia)',
        shiftedSyls.join(''),
        'Variação nas vogais nucleares preservando a estrutura silábica autorizada.'
      );
    }

    // 2. Morphological Lineage Suffix
    if (inv.validSuffixes.length > 0) {
      const baseStem = syllables.length >= 2 ? syllables.slice(0, -1).join('') : syllables.join('');
      for (const suf of this.shuffle(inv.validSuffixes)) {
        const sufLow = suf.toLowerCase();
        if (checkBoundaryTransition(baseStem, sufLow, profile, inv).ok) {
          tryAdd(
            'Variação Morfológica (Sufixo de Linhagem)',
            baseStem + sufLow,
            `Emprego da terminação característica '-${sufLow}' de ${profile.name}.`
          );
          break;
        }
      }
    }

    // 3. Constructive Prefix Derivation
    if (inv.validPrefixes.length > 0) {
      const tailStem = syllables.length >= 2 ? syllables.slice(1).join('') : syllables.join('');
      for (const pref of this.shuffle(inv.validPrefixes)) {
        const prefLow = pref.toLowerCase();
        if (checkBoundaryTransition(prefLow, tailStem, profile, inv).ok) {
          tryAdd(
            'Derivação Afixal (Prefixo Construtivo)',
            prefLow + tailStem,
            `Combinação com o prefixo formativo '${this.capitalize(prefLow)}' da tradição de ${profile.name}.`
          );
          break;
        }
      }
    }

    // 4. Hypocoristic / Shortened Form (by whole syllables, never raw character slicing!)
    if (syllables.length >= 2) {
      let shortCand = syllables.slice(0, 2).join('');
      if (shortCand.toLowerCase() === rawCore.toLowerCase() && inv.plainVowels.length > 0) {
        shortCand = syllables[0] + this.randomChoice(inv.plainVowels);
      }
      tryAdd(
        'Forma Breve / Registro Hipocorístico',
        shortCand,
        'Forma concisa formada por redução silábica natural.'
      );
    }

    // 5. Compound / Honorific Variant (uses hyphen ONLY if allowHyphens is true, otherwise agglutinates harmoniously)
    const secondRoot = this.generateLexicalRoot(profile, { ...DEFAULT_FILTER_STATE, length: 'curto' }, inv, {
      targetSyllablesOverride: Math.max(1, Math.min(2, profile.rules.minSyllables || 2)),
    });
    if (profile.rules.allowHyphens) {
      tryAdd(
        'Variante Composta / Denominação Honorífica',
        `${this.capitalize(syllables.slice(0, 2).join(''))}-${secondRoot}`,
        'Forma composta hifenizada autorizada pelas convenções de escrita do perfil.'
      );
    } else if (inv.validEndings.length > 0) {
      for (const end of this.shuffle(inv.validEndings)) {
        const endLow = end.toLowerCase();
        const stem = syllables.slice(0, Math.min(2, syllables.length)).join('');
        if (checkBoundaryTransition(stem, endLow, profile, inv).ok) {
          tryAdd(
            'Variante Arcaica / Declinada',
            stem + endLow,
            `Forma declinada com desinência tradicional '-${endLow}' de ${profile.name}.`
          );
          break;
        }
      }
    }

    // Ensure at least 4 valid variations by synthesizing closely related roots if needed
    let extraAttempts = 0;
    while (results.length < 4 && extraAttempts < 20) {
      extraAttempts++;
      const related = this.generateLexicalRoot(profile, DEFAULT_FILTER_STATE, inv);
      tryAdd(
        'Cognato Fonológico do Perfil',
        related,
        `Forma aparentada gerada sob o mesmo inventário fonotático de ${profile.name}.`
      );
    }

    return results;
  }

  /**
   * Generates simple string list of morphological variations of a given name
   */
  public static generateVariations(
    originalName: string,
    profile: LinguisticProfile,
    count: number = 4
  ): string[] {
    const dummyItem: GeneratedName = {
      id: 'tmp',
      name: originalName,
      category: 'personagens',
      linguisticOrigin: profile.name,
      profileId: profile.id,
      pronunciation: '',
      meaning: '',
      createdAt: '',
    };
    return this.generateStructuredVariations(dummyItem, profile)
      .map((v) => v.name)
      .slice(0, count);
  }

  private static randomChoice<T>(arr: T[]): T {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  private static shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  private static escapeRegExp(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private static capitalize(str: string): string {
    if (!str) return '';
    return str
      .split('-')
      .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
      .join('-');
  }
}
