import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Entity, TagDef, CategoryDefinition } from '../types/codex';
import { Hash, FileText } from 'lucide-react';
import { CategoryIcon } from './CategoryIcon';
import { useSpellcheck } from '../contexts/SpellcheckContext';

export interface WikilinkTextareaProps {
  value: string;
  onChange: (val: string) => void;
  onFocus?: () => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  allEntities: Entity[];
  tagDefs?: TagDef[];
  categories?: CategoryDefinition[];
}

interface SuggestionItem {
  id: string;
  type: 'tag' | 'entity';
  label: string;
  sublabel?: string;
  wikilink: string;
  category?: CategoryDefinition;
  color?: string;
}

export const WikilinkTextarea: React.FC<WikilinkTextareaProps> = ({
  value,
  onChange,
  onFocus,
  placeholder,
  rows = 3,
  className = '',
  allEntities = [],
  tagDefs = [],
  categories = []
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { nativeSpellCheckAttr, spellcheckLangAttr, registerDirectValueSetter } = useSpellcheck();

  const [isOpen, setIsOpen] = useState(false);
  const [triggerType, setTriggerType] = useState<'bracket' | 'hash'>('bracket');
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [triggerPos, setTriggerPos] = useState<number | null>(null);

  // All distinct tags
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    (tagDefs || []).forEach((t) => tagSet.add(t.name.startsWith('#') ? t.name : `#${t.name}`));
    (allEntities || []).forEach((e) => {
      if (e.tags) {
        e.tags.forEach((t) => tagSet.add(t.startsWith('#') ? t : `#${t}`));
      }
    });
    return Array.from(tagSet);
  }, [allEntities, tagDefs]);

  // Compute matching suggestions based on query & triggerType
  const suggestions: SuggestionItem[] = useMemo(() => {
    if (!isOpen) return [];
    const q = query.toLowerCase().trim();
    const cleanQ = q.startsWith('#') ? q.slice(1) : q;
    const list: SuggestionItem[] = [];

    // 1. When trigger is 'bracket' ([[): PRIORITIZE ENTITIES!
    if (triggerType === 'bracket') {
      (allEntities || []).forEach((ent) => {
        if (
          !cleanQ ||
          ent.name.toLowerCase().includes(cleanQ) ||
          (ent.subtitle && ent.subtitle.toLowerCase().includes(cleanQ)) ||
          ent.type.toLowerCase().includes(cleanQ)
        ) {
          const catDef = categories.find((c) => c.id === ent.type);
          list.push({
            id: `ent_${ent.id}`,
            type: 'entity',
            label: ent.name,
            sublabel: ent.subtitle || ent.type,
            wikilink: `[[${ent.name}]]`,
            category: catDef,
            color: catDef?.color
          });
        }
      });

      // Also append matching tags if room or explicitly queried with #
      allTags.forEach((tag) => {
        const cleanTag = tag.startsWith('#') ? tag.slice(1) : tag;
        if (cleanQ && (cleanTag.toLowerCase().includes(cleanQ) || tag.toLowerCase().includes(cleanQ))) {
          list.push({
            id: `tag_${tag}`,
            type: 'tag',
            label: tag,
            wikilink: `[[${tag}]]`
          });
        }
      });
    } else {
      // 2. When trigger is 'hash' (#): PRIORITIZE TAGS!
      allTags.forEach((tag) => {
        const cleanTag = tag.startsWith('#') ? tag.slice(1) : tag;
        if (!cleanQ || cleanTag.toLowerCase().includes(cleanQ) || tag.toLowerCase().includes(cleanQ)) {
          list.push({
            id: `tag_${tag}`,
            type: 'tag',
            label: tag,
            wikilink: tag
          });
        }
      });

      // Allow referencing entity by name if searching with #
      if (cleanQ) {
        (allEntities || []).forEach((ent) => {
          if (ent.name.toLowerCase().includes(cleanQ)) {
            const catDef = categories.find((c) => c.id === ent.type);
            list.push({
              id: `ent_${ent.id}`,
              type: 'entity',
              label: ent.name,
              sublabel: ent.subtitle || ent.type,
              wikilink: `[[${ent.name}]]`,
              category: catDef,
              color: catDef?.color
            });
          }
        });
      }
    }

    return list.slice(0, 15);
  }, [isOpen, query, triggerType, allTags, allEntities, categories]);

  // Handle selection of suggestion
  const insertSuggestion = (item: SuggestionItem) => {
    if (!textareaRef.current || triggerPos === null) return;
    const text = value;
    const cursorPos = textareaRef.current.selectionStart;
    const before = text.slice(0, triggerPos);
    const after = text.slice(cursorPos);
    const insertion = item.wikilink;
    const newText = before + insertion + (after.startsWith(' ') ? '' : ' ') + after;

    onChange(newText);
    setIsOpen(false);
    setQuery('');
    setTriggerPos(null);

    // Reposition cursor right after the inserted wikilink + space
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const newCursor = before.length + insertion.length + 1;
        textareaRef.current.setSelectionRange(newCursor, newCursor);
      }
    }, 10);
  };

  // Check text on change for [[ or # triggers
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    onChange(val);

    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, cursorPos);

    // Check bracket [[ trigger first
    const lastOpen = textBeforeCursor.lastIndexOf('[[');
    if (lastOpen !== -1) {
      const textAfterOpen = textBeforeCursor.slice(lastOpen + 2);
      if (!textAfterOpen.includes(']]')) {
        setTriggerType('bracket');
        setTriggerPos(lastOpen);
        setQuery(textAfterOpen);
        setIsOpen(true);
        setSelectedIndex(0);
        return;
      }
    }

    // Check hash # trigger (word boundary before hash)
    const lastHash = textBeforeCursor.lastIndexOf('#');
    if (lastHash !== -1 && (lastHash === 0 || /\s/.test(textBeforeCursor[lastHash - 1]))) {
      const textAfterHash = textBeforeCursor.slice(lastHash + 1);
      // Ensure no whitespace inside tag query
      if (!/\s/.test(textAfterHash)) {
        setTriggerType('hash');
        setTriggerPos(lastHash);
        setQuery(textAfterHash);
        setIsOpen(true);
        setSelectedIndex(0);
        return;
      }
    }

    setIsOpen(false);
  };

  // Keyboard navigation inside dropdown
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (suggestions[selectedIndex]) {
        e.preventDefault();
        insertSuggestion(suggestions[selectedIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        textareaRef.current &&
        !textareaRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    registerDirectValueSetter(el, onChange);
    return () => registerDirectValueSetter(el, null);
  }, [onChange, registerDirectValueSetter]);

  return (
    <div className="relative w-full">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={onFocus}
        placeholder={placeholder}
        rows={rows}
        spellCheck={nativeSpellCheckAttr}
        lang={spellcheckLangAttr}
        className={className}
      />

      {/* AUTOCOMPLETE POPUP DROPDOWN */}
      {isOpen && suggestions.length > 0 && (
        <div
          ref={dropdownRef}
          className="absolute left-0 top-full mt-1 w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl shadow-2xl z-50 overflow-hidden text-xs animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="p-2 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono">
            <span>
              {triggerType === 'hash' ? 'Inserir Tag (#):' : 'Sugestões de Links ([[):'}
            </span>
            <span className="text-[10px]">[↑↓ Navegar • Enter Selecionar]</span>
          </div>

          <div className="max-h-56 overflow-y-auto p-1 space-y-0.5">
            {suggestions.map((item, idx) => {
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => insertSuggestion(item)}
                  className={`w-full flex items-center justify-between p-2 rounded-lg text-left cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--accent)] text-white'
                      : 'hover:bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.type === 'tag' ? (
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-blue-500/10 text-blue-400'
                        }`}
                      >
                        <Hash size={12} />
                      </div>
                    ) : item.category ? (
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-secondary)]'
                        }`}
                      >
                        <CategoryIcon
                          category={item.category}
                          size={12}
                          style={{ color: isSelected ? '#ffffff' : item.color }}
                        />
                      </div>
                    ) : (
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-secondary)]'
                        }`}
                      >
                        <FileText size={12} />
                      </div>
                    )}

                    <div className="truncate">
                      <div className="font-semibold text-xs truncate">{item.label}</div>
                      {item.sublabel && (
                        <div
                          className={`text-[10px] truncate ${
                            isSelected ? 'text-white/80' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {item.sublabel}
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded shrink-0 ml-2 ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-[var(--bg-secondary)] text-[var(--text-muted)]'
                    }`}
                  >
                    {item.wikilink}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
