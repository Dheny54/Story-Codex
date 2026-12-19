import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CategoryDefinition, Entity, TimelineEvent } from '../types/codex';
import { subscribeNomenBackupSync } from '../nomen/utils/nomenBackupSync';
import {
  addWordToCustomDictionary,
  analyzeTextLocally,
  applySpellcheckReplacement,
  buildUniverseVocabulary,
  checkTextWithExternalGrammarOptIn,
  clearPersistentIgnoredOccurrences,
  CustomDictionaryEntry,
  DEFAULT_SPELLCHECK_SETTINGS,
  findIssueForSelection,
  ignoreIssueOccurrencePermanently,
  loadCustomDictionary,
  loadPersistentIgnoredOccurrences,
  loadSpellcheckSettings,
  normalizeDictionaryTerm,
  PersistentIgnoredOccurrence,
  reconcileIgnoredOccurrencesOnTextChange,
  removeWordFromCustomDictionary,
  saveSpellcheckSettings,
  SpellcheckIssue,
  SpellcheckSettings,
  subscribeSpellcheckChanges,
  UniverseVocabularySummary,
} from '../services/spellcheckService';

export interface ElementBoxRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
  height: number;
}

export interface ActiveEditorInspection {
  element: HTMLTextAreaElement | HTMLInputElement;
  instanceId: string;
  fieldKey: string;
  rect: ElementBoxRect;
  wordRect: ElementBoxRect | null;
  issues: SpellcheckIssue[];
  activeIssueIndex: number;
  popoverOpen: boolean;
  externalLoading?: boolean;
  externalError?: string | null;
}

interface SpellcheckContextValue {
  settings: SpellcheckSettings;
  updateSettings: (patch: Partial<SpellcheckSettings>) => void;
  customDictionary: CustomDictionaryEntry[];
  addDictionaryWord: (word: string) => boolean;
  removeDictionaryWord: (word: string) => void;
  refreshDictionaryFromStorage: () => void;
  universeVocabulary: UniverseVocabularySummary;
  ignoredWordsSession: ReadonlySet<string>;
  persistentIgnoredOccurrences: PersistentIgnoredOccurrence[];
  ignoreOccurrence: (fieldKey: string, issue: SpellcheckIssue) => void;
  ignoreWordAll: (word: string) => void;
  clearSessionIgnores: () => void;
  clearAllPermanentIgnores: () => void;
  analyzeFieldText: (text: string, fieldKey?: string) => SpellcheckIssue[];
  analysisRevision: number;
  isModalOpen: boolean;
  openSpellcheckModal: (initialTab?: 'dictionary' | 'settings' | 'grammar') => void;
  closeSpellcheckModal: () => void;
  modalInitialTab: 'dictionary' | 'settings' | 'grammar';
  inspection: ActiveEditorInspection | null;
  isDetailExpanded: boolean;
  setDetailExpanded: (expanded: boolean) => void;
  openPopoverForActiveField: (issueIndex?: number) => void;
  closePopover: () => void;
  selectIssueIndex: (index: number) => void;
  applySuggestionToActiveField: (issue: SpellcheckIssue, replacement: string) => void;
  runExternalGrammarOnActiveField: () => Promise<void>;
  registerDirectValueSetter: (
    element: HTMLElement | null,
    setter: ((nextValue: string) => void) | null
  ) => void;
  nativeSpellCheckAttr: boolean;
  spellcheckLangAttr: string;
}

const SpellcheckContext = createContext<SpellcheckContextValue | null>(null);

const domInstanceIds = new WeakMap<HTMLElement, string>();
let nextDomInstanceCounter = 1;

export function getEditorInstanceId(el: HTMLElement): string {
  let id = domInstanceIds.get(el);
  if (!id) {
    id = `sc_ed_${nextDomInstanceCounter++}`;
    domInstanceIds.set(el, id);
  }
  return id;
}

export function isEligibleTextEditorElement(
  target: EventTarget | null
): target is HTMLTextAreaElement | HTMLInputElement {
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
  if (target.dataset.spellcheckIgnore === 'true') {
    return false;
  }
  if (target.closest('[data-spellcheck-ignore="true"]')) {
    return false;
  }
  if ((target as HTMLInputElement).readOnly || (target as HTMLInputElement).disabled) {
    return false;
  }

  if (target instanceof HTMLTextAreaElement) {
    return true;
  }

  if (target instanceof HTMLInputElement) {
    const type = (target.type || 'text').toLowerCase();
    if (type !== 'text') return false;
    const placeholder = (target.placeholder || '').toLowerCase();
    // Ignorar campos de busca, filtro, URLs ou seletores técnicos
    if (
      /buscar|filtrar|pesquisar|procurar|http|https|url|slug|hex|atalho/i.test(placeholder)
    ) {
      return false;
    }
    return true;
  }

  return false;
}

export function getElementFieldKey(el: HTMLTextAreaElement | HTMLInputElement): string {
  if (el.dataset.spellcheckKey) return el.dataset.spellcheckKey;
  if (el.id) return `id_${el.id}`;
  if (el.name) return `name_${el.name}`;
  const placeholder = (el.placeholder || '').slice(0, 28).replace(/\s+/g, '_');
  return `${el.tagName.toLowerCase()}_${placeholder || 'campo'}`;
}

function toBoxRect(r: DOMRect): ElementBoxRect {
  return {
    top: r.top,
    left: r.left,
    bottom: r.bottom,
    right: r.right,
    width: r.width,
    height: r.height,
  };
}

function measureWordSpanRect(instanceId: string, issueId: string | undefined): ElementBoxRect | null {
  if (!issueId || typeof document === 'undefined') return null;
  const selector = `[data-spellcheck-span="${CSS.escape(`${instanceId}::${issueId}`)}"]`;
  const span = document.querySelector(selector);
  if (!span) return null;
  const r = span.getBoundingClientRect();
  if (r.width <= 0 && r.height <= 0) return null;
  return toBoxRect(r);
}

function dispatchControlledValueUpdate(
  el: HTMLTextAreaElement | HTMLInputElement,
  nextValue: string,
  directSetter?: (val: string) => void
): void {
  if (directSetter) {
    directSetter(nextValue);
    return;
  }

  const prototype =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

export interface SpellcheckProviderProps {
  projectId?: string;
  entities?: Entity[];
  categories?: CategoryDefinition[];
  timeline?: TimelineEvent[];
  children: React.ReactNode;
}

export const SpellcheckProvider: React.FC<SpellcheckProviderProps> = ({
  projectId,
  entities = [],
  categories = [],
  timeline = [],
  children,
}) => {
  const [settings, setSettings] = useState<SpellcheckSettings>(() => loadSpellcheckSettings());
  const [customDictionary, setCustomDictionary] = useState<CustomDictionaryEntry[]>(() =>
    loadCustomDictionary()
  );
  const [persistentIgnoredOccurrences, setPersistentIgnoredOccurrences] = useState<
    PersistentIgnoredOccurrence[]
  >(() => loadPersistentIgnoredOccurrences());
  const [nomenRevision, setNomenRevision] = useState(0);
  const [ignoredWordsSession, setIgnoredWordsSession] = useState<Set<string>>(() => new Set());

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'dictionary' | 'settings' | 'grammar'>(
    'dictionary'
  );
  const [inspection, setInspection] = useState<ActiveEditorInspection | null>(null);
  const [isDetailExpanded, setDetailExpanded] = useState(false);

  const directSettersRef = useRef<WeakMap<HTMLElement, (nextValue: string) => void>>(new WeakMap());
  const lastKnownValueRef = useRef<WeakMap<HTMLElement, string>>(new WeakMap());
  const activeElementRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sincronizar atributos de idioma do documento HTML principal
  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = settings.language || 'pt-BR';
    }
  }, [settings.language]);

  // Atualizar vocabulário do NOMEN e dicionário quando houver restauração/alteração
  useEffect(() => {
    const unsubNomen = subscribeNomenBackupSync(() => {
      setNomenRevision((r) => r + 1);
      setCustomDictionary(loadCustomDictionary());
      setPersistentIgnoredOccurrences(loadPersistentIgnoredOccurrences());
    });
    const unsubSpell = subscribeSpellcheckChanges((source) => {
      if (source === 'remote') {
        setSettings(loadSpellcheckSettings());
        setCustomDictionary(loadCustomDictionary());
        setPersistentIgnoredOccurrences(loadPersistentIgnoredOccurrences());
      }
    });
    return () => {
      unsubNomen();
      unsubSpell();
    };
  }, []);

  const universeVocabulary = useMemo(() => {
    void nomenRevision;
    return buildUniverseVocabulary({
      entities,
      categories,
      timeline,
      recognizeCodexEntities: settings.recognizeCodexEntities,
      recognizeNomenTerms: settings.recognizeNomenTerms,
    });
  }, [
    entities,
    categories,
    timeline,
    settings.recognizeCodexEntities,
    settings.recognizeNomenTerms,
    nomenRevision,
  ]);

  const analysisRevision = useMemo(() => {
    return (
      nomenRevision +
      customDictionary.length * 7 +
      persistentIgnoredOccurrences.length * 13 +
      ignoredWordsSession.size * 19 +
      (settings.enabled ? 1 : 0) +
      (settings.inlineUnderlinesEnabled ? 2 : 0) +
      (settings.checkBasicGrammarOffline ? 4 : 0) +
      (settings.recognizeCodexEntities ? 8 : 0) +
      (settings.recognizeNomenTerms ? 16 : 0)
    );
  }, [
    nomenRevision,
    customDictionary,
    persistentIgnoredOccurrences,
    ignoredWordsSession,
    settings,
    universeVocabulary,
  ]);

  const updateSettings = useCallback((patch: Partial<SpellcheckSettings>) => {
    setSettings((prev) => {
      const saved = saveSpellcheckSettings({ ...prev, ...patch });
      if (!saved.enabled) {
        setInspection(null);
        setDetailExpanded(false);
      }
      return saved;
    });
  }, []);

  const refreshDictionaryFromStorage = useCallback(() => {
    setCustomDictionary(loadCustomDictionary());
    setPersistentIgnoredOccurrences(loadPersistentIgnoredOccurrences());
  }, []);

  const addDictionaryWord = useCallback(
    (word: string): boolean => {
      const result = addWordToCustomDictionary(word, projectId);
      setCustomDictionary(result.entries);
      setDetailExpanded(false);
      setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
      return result.added;
    },
    [projectId]
  );

  const removeDictionaryWord = useCallback((word: string) => {
    const next = removeWordFromCustomDictionary(word);
    setCustomDictionary(next);
  }, []);

  const ignoreOccurrence = useCallback(
    (fieldKey: string, issue: SpellcheckIssue) => {
      const el = inspection?.element || activeElementRef.current;
      const text = el?.value || '';
      const updated = ignoreIssueOccurrencePermanently(text, issue, fieldKey);
      setPersistentIgnoredOccurrences(updated);
      setDetailExpanded(false);
      setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
    },
    [inspection]
  );

  const ignoreWordAll = useCallback((word: string) => {
    const norm = normalizeDictionaryTerm(word);
    if (!norm) return;
    setIgnoredWordsSession((prev) => {
      const next = new Set(prev);
      next.add(norm);
      return next;
    });
    setDetailExpanded(false);
    setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
  }, []);

  const clearSessionIgnores = useCallback(() => {
    setIgnoredWordsSession(new Set());
  }, []);

  const clearAllPermanentIgnores = useCallback(() => {
    clearPersistentIgnoredOccurrences();
    setPersistentIgnoredOccurrences([]);
  }, []);

  const analyzeFieldText = useCallback(
    (text: string, fieldKey = 'editor'): SpellcheckIssue[] => {
      return analyzeTextLocally(text, {
        fieldKey,
        settings,
        customDictionary,
        universeVocabulary,
        ignoredWordsSession,
        persistentIgnoredOccurrences,
      });
    },
    [
      settings,
      customDictionary,
      universeVocabulary,
      ignoredWordsSession,
      persistentIgnoredOccurrences,
    ]
  );

  const registerDirectValueSetter = useCallback(
    (element: HTMLElement | null, setter: ((nextValue: string) => void) | null) => {
      if (!element) return;
      if (setter) {
        directSettersRef.current.set(element, setter);
      } else {
        directSettersRef.current.delete(element);
      }
    },
    []
  );

  // Sincroniza atributos nativos HTML spellcheck e lang em campos elegíveis focados
  const syncElementAttributes = useCallback(
    (el: HTMLTextAreaElement | HTMLInputElement) => {
      const shouldNative = Boolean(settings.enabled && settings.useBrowserNative);
      el.spellcheck = shouldNative;
      el.setAttribute('spellcheck', shouldNative ? 'true' : 'false');
      el.setAttribute('lang', settings.language || 'pt-BR');
    },
    [settings.enabled, settings.useBrowserNative, settings.language]
  );

  const recomputeActiveInspection = useCallback(
    (
      el: HTMLTextAreaElement | HTMLInputElement,
      options: {
        mode?: 'focus' | 'selection' | 'caret_move' | 'typing_idle' | 'dictionary_sync';
      } = {}
    ) => {
      const mode = options.mode || 'focus';
      if (!settings.enabled || !document.body.contains(el)) {
        setInspection(null);
        setDetailExpanded(false);
        return;
      }

      syncElementAttributes(el);
      const instanceId = getEditorInstanceId(el);
      const fieldKey = getElementFieldKey(el);
      const text = el.value || '';
      const issues = analyzeFieldText(text, fieldKey);
      const rect = toBoxRect(el.getBoundingClientRect());

      if (issues.length === 0) {
        setDetailExpanded(false);
        setInspection((prev) =>
          prev && prev.element === el
            ? {
                ...prev,
                rect,
                wordRect: null,
                issues: [],
                activeIssueIndex: 0,
                popoverOpen: false,
                externalError: null,
              }
            : null
        );
        return;
      }

      const matchedIssue = findIssueForSelection(
        text,
        issues,
        el.selectionStart,
        el.selectionEnd
      );
      const matchedIdx = matchedIssue
        ? issues.findIndex((i) => i.id === matchedIssue.id)
        : -1;

      setInspection((prev) => {
        const sameEl = prev?.element === el;
        const prevActiveIssue = sameEl ? prev?.issues[prev.activeIssueIndex] : undefined;

        let shouldOpen = false;
        let nextIndex = 0;

        if (mode === 'selection') {
          // Clicar ou selecionar uma palavra grifada abre a popup; clicar fora dela fecha!
          if (matchedIdx >= 0) {
            shouldOpen = true;
            nextIndex = matchedIdx;
          } else {
            shouldOpen = false;
            nextIndex = 0;
          }
        } else if (mode === 'caret_move') {
          const hasRangeSelection =
            el.selectionStart !== null &&
            el.selectionEnd !== null &&
            el.selectionStart !== el.selectionEnd;
          if (matchedIdx >= 0 && (hasRangeSelection || prev?.popoverOpen)) {
            shouldOpen = true;
            nextIndex = matchedIdx;
          } else {
            // Deselecionou / moveu o cursor para fora da palavra grifada -> fecha a popup!
            shouldOpen = false;
            nextIndex = matchedIdx >= 0 ? matchedIdx : 0;
          }
        } else if (mode === 'dictionary_sync') {
          if (prev?.popoverOpen && matchedIdx >= 0) {
            shouldOpen = true;
            nextIndex = matchedIdx;
          } else {
            shouldOpen = false;
            nextIndex = matchedIdx >= 0 ? matchedIdx : 0;
          }
        } else {
          // focus / typing_idle: atualiza as marcações sem abrir popup sozinha até selecionar a palavra
          shouldOpen = false;
          nextIndex = matchedIdx >= 0 ? matchedIdx : 0;
        }

        const chosenIssue = issues[nextIndex];
        if (!shouldOpen || (prevActiveIssue && chosenIssue && prevActiveIssue.id !== chosenIssue.id)) {
          setDetailExpanded(false);
        }

        const wordRect =
          shouldOpen && chosenIssue ? measureWordSpanRect(instanceId, chosenIssue.id) : null;

        return {
          element: el,
          instanceId,
          fieldKey,
          rect,
          wordRect,
          issues,
          activeIssueIndex: Math.max(0, nextIndex),
          popoverOpen: shouldOpen,
          externalLoading: false,
          externalError: null,
        };
      });

      // Medição pós-pintura para garantir coordenada exata do span recém-renderizado no espelho
      if (mode === 'selection' && matchedIdx >= 0) {
        const targetIssueId = issues[matchedIdx]?.id;
        requestAnimationFrame(() => {
          const freshWordRect = measureWordSpanRect(instanceId, targetIssueId);
          if (freshWordRect) {
            setInspection((prev) =>
              prev && prev.element === el && prev.popoverOpen
                ? { ...prev, wordRect: freshWordRect }
                : prev
            );
          }
        });
      }
    },
    [settings.enabled, syncElementAttributes, analyzeFieldText]
  );

  // Reavaliar automaticamente quando dicionário, configurações ou palavras ignoradas mudam
  useEffect(() => {
    const el = activeElementRef.current;
    if (el && document.body.contains(el)) {
      recomputeActiveInspection(el, { mode: 'dictionary_sync' });
    } else {
      setInspection(null);
      setDetailExpanded(false);
    }
  }, [
    customDictionary,
    ignoredWordsSession,
    persistentIgnoredOccurrences,
    settings,
    universeVocabulary,
    recomputeActiveInspection,
  ]);

  // Delegação global para todos os editores de texto do Story Codex
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleFocusIn = (e: FocusEvent) => {
      if (!isEligibleTextEditorElement(e.target)) return;
      const el = e.target;
      activeElementRef.current = el;
      lastKnownValueRef.current.set(el, el.value || '');
      recomputeActiveInspection(el, { mode: 'focus' });
    };

    const handleFocusOut = (e: FocusEvent) => {
      const related = e.relatedTarget as HTMLElement | null;
      if (related?.closest('[data-spellcheck-ui="true"]')) {
        return;
      }
      if (isEligibleTextEditorElement(e.target)) {
        setDetailExpanded(false);
        setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
      }
    };

    const handleBeforeInput = (e: Event) => {
      if (!isEligibleTextEditorElement(e.target)) return;
      const el = e.target;
      if (!lastKnownValueRef.current.has(el)) {
        lastKnownValueRef.current.set(el, el.value || '');
      }
    };

    const handleInput = (e: Event) => {
      if (!isEligibleTextEditorElement(e.target)) return;
      const target = e.target;
      activeElementRef.current = target;

      const fieldKey = getElementFieldKey(target);
      const prevVal = lastKnownValueRef.current.get(target);
      const nextVal = target.value || '';

      if (prevVal !== undefined && prevVal !== nextVal) {
        const reconciled = reconcileIgnoredOccurrencesOnTextChange(prevVal, nextVal, fieldKey);
        if (reconciled.changed) {
          setPersistentIgnoredOccurrences(reconciled.records);
        }
      }
      lastKnownValueRef.current.set(target, nextVal);

      // Enquanto digita ou apaga, fecha a popup aberta para não obstruir a escrita
      setDetailExpanded(false);
      setInspection((prev) => (prev?.popoverOpen ? { ...prev, popoverOpen: false } : prev));

      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        recomputeActiveInspection(target, { mode: 'typing_idle' });
      }, 90);
    };

    const handleMouseUp = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-spellcheck-ui="true"]')) {
        return;
      }
      if (isEligibleTextEditorElement(e.target)) {
        const editorEl = e.target;
        activeElementRef.current = editorEl;
        if (!lastKnownValueRef.current.has(editorEl)) {
          lastKnownValueRef.current.set(editorEl, editorEl.value || '');
        }
        // Aguarda atualização nativa de selectionStart / selectionEnd após clique ou duplo clique
        setTimeout(() => {
          recomputeActiveInspection(editorEl, { mode: 'selection' });
        }, 12);
        return;
      }
      // Clicar fora do editor e fora da popup fecha imediatamente (deselecionar)
      setDetailExpanded(false);
      setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailExpanded(false);
        setInspection((prev) => (prev?.popoverOpen ? { ...prev, popoverOpen: false } : prev));
        return;
      }
      if (isEligibleTextEditorElement(e.target) && !lastKnownValueRef.current.has(e.target)) {
        lastKnownValueRef.current.set(e.target, e.target.value || '');
      }
      // Atalho Alt+Enter abre sugestões para a palavra sob o cursor (estilo Google Docs)
      if (e.altKey && e.key === 'Enter' && isEligibleTextEditorElement(e.target)) {
        e.preventDefault();
        const editorEl = e.target;
        activeElementRef.current = editorEl;
        recomputeActiveInspection(editorEl, { mode: 'selection' });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!isEligibleTextEditorElement(e.target)) return;
      if (
        [
          'ArrowLeft',
          'ArrowRight',
          'ArrowUp',
          'ArrowDown',
          'Home',
          'End',
          'PageUp',
          'PageDown',
        ].includes(e.key)
      ) {
        const editorEl = e.target;
        recomputeActiveInspection(editorEl, { mode: 'caret_move' });
      }
    };

    const handleScrollOrResize = () => {
      setInspection((prev) => {
        if (!prev || !document.body.contains(prev.element)) return null;
        const activeIssue = prev.issues[prev.activeIssueIndex];
        return {
          ...prev,
          rect: toBoxRect(prev.element.getBoundingClientRect()),
          wordRect: prev.popoverOpen
            ? measureWordSpanRect(prev.instanceId, activeIssue?.id)
            : prev.wordRect,
        };
      });
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    document.addEventListener('beforeinput', handleBeforeInput, true);
    document.addEventListener('input', handleInput, true);
    document.addEventListener('mouseup', handleMouseUp, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      document.removeEventListener('beforeinput', handleBeforeInput, true);
      document.removeEventListener('input', handleInput, true);
      document.removeEventListener('mouseup', handleMouseUp, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [recomputeActiveInspection]);

  const openPopoverForActiveField = useCallback((issueIndex?: number) => {
    setInspection((prev) => {
      if (!prev || prev.issues.length === 0) return prev;
      const idx =
        typeof issueIndex === 'number'
          ? Math.max(0, Math.min(issueIndex, prev.issues.length - 1))
          : prev.activeIssueIndex;
      const targetIssue = prev.issues[idx];
      return {
        ...prev,
        rect: toBoxRect(prev.element.getBoundingClientRect()),
        wordRect: measureWordSpanRect(prev.instanceId, targetIssue?.id),
        activeIssueIndex: idx,
        popoverOpen: true,
      };
    });
  }, []);

  const closePopover = useCallback(() => {
    setDetailExpanded(false);
    setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));
  }, []);

  const selectIssueIndex = useCallback((index: number) => {
    setInspection((prev) => {
      if (!prev || prev.issues.length === 0) return prev;
      const bounded = ((index % prev.issues.length) + prev.issues.length) % prev.issues.length;
      const targetIssue = prev.issues[bounded];
      if (targetIssue && document.body.contains(prev.element)) {
        try {
          prev.element.focus({ preventScroll: true });
          prev.element.setSelectionRange(targetIssue.startOffset, targetIssue.endOffset);
        } catch {
          // ignore if input doesn't support selectionRange
        }
      }
      return {
        ...prev,
        activeIssueIndex: bounded,
        wordRect: measureWordSpanRect(prev.instanceId, targetIssue?.id),
        popoverOpen: true,
      };
    });
  }, []);

  const applySuggestionToActiveField = useCallback(
    (issue: SpellcheckIssue, replacement: string) => {
      const currentInspection = inspection;
      const el = currentInspection?.element || activeElementRef.current;
      if (!el || !document.body.contains(el)) return;

      const currentText = el.value || '';
      const result = applySpellcheckReplacement(currentText, issue, replacement);
      if (!result.applied) return;

      const fieldKey = getElementFieldKey(el);
      const reconciled = reconcileIgnoredOccurrencesOnTextChange(
        currentText,
        result.nextText,
        fieldKey
      );
      if (reconciled.changed) {
        setPersistentIgnoredOccurrences(reconciled.records);
      }
      lastKnownValueRef.current.set(el, result.nextText);

      const directSetter = directSettersRef.current.get(el);
      dispatchControlledValueUpdate(el, result.nextText, directSetter);

      setDetailExpanded(false);
      setInspection((prev) => (prev ? { ...prev, popoverOpen: false } : null));

      // Restaurar foco e cursor imediatamente após a palavra substituída
      requestAnimationFrame(() => {
        if (!document.body.contains(el)) return;
        try {
          el.focus({ preventScroll: true });
          el.setSelectionRange(result.nextCursorOffset, result.nextCursorOffset);
        } catch {
          // ignore
        }
        recomputeActiveInspection(el, { mode: 'typing_idle' });
      });
    },
    [inspection, recomputeActiveInspection]
  );

  const runExternalGrammarOnActiveField = useCallback(async () => {
    if (!inspection || !document.body.contains(inspection.element)) return;
    const text = inspection.element.value || '';
    if (!text.trim()) return;

    setInspection((prev) =>
      prev ? { ...prev, externalLoading: true, externalError: null, popoverOpen: true } : null
    );

    try {
      const externalIssues = await checkTextWithExternalGrammarOptIn(text, settings, true);
      setInspection((prev) => {
        if (!prev) return null;
        const combined = [...prev.issues];
        for (const ext of externalIssues) {
          const duplicate = combined.some(
            (c) => c.startOffset === ext.startOffset && c.endOffset === ext.endOffset
          );
          if (!duplicate) combined.push(ext);
        }
        combined.sort((a, b) => a.startOffset - b.startOffset);
        return {
          ...prev,
          issues: combined,
          activeIssueIndex: 0,
          externalLoading: false,
          externalError:
            combined.length === 0 ? 'Nenhuma sugestão adicional encontrada pelo serviço externo.' : null,
          popoverOpen: combined.length > 0,
        };
      });
    } catch (err: any) {
      setInspection((prev) =>
        prev
          ? {
              ...prev,
              externalLoading: false,
              externalError:
                err?.message || 'Não foi possível consultar o serviço gramatical externo.',
            }
          : null
      );
    }
  }, [inspection, settings]);

  const openSpellcheckModal = useCallback(
    (initialTab: 'dictionary' | 'settings' | 'grammar' = 'dictionary') => {
      setModalInitialTab(initialTab);
      setIsModalOpen(true);
    },
    []
  );

  const closeSpellcheckModal = useCallback(() => {
    setIsModalOpen(false);
  }, []);

  const nativeSpellCheckAttr = Boolean(settings.enabled && settings.useBrowserNative);
  const spellcheckLangAttr = settings.language || 'pt-BR';

  const value = useMemo<SpellcheckContextValue>(
    () => ({
      settings,
      updateSettings,
      customDictionary,
      addDictionaryWord,
      removeDictionaryWord,
      refreshDictionaryFromStorage,
      universeVocabulary,
      ignoredWordsSession,
      persistentIgnoredOccurrences,
      ignoreOccurrence,
      ignoreWordAll,
      clearSessionIgnores,
      clearAllPermanentIgnores,
      analyzeFieldText,
      analysisRevision,
      isModalOpen,
      openSpellcheckModal,
      closeSpellcheckModal,
      modalInitialTab,
      inspection,
      isDetailExpanded,
      setDetailExpanded,
      openPopoverForActiveField,
      closePopover,
      selectIssueIndex,
      applySuggestionToActiveField,
      runExternalGrammarOnActiveField,
      registerDirectValueSetter,
      nativeSpellCheckAttr,
      spellcheckLangAttr,
    }),
    [
      settings,
      updateSettings,
      customDictionary,
      addDictionaryWord,
      removeDictionaryWord,
      refreshDictionaryFromStorage,
      universeVocabulary,
      ignoredWordsSession,
      persistentIgnoredOccurrences,
      ignoreOccurrence,
      ignoreWordAll,
      clearSessionIgnores,
      clearAllPermanentIgnores,
      analyzeFieldText,
      analysisRevision,
      isModalOpen,
      openSpellcheckModal,
      closeSpellcheckModal,
      modalInitialTab,
      inspection,
      isDetailExpanded,
      openPopoverForActiveField,
      closePopover,
      selectIssueIndex,
      applySuggestionToActiveField,
      runExternalGrammarOnActiveField,
      registerDirectValueSetter,
      nativeSpellCheckAttr,
      spellcheckLangAttr,
    ]
  );

  return <SpellcheckContext.Provider value={value}>{children}</SpellcheckContext.Provider>;
};

export function useSpellcheck(): SpellcheckContextValue {
  const ctx = useContext(SpellcheckContext);
  if (!ctx) {
    return {
      settings: DEFAULT_SPELLCHECK_SETTINGS,
      updateSettings: () => {},
      customDictionary: [],
      addDictionaryWord: () => false,
      removeDictionaryWord: () => {},
      refreshDictionaryFromStorage: () => {},
      universeVocabulary: {
        terms: new Set(),
        canonicalForms: new Map(),
        codexTermCount: 0,
        nomenTermCount: 0,
      },
      ignoredWordsSession: new Set(),
      persistentIgnoredOccurrences: [],
      ignoreOccurrence: () => {},
      ignoreWordAll: () => {},
      clearSessionIgnores: () => {},
      clearAllPermanentIgnores: () => {},
      analyzeFieldText: () => [],
      analysisRevision: 0,
      isModalOpen: false,
      openSpellcheckModal: () => {},
      closeSpellcheckModal: () => {},
      modalInitialTab: 'dictionary',
      inspection: null,
      isDetailExpanded: false,
      setDetailExpanded: () => {},
      openPopoverForActiveField: () => {},
      closePopover: () => {},
      selectIssueIndex: () => {},
      applySuggestionToActiveField: () => {},
      runExternalGrammarOnActiveField: async () => {},
      registerDirectValueSetter: () => {},
      nativeSpellCheckAttr: false,
      spellcheckLangAttr: 'pt-BR',
    };
  }
  return ctx;
}
