import {
  Category,
  CustomRule,
  GenerationFilterState,
  LinguisticProfile,
  RuleViolation,
  ValidationResult,
} from '../types/nomen';

const ALL_VOWEL_CHARS = new Set([
  'a', 'e', 'i', 'o', 'u', 'y',
  'ä', 'ë', 'ï', 'ö', 'ü', 'ÿ',
  'å', 'ø', 'æ', 'œ',
  'á', 'é', 'í', 'ó', 'ú',
  'â', 'ê', 'ô', 'à', 'ã', 'õ',
  'è', 'ì', 'ò', 'ù', 'î', 'û',
  'ā', 'ē', 'ī', 'ō', 'ū', 'ȳ',
  'ă', 'ĕ', 'ĭ', 'ŏ', 'ŭ',
  'ǎ', 'ě', 'ǐ', 'ǒ', 'ǔ',
  'ą', 'ę', 'į', 'ų', 'ő', 'ű', 'ė', 'ů',
  'ə', 'ɛ', 'ɔ', 'ɪ', 'ʊ', 'ʌ', 'ɑ', 'ɒ', 'ɨ', 'ʉ', 'ɯ', 'ɤ',
]);

export const PROSODIC_ACCENT_VOWELS = new Set([
  'á', 'é', 'í', 'ó', 'ú',
  'â', 'ê', 'ô', 'à', 'ã', 'õ',
]);

export const ACCENT_TO_BASE_VOWEL: Record<string, string> = {
  á: 'a', à: 'a', â: 'a', ã: 'a',
  é: 'e', ê: 'e',
  í: 'i',
  ó: 'o', ô: 'o', õ: 'o',
  ú: 'u',
};

const BASE_TO_ACCENT_DEFAULT: Record<string, string[]> = {
  a: ['á', 'â', 'à'],
  e: ['é', 'ê'],
  i: ['í'],
  o: ['ó', 'ô'],
  u: ['ú'],
};

const LATIN_BASE_VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'y']);
const GRAPHEME_SEGMENTER =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

/**
 * Splits a string into visual grapheme clusters while preserving original Unicode diacritics.
 */
export function splitGraphemes(text: string): string[] {
  const normalized = (text || '').normalize('NFC');
  if (!normalized) return [];
  if (GRAPHEME_SEGMENTER) {
    return Array.from(GRAPHEME_SEGMENTER.segment(normalized), (s) => s.segment);
  }
  return normalized.match(/\P{M}\p{M}*/gu) || Array.from(normalized);
}

/**
 * Checks whether a single grapheme is a Unicode alphabetic or phonetic letter (with optional combining marks).
 */
export function isUnicodeLetterGrapheme(grapheme: string): boolean {
  const g = (grapheme || '').normalize('NFC');
  if (!g) return false;
  return /^\p{L}\p{M}*$/u.test(g);
}

/**
 * Checks whether a phoneme/cluster token consists solely of Unicode alphabetic/phonetic graphemes
 * (rejecting numbers, punctuation, symbols, and whitespace).
 */
export function isAlphabeticPhoneme(token: string, maxGraphemes = 3): boolean {
  const trimmed = (token || '').normalize('NFC').trim();
  if (!trimmed || /\s/u.test(trimmed)) return false;
  const graphemes = splitGraphemes(trimmed);
  if (graphemes.length === 0 || graphemes.length > maxGraphemes) return false;
  return graphemes.every((g) => isUnicodeLetterGrapheme(g));
}

export function containsNumericChar(text: string): boolean {
  return /\p{N}/u.test((text || '').normalize('NFC'));
}

const KNOWN_DIGRAPHS = ['th', 'ch', 'sh', 'kh', 'ph', 'gh'] as const;

const PURE_CODA_CLUSTERS = new Set([
  'rd', 'ld', 'rn', 'rk', 'lk', 'rt', 'lt', 'nt', 'nk',
  'mp', 'nd', 'ng', 'xt', 'nth', 'rth', 'lth', 'ft', 'pt', 'ct', 'kt',
]);

const NATURAL_GEMINATE_CONSONANTS = new Set(['l', 'n', 'm', 'r', 's', 't', 'k', 'p']);
const SONORANT_CODAS = new Set(['r', 'l', 'n', 'm', 's']);
const OBSTRUENT_STOPS = new Set(['p', 'b', 't', 'd', 'k', 'g', 'q', 'c']);

// Known Portuguese framing words added by category templates (not fictional roots)
const CATEGORY_FRAMING_WORDS = new Set([
  'de', 'da', 'do', 'dos', 'das', 'von',
  'lorde', 'dama', 'arquiduque', 'pretor', 'patrício', 'viscondessa', 'barão', 'legado',
  'casa', 'ramo', 'clã', 'linhagem',
  'porto', 'cidadela', 'alto', 'alta', 'nova', 'vale', 'vila', 'grande', 'metrópole', 'baluarte',
  'bosque', 'matas', 'selva', 'floresta', 'escura', 'pico', 'cordilheira', 'monte', 'cume', 'espinhaço',
  'rio', 'corrente', 'águas', 'calmas', 'torrente', 'lago', 'espelho', 'mar', 'profundo', 'golfo', 'enseada',
  'oceano', 'ilha', 'atol', 'arquipélago', 'areias', 'ermos', 'deserto', 'vastidão',
  'garganta', 'gruta', 'abismo', 'cavernas', 'ruínas', 'vestígios', 'cripta', 'arcos', 'caídos',
  'santuário', 'colina', 'sagrada', 'altar', 'preces',
  'reino', 'império', 'república', 'confederação', 'província', 'principado', 'território', 'livre',
  'primeva', 'panteão', 'rito', 'código',
  'instituto', 'pesquisa', 'academia', 'estudos', 'observatório', 'central', 'colégio', 'ciências', 'laboratório', 'astral',
  'conselho', 'supremo', 'ministério', 'assuntos', 'tribunal', 'superior', 'chancelaria', 'comissão', 'geral',
  'guarda', 'pretoriana', 'legião', 'ferro', 'companhia', 'lanças', 'vanguarda', 'alada', 'ordem', 'marcial',
  'consórcio', 'mercantil', 'guilda', 'comerciantes', 'navegação', 'sindicato', 'mineiro',
  'irmandade', 'círculo', 'conclave', 'clérigos', 'sodalício', 'luz',
  'pacto', 'oculto', 'sombras', 'velada', 'liga', 'renegados',
  'sociedade', 'assembleia', 'notáveis', 'câmara', 'tradicional',
  'o', 'a', 'os', 'as',
]);

export interface PhonotacticInventory {
  allowedVowels: string[];
  plainVowels: string[];
  accentedVowels: string[];
  predominantPlainVowels: string[];
  complexNuclei: string[];
  activeDigraphs: string[];
  onsetSingleConsonants: string[];
  predominantOnsetConsonants: string[];
  onsetClusters: string[];
  codaSingleConsonants: string[];
  codaClusters: string[];
  validStructures: string[];
  validPrefixes: string[];
  validSuffixes: string[];
  validEndings: string[];
  allowInitialClusters: boolean;
}

export interface TokenUnit {
  text: string;
  kind: 'V' | 'C' | 'SEP';
}

export function isVowelChar(ch: string, profile?: LinguisticProfile): boolean {
  const normalized = (ch || '').normalize('NFC').toLowerCase().trim();
  if (!normalized) return false;

  if (profile) {
    const profileVowels = new Set(
      (profile.rules.vowels || []).map((v) => v.normalize('NFC').toLowerCase().trim())
    );
    if (profileVowels.has(normalized)) return true;

    const profileConsonants = new Set(
      (profile.rules.consonants || []).map((c) => c.normalize('NFC').toLowerCase().trim())
    );
    if (profileConsonants.has(normalized)) return false;
  }

  if (ALL_VOWEL_CHARS.has(normalized)) return true;

  // Support phonetic length markers (e.g., aː, äː)
  if (normalized.endsWith('ː') && normalized.length > 1) {
    return isVowelChar(normalized.slice(0, -1), profile);
  }

  // Fallback for any Latin Unicode vowel with diacritics (e.g. ë, ï, ā, ę, ů, ė, etc.)
  const nfdBase = normalized.normalize('NFD')[0];
  if (nfdBase && LATIN_BASE_VOWELS.has(nfdBase) && isUnicodeLetterGrapheme(normalized)) {
    return true;
  }

  return false;
}

export function getActiveDigraphs(profile: LinguisticProfile): string[] {
  const allowedPool = new Set([
    ...profile.rules.consonants.map((c) => c.normalize('NFC').toLowerCase().trim()),
    ...profile.rules.permittedClusters.map((c) => c.normalize('NFC').toLowerCase().trim()),
  ]);
  const forbiddenPool = new Set([
    ...profile.rules.forbiddenConsonants.map((c) => c.normalize('NFC').toLowerCase().trim()),
    ...profile.rules.forbiddenClusters.map((c) => c.normalize('NFC').toLowerCase().trim()),
  ]);

  const result = new Set<string>();
  for (const dg of KNOWN_DIGRAPHS) {
    if (allowedPool.has(dg) && !forbiddenPool.has(dg)) {
      result.add(dg);
    }
  }

  // Also treat any multi-grapheme consonant defined directly in profile.rules.consonants as a single consonant unit
  for (const rawCons of profile.rules.consonants) {
    const c = rawCons.normalize('NFC').toLowerCase().trim();
    if (!c || forbiddenPool.has(c)) continue;
    const gLen = splitGraphemes(c).length;
    if (gLen >= 2 && gLen <= 3 && isAlphabeticPhoneme(c, 3)) {
      result.add(c);
    }
  }

  return Array.from(result).sort((a, b) => splitGraphemes(b).length - splitGraphemes(a).length || b.length - a.length);
}

/**
 * Tokenizes a single word into vowel/consonant grapheme units (recognizing active digraphs and Unicode alphabets).
 * Note: 'y' before a vowel at the start of a syllable or after 'l'/'r' in 'ly'/'ry' clusters can act as glide,
 * while 'y' between consonants or at word end acts as a vocalic nucleus.
 */
export function tokenizeWordUnits(word: string, profile: LinguisticProfile): TokenUnit[] {
  const graphemes = splitGraphemes((word || '').normalize('NFC').toLowerCase().trim());
  const activeDigraphs = getActiveDigraphs(profile);
  const activeDigraphUnits = activeDigraphs.map((dg) => ({
    text: dg,
    parts: splitGraphemes(dg),
  }));
  const permittedClustersLower = profile.rules.permittedClusters.map((c) =>
    c.normalize('NFC').toLowerCase().trim()
  );
  const tokens: TokenUnit[] = [];

  let i = 0;
  while (i < graphemes.length) {
    const ch = graphemes[i];
    if (ch === '-' || ch === "'" || ch === '’' || ch === ' ') {
      tokens.push({ text: ch, kind: 'SEP' });
      i++;
      continue;
    }

    // Check multi-grapheme consonants / digraphs first (longest match)
    let matchedDigraph: { text: string; len: number } | null = null;
    for (const dg of activeDigraphUnits) {
      if (i + dg.parts.length <= graphemes.length) {
        let matches = true;
        for (let k = 0; k < dg.parts.length; k++) {
          if (graphemes[i + k] !== dg.parts[k]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          matchedDigraph = { text: dg.text, len: dg.parts.length };
          break;
        }
      }
    }
    if (matchedDigraph) {
      tokens.push({ text: matchedDigraph.text, kind: 'C' });
      i += matchedDigraph.len;
      continue;
    }

    // Merge vowel + phonetic length marker 'ː' if present as separate graphemes
    const nextRaw = i + 1 < graphemes.length ? graphemes[i + 1] : '';
    if (nextRaw === 'ː' && isVowelChar(ch, profile)) {
      tokens.push({ text: ch + 'ː', kind: 'V' });
      i += 2;
      continue;
    }

    // Handle 'y': if 'y' is word-initial followed by a vowel (e.g. 'Yar') AND 'y' is in vowels/consonants,
    // treat initial 'y' before vowel as glide 'C' so 'Yar' is CVC (1 syllable), while 'Ely' / 'Silvyr' / 'Oryn' is 'V'.
    if (ch === 'y') {
      const prev = i > 0 ? graphemes[i - 1] : '';
      const next = i + 1 < graphemes.length ? graphemes[i + 1] : '';
      const prevIsSepOrEmpty = !prev || prev === '-' || prev === "'" || prev === '’' || prev === ' ';
      if (prevIsSepOrEmpty && next && isVowelChar(next, profile) && next !== 'y') {
        tokens.push({ text: ch, kind: 'C' });
        i++;
        continue;
      }
      // Also if 'ly' or 'ry' is in permittedClusters and followed by a vowel (e.g. 'lya'), 'y' acts as palatal glide
      if (
        (prev === 'l' || prev === 'r') &&
        permittedClustersLower.includes(prev + 'y') &&
        next &&
        isVowelChar(next, profile) &&
        next !== 'y'
      ) {
        tokens.push({ text: ch, kind: 'C' });
        i++;
        continue;
      }
    }

    if (isVowelChar(ch, profile)) {
      tokens.push({ text: ch, kind: 'V' });
    } else if (isUnicodeLetterGrapheme(ch)) {
      tokens.push({ text: ch, kind: 'C' });
    }
    i++;
  }

  return tokens;
}

/**
 * Splits a lexical word into phonological syllables, grouping diphthongs and configured vowel sequences
 * into single vocalic nuclei so syllable counts match natural pronunciation.
 */
export function splitPhonologicalSyllables(word: string, profile: LinguisticProfile): string[] {
  const cleanSegments = word
    .trim()
    .split(/[\s\-’']+/)
    .filter(Boolean);

  if (cleanSegments.length === 0) return [];
  if (cleanSegments.length > 1) {
    return cleanSegments.flatMap((seg) => splitPhonologicalSyllables(seg, profile));
  }

  const singleWord = cleanSegments[0];
  const tokens = tokenizeWordUnits(singleWord, profile).filter((t) => t.kind !== 'SEP');
  if (tokens.length === 0) return [];

  const validPairs = new Set([
    ...profile.rules.vowelSequences.map((v) => v.toLowerCase()),
    ...profile.rules.diphthongs.map((v) => v.toLowerCase()),
    // Common universal diphthongs when formed naturally
    'ai', 'ei', 'oi', 'ui', 'au', 'eu', 'ou', 'ae', 'ia', 'ie', 'io', 'ua', 'uo',
    'aa', 'ee', 'ii', 'oo', 'uu', 'yy', 'ay', 'ey', 'oy', 'äi', 'öi',
  ]);

  // Collapse adjacent V tokens that form a single vocalic nucleus (diphthong / long vowel)
  interface CollapsedBlock {
    text: string;
    kind: 'V' | 'C';
  }

  const blocks: CollapsedBlock[] = [];
  let idx = 0;
  while (idx < tokens.length) {
    const cur = tokens[idx];
    if (cur.kind === 'V') {
      const next = tokens[idx + 1];
      if (next && next.kind === 'V') {
        const exactPair = cur.text + next.text;
        const pairBase =
          (ACCENT_TO_BASE_VOWEL[cur.text] || cur.text) +
          (ACCENT_TO_BASE_VOWEL[next.text] || next.text);
        const bothAccented =
          PROSODIC_ACCENT_VOWELS.has(cur.text) && PROSODIC_ACCENT_VOWELS.has(next.text);
        if (!bothAccented && (validPairs.has(exactPair) || validPairs.has(pairBase))) {
          blocks.push({ text: exactPair, kind: 'V' });
          idx += 2;
          continue;
        }
      }
      blocks.push({ text: cur.text, kind: 'V' });
      idx++;
    } else {
      blocks.push({ text: cur.text, kind: 'C' });
      idx++;
    }
  }

  // Locate vowel nuclei indices
  const nucleusIndices: number[] = [];
  blocks.forEach((b, i) => {
    if (b.kind === 'V') nucleusIndices.push(i);
  });

  if (nucleusIndices.length === 0) {
    return [singleWord.toLowerCase()];
  }

  if (nucleusIndices.length === 1) {
    return [blocks.map((b) => b.text).join('')];
  }

  const onsetClusterSet = new Set(
    profile.rules.permittedClusters
      .map((c) => c.toLowerCase())
      .filter((c) => !PURE_CODA_CLUSTERS.has(c) && !(c.length === 2 && c[0] === c[1]))
  );

  const syllables: string[] = [];
  let sylStart = 0;

  for (let n = 0; n < nucleusIndices.length - 1; n++) {
    const vCurr = nucleusIndices[n];
    const vNext = nucleusIndices[n + 1];
    const consonantCountBetween = vNext - vCurr - 1;

    let splitBeforeBlock = vNext;
    if (consonantCountBetween === 0) {
      // Hiatus V.V
      splitBeforeBlock = vNext;
    } else if (consonantCountBetween === 1) {
      // V.CV (Maximal Onset Principle)
      splitBeforeBlock = vNext - 1;
    } else if (consonantCountBetween === 2) {
      const c1 = blocks[vCurr + 1].text;
      const c2 = blocks[vCurr + 2].text;
      if (onsetClusterSet.has(c1 + c2)) {
        // V.CCV (e.g. A-bri, Vo-stov if st is onset, or VC.CV)
        splitBeforeBlock = vCurr + 1;
      } else {
        // VC.CV
        splitBeforeBlock = vCurr + 2;
      }
    } else {
      // 3+ consonants between vowels: keep first consonant as coda, rest as onset (VC.CCV) or VCC.CV
      const c2 = blocks[vCurr + 2].text;
      const c3 = blocks[vCurr + 3]?.text || '';
      if (onsetClusterSet.has(c2 + c3)) {
        splitBeforeBlock = vCurr + 2;
      } else {
        splitBeforeBlock = vNext - 1;
      }
    }

    const sylText = blocks
      .slice(sylStart, splitBeforeBlock)
      .map((b) => b.text)
      .join('');
    syllables.push(sylText);
    sylStart = splitBeforeBlock;
  }

  syllables.push(
    blocks
      .slice(sylStart)
      .map((b) => b.text)
      .join('')
  );

  return syllables.filter(Boolean);
}

export function countPhonologicalSyllables(word: string, profile: LinguisticProfile): number {
  return splitPhonologicalSyllables(word, profile).length;
}

/**
 * Determines which 0-based syllable index should carry primary prosodic stress for a profile.
 */
export function getExpectedStressedSyllableIndex(
  syllableCount: number,
  profile: LinguisticProfile
): number {
  if (syllableCount <= 1) return 0;

  // Finnic/Uralic Kuun Juuret explicitly uses fixed initial stress (first syllable)
  if (profile.id === 'kuun-juuret') {
    return 0;
  }

  switch (profile.rules.stressPattern) {
    case 'oxitona':
      return syllableCount - 1;
    case 'proparoxitona':
      return Math.max(0, syllableCount - 3);
    case 'paroxitona':
    default:
      return Math.max(0, syllableCount - 2);
  }
}

/**
 * Checks if a word segment (e.g. a prefix, suffix, or ending) satisfies basic inventory & cluster bans
 * so stale/conflicting affixes never pollute generation.
 */
function isAffixCompatibleWithInventory(
  affix: string,
  profile: LinguisticProfile,
  excludedList: string[]
): boolean {
  const lower = affix.toLowerCase().trim();
  if (!lower) return false;

  if (!profile.rules.allowApostrophes && /['’]/.test(lower)) return false;
  if (!profile.rules.allowHyphens && /-/.test(lower)) return false;
  if (!profile.rules.allowDoubleLetters && /(.)\1/i.test(lower.replace(/['’\-]/g, ''))) {
    return false;
  }

  for (const ex of excludedList) {
    if (ex && lower.includes(ex)) return false;
  }

  for (const fc of profile.rules.forbiddenClusters) {
    if (fc && lower.includes(fc.toLowerCase())) return false;
  }

  const allowedVowels = new Set(profile.rules.vowels.map((v) => v.toLowerCase()));
  const forbiddenVowels = new Set(profile.rules.forbiddenVowels.map((v) => v.toLowerCase()));
  const allowedConsonants = new Set([
    ...profile.rules.consonants.map((c) => c.toLowerCase()),
    ...getActiveDigraphs(profile),
  ]);
  const forbiddenConsonants = new Set(profile.rules.forbiddenConsonants.map((c) => c.toLowerCase()));

  const units = tokenizeWordUnits(lower, profile);
  for (const u of units) {
    if (u.kind === 'SEP') continue;
    if (u.kind === 'V') {
      if (forbiddenVowels.has(u.text)) return false;
      if (allowedVowels.size > 0 && !allowedVowels.has(u.text)) return false;
    } else if (u.kind === 'C') {
      if (forbiddenConsonants.has(u.text)) return false;
      // Note: 'y' glide is permitted if 'y' is in vowels or consonants
      if (u.text === 'y' && allowedVowels.has('y')) continue;
      if (allowedConsonants.size > 0 && !allowedConsonants.has(u.text)) return false;
    }
  }

  return true;
}

/**
 * Builds the separated phonotactic components (initial clusters, vocalic nuclei, codas, structures)
 * strictly conforming to the profile's configuration and user filters.
 */
export function buildPhonotacticInventory(
  profile: LinguisticProfile,
  filters?: Partial<GenerationFilterState>
): PhonotacticInventory {
  const rules = profile.rules;
  const excludedList = (filters?.excludedLetters || '')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isExcluded = (seg: string): boolean => {
    const s = seg.toLowerCase();
    return excludedList.some((ex) => ex && s.includes(ex));
  };

  const forbiddenVowels = new Set(
    rules.forbiddenVowels.map((v) => v.normalize('NFC').toLowerCase().trim())
  );
  const forbiddenConsonants = new Set(
    rules.forbiddenConsonants.map((c) => c.normalize('NFC').toLowerCase().trim())
  );
  const forbiddenClusters = new Set(
    rules.forbiddenClusters.map((c) => c.normalize('NFC').toLowerCase().trim())
  );

  const activeDigraphs = getActiveDigraphs(profile).filter((dg) => !isExcluded(dg));

  // 1. Vowels: separate plain vowels from prosodic stress-accented vowels while preserving Unicode diacritics
  const rawVowels = (rules.vowels.length > 0 ? rules.vowels : ['a', 'e', 'i', 'o', 'u'])
    .map((v) => v.normalize('NFC').toLowerCase().trim())
    .filter((v) => {
      if (!v || forbiddenVowels.has(v) || isExcluded(v)) return false;
      const g = splitGraphemes(v);
      return g.length === 1 || (g.length === 2 && g[1] === 'ː');
    });

  const allowedVowels =
    rawVowels.length > 0
      ? rawVowels
      : ['a', 'e', 'i', 'o', 'u'].filter((v) => !isExcluded(v));
  const plainVowels = allowedVowels.filter((v) => !PROSODIC_ACCENT_VOWELS.has(v));
  const accentedVowels = allowedVowels.filter((v) => PROSODIC_ACCENT_VOWELS.has(v));

  // Preserve original orthography: if user configured ONLY accented vowels (e.g. á, é, í, ó, ú),
  // use those accented vowels directly instead of stripping accents to base ASCII letters.
  const effectivePlainVowels =
    plainVowels.length > 0
      ? plainVowels
      : accentedVowels.length > 0
      ? accentedVowels
      : ['a', 'e', 'i', 'o', 'u'].filter((v) => !isExcluded(v));

  const allowedVowelSet = new Set([...allowedVowels, ...effectivePlainVowels]);

  const predominantPlainVowels = rules.predominantVowels
    .map((v) => v.normalize('NFC').toLowerCase().trim())
    .filter((v) => effectivePlainVowels.includes(v));

  // 2. Complex vocalic nuclei (diphthongs & vowel sequences)
  const rawComplexNuclei = Array.from(
    new Set([
      ...rules.vowelSequences.map((v) => v.normalize('NFC').toLowerCase().trim()),
      ...rules.diphthongs.map((v) => v.normalize('NFC').toLowerCase().trim()),
    ])
  ).filter((seq) => {
    const seqGraphemes = splitGraphemes(seq);
    if (seqGraphemes.length < 2 || isExcluded(seq)) return false;
    if (!rules.allowDoubleLetters && seqGraphemes.length === 2 && seqGraphemes[0] === seqGraphemes[1]) {
      return false;
    }
    for (const ch of seqGraphemes) {
      if (!allowedVowelSet.has(ch) || forbiddenVowels.has(ch)) {
        return false;
      }
      if (plainVowels.length > 0 && PROSODIC_ACCENT_VOWELS.has(ch)) {
        return false;
      }
    }
    return true;
  });

  // 3. Single onset consonants (exclude multi-consonant clusters that are not single-phoneme digraphs)
  const profileVowelSet = new Set(allowedVowels);
  const rawConsonants = (rules.consonants.length > 0 ? rules.consonants : ['l', 'r', 'n', 's', 't', 'm', 'v'])
    .map((c) => c.normalize('NFC').toLowerCase().trim())
    .filter((c) => {
      if (!c || forbiddenConsonants.has(c) || forbiddenClusters.has(c) || isExcluded(c)) return false;
      const g = splitGraphemes(c);
      if (g.length === 1) return !profileVowelSet.has(c);
      return activeDigraphs.includes(c);
    });

  const baseOnsetConsonants =
    rawConsonants.length > 0
      ? rawConsonants
      : ['l', 'r', 'n', 's', 't', 'm'].filter((c) => !forbiddenConsonants.has(c) && !isExcluded(c));

  const onsetSingleConsonants = Array.from(new Set([...baseOnsetConsonants, ...activeDigraphs]));

  const singleConsonantSet = new Set(onsetSingleConsonants);

  const predominantOnsetConsonants = rules.predominantConsonants
    .map((c) => c.toLowerCase().trim())
    .filter((c) => singleConsonantSet.has(c));

  // 4. Permitted Clusters -> separate Initial (Onset) Clusters vs Final (Coda) Clusters
  const cleanPermittedClusters = rules.permittedClusters
    .map((cl) => cl.toLowerCase().trim())
    .filter((cl) => {
      if (!cl || cl.length < 2 || forbiddenClusters.has(cl) || isExcluded(cl)) return false;
      if (!rules.allowApostrophes && /['’]/.test(cl)) return false;
      if (!rules.allowDoubleLetters && /(.)\1/.test(cl)) return false;

      // Verify constituent units are permitted in this profile
      const units = tokenizeWordUnits(cl, profile);
      for (const u of units) {
        if (u.kind === 'SEP') continue;
        if (u.kind === 'C') {
          if (forbiddenConsonants.has(u.text)) return false;
          if (u.text === 'y' && allowedVowelSet.has('y')) continue;
          if (!singleConsonantSet.has(u.text)) return false;
        }
      }
      return true;
    });

  // Determine whether syllable structures allow CC onsets
  const rawStructures = (rules.syllableStructures.length > 0 ? rules.syllableStructures : ['CV', 'CVC'])
    .map((s) => s.toUpperCase().trim())
    .filter((s) => /^[CV]+$/.test(s));

  const allowInitialClusters = rawStructures.some((s) => s.startsWith('CC'));

  const onsetClusters = cleanPermittedClusters.filter((cl) => {
    if (/['’]/.test(cl)) return false;
    if (activeDigraphs.includes(cl)) return false; // Digraphs are single 'C', not 'CC' clusters
    if (cl.length === 2 && cl[0] === cl[1]) return false; // Geminates never start words
    if (PURE_CODA_CLUSTERS.has(cl)) return false;
    // Also exclude nasal/liquid + obstruent clusters like nv, lm, lv from word-initial position
    if (SONORANT_CODAS.has(cl[0]) && cl[0] !== 's') return false;
    return true;
  });

  // 5. Final (Coda) single consonants tailored by profile identity & general phonotactics
  let codaSingleConsonants = onsetSingleConsonants.filter(
    (c) => !['q', 'w', 'j', 'h'].includes(c)
  );

  if (profile.id === 'kuun-juuret') {
    // Uralic/Finnic phonotactics: words end only in vowels or coronal sonorants/dentals (n, l, r, s, t)
    const finnicCodas = codaSingleConsonants.filter((c) => ['n', 'l', 'r', 's', 't'].includes(c));
    if (finnicCodas.length > 0) codaSingleConsonants = finnicCodas;
  } else if (profile.id === 'etereo') {
    // Etéreo: soft resonant/fricative endings (l, n, r, s, th)
    const etherealCodas = codaSingleConsonants.filter((c) => ['l', 'n', 'r', 's', 'th'].includes(c));
    if (etherealCodas.length > 0) codaSingleConsonants = etherealCodas;
  } else if (profile.id === 'avenir') {
    // Avenir: liquids, nasals, sibilants, and dental stops (avoiding harsh -b, -p, -g, -c, -f)
    const avenirCodas = codaSingleConsonants.filter((c) => ['l', 'r', 'n', 'm', 's', 't', 'd'].includes(c));
    if (avenirCodas.length > 0) codaSingleConsonants = avenirCodas;
  } else if (profile.id === 'zenith') {
    // Zenith: Slavic sonorants, sibilants, dentals, and velar -k/-v (avoiding awkward -g, -b, -p, -ch)
    const zenithCodas = codaSingleConsonants.filter((c) =>
      ['v', 'r', 'k', 'n', 'm', 'l', 's', 'z', 't', 'd'].includes(c)
    );
    if (zenithCodas.length > 0) codaSingleConsonants = zenithCodas;
  }

  if (codaSingleConsonants.length === 0) {
    codaSingleConsonants = onsetSingleConsonants;
  }

  const codaClusters = cleanPermittedClusters.filter((cl) => {
    if (/['’]/.test(cl)) return false;
    if (activeDigraphs.includes(cl)) return false;
    if (cl.length === 2 && cl[0] === cl[1]) return false;
    return (
      PURE_CODA_CLUSTERS.has(cl) ||
      ['st', 'sk', 'zd', 'sp'].includes(cl)
    );
  });

  // 6. Valid Syllable Structures filtered against available inventory & user structure preference
  let validStructures = rawStructures.filter((struct) => {
    if (struct.startsWith('CC') && onsetClusters.length === 0) return false;
    if (struct.endsWith('CC') && codaClusters.length === 0) return false;
    if (struct.includes('VV') && rawComplexNuclei.length === 0) return false;
    return true;
  });

  if (validStructures.length === 0) {
    validStructures = ['CV', 'CVC'];
  }

  if (filters?.structure === 'simples') {
    const simple = validStructures.filter((s) => !s.includes('CC'));
    if (simple.length > 0) validStructures = simple;
  } else if (filters?.structure === 'complexa') {
    const complex = validStructures.filter((s) => s.includes('CC') || s === 'CVC' || s === 'CVV');
    if (complex.length > 0) validStructures = complex;
  }

  if (filters?.letterPreference === 'vogais') {
    const vowelRich = validStructures.filter((s) => s === 'V' || s === 'CV' || s === 'CVV' || s === 'VC');
    if (vowelRich.length > 0) validStructures = vowelRich;
  } else if (filters?.letterPreference === 'consoantes') {
    const consRich = validStructures.filter((s) => s.includes('CVC') || s.includes('CC'));
    if (consRich.length > 0) validStructures = consRich;
  }

  // 7. Pre-validated affixes
  const validPrefixes = rules.prefixes.filter((p) => isAffixCompatibleWithInventory(p, profile, excludedList));
  const validSuffixes = rules.suffixes.filter((s) => isAffixCompatibleWithInventory(s, profile, excludedList));
  const validEndings = rules.endings.filter((e) => isAffixCompatibleWithInventory(e, profile, excludedList));

  return {
    allowedVowels,
    plainVowels: effectivePlainVowels,
    accentedVowels,
    predominantPlainVowels,
    complexNuclei: rawComplexNuclei,
    activeDigraphs,
    onsetSingleConsonants,
    predominantOnsetConsonants,
    onsetClusters,
    codaSingleConsonants,
    codaClusters,
    validStructures,
    validPrefixes,
    validSuffixes,
    validEndings,
    allowInitialClusters,
  };
}

/**
 * Checks whether joining `leftPart` + `rightPart` respects syllable boundary phonotactics:
 * - No forbidden clusters formed across the seam
 * - No unpermitted consonant pileups (like kdp, lgv, bz, kb, tg, kz)
 * - No double letters when allowDoubleLetters === false
 * - No 3+ vowel hiatus pileups
 */
export function checkBoundaryTransition(
  leftPart: string,
  rightPart: string,
  profile: LinguisticProfile,
  inventory?: PhonotacticInventory
): { ok: boolean; reason?: string; segment?: string } {
  if (!leftPart || !rightPart) return { ok: true };

  const inv = inventory || buildPhonotacticInventory(profile);
  const leftClean = leftPart.toLowerCase().replace(/^['’\-]+|['’\-]+$/g, '');
  const rightClean = rightPart.toLowerCase().replace(/^['’\-]+|['’\-]+$/g, '');
  if (!leftClean || !rightClean) return { ok: true };

  const joined = leftClean + rightClean;

  // 1. Check forbidden clusters across boundary
  for (const fc of profile.rules.forbiddenClusters) {
    const fcLow = fc.toLowerCase();
    if (fcLow && joined.includes(fcLow) && !leftClean.includes(fcLow) && !rightClean.includes(fcLow)) {
      return {
        ok: false,
        reason: `Fronteira silábica forma encontro consonantal proibido "${fcLow}"`,
        segment: fcLow,
      };
    }
  }

  // 2. Check double letter across boundary
  const lastChar = leftClean[leftClean.length - 1];
  const firstChar = rightClean[0];
  if (lastChar === firstChar) {
    if (!profile.rules.allowDoubleLetters) {
      return {
        ok: false,
        reason: `Duplicação de letra "${lastChar + firstChar}" não permitida pelo perfil`,
        segment: lastChar + firstChar,
      };
    }
    // Even if double letters are allowed, only natural geminates or permitted vowel sequences may double
    if (isVowelChar(lastChar)) {
      if (!inv.complexNuclei.includes(lastChar + firstChar)) {
        return {
          ok: false,
          reason: `Sequência vocálica geminada "${lastChar + firstChar}" não autorizada`,
          segment: lastChar + firstChar,
        };
      }
    } else if (!NATURAL_GEMINATE_CONSONANTS.has(lastChar)) {
      return {
        ok: false,
        reason: `Consoante dupla "${lastChar + firstChar}" não natural na fronteira silábica`,
        segment: lastChar + firstChar,
      };
    }
  }

  // 3. Extract trailing tokens of leftPart and leading tokens of rightPart
  const leftTokens = tokenizeWordUnits(leftClean, profile).filter((t) => t.kind !== 'SEP');
  const rightTokens = tokenizeWordUnits(rightClean, profile).filter((t) => t.kind !== 'SEP');

  const trailingConsonants: string[] = [];
  for (let i = leftTokens.length - 1; i >= 0; i--) {
    if (leftTokens[i].kind === 'C') trailingConsonants.unshift(leftTokens[i].text);
    else break;
  }

  const leadingConsonants: string[] = [];
  for (let i = 0; i < rightTokens.length; i++) {
    if (rightTokens[i].kind === 'C') leadingConsonants.push(rightTokens[i].text);
    else break;
  }

  // Vowel + Vowel hiatus check (prevent 3+ raw vowels across boundary)
  if (trailingConsonants.length === 0 && leadingConsonants.length === 0) {
    const leftGraphemes = splitGraphemes(leftClean);
    const rightGraphemes = splitGraphemes(rightClean);
    let trailingVowelChars = 0;
    for (let i = leftGraphemes.length - 1; i >= 0 && isVowelChar(leftGraphemes[i], profile); i--) {
      trailingVowelChars++;
    }
    let leadingVowelChars = 0;
    for (let i = 0; i < rightGraphemes.length && isVowelChar(rightGraphemes[i], profile); i++) {
      leadingVowelChars++;
    }

    if (trailingVowelChars + leadingVowelChars >= 3) {
      return {
        ok: false,
        reason: 'Hiato excessivo de três ou mais vogais na fronteira entre sílabas',
        segment: leftClean.slice(-trailingVowelChars) + rightClean.slice(0, leadingVowelChars),
      };
    }
    return { ok: true };
  }

  // Consonant + Consonant seam check
  if (trailingConsonants.length > 0 && leadingConsonants.length > 0) {
    const seamUnits = [...trailingConsonants, ...leadingConsonants];
    const seamText = seamUnits.join('');
    const permittedSet = new Set(profile.rules.permittedClusters.map((c) => c.toLowerCase()));
    const onsetSet = new Set(inv.onsetClusters);

    if (seamUnits.length >= 4) {
      return {
        ok: false,
        reason: `Acúmulo consonantal excessivo "${seamText}" na fronteira entre sílabas`,
        segment: seamText,
      };
    }

    if (seamUnits.length === 3) {
      // Only valid if seamText itself is in permittedClusters OR (1 single sonorant coda + permitted 2-unit onset cluster)
      const c1 = seamUnits[0];
      const onset2 = seamUnits[1] + seamUnits[2];
      const validThree =
        permittedSet.has(seamText) ||
        (trailingConsonants.length === 1 && SONORANT_CODAS.has(c1) && onsetSet.has(onset2));

      if (!validThree) {
        return {
          ok: false,
          reason: `Encontro consonantal triplo não autorizado "${seamText}" na fronteira silábica`,
          segment: seamText,
        };
      }
      return { ok: true };
    }

    if (seamUnits.length === 2) {
      const [c1, c2] = seamUnits;
      if (permittedSet.has(seamText)) {
        return { ok: true };
      }
      if (c1 === c2) {
        return { ok: true }; // Already checked allowDoubleLetters & NATURAL_GEMINATE_CONSONANTS above
      }

      // Block stop + stop (kb, kd, tg, bp, pt, kt...) and stop + voiced sibilant/fricative (bz, kz, pz, gz)
      if (OBSTRUENT_STOPS.has(c1) && OBSTRUENT_STOPS.has(c2)) {
        if (!(profile.id === 'zenith' && c1 === 't' && c2 === 'l')) {
          return {
            ok: false,
            reason: `Encontro oclusivo não autorizado "${seamText}" na fronteira silábica`,
            segment: seamText,
          };
        }
      }

      if (OBSTRUENT_STOPS.has(c1) && ['z', 'v', 'x', 'j', 'ch', 'sh'].includes(c2)) {
        return {
          ok: false,
          reason: `Encontro consonantal áspero não autorizado "${seamText}" na fronteira silábica`,
          segment: seamText,
        };
      }

      // Across a syllable boundary, C1 should be a sonorant (r, l, n, m, s) or permitted profile transition
      const validZenithFricative =
        profile.id === 'zenith' &&
        ((['v', 'z'].includes(c1) && ['r', 'l', 'n', 'm'].includes(c2)) ||
          (c1 === 't' && c2 === 'l'));

      if (!SONORANT_CODAS.has(c1) && !validZenithFricative) {
        return {
          ok: false,
          reason: `Transição consonantal "${seamText}" não permitida entre sílabas neste perfil`,
          segment: seamText,
        };
      }
    }
  }

  return { ok: true };
}

/**
 * Checks Finnic/Uralic front-back vowel harmony for Kuun Juuret simplex roots:
 * Back vowels (a, o, u) and front harmonizing vowels (ä, ö) do not mix in the same non-compound root
 * (neutral vowels e, i combine freely with both).
 */
export function satisfiesKuunJuuretVowelHarmony(rootWord: string, profile: LinguisticProfile): boolean {
  if (profile.id !== 'kuun-juuret') return true;
  const lower = rootWord.toLowerCase();
  const hasBack = /[aou]/.test(lower);
  const hasFrontUmlaut = /[äö]/.test(lower);
  return !(hasBack && hasFrontUmlaut);
}

/**
 * Extracts fictional lexical roots from a formatted display name (removing Portuguese category titles,
 * acronyms in parentheses, numbers, quotes, and framing particles).
 */
export function extractLexicalRootsFromDisplayName(
  fullName: string,
  profile?: LinguisticProfile
): string[] {
  // Strip parenthetical epithets or acronyms e.g. "(IPC)" or "(O Vigia)", and quotes/codes
  let cleaned = fullName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^Código:\s*/i, '')
    .replace(/["""«»]/g, ' ')
    .replace(/,\s+.*$/, ' ') // strip trailing comma epithet e.g. ", O Sentinela"
    .replace(/-\d+\b/g, '') // strip scientific catalog numbers e.g. "-412"
    .trim();

  // Strip Etéreo / French noble d' particle at start of token (supports full Unicode letters)
  cleaned = cleaned.replace(/\bd['’](?=\p{L})/giu, '');

  const rawWords = cleaned.split(/\s+/).filter(Boolean);
  const cultureFirstWord = profile?.associatedCulture?.split(/\s+/)[0]?.toLowerCase() || '';

  const roots: string[] = [];
  for (const w of rawWords) {
    const normalized = w.toLowerCase().replace(/^['’\-]+|['’\-]+$/g, '');
    if (!normalized) continue;
    if (CATEGORY_FRAMING_WORDS.has(normalized)) continue;
    if (cultureFirstWord && normalized === cultureFirstWord) continue;
    roots.push(w);
  }

  return roots.length > 0 ? roots : rawWords;
}

export interface ValidateNameOptions {
  /**
   * 'strict' validates full procedural phonotactic compliance.
   * 'ai' validates all mandatory profile rules, forbidden letters/clusters, orthography, accents, syllable limits, and customRules.
   */
  mode?: 'strict' | 'ai';
  explicitLexicalRoots?: string[];
}

/**
 * Validates an entire name (and all its constituent lexical elements & compound boundaries)
 * against all profile settings, phonotactics, stress/accent rules, user filters, and custom rules.
 */
export function validateNameDetailed(
  fullName: string,
  profile: LinguisticProfile,
  filters: Partial<GenerationFilterState>,
  category: Category,
  options: ValidateNameOptions = {}
): ValidationResult {
  const mode = options.mode || 'strict';
  const violations: RuleViolation[] = [];
  const trimmedFull = (fullName || '').trim();

  if (!trimmedFull || trimmedFull.length < 2) {
    return {
      valid: false,
      violations: [
        {
          ruleId: 'empty_name',
          ruleName: 'Nome vazio ou inválido',
          ruleCategory: 'ortografia',
          reason: 'O nome gerado está vazio ou possui menos de 2 caracteres.',
        },
      ],
    };
  }

  const inv = buildPhonotacticInventory(profile, filters);
  const rules = profile.rules;
  const roots =
    options.explicitLexicalRoots && options.explicitLexicalRoots.length > 0
      ? options.explicitLexicalRoots
      : extractLexicalRootsFromDisplayName(trimmedFull, profile);

  const allowedVowelSet = new Set(inv.allowedVowels.map((v) => v.toLowerCase()));
  const forbiddenVowelSet = new Set(rules.forbiddenVowels.map((v) => v.toLowerCase()));
  const allowedConsonantSet = new Set(inv.onsetSingleConsonants.map((c) => c.toLowerCase()));
  const forbiddenConsonantSet = new Set(rules.forbiddenConsonants.map((c) => c.toLowerCase()));
  const permittedClusterSet = new Set(rules.permittedClusters.map((c) => c.toLowerCase()));
  const onsetClusterSet = new Set(inv.onsetClusters);
  const codaClusterSet = new Set(inv.codaClusters);

  // Determine syllable bounds
  let minSyl = Math.max(1, rules.minSyllables || 1);
  let maxSyl = Math.max(minSyl, rules.maxSyllables || 4);

  if (typeof filters.syllableCount === 'number' && filters.syllableCount > 0) {
    minSyl = filters.syllableCount;
    maxSyl = filters.syllableCount === 5 ? 6 : filters.syllableCount;
  } else if (filters.length === 'curto') {
    minSyl = 1;
    maxSyl = Math.max(2, rules.minSyllables);
  } else if (filters.length === 'longo') {
    minSyl = Math.min(3, rules.maxSyllables);
    maxSyl = Math.max(4, rules.maxSyllables);
  }

  const allRootSyllables: string[] = [];

  // Validate each lexical root (and hyphenated/apostrophized sub-elements)
  for (const rawRoot of roots) {
    // 1. Check hyphen convention (strictly governed by profile.rules.allowHyphens)
    const hasHyphen = rawRoot.includes('-');
    const explicitHyphenAllowed = Boolean(rules.allowHyphens);

    if (hasHyphen && !explicitHyphenAllowed) {
      violations.push({
        ruleId: 'orthography_hyphen_forbidden',
        ruleName: 'Hífens não permitidos',
        ruleCategory: 'ortografia',
        reason: `O perfil ${profile.name} não autoriza o uso de hífens em "${rawRoot}".`,
        offendingSegment: '-',
      });
    }

    // 2. Check apostrophe convention
    const apostropheMatches = rawRoot.match(/['’]/g) || [];
    if (apostropheMatches.length > 0 && !rules.allowApostrophes) {
      violations.push({
        ruleId: 'orthography_apostrophe_forbidden',
        ruleName: 'Apóstrofos não permitidos',
        ruleCategory: 'ortografia',
        reason: `O perfil ${profile.name} não autoriza o uso de apóstrofos em "${rawRoot}".`,
        offendingSegment: apostropheMatches[0],
      });
    }
    if (apostropheMatches.length > 1) {
      violations.push({
        ruleId: 'orthography_excessive_apostrophes',
        ruleName: 'Excesso de apóstrofos',
        ruleCategory: 'ortografia',
        reason: `Uso excessivo de apóstrofos em "${rawRoot}".`,
      });
    }
    if (/^['’\-]|['’\-]$/.test(rawRoot)) {
      violations.push({
        ruleId: 'orthography_edge_separator',
        ruleName: 'Pontuação em borda inválida',
        ruleCategory: 'ortografia',
        reason: `Hífen ou apóstrofo posicionado de forma inválida nas extremidades de "${rawRoot}".`,
      });
    }

    // Split compound elements (e.g. hyphenated parts or apostrophe parts) to check boundaries & elements
    const subElements = rawRoot.split(/[\-’']/).filter(Boolean);
    if (subElements.length > 1) {
      for (const sub of subElements) {
        if (sub.length < 2) {
          violations.push({
            ruleId: 'compound_fragment_too_short',
            ruleName: 'Fragmento composto inválido',
            ruleCategory: 'fronteira',
            reason: `Elemento composto "${sub}" em "${rawRoot}" é curto demais ou truncado.`,
            offendingSegment: sub,
          });
        }
      }
      // If hyphenated compound, also validate each part doesn't violate forbidden clusters at boundaries
      if (hasHyphen) {
        for (let p = 0; p < subElements.length - 1; p++) {
          const leftEnd = subElements[p].slice(-2).toLowerCase();
          const rightStart = subElements[p + 1].slice(0, 2).toLowerCase();
          for (const fc of rules.forbiddenClusters) {
            const fcLow = fc.toLowerCase();
            if (fcLow && (leftEnd + rightStart).includes(fcLow)) {
              violations.push({
                ruleId: 'compound_boundary_forbidden_cluster',
                ruleName: 'Fronteira de composto inválida',
                ruleCategory: 'fronteira',
                reason: `A junção composta "${subElements[p]}-${subElements[p + 1]}" forma o encontro proibido "${fcLow}".`,
                offendingSegment: fcLow,
              });
            }
          }
        }
      }
    }

    const elementsToValidate = hasHyphen ? subElements : [rawRoot];

    for (const elem of elementsToValidate) {
      const lowerElem = elem.toLowerCase().replace(/['’]/g, '');

      // 3. Check forbidden clusters anywhere in element
      for (const fc of rules.forbiddenClusters) {
        const fcLow = fc.toLowerCase();
        if (fcLow && lowerElem.includes(fcLow)) {
          violations.push({
            ruleId: `forbidden_cluster_${fcLow}`,
            ruleName: 'Encontro consonantal proibido',
            ruleCategory: 'clusters',
            reason: `"${elem}" contém o encontro consonantal proibido "${fcLow}".`,
            offendingSegment: fcLow,
          });
        }
      }

      // 4. Check avoidEndings
      for (const badEnd of rules.avoidEndings) {
        const beLow = badEnd.toLowerCase();
        if (beLow && lowerElem.endsWith(beLow)) {
          violations.push({
            ruleId: `avoid_ending_${beLow}`,
            ruleName: 'Terminação evitada pelo perfil',
            ruleCategory: 'ortografia',
            reason: `"${elem}" utiliza a terminação proibida "-${beLow}".`,
            offendingSegment: beLow,
          });
        }
      }

      // 5. Check double letters
      const doubleMatch = lowerElem.match(/(.)\1/g);
      if (doubleMatch) {
        if (!rules.allowDoubleLetters) {
          violations.push({
            ruleId: 'double_letters_forbidden',
            ruleName: 'Duplicação de letras proibida',
            ruleCategory: 'ortografia',
            reason: `"${elem}" contém letra duplicada "${doubleMatch[0]}", não permitida em ${profile.name}.`,
            offendingSegment: doubleMatch[0],
          });
        } else {
          // Even when double letters are allowed, triple letters and unnatural stop/fricative geminates are invalid
          if (/(.)\1\1/.test(lowerElem)) {
            violations.push({
              ruleId: 'triple_letters_invalid',
              ruleName: 'Triplicação de letras inválida',
              ruleCategory: 'ortografia',
              reason: `"${elem}" contém três letras idênticas consecutivas.`,
            });
          }
          for (const dm of doubleMatch) {
            const ch = dm[0];
            if (isVowelChar(ch, profile)) {
              if (mode === 'strict' && !inv.complexNuclei.includes(dm) && !permittedClusterSet.has(dm)) {
                violations.push({
                  ruleId: `unpermitted_double_vowel_${dm}`,
                  ruleName: 'Vogal dupla não configurada',
                  ruleCategory: 'inventario',
                  reason: `"${elem}" contém vogal longa "${dm}" não prevista no perfil ${profile.name}.`,
                  offendingSegment: dm,
                });
              }
            } else if (!NATURAL_GEMINATE_CONSONANTS.has(ch) && !permittedClusterSet.has(dm)) {
              violations.push({
                ruleId: `unnatural_geminate_${dm}`,
                ruleName: 'Consoante dupla não autorizada',
                ruleCategory: 'clusters',
                reason: `"${elem}" contém consoante dupla "${dm}" fonotaticamente inválida.`,
                offendingSegment: dm,
              });
            }
          }
        }
      }

      // 6. Tokenize & check allowed/forbidden vowels and consonants
      const tokens = tokenizeWordUnits(elem, profile);
      const nonSepTokens = tokens.filter((t) => t.kind !== 'SEP');

      if (!nonSepTokens.some((t) => t.kind === 'V')) {
        violations.push({
          ruleId: 'missing_vowel_nucleus',
          ruleName: 'Ausência de núcleo vocálico',
          ruleCategory: 'silabas',
          reason: `"${elem}" não possui vogal para formar sílaba pronunciável.`,
          offendingSegment: elem,
        });
      }

      for (const tok of nonSepTokens) {
        if (tok.kind === 'V') {
          if (forbiddenVowelSet.has(tok.text)) {
            violations.push({
              ruleId: `forbidden_vowel_${tok.text}`,
              ruleName: 'Vogal proibida',
              ruleCategory: 'inventario',
              reason: `"${elem}" contém a vogal proibida "${tok.text}".`,
              offendingSegment: tok.text,
            });
          } else if (allowedVowelSet.size > 0 && !allowedVowelSet.has(tok.text)) {
            const isUnpermittedAccent = PROSODIC_ACCENT_VOWELS.has(tok.text);
            violations.push({
              ruleId: isUnpermittedAccent ? `unauthorized_accent_${tok.text}` : `unallowed_vowel_${tok.text}`,
              ruleName: isUnpermittedAccent ? 'Acentuação gráfica não autorizada' : 'Vogal fora do inventário',
              ruleCategory: isUnpermittedAccent ? 'acentuacao' : 'inventario',
              reason: isUnpermittedAccent
                ? `"${elem}" introduz o caractere acentuado "${tok.text}" não autorizado pelo perfil ${profile.name}.`
                : `"${elem}" contém a vogal "${tok.text}", ausente do inventário de ${profile.name}.`,
              offendingSegment: tok.text,
            });
          }
        } else if (tok.kind === 'C') {
          if (forbiddenConsonantSet.has(tok.text)) {
            violations.push({
              ruleId: `forbidden_consonant_${tok.text}`,
              ruleName: 'Consoante proibida',
              ruleCategory: 'inventario',
              reason: `"${elem}" contém a consoante proibida "${tok.text}".`,
              offendingSegment: tok.text,
            });
          } else if (tok.text === 'y' && allowedVowelSet.has('y')) {
            // 'y' glide permitted when 'y' is in profile's vowels
          } else if (allowedConsonantSet.size > 0 && !allowedConsonantSet.has(tok.text)) {
            violations.push({
              ruleId: `unallowed_consonant_${tok.text}`,
              ruleName: 'Consoante fora do inventário',
              ruleCategory: 'inventario',
              reason: `"${elem}" contém a consoante "${tok.text}", não permitida no perfil ${profile.name}.`,
              offendingSegment: tok.text,
            });
          }
        }
      }

      // 7. Inspect contiguous consonant spans (initial, medial, final)
      // Note: an apostrophe acts as a syllable/glottal break, so inspect spans per apostrophe-separated segment
      const glottalParts = elem.split(/['’]/).filter(Boolean);
      glottalParts.forEach((gPart, gIdx) => {
        const gTokens = tokenizeWordUnits(gPart, profile).filter((t) => t.kind !== 'SEP');
        let idx = 0;
        while (idx < gTokens.length) {
          if (gTokens[idx].kind === 'C') {
            const startIdx = idx;
            const spanUnits: string[] = [];
            while (idx < gTokens.length && gTokens[idx].kind === 'C') {
              spanUnits.push(gTokens[idx].text);
              idx++;
            }
            const endIdx = idx;
            const spanText = spanUnits.join('');
            const isWordInitial = gIdx === 0 && startIdx === 0;
            const isWordFinal = gIdx === glottalParts.length - 1 && endIdx === gTokens.length;

            if (spanUnits.length >= 2) {
              if (isWordInitial) {
                if (!inv.allowInitialClusters && !rules.prefixes.some((p) => p.toLowerCase().startsWith(spanText))) {
                  violations.push({
                    ruleId: `initial_cluster_disallowed_${spanText}`,
                    ruleName: 'Encontro consonantal inicial não permitido',
                    ruleCategory: 'clusters',
                    reason: `As estruturas silábicas de ${profile.name} não permitem ataque consonantal duplo "${spanText}" no início de "${elem}".`,
                    offendingSegment: spanText,
                  });
                } else if (!onsetClusterSet.has(spanText) && !rules.prefixes.some((p) => p.toLowerCase().startsWith(spanText))) {
                  violations.push({
                    ruleId: `unauthorized_onset_cluster_${spanText}`,
                    ruleName: 'Encontro consonantal inicial não autorizado',
                    ruleCategory: 'clusters',
                    reason: `"${elem}" inicia com o encontro consonantal não autorizado "${spanText}".`,
                    offendingSegment: spanText,
                  });
                }
              } else if (isWordFinal) {
                const allowedByAffix =
                  rules.suffixes.some((s) => s.toLowerCase().endsWith(spanText)) ||
                  rules.endings.some((e) => e.toLowerCase().endsWith(spanText));
                if (!codaClusterSet.has(spanText) && !allowedByAffix) {
                  violations.push({
                    ruleId: `unauthorized_coda_cluster_${spanText}`,
                    ruleName: 'Encontro consonantal final não autorizado',
                    ruleCategory: 'clusters',
                    reason: `"${elem}" termina com o encontro consonantal não autorizado "${spanText}".`,
                    offendingSegment: spanText,
                  });
                }
              } else {
                // Medial cluster / syllable boundary transition
                if (spanUnits.length >= 4) {
                  violations.push({
                    ruleId: `excessive_medial_cluster_${spanText}`,
                    ruleName: 'Acúmulo consonantal impronunciável',
                    ruleCategory: 'fronteira',
                    reason: `"${elem}" contém sequência consonantal excessiva "${spanText}".`,
                    offendingSegment: spanText,
                  });
                } else if (spanUnits.length === 3) {
                  const c1 = spanUnits[0];
                  const rest = spanUnits[1] + spanUnits[2];
                  if (!permittedClusterSet.has(spanText) && !(SONORANT_CODAS.has(c1) && onsetClusterSet.has(rest))) {
                    violations.push({
                      ruleId: `invalid_medial_triple_cluster_${spanText}`,
                      ruleName: 'Encontro consonantal medial inválido',
                      ruleCategory: 'fronteira',
                      reason: `"${elem}" apresenta encontro consonantal medial não autorizado "${spanText}".`,
                      offendingSegment: spanText,
                    });
                  }
                } else if (spanUnits.length === 2) {
                  const [c1, c2] = spanUnits;
                  if (!permittedClusterSet.has(spanText) && c1 !== c2) {
                    const isStopStop =
                      OBSTRUENT_STOPS.has(c1) &&
                      OBSTRUENT_STOPS.has(c2) &&
                      !(profile.id === 'zenith' && c1 === 't' && c2 === 'l');
                    const isStopHarsh =
                      OBSTRUENT_STOPS.has(c1) && ['z', 'v', 'x', 'j', 'ch', 'sh'].includes(c2);
                    const validZenithFric =
                      profile.id === 'zenith' &&
                      ((['v', 'z'].includes(c1) && ['r', 'l', 'n', 'm'].includes(c2)) ||
                        (c1 === 't' && c2 === 'l'));

                    if (isStopStop || isStopHarsh || (mode === 'strict' && !SONORANT_CODAS.has(c1) && !validZenithFric)) {
                      violations.push({
                        ruleId: `invalid_boundary_cluster_${spanText}`,
                        ruleName: 'Fronteira silábica consonantal inválida',
                        ruleCategory: 'fronteira',
                        reason: `"${elem}" contém encontro consonantal não autorizado "${spanText}" na fronteira entre sílabas.`,
                        offendingSegment: spanText,
                      });
                    }
                  }
                }
              }
            } else if (spanUnits.length === 1 && isWordFinal && mode === 'strict') {
              const singleCoda = spanUnits[0];
              const allowedByAffix =
                rules.suffixes.some((s) => s.toLowerCase().endsWith(singleCoda)) ||
                rules.endings.some((e) => e.toLowerCase().endsWith(singleCoda));
              if (!inv.codaSingleConsonants.includes(singleCoda) && !allowedByAffix) {
                violations.push({
                  ruleId: `invalid_final_consonant_${singleCoda}`,
                  ruleName: 'Consoante final inadequada ao perfil',
                  ruleCategory: 'silabas',
                  reason: `"${elem}" termina na consoante "${singleCoda}", fora do padrão de coda de ${profile.name}.`,
                  offendingSegment: singleCoda,
                });
              }
            }
          } else {
            // Check 3+ consecutive raw vowels in strict mode
            const vStart = idx;
            let rawVowels = '';
            while (idx < gTokens.length && gTokens[idx].kind === 'V') {
              rawVowels += gTokens[idx].text;
              idx++;
            }
            if (rawVowels.length >= 3) {
              const allowedSuffixHiatus =
                rules.suffixes.some((s) => rawVowels.endsWith(s.toLowerCase())) ||
                rules.endings.some((e) => rawVowels.endsWith(e.toLowerCase()));
              if (!allowedSuffixHiatus || rawVowels.length >= 4) {
                violations.push({
                  ruleId: `excessive_vowel_sequence_${rawVowels}`,
                  ruleName: 'Sequência vocálica excessiva',
                  ruleCategory: 'silabas',
                  reason: `"${elem}" contém sequência vocálica excessiva "${rawVowels}".`,
                  offendingSegment: rawVowels,
                });
              }
            }
            if (idx === vStart) idx++;
          }
        }
      });

      // 8. Syllable count & Prosodic Stress / Accent consistency
      const elemSyllables = splitPhonologicalSyllables(elem, profile);
      allRootSyllables.push(...elemSyllables);
      const sylCount = elemSyllables.length;

      // For hyphenated sub-elements, each sub-element has 1..maxSyl syllables; for standalone roots, minSyl..maxSyl
      const effectiveElemMin = hasHyphen ? 1 : minSyl;
      const effectiveElemMax = mode === 'ai' ? maxSyl + 1 : maxSyl;

      if (sylCount < effectiveElemMin || sylCount > effectiveElemMax) {
        violations.push({
          ruleId: 'syllable_bounds_violation',
          ruleName: 'Limite de sílabas violado',
          ruleCategory: 'silabas',
          reason: `"${elem}" possui ${sylCount} sílaba(s) (${elemSyllables.join('-')}), fora do intervalo permitido (${effectiveElemMin} a ${maxSyl}).`,
          offendingSegment: elem,
        });
      }

      // Check prosodic stress accent placement ONLY when profile distinguishes unaccented plain vowels
      // from prosodic accent marks (if the profile uses accented vowels as its sole base alphabet, preserve them freely)
      const usesProsodicStressSystem = inv.plainVowels.some((v) => !PROSODIC_ACCENT_VOWELS.has(v));
      if (usesProsodicStressSystem) {
        const accentedSylIndices: number[] = [];
        elemSyllables.forEach((syl, sIdx) => {
          for (const ch of splitGraphemes(syl)) {
            if (PROSODIC_ACCENT_VOWELS.has(ch)) {
              accentedSylIndices.push(sIdx);
            }
          }
        });

        if (accentedSylIndices.length > 1) {
          violations.push({
            ruleId: 'multiple_stress_accents',
            ruleName: 'Múltiplos acentos tônicos gráficos',
            ruleCategory: 'acentuacao',
            reason: `"${elem}" possui múltiplos acentos gráficos (${elemSyllables.join('-')}), gerando acentuação inconsistente.`,
            offendingSegment: elem,
          });
        } else if (accentedSylIndices.length === 1 && rules.stressPattern !== 'livre') {
          const expectedIdx = getExpectedStressedSyllableIndex(sylCount, profile);
          if (accentedSylIndices[0] !== expectedIdx) {
            violations.push({
              ruleId: 'stress_pattern_mismatch',
              ruleName: 'Acentuação incompatível com padrão tônico',
              ruleCategory: 'acentuacao',
              reason: `"${elem}" acentua a sílaba "${elemSyllables[accentedSylIndices[0]]}", mas o perfil exige padrão ${rules.stressPattern}.`,
              offendingSegment: elemSyllables[accentedSylIndices[0]],
            });
          }
        }
      }

      // 9. Kuun Juuret Uralic vowel harmony check on non-compound simplex elements
      if (mode === 'strict' && !satisfiesKuunJuuretVowelHarmony(elem, profile)) {
        violations.push({
          ruleId: 'uralic_vowel_harmony',
          ruleName: 'Harmonia vocálica urálica',
          ruleCategory: 'inventario',
          reason: `"${elem}" mistura vogais posteriores (a, o, u) com vogais anteriores harmônicas (ä, ö).`,
          offendingSegment: elem,
        });
      }
    }
  }

  // 10. User Filters (excludedLetters & requiredLetters) over the whole name
  const lowerFullClean = trimmedFull.toLowerCase();
  const rootsCombinedLower = roots.join(' ').toLowerCase();

  if (filters.excludedLetters && filters.excludedLetters.trim()) {
    const excluded = filters.excludedLetters
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const ex of excluded) {
      if (rootsCombinedLower.includes(ex)) {
        violations.push({
          ruleId: `user_excluded_${ex}`,
          ruleName: 'Letra evitada pelo filtro',
          ruleCategory: 'filtro_usuario',
          reason: `O nome contém "${ex}", que foi marcado para evitar nos filtros.`,
          offendingSegment: ex,
        });
      }
    }
  }

  if (filters.requiredLetters && filters.requiredLetters.trim()) {
    const required = filters.requiredLetters
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const req of required) {
      if (!rootsCombinedLower.includes(req)) {
        violations.push({
          ruleId: `user_required_${req}`,
          ruleName: 'Letra obrigatória ausente',
          ruleCategory: 'filtro_usuario',
          reason: `O nome não contém "${req}", exigido nos filtros ativos.`,
          offendingSegment: req,
        });
      }
    }
  }

  // 11. Custom Profile Rules validated across the whole name & lexical roots
  const isNobleContext =
    filters.surnameType === 'nobre' ||
    filters.characterType === 'nobre' ||
    (filters.subCategory || '').toLowerCase().includes('nobre');

  for (const rule of profile.customRules || []) {
    if (!rule.isActive) continue;
    if (rule.affectedCategories.length > 0 && !rule.affectedCategories.includes(category)) continue;

    validateSingleCustomRule(rule, trimmedFull, lowerFullClean, roots, profile, isNobleContext, violations);
  }

  return {
    valid: violations.length === 0,
    violations,
    syllableCount: allRootSyllables.length,
    syllables: allRootSyllables,
  };
}

function validateSingleCustomRule(
  rule: CustomRule,
  fullName: string,
  lowerFull: string,
  roots: string[],
  profile: LinguisticProfile,
  isNobleContext: boolean,
  violations: RuleViolation[]
): void {
  switch (rule.conditionType) {
    case 'no_double_consonants_end': {
      // Prohibitive rule: no root word may end with 2+ consonantal phoneme units
      for (const r of roots) {
        const subParts = r.split(/[\-]/).filter(Boolean);
        for (const sp of subParts) {
          const toks = tokenizeWordUnits(sp, profile).filter((t) => t.kind !== 'SEP');
          let trailingC = 0;
          let trailingStr = '';
          for (let i = toks.length - 1; i >= 0; i--) {
            if (toks[i].kind === 'C') {
              trailingC++;
              trailingStr = toks[i].text + trailingStr;
            } else {
              break;
            }
          }
          if (trailingC >= 2) {
            violations.push({
              ruleId: rule.id,
              ruleName: rule.name,
              ruleCategory: 'regra_personalizada',
              reason: `Regra "${rule.name}": "${sp}" termina em encontro consonantal duplo ("${trailingStr}").`,
              offendingSegment: trailingStr,
            });
          }
        }
      }
      break;
    }

    case 'noble_vowel_ending': {
      // Mandatory condition:
      // For preset 'rule_avenir_1' ("Sobrenomes nobres evitam terminações secas em consoante oclusiva"):
      // - In noble context, enforces ending in a vowel.
      // - In general context, forbids ending in a dry single occlusive stop (p, b, k, g, q, c, d).
      // For any user-created custom rule with 'noble_vowel_ending', enforces vowel ending whenever active
      // (unless conditionValue specifies 'nobre' only).
      const lastRoot = roots[roots.length - 1] || fullName;
      const cleanLast = lastRoot.toLowerCase().replace(/['’\-]/g, '');
      const requireStrictVowel =
        isNobleContext ||
        (rule.id !== 'rule_avenir_1' && (rule.conditionValue || '').toLowerCase() !== 'apenas_nobre');

      if (requireStrictVowel) {
        const cleanGraphemes = splitGraphemes(cleanLast);
        const lastChar = cleanGraphemes[cleanGraphemes.length - 1] || '';
        if (!isVowelChar(lastChar, profile)) {
          violations.push({
            ruleId: rule.id,
            ruleName: rule.name,
            ruleCategory: 'regra_personalizada',
            reason: `Regra "${rule.name}": "${lastRoot}" deve terminar em vogal harmônica.`,
            offendingSegment: lastChar,
          });
        }
      } else {
        // Non-noble Avenir: avoid dry standalone occlusive stop endings (-p, -b, -k, -g, -q, -c)
        if (/[pbkgqc]$/i.test(cleanLast)) {
          violations.push({
            ruleId: rule.id,
            ruleName: rule.name,
            ruleCategory: 'regra_personalizada',
            reason: `Regra "${rule.name}": "${lastRoot}" termina em consoante oclusiva seca.`,
            offendingSegment: cleanLast.slice(-1),
          });
        }
      }
      break;
    }

    case 'forbidden_starts': {
      // Prohibitive rule: neither the full name nor any lexical root may start with forbidden prefixes/letters
      const forbidden = (rule.conditionValue || 'k,x,z')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      for (const f of forbidden) {
        if (lowerFull.startsWith(f)) {
          violations.push({
            ruleId: rule.id,
            ruleName: rule.name,
            ruleCategory: 'regra_personalizada',
            reason: `Regra "${rule.name}": o nome "${fullName}" não pode iniciar com "${f}".`,
            offendingSegment: f,
          });
        } else {
          for (const r of roots) {
            if (r.toLowerCase().startsWith(f)) {
              violations.push({
                ruleId: rule.id,
                ruleName: rule.name,
                ruleCategory: 'regra_personalizada',
                reason: `Regra "${rule.name}": o elemento "${r}" não pode iniciar com "${f}".`,
                offendingSegment: f,
              });
            }
          }
        }
      }
      break;
    }

    case 'letter_ban': {
      // Prohibitive rule over the entire lexical name
      const banned = (rule.conditionValue || '')
        .toLowerCase()
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const targetStr = roots.join(' ').toLowerCase();
      for (const b of banned) {
        if (targetStr.includes(b) || lowerFull.includes(b)) {
          violations.push({
            ruleId: rule.id,
            ruleName: rule.name,
            ruleCategory: 'regra_personalizada',
            reason: `Regra "${rule.name}": presença proibida de "${b}" no nome "${fullName}".`,
            offendingSegment: b,
          });
        }
      }
      break;
    }

    case 'syllable_limit': {
      // Quantitative limit rule
      const max = parseInt(rule.conditionValue || String(profile.rules.maxSyllables || 3), 10);
      if (!isNaN(max) && max > 0) {
        for (const r of roots) {
          const subParts = r.split(/[\-]/).filter(Boolean);
          for (const sp of subParts) {
            const count = countPhonologicalSyllables(sp, profile);
            if (count > max) {
              violations.push({
                ruleId: rule.id,
                ruleName: rule.name,
                ruleCategory: 'regra_personalizada',
                reason: `Regra "${rule.name}": "${sp}" possui ${count} sílabas, excedendo o máximo de ${max}.`,
                offendingSegment: sp,
              });
            }
          }
        }
      }
      break;
    }

    case 'category_suffix': {
      // Mandatory suffix condition over the name
      const rawSuffix = (rule.conditionValue || '').toLowerCase().trim().replace(/^-/, '');
      if (rawSuffix) {
        const lastRoot = (roots[roots.length - 1] || fullName).toLowerCase();
        if (!lowerFull.endsWith(rawSuffix) && !lastRoot.endsWith(rawSuffix)) {
          violations.push({
            ruleId: rule.id,
            ruleName: rule.name,
            ruleCategory: 'regra_personalizada',
            reason: `Regra "${rule.name}": o nome deve terminar com o sufixo obrigatório "-${rawSuffix}".`,
            offendingSegment: rawSuffix,
          });
        }
      }
      break;
    }

    case 'custom_regex': {
      // Regular expression validated over the entire name (supports !pattern for prohibitive regex)
      const rawPattern = (rule.conditionValue || '').trim();
      if (rawPattern) {
        try {
          const isNegated = rawPattern.startsWith('!');
          const patternStr = isNegated ? rawPattern.slice(1).trim() : rawPattern;
          const regex = new RegExp(patternStr, 'i');
          const matchesFull = regex.test(fullName);
          const matchesPrimaryRoot = roots.length > 0 && regex.test(roots.join(' '));

          if (isNegated) {
            if (matchesFull || matchesPrimaryRoot) {
              violations.push({
                ruleId: rule.id,
                ruleName: rule.name,
                ruleCategory: 'regra_personalizada',
                reason: `Regra "${rule.name}": o nome "${fullName}" viola a restrição de expressão regular (${rawPattern}).`,
              });
            }
          } else {
            if (!matchesFull && !matchesPrimaryRoot) {
              violations.push({
                ruleId: rule.id,
                ruleName: rule.name,
                ruleCategory: 'regra_personalizada',
                reason: `Regra "${rule.name}": o nome "${fullName}" não atende ao padrão exigido (${rawPattern}).`,
              });
            }
          }
        } catch {
          // Ignore malformed user regex so UI never crashes
        }
      }
      break;
    }
  }
}

export { ACCENT_TO_BASE_VOWEL as STRIP_ACCENT_MAP, BASE_TO_ACCENT_DEFAULT };
