import { CategoryDefinition, Entity, TimelineEvent } from '../types/codex';
import { NOMEN_STORAGE_KEYS } from '../nomen/utils/nomenBackupSync';
import {
  damerauLevenshtein,
  evaluatePortugueseWord,
  isKnownPortugueseWord,
  matchWordCase,
  stripAccents,
  WordSentenceContext,
} from '../utils/ptBrDictionary';

export type LinguisticIssueCategory = 'ortografia' | 'gramatica' | 'estilo';

export type SpellcheckUnderlineTone = 'red' | 'blue';

export type SupportedSpellcheckLanguage = 'pt-BR' | 'pt-PT' | 'en-US' | 'es-ES';

export interface SpellcheckIssue {
  id: string;
  word: string;
  startOffset: number;
  endOffset: number;
  category: LinguisticIssueCategory;
  message: string;
  suggestions: string[];
  source: 'local_offline' | 'external_opt_in';
}

export interface CustomDictionaryEntry {
  word: string;
  normalized: string;
  addedAt: string;
  projectId?: string;
}

export interface PersistentIgnoredOccurrence {
  id: string;
  word: string;
  normalized: string;
  startOffset: number;
  endOffset: number;
  occurrenceOrdinal: number;
  beforeContext: string;
  afterContext: string;
  fieldKey?: string;
  createdAt: string;
}

export interface HighlightTextSegment {
  start: number;
  end: number;
  text: string;
  issue?: SpellcheckIssue;
  tone?: SpellcheckUnderlineTone;
}

export interface SpellcheckSettings {
  enabled: boolean;
  language: SupportedSpellcheckLanguage;
  inlineUnderlinesEnabled: boolean;
  useBrowserNative: boolean;
  recognizeCodexEntities: boolean;
  recognizeNomenTerms: boolean;
  checkBasicGrammarOffline: boolean;
  externalGrammarEnabled: boolean;
  externalGrammarEndpoint: string;
}

export interface UniverseVocabularySummary {
  terms: Set<string>;
  canonicalForms: Map<string, string>;
  codexTermCount: number;
  nomenTermCount: number;
}

export interface AnalyzeTextOptions {
  fieldKey?: string;
  settings?: Partial<SpellcheckSettings>;
  customDictionary?: CustomDictionaryEntry[];
  universeVocabulary?: UniverseVocabularySummary;
  ignoredWordsSession?: ReadonlySet<string>;
  ignoredOccurrences?: ReadonlySet<string>;
  persistentIgnoredOccurrences?: PersistentIgnoredOccurrence[];
}

export interface SurgicalReplacementResult {
  nextText: string;
  nextCursorOffset: number;
  applied: boolean;
}

export const SPELLCHECK_STORAGE_KEYS = {
  settings: 'story_codex_spellcheck_settings_v1',
  customDictionary: 'story_codex_custom_dictionary_v1',
  ignoredOccurrences: 'story_codex_ignored_occurrences_v1',
  updatedAt: 'story_codex_spellcheck_updated_at_v1',
} as const;

export interface SpellcheckSyncSnapshot {
  settings: SpellcheckSettings;
  customDictionary: CustomDictionaryEntry[];
  ignoredOccurrences: PersistentIgnoredOccurrence[];
  updatedAt: string;
}

const spellcheckListeners = new Set<(source: 'local' | 'remote') => void>();

export function subscribeSpellcheckChanges(
  cb: (source: 'local' | 'remote') => void
): () => void {
  spellcheckListeners.add(cb);
  return () => {
    spellcheckListeners.delete(cb);
  };
}

function notifySpellcheckChanges(source: 'local' | 'remote'): void {
  spellcheckListeners.forEach((cb) => {
    try {
      cb(source);
    } catch {
      // ignore listener errors
    }
  });
}

export function loadSpellcheckUpdatedAt(storageOverride?: Storage | null): string {
  const storage = storageOverride ?? getSafeStorage();
  if (!storage) return '';
  try {
    return storage.getItem(SPELLCHECK_STORAGE_KEYS.updatedAt) || '';
  } catch {
    return '';
  }
}

function saveSpellcheckUpdatedAt(iso: string, storageOverride?: Storage | null): void {
  const storage = storageOverride ?? getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(SPELLCHECK_STORAGE_KEYS.updatedAt, iso);
  } catch {
    // ignore quota errors
  }
}

export const DEFAULT_SPELLCHECK_SETTINGS: SpellcheckSettings = {
  enabled: true,
  language: 'pt-BR',
  inlineUnderlinesEnabled: true,
  useBrowserNative: false,
  recognizeCodexEntities: true,
  recognizeNomenTerms: true,
  checkBasicGrammarOffline: true,
  externalGrammarEnabled: false,
  externalGrammarEndpoint: 'https://api.languagetool.org/v2/check',
};

export function getIssueUnderlineTone(category: LinguisticIssueCategory): SpellcheckUnderlineTone {
  return category === 'ortografia' ? 'red' : 'blue';
}

const ROMAN_NUMERALS = new Set([
  'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x',
  'xi', 'xii', 'xiii', 'xiv', 'xv', 'xvi', 'xvii', 'xviii', 'xix', 'xx', 'xxi',
]);

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage as Storage;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

export function normalizeDictionaryTerm(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^['"“”‘’([{]+|['"“”‘’)\]}.,;:!?]+$/g, '')
    .toLowerCase();
}

export function loadSpellcheckSettings(): SpellcheckSettings {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_SPELLCHECK_SETTINGS };
  try {
    const raw = storage.getItem(SPELLCHECK_STORAGE_KEYS.settings);
    if (!raw) return { ...DEFAULT_SPELLCHECK_SETTINGS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SPELLCHECK_SETTINGS };
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_SPELLCHECK_SETTINGS.enabled,
      language: ['pt-BR', 'pt-PT', 'en-US', 'es-ES'].includes(parsed.language)
        ? parsed.language
        : DEFAULT_SPELLCHECK_SETTINGS.language,
      inlineUnderlinesEnabled:
        typeof parsed.inlineUnderlinesEnabled === 'boolean'
          ? parsed.inlineUnderlinesEnabled
          : DEFAULT_SPELLCHECK_SETTINGS.inlineUnderlinesEnabled,
      useBrowserNative:
        typeof parsed.useBrowserNative === 'boolean'
          ? parsed.useBrowserNative
          : DEFAULT_SPELLCHECK_SETTINGS.useBrowserNative,
      recognizeCodexEntities:
        typeof parsed.recognizeCodexEntities === 'boolean'
          ? parsed.recognizeCodexEntities
          : DEFAULT_SPELLCHECK_SETTINGS.recognizeCodexEntities,
      recognizeNomenTerms:
        typeof parsed.recognizeNomenTerms === 'boolean'
          ? parsed.recognizeNomenTerms
          : DEFAULT_SPELLCHECK_SETTINGS.recognizeNomenTerms,
      checkBasicGrammarOffline:
        typeof parsed.checkBasicGrammarOffline === 'boolean'
          ? parsed.checkBasicGrammarOffline
          : DEFAULT_SPELLCHECK_SETTINGS.checkBasicGrammarOffline,
      externalGrammarEnabled:
        typeof parsed.externalGrammarEnabled === 'boolean'
          ? parsed.externalGrammarEnabled
          : false,
      externalGrammarEndpoint:
        typeof parsed.externalGrammarEndpoint === 'string' && parsed.externalGrammarEndpoint.trim()
          ? parsed.externalGrammarEndpoint.trim()
          : DEFAULT_SPELLCHECK_SETTINGS.externalGrammarEndpoint,
    };
  } catch {
    return { ...DEFAULT_SPELLCHECK_SETTINGS };
  }
}

export function saveSpellcheckSettings(
  next: SpellcheckSettings,
  options?: { silent?: boolean }
): SpellcheckSettings {
  const clean: SpellcheckSettings = {
    ...DEFAULT_SPELLCHECK_SETTINGS,
    ...next,
  };
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(SPELLCHECK_STORAGE_KEYS.settings, JSON.stringify(clean));
    } catch {
      // ignore quota errors
    }
  }
  if (!options?.silent) {
    saveSpellcheckUpdatedAt(new Date().toISOString(), storage);
    notifySpellcheckChanges('local');
  }
  return clean;
}

export function loadCustomDictionary(): CustomDictionaryEntry[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SPELLCHECK_STORAGE_KEYS.customDictionary);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const entries: CustomDictionaryEntry[] = [];
    for (const item of parsed) {
      const word = typeof item === 'string' ? item.trim() : typeof item?.word === 'string' ? item.word.trim() : '';
      const normalized = normalizeDictionaryTerm(word);
      if (!normalized || seen.has(normalized)) continue;
      seen.add(normalized);
      entries.push({
        word,
        normalized,
        addedAt: typeof item?.addedAt === 'string' ? item.addedAt : new Date().toISOString(),
        projectId: typeof item?.projectId === 'string' ? item.projectId : undefined,
      });
    }
    return entries.sort((a, b) => a.word.localeCompare(b.word, 'pt-BR'));
  } catch {
    return [];
  }
}

export function saveCustomDictionary(
  entries: CustomDictionaryEntry[],
  options?: { silent?: boolean }
): CustomDictionaryEntry[] {
  const seen = new Set<string>();
  const deduped: CustomDictionaryEntry[] = [];
  for (const entry of entries) {
    const cleanWord = String(entry.word || '').trim();
    const normalized = normalizeDictionaryTerm(cleanWord);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    deduped.push({
      word: cleanWord,
      normalized,
      addedAt: entry.addedAt || new Date().toISOString(),
      projectId: entry.projectId,
    });
  }
  deduped.sort((a, b) => a.word.localeCompare(b.word, 'pt-BR'));

  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(SPELLCHECK_STORAGE_KEYS.customDictionary, JSON.stringify(deduped));
    } catch {
      // ignore quota errors
    }
  }
  if (!options?.silent) {
    saveSpellcheckUpdatedAt(new Date().toISOString(), storage);
    notifySpellcheckChanges('local');
  }
  return deduped;
}

export function addWordToCustomDictionary(
  rawWord: string,
  projectId?: string
): { entries: CustomDictionaryEntry[]; added: boolean } {
  const cleanWord = String(rawWord || '')
    .trim()
    .replace(/^['"“”‘’([{]+|['"“”‘’)\]}.,;:!?]+$/g, '');
  const normalized = normalizeDictionaryTerm(cleanWord);
  const current = loadCustomDictionary();

  if (!normalized || normalized.length < 2) {
    return { entries: current, added: false };
  }

  if (current.some((e) => e.normalized === normalized)) {
    return { entries: current, added: false };
  }

  const next = saveCustomDictionary([
    ...current,
    {
      word: cleanWord,
      normalized,
      addedAt: new Date().toISOString(),
      projectId,
    },
  ]);

  return { entries: next, added: true };
}

export function removeWordFromCustomDictionary(wordOrNormalized: string): CustomDictionaryEntry[] {
  const target = normalizeDictionaryTerm(wordOrNormalized);
  const current = loadCustomDictionary();
  const filtered = current.filter((e) => e.normalized !== target && e.word !== wordOrNormalized);
  return saveCustomDictionary(filtered);
}

export function filterCustomDictionary(
  entries: CustomDictionaryEntry[],
  searchQuery: string
): CustomDictionaryEntry[] {
  const q = stripAccents(normalizeDictionaryTerm(searchQuery));
  if (!q) return entries;
  return entries.filter(
    (entry) =>
      stripAccents(entry.normalized).includes(q) ||
      entry.word.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );
}

export function importCustomDictionarySnapshot(
  incoming: unknown,
  mode: 'merge' | 'replace' = 'merge'
): CustomDictionaryEntry[] {
  if (!Array.isArray(incoming)) {
    return loadCustomDictionary();
  }
  const parsedIncoming: CustomDictionaryEntry[] = [];
  for (const item of incoming) {
    const word = typeof item === 'string' ? item.trim() : typeof item?.word === 'string' ? item.word.trim() : '';
    const normalized = normalizeDictionaryTerm(word);
    if (!normalized) continue;
    parsedIncoming.push({
      word,
      normalized,
      addedAt: typeof item?.addedAt === 'string' ? item.addedAt : new Date().toISOString(),
      projectId: typeof item?.projectId === 'string' ? item.projectId : undefined,
    });
  }
  const base = mode === 'replace' ? [] : loadCustomDictionary();
  return saveCustomDictionary([...base, ...parsedIncoming]);
}

function extractContextBefore(text: string, startOffset: number): string {
  return text
    .slice(Math.max(0, startOffset - 32), startOffset)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractContextAfter(text: string, endOffset: number): string {
  return text
    .slice(endOffset, Math.min(text.length, endOffset + 32))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function countPriorOccurrences(text: string, word: string, startOffset: number): number {
  const target = word.toLowerCase();
  if (!target || startOffset <= 0) return 0;
  const prefix = text.slice(0, startOffset).toLowerCase();
  let count = 0;
  let pos = 0;
  while (pos < prefix.length) {
    const idx = prefix.indexOf(target, pos);
    if (idx === -1) break;
    const beforeOk = idx === 0 || !/[\p{L}\p{N}]/u.test(prefix[idx - 1]);
    const afterIdx = idx + target.length;
    const afterOk = afterIdx >= prefix.length || !/[\p{L}\p{N}]/u.test(prefix[afterIdx]);
    if (beforeOk && afterOk) {
      count++;
    }
    pos = idx + Math.max(1, target.length);
  }
  return count;
}

export function loadPersistentIgnoredOccurrences(): PersistentIgnoredOccurrence[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: PersistentIgnoredOccurrence[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || typeof item.word !== 'string' || !item.word.trim()) {
        continue;
      }
      valid.push({
        id: typeof item.id === 'string' ? item.id : `ign_${valid.length}_${Date.now()}`,
        word: item.word,
        normalized: normalizeDictionaryTerm(item.word),
        startOffset: typeof item.startOffset === 'number' ? item.startOffset : 0,
        endOffset:
          typeof item.endOffset === 'number' ? item.endOffset : (Number(item.startOffset) || 0) + item.word.length,
        occurrenceOrdinal: typeof item.occurrenceOrdinal === 'number' ? item.occurrenceOrdinal : 0,
        beforeContext: typeof item.beforeContext === 'string' ? item.beforeContext : '',
        afterContext: typeof item.afterContext === 'string' ? item.afterContext : '',
        fieldKey: typeof item.fieldKey === 'string' ? item.fieldKey : undefined,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function savePersistentIgnoredOccurrences(
  records: PersistentIgnoredOccurrence[],
  options?: { silent?: boolean }
): PersistentIgnoredOccurrence[] {
  const capped = records.slice(-500);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences, JSON.stringify(capped));
    } catch {
      // ignore storage quota errors
    }
  }
  if (!options?.silent) {
    saveSpellcheckUpdatedAt(new Date().toISOString(), storage);
    notifySpellcheckChanges('local');
  }
  return capped;
}

export function clearPersistentIgnoredOccurrences(options?: { silent?: boolean }): void {
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.removeItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences);
    } catch {
      // ignore
    }
  }
  if (!options?.silent) {
    saveSpellcheckUpdatedAt(new Date().toISOString(), storage);
    notifySpellcheckChanges('local');
  }
}

export function exportSpellcheckSyncSnapshot(
  storageOverride?: Storage | null
): SpellcheckSyncSnapshot {
  const storage = storageOverride ?? getSafeStorage();
  let settings: SpellcheckSettings = { ...DEFAULT_SPELLCHECK_SETTINGS };
  let customDictionary: CustomDictionaryEntry[] = [];
  let ignoredOccurrences: PersistentIgnoredOccurrence[] = [];
  if (storage) {
    try {
      const rawSettings = storage.getItem(SPELLCHECK_STORAGE_KEYS.settings);
      if (rawSettings) {
        const parsed = JSON.parse(rawSettings);
        if (parsed && typeof parsed === 'object') {
          settings = { ...DEFAULT_SPELLCHECK_SETTINGS, ...parsed };
        }
      }
    } catch {
      // ignore
    }
    try {
      const rawDict = storage.getItem(SPELLCHECK_STORAGE_KEYS.customDictionary);
      if (rawDict) {
        const parsed = JSON.parse(rawDict);
        if (Array.isArray(parsed)) customDictionary = parsed;
      }
    } catch {
      // ignore
    }
    try {
      const rawIgn = storage.getItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences);
      if (rawIgn) {
        const parsed = JSON.parse(rawIgn);
        if (Array.isArray(parsed)) ignoredOccurrences = parsed;
      }
    } catch {
      // ignore
    }
  }
  return {
    settings,
    customDictionary,
    ignoredOccurrences,
    updatedAt: loadSpellcheckUpdatedAt(storage),
  };
}

export function applyRemoteSpellcheckSnapshot(
  remote: Partial<SpellcheckSyncSnapshot> | null | undefined,
  storageOverride?: Storage | null
): { changed: boolean; merged: SpellcheckSyncSnapshot } {
  const storage = storageOverride ?? getSafeStorage();
  const local = exportSpellcheckSyncSnapshot(storage);
  if (!remote || typeof remote !== 'object') {
    return { changed: false, merged: local };
  }

  let changed = false;
  const localUpdatedAt = local.updatedAt || '';
  const remoteUpdatedAt = typeof remote.updatedAt === 'string' ? remote.updatedAt : '';
  const useRemoteSettings =
    remote.settings &&
    typeof remote.settings === 'object' &&
    (!localUpdatedAt || (remoteUpdatedAt && remoteUpdatedAt > localUpdatedAt));

  const nextSettings: SpellcheckSettings = useRemoteSettings
    ? { ...DEFAULT_SPELLCHECK_SETTINGS, ...remote.settings }
    : local.settings;

  if (useRemoteSettings && JSON.stringify(nextSettings) !== JSON.stringify(local.settings)) {
    changed = true;
  }

  // Merge custom dictionary by normalized word (never lose words added on another device)
  const dictByNorm = new Map<string, CustomDictionaryEntry>();
  for (const entry of local.customDictionary) {
    const word = String(entry?.word || '').trim();
    const normalized = normalizeDictionaryTerm(word);
    if (!normalized) continue;
    dictByNorm.set(normalized, {
      word,
      normalized,
      addedAt: typeof entry.addedAt === 'string' ? entry.addedAt : new Date().toISOString(),
      ...(entry.projectId ? { projectId: entry.projectId } : {}),
    });
  }
  if (Array.isArray(remote.customDictionary)) {
    for (const rawEntry of remote.customDictionary as any[]) {
      const word = typeof rawEntry === 'string' ? rawEntry.trim() : String(rawEntry?.word || '').trim();
      const normalized = normalizeDictionaryTerm(word);
      if (!normalized) continue;
      if (!dictByNorm.has(normalized)) {
        changed = true;
        dictByNorm.set(normalized, {
          word,
          normalized,
          addedAt:
            typeof rawEntry?.addedAt === 'string' ? rawEntry.addedAt : new Date().toISOString(),
          ...(typeof rawEntry?.projectId === 'string' && rawEntry.projectId
            ? { projectId: rawEntry.projectId }
            : {}),
        });
      }
    }
  }
  const nextDict = Array.from(dictByNorm.values()).sort((a, b) =>
    a.word.localeCompare(b.word, 'pt-BR')
  );

  // Merge persistent ignored occurrences by id (capped at 500)
  const ignById = new Map<string, PersistentIgnoredOccurrence>();
  for (const rec of local.ignoredOccurrences) {
    if (rec && typeof rec.id === 'string' && rec.word) {
      ignById.set(rec.id, rec);
    }
  }
  if (Array.isArray(remote.ignoredOccurrences)) {
    for (const rec of remote.ignoredOccurrences) {
      if (rec && typeof rec.id === 'string' && rec.word && !ignById.has(rec.id)) {
        ignById.set(rec.id, rec);
        changed = true;
      }
    }
  }
  const nextIgnored = Array.from(ignById.values()).slice(-500);
  const nextUpdatedAt =
    remoteUpdatedAt && (!localUpdatedAt || remoteUpdatedAt > localUpdatedAt)
      ? remoteUpdatedAt
      : localUpdatedAt || new Date().toISOString();

  if (changed && storage) {
    try {
      storage.setItem(SPELLCHECK_STORAGE_KEYS.settings, JSON.stringify(nextSettings));
      storage.setItem(SPELLCHECK_STORAGE_KEYS.customDictionary, JSON.stringify(nextDict));
      storage.setItem(SPELLCHECK_STORAGE_KEYS.ignoredOccurrences, JSON.stringify(nextIgnored));
      storage.setItem(SPELLCHECK_STORAGE_KEYS.updatedAt, nextUpdatedAt);
    } catch {
      // ignore quota errors
    }
    notifySpellcheckChanges('remote');
  } else if (!localUpdatedAt && remoteUpdatedAt && storage) {
    saveSpellcheckUpdatedAt(remoteUpdatedAt, storage);
  }

  return {
    changed,
    merged: {
      settings: nextSettings,
      customDictionary: nextDict,
      ignoredOccurrences: nextIgnored,
      updatedAt: nextUpdatedAt,
    },
  };
}

function doesRecordMatchSpan(
  text: string,
  word: string,
  startOffset: number,
  endOffset: number,
  rec: PersistentIgnoredOccurrence,
  fieldKey?: string
): boolean {
  const norm = normalizeDictionaryTerm(word);
  if (rec.word !== word && rec.normalized !== norm) {
    return false;
  }

  const curBefore = extractContextBefore(text, startOffset);
  const curAfter = extractContextAfter(text, endOffset);
  const curOrdinal = countPriorOccurrences(text, word, startOffset);

  const sameField = Boolean(rec.fieldKey && fieldKey && rec.fieldKey === fieldKey);
  if (sameField) {
    if (
      rec.startOffset === startOffset &&
      rec.endOffset === endOffset &&
      rec.beforeContext === curBefore &&
      rec.afterContext === curAfter
    ) {
      return true;
    }
    if (
      rec.beforeContext === curBefore &&
      rec.afterContext === curAfter &&
      rec.occurrenceOrdinal === curOrdinal
    ) {
      return true;
    }
  }

  // Também reconhece o mesmo trecho caso o mesmo texto seja aberto em outro editor (ex.: Inline Wiki vs Editor de Ficha)
  if (!rec.fieldKey || !fieldKey || rec.fieldKey !== fieldKey) {
    if (
      rec.beforeContext === curBefore &&
      rec.afterContext === curAfter &&
      (curBefore.length + curAfter.length >= 4 || (text.trim() === word.trim() && rec.occurrenceOrdinal === curOrdinal))
    ) {
      return true;
    }
  }

  return false;
}

export function isOccurrenceIgnoredPermanently(
  text: string,
  word: string,
  startOffset: number,
  endOffset: number,
  records: PersistentIgnoredOccurrence[],
  fieldKey?: string
): boolean {
  if (!records || records.length === 0) return false;
  return records.some((rec) => doesRecordMatchSpan(text, word, startOffset, endOffset, rec, fieldKey));
}

/**
 * Marca uma ocorrência específica como ignorada permanentemente (estilo Google Docs):
 * permanece ignorada ao fechar/reabrir ou editar outros trechos, mas volta a aparecer
 * se a própria palavra for apagada, modificada ou digitada novamente.
 */
export function ignoreIssueOccurrencePermanently(
  text: string,
  issue: Pick<SpellcheckIssue, 'word' | 'startOffset' | 'endOffset'>,
  fieldKey?: string
): PersistentIgnoredOccurrence[] {
  const current = loadPersistentIgnoredOccurrences();
  if (
    isOccurrenceIgnoredPermanently(
      text,
      issue.word,
      issue.startOffset,
      issue.endOffset,
      current,
      fieldKey
    )
  ) {
    return current;
  }

  const nextRecord: PersistentIgnoredOccurrence = {
    id: `ign_${fieldKey || 'doc'}_${issue.startOffset}_${Date.now()}`,
    word: issue.word,
    normalized: normalizeDictionaryTerm(issue.word),
    startOffset: issue.startOffset,
    endOffset: issue.endOffset,
    occurrenceOrdinal: countPriorOccurrences(text, issue.word, issue.startOffset),
    beforeContext: extractContextBefore(text, issue.startOffset),
    afterContext: extractContextAfter(text, issue.endOffset),
    fieldKey,
    createdAt: new Date().toISOString(),
  };

  return savePersistentIgnoredOccurrences([...current, nextRecord]);
}

function locateRecordSpanInText(
  text: string,
  rec: PersistentIgnoredOccurrence,
  fieldKey?: string
): { start: number; end: number } | null {
  if (
    rec.startOffset >= 0 &&
    rec.endOffset <= text.length &&
    text.slice(rec.startOffset, rec.endOffset) === rec.word &&
    doesRecordMatchSpan(text, rec.word, rec.startOffset, rec.endOffset, rec, fieldKey)
  ) {
    return { start: rec.startOffset, end: rec.endOffset };
  }

  let searchPos = 0;
  while (searchPos < text.length) {
    const idx = text.indexOf(rec.word, searchPos);
    if (idx === -1) break;
    const end = idx + rec.word.length;
    if (doesRecordMatchSpan(text, rec.word, idx, end, rec, fieldKey)) {
      return { start: idx, end };
    }
    searchPos = idx + 1;
  }

  return null;
}

/**
 * Reconcilia ocorrências ignoradas quando o usuário edita o texto:
 * - Edições fora da palavra ignorada deslocam o offset e preservam o estado ignorado;
 * - Apagar a palavra, limpar o texto ou alterar caracteres da palavra invalida o registro,
 *   fazendo o sublinhado e a sugestão reaparecerem caso a palavra seja digitada novamente (igual ao Google Docs).
 */
export function reconcileIgnoredOccurrencesOnTextChange(
  prevText: string,
  nextText: string,
  fieldKey?: string
): { records: PersistentIgnoredOccurrence[]; changed: boolean } {
  const current = loadPersistentIgnoredOccurrences();
  if (current.length === 0 || prevText === nextText) {
    return { records: current, changed: false };
  }

  let prefixLen = 0;
  const minLen = Math.min(prevText.length, nextText.length);
  while (prefixLen < minLen && prevText.charCodeAt(prefixLen) === nextText.charCodeAt(prefixLen)) {
    prefixLen++;
  }

  let suffixLen = 0;
  const maxSuffix = minLen - prefixLen;
  while (
    suffixLen < maxSuffix &&
    prevText.charCodeAt(prevText.length - 1 - suffixLen) ===
      nextText.charCodeAt(nextText.length - 1 - suffixLen)
  ) {
    suffixLen++;
  }

  const editStart = prefixLen;
  const prevEditEnd = prevText.length - suffixLen;
  const delta = nextText.length - prevText.length;

  let changed = false;
  const nextRecords: PersistentIgnoredOccurrence[] = [];

  for (const rec of current) {
    const spanInPrev = locateRecordSpanInText(prevText, rec, fieldKey);
    if (!spanInPrev) {
      nextRecords.push(rec);
      continue;
    }

    const { start: rStart, end: rEnd } = spanInPrev;

    let newStart = -1;
    let newEnd = -1;

    // 1. Quando a caixa de edição atravessa [rStart, rEnd], verifica se a palavra foi tocada/apagada
    // ou se apenas trechos externos antes E depois da frase foram editados simultaneamente
    if (editStart < rEnd && prevEditEnd > rStart) {
      const wStart = Math.max(0, rStart - 6);
      const wEnd = Math.min(prevText.length, rEnd + 6);
      const preservedAnchor = prevText.slice(wStart, wEnd);
      const anchorIdxInNext =
        preservedAnchor.length >= rec.word.length + 6 ? nextText.indexOf(preservedAnchor) : -1;

      if (
        anchorIdxInNext !== -1 &&
        nextText.lastIndexOf(preservedAnchor) === anchorIdxInNext &&
        prevText.indexOf(preservedAnchor) === prevText.lastIndexOf(preservedAnchor)
      ) {
        newStart = anchorIdxInNext + (rStart - wStart);
        newEnd = newStart + rec.word.length;
      } else {
        changed = true;
        continue;
      }
    } else {
      // 2. Inserção colada imediatamente ao fim da palavra (ex.: "catselo" -> "catselos")
      if (editStart === rEnd && prevEditEnd === rEnd) {
        const gluedRightChar = nextText[rEnd] || '';
        if (/[\p{L}\p{N}'’-]/u.test(gluedRightChar)) {
          changed = true;
          continue;
        }
      }

      // 3. Inserção colada imediatamente ao início da palavra (ex.: "catselo" -> "acatselo")
      if (editStart === rStart && prevEditEnd === rStart) {
        const shiftedStart = rStart + delta;
        const gluedLeftChar = shiftedStart > 0 ? nextText[shiftedStart - 1] : '';
        if (/[\p{L}\p{N}'’-]/u.test(gluedLeftChar)) {
          changed = true;
          continue;
        }
      }

      newStart = prevEditEnd <= rStart ? rStart + delta : rStart;
      newEnd = prevEditEnd <= rStart ? rEnd + delta : rEnd;
    }

    if (
      newStart < 0 ||
      newEnd > nextText.length ||
      nextText.slice(newStart, newEnd) !== rec.word
    ) {
      changed = true;
      continue;
    }

    const updatedBefore = extractContextBefore(nextText, newStart);
    const updatedAfter = extractContextAfter(nextText, newEnd);
    const updatedOrdinal = countPriorOccurrences(nextText, rec.word, newStart);

    if (
      newStart !== rec.startOffset ||
      newEnd !== rec.endOffset ||
      updatedBefore !== rec.beforeContext ||
      updatedAfter !== rec.afterContext ||
      updatedOrdinal !== rec.occurrenceOrdinal ||
      (fieldKey && rec.fieldKey !== fieldKey)
    ) {
      changed = true;
      nextRecords.push({
        ...rec,
        startOffset: newStart,
        endOffset: newEnd,
        beforeContext: updatedBefore,
        afterContext: updatedAfter,
        occurrenceOrdinal: updatedOrdinal,
        fieldKey: fieldKey || rec.fieldKey,
      });
    } else {
      nextRecords.push(rec);
    }
  }

  if (changed) {
    return { records: savePersistentIgnoredOccurrences(nextRecords), changed: true };
  }
  return { records: current, changed: false };
}

/**
 * Extrai de forma controlada os nomes próprios e termos estruturados do universo ficcional
 * (Fichas do Story Codex + Catálogo/Perfis/Planetas/Famílias do NOMEN),
 * SEM adicionar automaticamente palavras de textos longos/prosa e SEM poluir o dicionário personalizado do usuário.
 */
export function buildUniverseVocabulary(options: {
  entities?: Entity[];
  categories?: CategoryDefinition[];
  timeline?: TimelineEvent[];
  recognizeCodexEntities?: boolean;
  recognizeNomenTerms?: boolean;
}): UniverseVocabularySummary {
  const terms = new Set<string>();
  const canonicalForms = new Map<string, string>();
  let codexTermCount = 0;
  let nomenTermCount = 0;

  const registerPhrase = (phrase: string | undefined | null, source: 'codex' | 'nomen') => {
    if (!phrase || typeof phrase !== 'string') return;
    const trimmed = phrase.trim();
    if (!trimmed) return;

    // Extrai palavras individuais com >= 2 letras (incluindo apóstrofos e hifens de nomes de fantasia como Kael'thar)
    const matches = trimmed.match(/[\p{L}][\p{L}'’-]{1,}/gu);
    if (!matches) return;

    for (const token of matches) {
      const norm = normalizeDictionaryTerm(token);
      if (norm.length < 2) continue;
      if (!terms.has(norm)) {
        terms.add(norm);
        canonicalForms.set(norm, token);
        if (source === 'codex') codexTermCount++;
        else nomenTermCount++;
      }
    }
  };

  if (options.recognizeCodexEntities !== false) {
    for (const entity of options.entities || []) {
      registerPhrase(entity.name, 'codex');
      registerPhrase(entity.subtitle, 'codex');
      for (const alias of (entity as any).aliases || []) {
        registerPhrase(alias, 'codex');
      }
      for (const tag of entity.tags || []) {
        registerPhrase(tag, 'codex');
      }
    }
    for (const cat of options.categories || []) {
      registerPhrase(cat.name, 'codex');
    }
    for (const evt of options.timeline || []) {
      registerPhrase(evt.era, 'codex');
    }
  }

  if (options.recognizeNomenTerms !== false) {
    const storage = getSafeStorage();
    if (storage) {
      try {
        const rawCatalog = storage.getItem(NOMEN_STORAGE_KEYS.catalog);
        if (rawCatalog) {
          const catalog = JSON.parse(rawCatalog);
          if (Array.isArray(catalog)) {
            for (const item of catalog) {
              registerPhrase(item?.name, 'nomen');
              registerPhrase(item?.linguisticOrigin, 'nomen');
            }
          }
        }
      } catch {
        // ignore invalid storage
      }

      try {
        const rawProfiles = storage.getItem(NOMEN_STORAGE_KEYS.profiles);
        if (rawProfiles) {
          const profiles = JSON.parse(rawProfiles);
          if (Array.isArray(profiles)) {
            for (const p of profiles) {
              registerPhrase(p?.name, 'nomen');
              registerPhrase(p?.alternativeName, 'nomen');
              registerPhrase(p?.associatedCulture, 'nomen');
            }
          }
        }
      } catch {
        // ignore
      }

      try {
        const rawPlanets = storage.getItem(NOMEN_STORAGE_KEYS.planetsSystem);
        if (rawPlanets) {
          const planets = JSON.parse(rawPlanets);
          if (Array.isArray(planets)) {
            for (const pl of planets) {
              registerPhrase(pl?.officialName, 'nomen');
              if (Array.isArray(pl?.traditionalNames)) {
                for (const tn of pl.traditionalNames) {
                  registerPhrase(tn?.name, 'nomen');
                }
              }
            }
          }
        }
      } catch {
        // ignore
      }

      try {
        const rawFamilies = storage.getItem(NOMEN_STORAGE_KEYS.families);
        if (rawFamilies) {
          const families = JSON.parse(rawFamilies);
          if (Array.isArray(families)) {
            for (const fam of families) {
              registerPhrase(fam?.familyName, 'nomen');
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  return {
    terms,
    canonicalForms,
    codexTermCount,
    nomenTermCount,
  };
}

export function makeOccurrenceKey(fieldKey: string, startOffset: number, word: string): string {
  return `${fieldKey || 'default'}:${startOffset}:${normalizeDictionaryTerm(word)}`;
}

interface ExtractedToken {
  word: string;
  startOffset: number;
  endOffset: number;
}

/**
 * Extrai tokens textuais preservando índices exatos e ignorando [[Wikilinks]], #tags, URLs, e-mails e numerais.
 */
export function tokenizeNarrativeText(text: string): ExtractedToken[] {
  if (!text) return [];

  // Máscara de regiões especiais para nunca apontar [[Wikilinks]], #tags ou URLs como erros
  const excludedRanges: Array<[number, number]> = [];
  const exclusionPatterns = [
    /\[\[[^\]]*\]\]/g, // [[Wikilinks]]
    /https?:\/\/[^\s)]+/gi, // URLs
    /www\.[^\s)]+/gi, // www URLs
    /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, // E-mails
    /(^|\s)#[\p{L}\p{N}_-]+/gu, // #tags
  ];

  for (const regex of exclusionPatterns) {
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      excludedRanges.push([m.index, m.index + m[0].length]);
    }
  }

  const isInsideExcluded = (start: number, end: number): boolean => {
    for (const [exStart, exEnd] of excludedRanges) {
      if (start < exEnd && end > exStart) return true;
    }
    return false;
  };

  const tokens: ExtractedToken[] = [];
  const wordRegex = /[\p{L}]+(?:[-'’][\p{L}]+)*/gu;
  let match: RegExpExecArray | null;

  while ((match = wordRegex.exec(text)) !== null) {
    const word = match[0];
    const startOffset = match.index;
    const endOffset = startOffset + word.length;
    if (isInsideExcluded(startOffset, endOffset)) continue;
    tokens.push({ word, startOffset, endOffset });
  }

  return tokens;
}

/**
 * Sugere nomes do universo ficcional ou dicionário personalizado caso a palavra digitada
 * esteja a distância de edição 1 de um termo cadastrado (ex.: "Aurionsi" -> "Aurionis").
 */
function findCloseCustomOrUniverseSuggestions(
  originalWord: string,
  customEntries: CustomDictionaryEntry[],
  universe?: UniverseVocabularySummary
): string[] {
  const stripped = stripAccents(originalWord.toLowerCase());
  if (stripped.length < 3) return [];

  const matches: Array<{ label: string; dist: number }> = [];

  for (const entry of customEntries) {
    const entryStripped = stripAccents(entry.normalized);
    if (Math.abs(entryStripped.length - stripped.length) > 1) continue;
    const dist = damerauLevenshtein(stripped, entryStripped, 1);
    if (dist <= 1 && entry.word !== originalWord) {
      matches.push({ label: entry.word, dist });
    }
  }

  if (universe) {
    universe.canonicalForms.forEach((canonical, norm) => {
      const normStripped = stripAccents(norm);
      if (Math.abs(normStripped.length - stripped.length) > 1) return;
      const dist = damerauLevenshtein(stripped, normStripped, 1);
      if (dist <= 1 && canonical !== originalWord) {
        matches.push({ label: matchWordCase(originalWord, canonical), dist });
      }
    });
  }

  matches.sort((a, b) => a.dist - b.dist);
  return Array.from(new Set(matches.map((m) => m.label))).slice(0, 3);
}

const CLAUSE_BOUNDARY_REGEX = /[.!?;:\n\r—–()[\]{}"«»“”]/;

/**
 * Constrói a janela sintática imediata ao redor do token dentro da mesma oração
 * (não atravessa pontuação nem quebras de linha, evitando falsos positivos entre orações).
 */
function buildTokenSentenceContext(
  text: string,
  tokens: ExtractedToken[],
  index: number
): WordSentenceContext {
  const curr = tokens[index];
  const beforeSlice = text.slice(index > 0 ? tokens[index - 1].endOffset : 0, curr.startOffset);
  const afterSlice = text.slice(
    curr.endOffset,
    index + 1 < tokens.length ? tokens[index + 1].startOffset : text.length
  );

  const isSentenceStart = index === 0 || /[.!?;:\n\r]/.test(beforeSlice);
  const afterComma = beforeSlice.includes(',');
  const beforeQuestionOrExclamation = /^\s*[?!]/.test(afterSlice);

  let prev1: string | undefined;
  let prev2: string | undefined;
  if (index > 0 && !CLAUSE_BOUNDARY_REGEX.test(beforeSlice) && !afterComma && /^[\s]+$/.test(beforeSlice)) {
    prev1 = tokens[index - 1].word;
    if (index > 1) {
      const prevBefore = text.slice(tokens[index - 2].endOffset, tokens[index - 1].startOffset);
      if (!CLAUSE_BOUNDARY_REGEX.test(prevBefore) && !prevBefore.includes(',') && /^[\s]+$/.test(prevBefore)) {
        prev2 = tokens[index - 2].word;
      }
    }
  }

  let next1: string | undefined;
  let next2: string | undefined;
  if (
    index + 1 < tokens.length &&
    !CLAUSE_BOUNDARY_REGEX.test(afterSlice) &&
    !afterSlice.includes(',') &&
    /^[\s]+$/.test(afterSlice)
  ) {
    next1 = tokens[index + 1].word;
    if (index + 2 < tokens.length) {
      const nextAfter = text.slice(tokens[index + 1].endOffset, tokens[index + 2].startOffset);
      if (!CLAUSE_BOUNDARY_REGEX.test(nextAfter) && !nextAfter.includes(',') && /^[\s]+$/.test(nextAfter)) {
        next2 = tokens[index + 2].word;
      }
    }
  }

  return {
    prev2,
    prev1,
    next1,
    next2,
    isSentenceStart,
    afterComma,
    beforeQuestionOrExclamation,
  };
}

const STRICT_FEM_SG_NOUNS = new Set([
  'fruta', 'maçã', 'banana', 'laranja', 'uva', 'pera', 'melancia', 'ameixa', 'cereja', 'goiaba',
  'comida', 'bebida', 'água', 'sopa', 'salada', 'carne', 'mesa', 'cadeira', 'cozinha', 'xícara',
  'casa', 'sala', 'porta', 'janela', 'parede', 'escada', 'rua', 'praça', 'cidade', 'vila', 'aldeia', 'terra', 'estrada', 'ponte',
  'mulher', 'menina', 'criança', 'pessoa', 'mãe', 'filha', 'irmã', 'avó', 'tia', 'prima', 'amiga', 'vizinha',
  'cabeça', 'boca', 'mão', 'perna', 'lágrima', 'voz', 'noite', 'manhã', 'tarde', 'semana', 'hora',
  'vida', 'morte', 'alegria', 'tristeza', 'coragem', 'raiva', 'paz', 'guerra', 'ideia', 'memória', 'lembrança',
  'história', 'palavra', 'carta', 'página', 'frase', 'resposta', 'verdade', 'mentira', 'dúvida', 'certeza',
  'viagem', 'escola', 'aula', 'saúde', 'doença', 'rainha', 'princesa', 'guerreira', 'bruxa',
  'torre', 'muralha', 'fortaleza', 'cidadela', 'espada', 'lâmina', 'lança', 'flecha', 'armadura', 'coroa',
  'pedra', 'chama', 'chuva', 'tempestade', 'nuvem', 'lua', 'estrela', 'ilha', 'montanha', 'colina', 'caverna',
  'floresta', 'árvore', 'flor', 'folha', 'sombra', 'luz', 'escuridão', 'névoa', 'neblina',
  'magia', 'maldição', 'bênção', 'profecia', 'runa', 'relíquia', 'crônica', 'lenda', 'alma', 'deusa', 'criatura', 'serpente', 'batalha',
]);

const STRICT_MASC_SG_NOUNS = new Set([
  'fruto', 'pêssego', 'morango', 'limão', 'abacaxi', 'alimento', 'almoço', 'jantar', 'café', 'suco', 'vinho',
  'pão', 'bolo', 'arroz', 'feijão', 'peixe', 'frango', 'ovo', 'queijo', 'prato', 'copo', 'garfo', 'forno', 'fogo',
  'sabor', 'cheiro', 'aroma', 'quarto', 'chão', 'teto', 'telhado', 'corredor', 'jardim', 'quintal', 'bairro',
  'país', 'mundo', 'campo', 'sítio', 'caminho', 'homem', 'menino', 'pai', 'filho', 'irmão', 'avô', 'tio', 'primo',
  'marido', 'amigo', 'vizinho', 'corpo', 'rosto', 'olho', 'nariz', 'lábio', 'dente', 'pescoço', 'ombro', 'braço',
  'dedo', 'peito', 'coração', 'joelho', 'pé', 'sangue', 'osso', 'sorriso', 'abraço', 'beijo', 'passo', 'gesto',
  'tempo', 'dia', 'minuto', 'segundo', 'mês', 'ano', 'século', 'amor', 'ódio', 'medo', 'sonho', 'pensamento',
  'nome', 'livro', 'papel', 'texto', 'segredo', 'problema', 'trabalho', 'emprego', 'dinheiro', 'preço', 'carro',
  'navio', 'barco', 'médico', 'hospital', 'remédio', 'rei', 'príncipe', 'reino', 'império', 'castelo', 'palácio',
  'templo', 'santuário', 'guerreiro', 'cavaleiro', 'soldado', 'exército', 'guardião', 'capitão', 'herói', 'vilão',
  'mago', 'feiticeiro', 'sacerdote', 'monge', 'ladrão', 'assassino', 'caçador', 'mercenário', 'inimigo', 'mestre',
  'escudo', 'arco', 'punhal', 'machado', 'elmo', 'manto', 'anel', 'cálice', 'cristal', 'ouro', 'ferro', 'gelo',
  'vento', 'trovão', 'relâmpago', 'céu', 'sol', 'mar', 'oceano', 'rio', 'lago', 'vale', 'abismo',
  'feitiço', 'encanto', 'ritual', 'pacto', 'símbolo', 'oráculo', 'artefato', 'grimório', 'pergaminho', 'mito',
  'destino', 'espírito', 'demônio', 'deus', 'dragão', 'monstro', 'lobo', 'corvo', 'cavalo',
]);

const FEM_HOMOGRAPH_NOUNS: Record<string, string> = {
  duvida: 'dúvida',
  pratica: 'prática',
  copia: 'cópia',
  critica: 'crítica',
  fabrica: 'fábrica',
  renuncia: 'renúncia',
  denuncia: 'denúncia',
  angustia: 'angústia',
  calunia: 'calúnia',
  injuria: 'injúria',
};

const MASC_HOMOGRAPH_NOUNS: Record<string, string> = {
  inicio: 'início',
  publico: 'público',
  anuncio: 'anúncio',
  comercio: 'comércio',
  negocio: 'negócio',
  divorcio: 'divórcio',
  naufragio: 'naufrágio',
  patrocinio: 'patrocínio',
};

function pluralizeRegularNoun(word: string): string {
  const lower = word.toLowerCase();
  if (lower === 'pão' || lower === 'capitão' || lower === 'cão') {
    return `${word.slice(0, -2)}ães`;
  }
  if (lower === 'mão' || lower === 'irmão' || lower === 'cidadão') {
    return `${word}s`;
  }
  if (lower === 'mês') {
    return matchWordCase(word, 'meses');
  }
  if (lower === 'país') {
    return matchWordCase(word, 'países');
  }
  if (lower.endsWith('ão')) {
    return `${word.slice(0, -2)}ões`;
  }
  if (lower.endsWith('m')) {
    return `${word.slice(0, -1)}ns`;
  }
  if (lower.endsWith('al') || lower.endsWith('ol') || lower.endsWith('ul')) {
    return `${word.slice(0, -1)}is`;
  }
  if (lower.endsWith('el')) {
    return `${word.slice(0, -2)}éis`;
  }
  if (/(r|z)$/.test(lower)) {
    return `${word}es`;
  }
  return `${word}s`;
}

/**
 * Executa a análise linguística 100% local e offline sobre um texto,
 * separando claramente problemas de 'ortografia', 'gramatica' e 'estilo'.
 * Nunca invoca a API do Gemini nem envia dados pela rede.
 */
export function analyzeTextLocally(
  text: string,
  options: AnalyzeTextOptions = {}
): SpellcheckIssue[] {
  if (!text || !text.trim()) return [];

  const settings: SpellcheckSettings = {
    ...DEFAULT_SPELLCHECK_SETTINGS,
    ...(options.settings || {}),
  };

  if (!settings.enabled) return [];

  const fieldKey = options.fieldKey || 'editor';
  const customEntries = options.customDictionary ?? loadCustomDictionary();
  const customSet = new Set(customEntries.map((e) => e.normalized));
  const universe = options.universeVocabulary;
  const ignoredSession = options.ignoredWordsSession;
  const ignoredOccurrences = options.ignoredOccurrences;
  const persistentIgnored =
    options.persistentIgnoredOccurrences ?? loadPersistentIgnoredOccurrences();

  const tokens = tokenizeNarrativeText(text);
  const tokenContexts = tokens.map((_, idx) => buildTokenSentenceContext(text, tokens, idx));
  const orthoFlaggedTokenIndices = new Set<number>();
  const issues: SpellcheckIssue[] = [];

  // 1. Verificação Ortográfica com Contexto Sintático (grifado em VERMELHO — palavras erradas)
  if (settings.language === 'pt-BR' || settings.language === 'pt-PT') {
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const norm = normalizeDictionaryTerm(token.word);
      if (norm.length <= 1) continue;

      // Ignora siglas curtas em maiúsculas (ex.: RPG, DNA, ONU, PIB) e algarismos romanos
      if (
        (token.word.length <= 5 && token.word === token.word.toUpperCase() && /[A-Z]/.test(token.word)) ||
        ROMAN_NUMERALS.has(norm)
      ) {
        continue;
      }

      // Respeita palavras ignoradas na sessão e ocorrências específicas ignoradas
      if (ignoredSession?.has(norm)) continue;
      const occKey = makeOccurrenceKey(fieldKey, token.startOffset, token.word);
      if (ignoredOccurrences?.has(occKey)) continue;
      if (
        isOccurrenceIgnoredPermanently(
          text,
          token.word,
          token.startOffset,
          token.endOffset,
          persistentIgnored,
          fieldKey
        )
      ) {
        continue;
      }

      // Respeita o Dicionário Personalizado do autor e vocabulário canônico do universo (Story Codex / NOMEN)
      if (customSet.has(norm)) continue;
      if (universe?.terms.has(norm)) continue;

      const ctx = tokenContexts[i];
      const evalResult = evaluatePortugueseWord(token.word, ctx);
      if (!evalResult.valid) {
        orthoFlaggedTokenIndices.add(i);
        const universeNear = findCloseCustomOrUniverseSuggestions(token.word, customEntries, universe);
        const orderedSuggestions =
          evalResult.reason === 'accent'
            ? [...evalResult.suggestions, ...universeNear]
            : [...universeNear, ...evalResult.suggestions];
        const mergedSuggestions = Array.from(new Set(orderedSuggestions)).slice(0, 5);

        const message =
          evalResult.reason === 'accent'
            ? 'Ausência de acentuação gráfica ou cedilha em português.'
            : evalResult.reason === 'orthographic_rule'
            ? 'Grafia fora do padrão ortográfico do português.'
            : 'Palavra não reconhecida ou com erro de digitação.';

        issues.push({
          id: `ort_${fieldKey}_${token.startOffset}_${norm}`,
          word: token.word,
          startOffset: token.startOffset,
          endOffset: token.endOffset,
          category: 'ortografia',
          message,
          suggestions: mergedSuggestions,
          source: 'local_offline',
        });
      }
    }
  }

  // 2. Verificações Contextuais, Homógrafos, Concordância e Estilo (grifado em AZUL — potencialmente erradas)
  if (settings.checkBasicGrammarOffline) {
    const pushContextualIssue = (
      startOffset: number,
      endOffset: number,
      matchedText: string,
      category: LinguisticIssueCategory,
      message: string,
      suggestions: string[],
      idPrefix = 'ctx'
    ) => {
      const norm = normalizeDictionaryTerm(matchedText);
      const occKey = makeOccurrenceKey(fieldKey, startOffset, matchedText);
      if (ignoredSession?.has(norm) || ignoredOccurrences?.has(occKey)) return;
      if (
        isOccurrenceIgnoredPermanently(
          text,
          matchedText,
          startOffset,
          endOffset,
          persistentIgnored,
          fieldKey
        )
      ) {
        return;
      }
      // Evita duplicar marcação sobre o mesmo intervalo
      if (issues.some((existing) => existing.startOffset < endOffset && existing.endOffset > startOffset)) {
        return;
      }

      issues.push({
        id: `${idPrefix}_${fieldKey}_${startOffset}`,
        word: matchedText,
        startOffset,
        endOffset,
        category,
        message,
        suggestions,
        source: 'local_offline',
      });
    };

    for (let i = 1; i < tokens.length; i++) {
      const prev = tokens[i - 1];
      const curr = tokens[i];
      const between = text.slice(prev.endOffset, curr.startOffset);
      const currLower = curr.word.toLowerCase();
      if (
        /^[ \t]+$/.test(between) &&
        prev.word.toLowerCase() === currLower &&
        (curr.word.length >= 2 || ['o', 'a', 'e', 'à', 'é'].includes(currLower))
      ) {
        const spanWord = text.slice(prev.startOffset, curr.endOffset);
        pushContextualIssue(
          prev.startOffset,
          curr.endOffset,
          spanWord,
          'estilo',
          `Palavra repetida consecutivamente ("${prev.word} ${curr.word}").`,
          [prev.word],
          'gram_dup'
        );
      }
    }

    // Análise morfossintática contextual por token para pt-BR (homógrafos reais e concordância nominal/verbal)
    if (settings.language === 'pt-BR') {
      for (let i = 0; i < tokens.length; i++) {
        if (orthoFlaggedTokenIndices.has(i)) continue;
        const token = tokens[i];
        const w = token.word;
        const lower = w.toLowerCase();
        const norm = normalizeDictionaryTerm(w);
        if (customSet.has(norm) || universe?.terms.has(norm)) continue;

        const ctx = tokenContexts[i];
        const p1 = ctx.prev1?.toLowerCase();
        const p2 = ctx.prev2?.toLowerCase();
        const n1 = ctx.next1?.toLowerCase();
        const n2 = ctx.next2?.toLowerCase();

        // C1. "esta" -> "está" (verbo estar sem acento em contexto predicativo/verbal)
        if (lower === 'esta') {
          const isStatePredicateNext =
            !n1 ||
            /(ado|ada|ido|ida|ando|endo|indo|pondo)$/.test(n1) ||
            n1.endsWith('o') ||
            [
              'em', 'no', 'na', 'nos', 'nas', 'com', 'sem', 'de', 'do', 'da', 'por', 'para', 'entre', 'sob', 'sobre',
              'aqui', 'aí', 'ali', 'lá', 'bem', 'mal', 'muito', 'tão', 'mais', 'menos', 'quase', 'pronto', 'pronta',
              'certo', 'certa', 'vivo', 'viva', 'morto', 'morta', 'sozinho', 'sozinha', 'cansado', 'cansada',
              'triste', 'feliz', 'doente', 'aberto', 'aberta', 'fechado', 'fechada', 'fácil', 'difícil', 'claro',
              'bom', 'boa', 'ruim', 'tarde', 'cedo', 'frio', 'quente', 'seguro', 'segura', 'livre', 'preso', 'presa',
              'errado', 'errada', 'um', 'uma', 'o', 'meu', 'seu', 'nosso',
            ].includes(n1);

          const hasDirectVerbalTrigger =
            p1 !== undefined &&
            [
              'eu', 'ele', 'ela', 'você', 'isso', 'isto', 'aquilo', 'tudo', 'nada', 'alguém', 'ninguém',
              'não', 'já', 'ainda', 'sempre', 'nunca',
            ].includes(p1) &&
            isStatePredicateNext &&
            !(n1 && STRICT_FEM_SG_NOUNS.has(n1));

          const hasInterrogativeTrigger =
            p1 !== undefined &&
            ['onde', 'como', 'quem'].includes(p1) &&
            i >= 1 &&
            tokenContexts[i - 1].isSentenceStart &&
            (!n1 ||
              ['o', 'a', 'os', 'as', 'ele', 'ela', 'você', 'isso', 'tudo', 'meu', 'minha', 'seu', 'sua'].includes(n1) ||
              /(ado|ada|ido|ida|ando|endo|indo)$/.test(n1));

          const hasMascNounSubjectTrigger =
            p1 !== undefined &&
            p2 !== undefined &&
            ['o', 'um', 'este', 'esse', 'aquele', 'meu', 'teu', 'seu', 'nosso'].includes(p2) &&
            !p1.endsWith('s') &&
            isStatePredicateNext &&
            !(n1 && STRICT_FEM_SG_NOUNS.has(n1));

          if (hasDirectVerbalTrigger || hasInterrogativeTrigger || hasMascNounSubjectTrigger) {
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              'Pelo contexto da frase, parece tratar-se da forma verbal "está" (com acento) e não do pronome "esta".',
              [matchWordCase(w, 'está')]
            );
            continue;
          }
        }

        // C2. "está" -> "esta" (após preposição antes de substantivo feminino singular)
        if (
          lower === 'está' &&
          p1 &&
          ['em', 'de', 'por', 'para', 'com', 'sem', 'sob', 'sobre', 'contra', 'entre', 'até', 'após', 'desde', 'perante'].includes(p1) &&
          n1 &&
          STRICT_FEM_SG_NOUNS.has(n1)
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'Após preposição acompanhando substantivo feminino, provavelmente deveria ser o demonstrativo "esta".',
            [matchWordCase(w, 'esta')]
          );
          continue;
        }

        // C3. "e" -> "é" em contextos copulativos inequívocos
        if (lower === 'e') {
          const copulaAfterPronoun =
            p1 &&
            ['isso', 'isto', 'aquilo', 'tudo', 'nada'].includes(p1) &&
            n1 &&
            [
              'um', 'uma', 'o', 'a', 'muito', 'tão', 'bem', 'mais', 'menos', 'verdade', 'mentira',
              'possível', 'impossível', 'preciso', 'necessário', 'claro', 'óbvio', 'bom', 'boa',
              'ótimo', 'ótima', 'ruim', 'péssimo', 'grande', 'pequeno', 'forte', 'fraco', 'difícil',
              'fácil', 'certo', 'errado', 'importante', 'essencial', 'estranho', 'incrível', 'terrível',
              'horrível', 'meu', 'minha', 'seu', 'sua', 'nosso', 'nossa',
            ].includes(n1);

          const copulaAfterNao =
            p1 === 'não' &&
            p2 !== 'e' &&
            p2 !== 'nem' &&
            n1 &&
            [
              'um', 'uma', 'verdade', 'mentira', 'possível', 'impossível', 'preciso', 'necessário',
              'fácil', 'difícil', 'justo', 'suficiente', 'capaz', 'assim', 'tão', 'muito',
            ].includes(n1);

          const copulaInterrogative =
            p1 &&
            ['quem', 'qual', 'onde', 'como'].includes(p1) &&
            i >= 1 &&
            tokenContexts[i - 1].isSentenceStart &&
            n1 &&
            ['o', 'a', 'este', 'esta', 'esse', 'essa', 'isso', 'você', 'ele', 'ela'].includes(n1);

          if (copulaAfterPronoun || copulaAfterNao || copulaInterrogative) {
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              'Pelo contexto da frase, parece tratar-se do verbo "é" (com acento) e não da conjunção "e".',
              [matchWordCase(w, 'é')]
            );
            continue;
          }
        }

        // C4. "nos" -> "nós" antes de verbo em 1ª pessoa do plural (-mos)
        if (lower === 'nos' && (!p1 || !['em', 'de', 'por', 'para', 'com', 'entre', 'sobre'].includes(p1))) {
          const verbNext =
            n1 && ['não', 'já', 'ainda', 'também', 'nunca', 'sempre', 'só'].includes(n1) ? n2 : n1;
          const nonVerbMos = new Set([
            'campos', 'tempos', 'ramos', 'gramos', 'termos', 'extremos', 'supremos',
            'últimos', 'próximos', 'mínimos', 'máximos', 'íntimos', 'legítimos', 'primos', 'ânimos',
          ]);
          const isFirstPluralVerb =
            verbNext !== undefined &&
            ([
              'somos', 'fomos', 'seremos', 'estamos', 'estávamos', 'estaremos',
              'temos', 'tínhamos', 'teremos', 'vamos', 'íamos', 'iremos',
              'podemos', 'podíamos', 'devemos', 'queremos', 'sabemos',
              'fizemos', 'dissemos', 'vimos', 'viemos', 'trouxemos',
            ].includes(verbNext) ||
              (verbNext.length >= 5 &&
                !nonVerbMos.has(verbNext) &&
                /(amos|emos|imos|ávamos|íamos|aremos|eremos|iremos|aríamos|eríamos|iríamos)$/.test(verbNext)));

          if (isFirstPluralVerb) {
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              'Antes de verbo conjugado na 1ª pessoa do plural, emprega-se o pronome reto acentuado "nós".',
              [matchWordCase(w, 'nós')]
            );
            continue;
          }
        }

        // C5. Concordância verbal "tem/vem" <-> "têm/vêm"
        if (lower === 'tem' || lower === 'vem') {
          const subj = p1 && ['não', 'já', 'ainda', 'também', 'sempre', 'nunca', 'só'].includes(p1) ? p2 : p1;
          if (subj && ['eles', 'elas', 'vocês'].includes(subj)) {
            const target = lower === 'tem' ? 'têm' : 'vêm';
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              `Com sujeito plural ("${subj}"), a forma verbal leva acento circunflexo ("${target}").`,
              [matchWordCase(w, target)]
            );
            continue;
          }
        }
        if (lower === 'têm' || lower === 'vêm') {
          const subj = p1 && ['não', 'já', 'ainda', 'também', 'sempre', 'nunca', 'só'].includes(p1) ? p2 : p1;
          if (subj && ['ele', 'ela', 'você', 'alguém', 'ninguém', 'isso', 'isto', 'tudo', 'nada', 'quem'].includes(subj)) {
            const target = lower === 'têm' ? 'tem' : 'vem';
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              `Com sujeito singular ("${subj}"), a forma verbal não leva acento circunflexo ("${target}").`,
              [matchWordCase(w, target)]
            );
            continue;
          }
        }

        // C6. "pode" -> "pôde" em marcador explícito de passado
        if (lower === 'pode') {
          const p3 =
            i >= 3 &&
            p2 &&
            /^[\s]+$/.test(text.slice(tokens[i - 3].endOffset, tokens[i - 2].startOffset))
              ? tokens[i - 3].word.toLowerCase()
              : undefined;
          if (
            (p1 && ['ontem', 'anteontem', 'outrora'].includes(p1)) ||
            (p2 && ['ontem', 'anteontem', 'outrora'].includes(p2)) ||
            (p3 && ['ontem', 'anteontem', 'outrora'].includes(p3))
          ) {
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              'No pretérito perfeito (passado concluído), grafa-se "pôde" com acento diferencial.',
              [matchWordCase(w, 'pôde')]
            );
            continue;
          }
        }

        // C7. "pais" -> "país" após determinante masculino singular
        if (
          lower === 'pais' &&
          p1 &&
          [
            'o', 'um', 'este', 'esse', 'aquele', 'no', 'do', 'ao', 'pelo', 'num', 'dum',
            'meu', 'teu', 'seu', 'nosso', 'vosso', 'todo', 'outro', 'cada', 'próprio',
            'grande', 'pequeno', 'novo', 'velho', 'belo',
          ].includes(p1)
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'Acompanhado de determinante no singular, provavelmente refere-se à nação "país" (com acento).',
            [matchWordCase(w, 'país')]
          );
          continue;
        }

        // C8. Homógrafos substantivo/verbo sem acento em posição nominal (ex.: "uma duvida" -> "uma dúvida", "no inicio" -> "no início")
        if (FEM_HOMOGRAPH_NOUNS[lower]) {
          const isFemNominalContext =
            p1 !== undefined &&
            [
              'a', 'à', 'uma', 'esta', 'essa', 'aquela', 'minha', 'tua', 'sua', 'nossa',
              'da', 'na', 'pela', 'duma', 'numa', 'toda', 'outra', 'nenhuma', 'alguma',
              'muita', 'pouca', 'certa', 'sem', 'sob', 'há', 'havia', 'tenho', 'tem', 'tinha', 'teve',
            ].includes(p1) &&
            !(p1 === 'a' && p2 && ['que', 'não', 'já', 'quem', 'ele', 'ela', 'eu', 'nós'].includes(p2));

          if (isFemNominalContext) {
            const accented = FEM_HOMOGRAPH_NOUNS[lower];
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              `Neste contexto nominal, o substantivo grafa-se com acento: "${accented}".`,
              [matchWordCase(w, accented)]
            );
            continue;
          }
        }

        if (
          lower === 'duvidas' &&
          p1 !== 'tu' &&
          (ctx.isSentenceStart ||
            (p1 !== undefined &&
              [
                'as', 'às', 'umas', 'estas', 'essas', 'aquelas', 'minhas', 'tuas', 'suas', 'nossas',
                'das', 'nas', 'pelas', 'todas', 'outras', 'muitas', 'poucas', 'várias', 'algumas',
                'sem', 'com', 'tenho', 'tem', 'tinha', 'há', 'havia',
              ].includes(p1)))
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'Neste contexto nominal, o substantivo plural grafa-se "dúvidas".',
            [matchWordCase(w, 'dúvidas')]
          );
          continue;
        }

        if (MASC_HOMOGRAPH_NOUNS[lower]) {
          const isMascNominalContext =
            p1 !== undefined &&
            [
              'o', 'ao', 'um', 'este', 'esse', 'aquele', 'meu', 'teu', 'seu', 'nosso',
              'do', 'no', 'pelo', 'dum', 'num', 'todo', 'outro', 'bom', 'mau', 'grande',
              'novo', 'velho', 'próprio', 'desde',
            ].includes(p1) &&
            !(p1 === 'o' && p2 && ['que', 'não', 'já', 'eu'].includes(p2));

          if (isMascNominalContext) {
            const accented = MASC_HOMOGRAPH_NOUNS[lower];
            pushContextualIssue(
              token.startOffset,
              token.endOffset,
              w,
              'gramatica',
              `Neste contexto nominal, o substantivo grafa-se com acento: "${accented}".`,
              [matchWordCase(w, accented)]
            );
            continue;
          }
        }

        if (
          lower === 'publica' &&
          p1 &&
          [
            'praça', 'vida', 'ordem', 'saúde', 'escola', 'rede', 'obra', 'via', 'área', 'figura',
            'audiência', 'sessão', 'opinião', 'administração', 'segurança', 'dívida', 'carta', 'nota', 'forma',
          ].includes(p1)
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'Como adjetivo qualificativo após substantivo feminino, grafa-se "pública".',
            [matchWordCase(w, 'pública')]
          );
          continue;
        }

        if (
          lower === 'ouve' &&
          ((ctx.isSentenceStart &&
            n1 &&
            [
              'um', 'uma', 'muitos', 'muitas', 'poucos', 'poucas', 'vários', 'várias', 'algum', 'alguma',
              'nenhum', 'nenhuma', 'grande', 'muita', 'pouca', 'dois', 'duas', 'três', 'conflito', 'batalha',
              'guerra', 'silêncio', 'tempo', 'acordo',
            ].includes(n1)) ||
            (p1 && ['ontem', 'anteontem', 'outrora'].includes(p1) && n1 && ['um', 'uma', 'muitos', 'muitas', 'grande', 'muita'].includes(n1)) ||
            (p1 === 'não' &&
              (!p2 || ['ontem', 'mas', 'porém', 'contudo', 'todavia', 'ainda', 'já'].includes(p2)) &&
              n1 &&
              [
                'tempo', 'acordo', 'resposta', 'escolha', 'dúvida', 'dúvidas', 'problema',
                'mudança', 'sobreviventes', 'como', 'jeito', 'saída', 'alternativa', 'motivo', 'razão',
              ].includes(n1)))
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'No sentido de existir/acontecer, emprega-se o verbo haver com "h": "houve".',
            [matchWordCase(w, 'houve')]
          );
          continue;
        }

        // C9. "agente" -> "a gente" e "meia" + adjetivo feminino -> "meio"
        if (
          lower === 'agente' &&
          (!p1 || !['o', 'a', 'um', 'uma', 'este', 'esta', 'esse', 'essa', 'aquele', 'meu', 'minha', 'seu', 'sua', 'nosso', 'bom', 'novo', 'como'].includes(p1)) &&
          n1 &&
          [
            'vai', 'foi', 'está', 'estava', 'tem', 'tinha', 'pode', 'podia', 'quer', 'queria',
            'precisa', 'precisava', 'sabe', 'sabia', 'fez', 'disse', 'viu', 'chegou', 'saiu',
            'ficou', 'gosta', 'gostava', 'não', 'já', 'sempre', 'nunca',
          ].includes(n1)
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'Quando equivale a "nós", grafa-se separado: "a gente".',
            [matchWordCase(w, 'a gente')]
          );
          continue;
        }

        if (
          lower === 'meia' &&
          n1 &&
          [
            'cansada', 'triste', 'preocupada', 'confusa', 'perdida', 'assustada', 'tonta', 'doente',
            'nervosa', 'chateada', 'arrependida', 'distraída', 'calada', 'quieta', 'tímida',
            'desconfiada', 'insegura', 'aberta', 'fechada', 'escura', 'vazia',
          ].includes(n1)
        ) {
          pushContextualIssue(
            token.startOffset,
            token.endOffset,
            w,
            'gramatica',
            'No sentido de "um pouco", o advérbio é invariável: "meio".',
            [matchWordCase(w, 'meio')]
          );
          continue;
        }

        // C10. Concordância nominal entre determinante precedente e substantivo (número e gênero)
        if (i >= 1 && p1 && !orthoFlaggedTokenIndices.has(i - 1)) {
          const prevTok = tokens[i - 1];
          const spanText = text.slice(prevTok.startOffset, token.endOffset);

          const femPlToSg: Record<string, string> = {
            as: 'a', umas: 'uma', estas: 'esta', essas: 'essa', aquelas: 'aquela',
            minhas: 'minha', tuas: 'tua', suas: 'sua', nossas: 'nossa',
            muitas: 'muita', todas: 'toda', algumas: 'alguma', outras: 'outra',
          };
          const mascPlToSg: Record<string, string> = {
            os: 'o', uns: 'um', estes: 'este', esses: 'esse', aqueles: 'aquele',
            meus: 'meu', teus: 'teu', seus: 'seu', nossos: 'nosso',
            muitos: 'muito', todos: 'todo', alguns: 'algum', outros: 'outro',
          };

          if (
            (femPlToSg[p1] || ['duas', 'várias', 'ambas'].includes(p1)) &&
            STRICT_FEM_SG_NOUNS.has(lower)
          ) {
            const pluralNoun = pluralizeRegularNoun(w);
            const suggestions: string[] = [];
            if (isKnownPortugueseWord(pluralNoun)) suggestions.push(`${prevTok.word} ${pluralNoun}`);
            if (femPlToSg[p1]) suggestions.push(`${matchWordCase(prevTok.word, femPlToSg[p1])} ${w}`);
            if (suggestions.length > 0) {
              pushContextualIssue(
                prevTok.startOffset,
                token.endOffset,
                spanText,
                'gramatica',
                `Possível discordância de número entre "${prevTok.word}" (plural) e "${w}" (singular).`,
                suggestions
              );
              continue;
            }
          }

          if (
            (mascPlToSg[p1] || ['dois', 'vários', 'ambos'].includes(p1)) &&
            STRICT_MASC_SG_NOUNS.has(lower)
          ) {
            const pluralNoun = pluralizeRegularNoun(w);
            const suggestions: string[] = [];
            if (isKnownPortugueseWord(pluralNoun)) suggestions.push(`${prevTok.word} ${pluralNoun}`);
            if (mascPlToSg[p1]) suggestions.push(`${matchWordCase(prevTok.word, mascPlToSg[p1])} ${w}`);
            if (suggestions.length > 0) {
              pushContextualIssue(
                prevTok.startOffset,
                token.endOffset,
                spanText,
                'gramatica',
                `Possível discordância de número entre "${prevTok.word}" (plural) e "${w}" (singular).`,
                suggestions
              );
              continue;
            }
          }

          const mascSgToFem: Record<string, string> = {
            um: 'uma', este: 'esta', esse: 'essa', aquele: 'aquela',
            meu: 'minha', teu: 'tua', seu: 'sua', nosso: 'nossa',
          };
          const femSgToMasc: Record<string, string> = {
            uma: 'um', esta: 'este', essa: 'esse', aquela: 'aquele',
            minha: 'meu', tua: 'teu', sua: 'seu', nossa: 'nosso',
          };

          if (mascSgToFem[p1] && STRICT_FEM_SG_NOUNS.has(lower)) {
            const suggestions = [`${matchWordCase(prevTok.word, mascSgToFem[p1])} ${w}`];
            if (lower.endsWith('a')) {
              const mascCounterpart = `${w.slice(0, -1)}o`;
              if (STRICT_MASC_SG_NOUNS.has(mascCounterpart.toLowerCase())) {
                suggestions.push(`${prevTok.word} ${mascCounterpart}`);
              }
            }
            pushContextualIssue(
              prevTok.startOffset,
              token.endOffset,
              spanText,
              'gramatica',
              `Possível discordância de gênero entre "${prevTok.word}" (masculino) e "${w}" (feminino).`,
              suggestions
            );
            continue;
          }

          if (femSgToMasc[p1] && STRICT_MASC_SG_NOUNS.has(lower)) {
            const suggestions = [`${matchWordCase(prevTok.word, femSgToMasc[p1])} ${w}`];
            if (lower.endsWith('o')) {
              const femCounterpart = `${w.slice(0, -1)}a`;
              if (STRICT_FEM_SG_NOUNS.has(femCounterpart.toLowerCase())) {
                suggestions.push(`${prevTok.word} ${femCounterpart}`);
              }
            }
            pushContextualIssue(
              prevTok.startOffset,
              token.endOffset,
              spanText,
              'gramatica',
              `Possível discordância de gênero entre "${prevTok.word}" (feminino) e "${w}" (masculino).`,
              suggestions
            );
            continue;
          }
        }
      }
    }

    // Expressões gramaticais e dúvidas contextuais comuns em pt-BR (potencialmente erradas -> sublinhado azul)
    if (settings.language === 'pt-BR') {
      const grammarPatterns: Array<{
        regex: RegExp;
        category: LinguisticIssueCategory;
        message: string;
        buildSuggestion: (match: string) => string[];
      }> = [
        {
          regex: /\ba\s+nível\s+de\b/gi,
          category: 'estilo',
          message: 'Em registro cuidado, prefira "em nível de" ou "no âmbito de".',
          buildSuggestion: (m) => [
            m[0] === 'A' ? 'Em nível de' : 'em nível de',
            m[0] === 'A' ? 'No âmbito de' : 'no âmbito de',
          ],
        },
        {
          regex: /\bde\s+encontro\s+com\b/gi,
          category: 'gramatica',
          message: 'Use "ao encontro de" (concordância) ou "de encontro a" (oposição).',
          buildSuggestion: (m) => [
            m[0] === 'D' ? 'Ao encontro de' : 'ao encontro de',
            m[0] === 'D' ? 'De encontro a' : 'de encontro a',
          ],
        },
        {
          regex: /\bafim\s+de\b/gi,
          category: 'gramatica',
          message: 'Para indicar finalidade ("com o objetivo de"), grafa-se separado: "a fim de".',
          buildSuggestion: (m) => [m[0] === 'A' ? 'A fim de' : 'a fim de'],
        },
        {
          regex: /\bpor\s+que(?=\s*[?!])/gi,
          category: 'gramatica',
          message: 'Antes de pontuação interrogativa/exclamativa no fim da frase, emprega-se "por quê".',
          buildSuggestion: (m) => [m[0] === 'P' ? 'Por quê' : 'por quê'],
        },
        {
          regex: /\bmas\s+(grande|pequeno|alto|baixo|forte|fraco|rápido|lento|fácil|difícil|cedo|tarde|longe|perto|belo|antigo|novo|poderoso|importante|profundo|claro|escuro|jovem|velho)\b/gi,
          category: 'gramatica',
          message: 'Potencial confusão entre "mas" (oposição) e "mais" (intensidade).',
          buildSuggestion: (m) => [
            m.replace(/^mas\b/i, (w) => (w[0] === 'M' ? 'Mais' : 'mais')),
          ],
        },
        {
          regex: /(?:,\s+)mais\s+(ele|ela|eles|elas|eu|nós|você|não|ainda|ninguém|nada|tudo|isso)\b/gi,
          category: 'gramatica',
          message: 'Após vírgula indicando oposição, possivelmente deveria ser "mas" em vez de "mais".',
          buildSuggestion: (m) => [
            m.replace(/\bmais\b/i, (w) => (w[0] === 'M' ? 'Mas' : 'mas')),
          ],
        },
        {
          regex: /\b(um|uma|o|este|esse|aquele)\s+mal\s+(presságio|sinal|agouro|exemplo|hábito|caminho|conselho|começo|caráter|rei|governante|soldado|homem|tempo|dia)\b/gi,
          category: 'gramatica',
          message: 'Antes de substantivo, emprega-se geralmente o adjetivo "mau" (oposto de "bom").',
          buildSuggestion: (m) => [m.replace(/\bmal\b/i, (w) => (w[0] === 'M' ? 'Mau' : 'mau'))],
        },
        {
          regex: /\ba\s+(muito|pouco|bastante|tanto)\s+tempo(\s+atrás)?\b/gi,
          category: 'gramatica',
          message: 'Para indicar tempo decorrido, emprega-se o verbo "haver" ("há") sem redundância com "atrás".',
          buildSuggestion: (m) => {
            const withoutAtras = m.replace(/\s+atrás$/i, '');
            const fixed = withoutAtras.replace(/^a\b/i, (ch) => (ch === 'A' ? 'Há' : 'há'));
            return [fixed];
          },
        },
        {
          regex: /\ba\s+(\d+|dois|duas|três|quatro|cinco|dez|muitos|vários|alguns)\s+(anos|meses|dias|séculos|semanas|horas)\s+atrás\b/gi,
          category: 'gramatica',
          message: 'Evite combinar "a/há" com "atrás": use apenas "há ..." ou "... atrás".',
          buildSuggestion: (m) => {
            const body = m.replace(/^a\s+/i, '');
            const withHa = body.replace(/\s+atrás$/i, '');
            const prefixHa = m[0] === 'A' ? 'Há ' : 'há ';
            return [`${prefixHa}${withHa}`, body];
          },
        },
        {
          regex: /\bhaviam\s+(muitos|muitas|poucos|poucas|vários|várias|alguns|algumas|diversos|diversas|dois|duas|três)\b/gi,
          category: 'gramatica',
          message: 'O verbo "haver" no sentido de existir é impessoal e permanece no singular ("havia").',
          buildSuggestion: (m) => [m.replace(/^haviam/i, (h) => (h[0] === 'H' ? 'Havia' : 'havia'))],
        },
        {
          regex: /\bfazem\s+(\d+|dois|duas|três|quatro|cinco|dez|muitos|vários|alguns)\s+(anos|meses|dias|séculos|semanas|horas)\b/gi,
          category: 'gramatica',
          message: 'O verbo "fazer" indicando tempo decorrido é impessoal ("faz").',
          buildSuggestion: (m) => [m.replace(/^fazem/i, (f) => (f[0] === 'F' ? 'Faz' : 'faz'))],
        },
      ];

      for (const rule of grammarPatterns) {
        let gm: RegExpExecArray | null;
        while ((gm = rule.regex.exec(text)) !== null) {
          let matchedText = gm[0];
          let startOffset = gm.index;
          // Se o padrão capturou vírgula inicial (", mais ele"), destaca apenas a partir da palavra
          const leadingCommaMatch = matchedText.match(/^(,\s+)/);
          if (leadingCommaMatch) {
            startOffset += leadingCommaMatch[1].length;
            matchedText = matchedText.slice(leadingCommaMatch[1].length);
          }
          const endOffset = startOffset + matchedText.length;
          const occKey = makeOccurrenceKey(fieldKey, startOffset, matchedText);
          if (ignoredOccurrences?.has(occKey)) continue;
          if (
            isOccurrenceIgnoredPermanently(
              text,
              matchedText,
              startOffset,
              endOffset,
              persistentIgnored,
              fieldKey
            )
          ) {
            continue;
          }

          const rawSuggestions = rule
            .buildSuggestion(gm[0])
            .map((s) => (leadingCommaMatch ? s.replace(/^,\s+/, '') : s));

          issues.push({
            id: `${rule.category}_${fieldKey}_${startOffset}`,
            word: matchedText,
            startOffset,
            endOffset,
            category: rule.category,
            message: rule.message,
            suggestions: rawSuggestions,
            source: 'local_offline',
          });
        }
      }
    }
  }

  issues.sort((a, b) => a.startOffset - b.startOffset || (a.category === 'ortografia' ? -1 : 1));
  return issues;
}

/**
 * Converte um texto e suas ocorrências em segmentos contíguos sem sobreposição para
 * renderização fiel dos sublinhados vermelhos (ortografia) e azuis (potenciais erros / gramática / estilo).
 */
export function buildNonOverlappingHighlightSpans(
  text: string,
  issues: SpellcheckIssue[]
): HighlightTextSegment[] {
  if (!text) return [];
  if (!issues || issues.length === 0) {
    return [{ start: 0, end: text.length, text }];
  }

  // Prioriza erros ortográficos pontuais caso haja sobreposição com expressão mais longa, mantendo ordem crescente
  const sorted = [...issues]
    .filter((i) => i.startOffset >= 0 && i.endOffset <= text.length && i.endOffset > i.startOffset)
    .sort((a, b) => {
      if (a.startOffset !== b.startOffset) return a.startOffset - b.startOffset;
      if (a.category !== b.category) return a.category === 'ortografia' ? -1 : 1;
      return a.endOffset - b.endOffset;
    });

  const accepted: SpellcheckIssue[] = [];
  let cursor = 0;
  for (const issue of sorted) {
    if (issue.startOffset >= cursor) {
      accepted.push(issue);
      cursor = issue.endOffset;
    }
  }

  const segments: HighlightTextSegment[] = [];
  let pos = 0;
  for (const issue of accepted) {
    if (issue.startOffset > pos) {
      segments.push({
        start: pos,
        end: issue.startOffset,
        text: text.slice(pos, issue.startOffset),
      });
    }
    segments.push({
      start: issue.startOffset,
      end: issue.endOffset,
      text: text.slice(issue.startOffset, issue.endOffset),
      issue,
      tone: getIssueUnderlineTone(issue.category),
    });
    pos = issue.endOffset;
  }

  if (pos < text.length) {
    segments.push({
      start: pos,
      end: text.length,
      text: text.slice(pos),
    });
  }

  return segments;
}

/**
 * Localiza uma ocorrência sinalizada na posição do cursor/clique do usuário.
 */
export function findIssueAtOffset(
  issues: SpellcheckIssue[],
  offset: number | null | undefined
): SpellcheckIssue | null {
  if (offset === null || offset === undefined || offset < 0 || issues.length === 0) {
    return null;
  }
  for (const issue of issues) {
    if (offset >= issue.startOffset && offset <= issue.endOffset) {
      return issue;
    }
  }
  return null;
}

/**
 * Localiza a ocorrência correspondente à seleção ou clique atual no editor (estilo Google Docs):
 * - Clique dentro da palavra (selectionStart === selectionEnd) abre a popup da palavra;
 * - Duplo clique ou seleção sobre a palavra/expressão (mesmo com espaço final incluído pelo navegador) abre a popup;
 * - Clicar fora da palavra, selecionar apenas espaços ou selecionar um parágrafo inteiro retorna null (fecha a popup).
 */
export function findIssueForSelection(
  text: string,
  issues: SpellcheckIssue[],
  selectionStart: number | null | undefined,
  selectionEnd?: number | null | undefined
): SpellcheckIssue | null {
  if (selectionStart === null || selectionStart === undefined || selectionStart < 0 || issues.length === 0) {
    return null;
  }

  const end = selectionEnd === null || selectionEnd === undefined ? selectionStart : selectionEnd;
  if (selectionStart === end) {
    return findIssueAtOffset(issues, selectionStart);
  }

  let selStart = Math.min(selectionStart, end);
  let selEnd = Math.max(selectionStart, end);

  while (selStart < selEnd && /\s/.test(text[selStart] || '')) {
    selStart++;
  }
  while (selEnd > selStart && /\s/.test(text[selEnd - 1] || '')) {
    selEnd--;
  }

  if (selEnd <= selStart) {
    return null;
  }

  for (const issue of issues) {
    const overlaps = selStart <= issue.endOffset && selEnd >= issue.startOffset;
    const issueLen = issue.endOffset - issue.startOffset;
    const selLen = selEnd - selStart;
    if (overlaps && selLen <= issueLen + 10) {
      return issue;
    }
  }

  return null;
}

/**
 * Aplica substituição cirúrgica apenas no intervalo exato da palavra/expressão selecionada,
 * preservando espaços, quebras de linha, [[Wikilinks]], #tags e posição do cursor.
 * Nunca altera texto fora do trecho confirmado pelo usuário.
 */
export function applySpellcheckReplacement(
  currentText: string,
  issue: Pick<SpellcheckIssue, 'word' | 'startOffset' | 'endOffset'>,
  replacement: string
): SurgicalReplacementResult {
  if (
    typeof currentText !== 'string' ||
    issue.startOffset < 0 ||
    issue.endOffset > currentText.length ||
    issue.startOffset > issue.endOffset
  ) {
    return {
      nextText: currentText,
      nextCursorOffset: currentText?.length ?? 0,
      applied: false,
    };
  }

  const sliceAtOffsets = currentText.slice(issue.startOffset, issue.endOffset);
  if (sliceAtOffsets !== issue.word) {
    return {
      nextText: currentText,
      nextCursorOffset: issue.startOffset,
      applied: false,
    };
  }

  const before = currentText.slice(0, issue.startOffset);
  const after = currentText.slice(issue.endOffset);
  const nextText = `${before}${replacement}${after}`;
  const nextCursorOffset = before.length + replacement.length;

  return {
    nextText,
    nextCursorOffset,
    applied: true,
  };
}

/**
 * Conector opcional (estritamente Opt-in e manual) para verificação gramatical externa compatível com LanguageTool.
 * Desativado por padrão: nunca envia texto sem ativação explícita do autor nas configurações e clique manual.
 * Jamais utiliza a API do Gemini.
 */
export async function checkTextWithExternalGrammarOptIn(
  text: string,
  settings: SpellcheckSettings,
  explicitManualTrigger: boolean,
  signal?: AbortSignal
): Promise<SpellcheckIssue[]> {
  if (!settings.externalGrammarEnabled || !explicitManualTrigger) {
    throw new Error(
      'A verificação gramatical externa está desativada por padrão para proteger a privacidade do seu texto.'
    );
  }

  const trimmed = String(text || '').trim();
  if (!trimmed) return [];

  const body = new URLSearchParams();
  body.set('text', text);
  body.set('language', settings.language || 'pt-BR');

  const response = await fetch(settings.externalGrammarEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: body.toString(),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Serviço gramatical externo respondeu com status ${response.status}.`);
  }

  const data = await response.json();
  const matches = Array.isArray(data?.matches) ? data.matches : [];

  return matches.map((m: any, idx: number): SpellcheckIssue => {
    const startOffset = Number(m?.offset) || 0;
    const length = Number(m?.length) || 0;
    const endOffset = startOffset + length;
    const word = text.slice(startOffset, endOffset);
    const issueType = String(m?.rule?.issueType || m?.rule?.category?.id || '').toUpperCase();
    const category: LinguisticIssueCategory =
      issueType.includes('MISSPEL') || issueType.includes('TYPO')
        ? 'ortografia'
        : issueType.includes('STYLE') || issueType.includes('REDUNDANCY')
        ? 'estilo'
        : 'gramatica';

    const suggestions = Array.isArray(m?.replacements)
      ? m.replacements
          .map((r: any) => String(r?.value || '').trim())
          .filter(Boolean)
          .slice(0, 5)
      : [];

    return {
      id: `ext_${idx}_${startOffset}`,
      word,
      startOffset,
      endOffset,
      category,
      message: String(m?.message || 'Sugestão de revisão gramatical.'),
      suggestions,
      source: 'external_opt_in',
    };
  });
}
