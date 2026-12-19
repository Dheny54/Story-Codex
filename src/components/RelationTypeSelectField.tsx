import React, { useState, useEffect } from 'react';
import {
  PRESET_RELATION_CATEGORIES,
  QUICK_RELATION_SHORTCUTS,
  getRelationTypeInfo,
} from '../utils/relationTypes';
import { Tag, Sparkles, Check } from 'lucide-react';

interface RelationTypeSelectFieldProps {
  value: string;
  onChange: (newType: string) => void;
  label?: string;
  className?: string;
}

export const RelationTypeSelectField: React.FC<RelationTypeSelectFieldProps> = ({
  value,
  onChange,
  label = 'Tipo de Ligação:',
  className = '',
}) => {
  // Check if current value exists in preset list
  const allPresetIds = new Set<string>();
  PRESET_RELATION_CATEGORIES.forEach((group) => {
    group.types.forEach((t) => allPresetIds.add(t.id));
  });

  const isPreset = allPresetIds.has((value || '').toLowerCase().trim());
  const [isCustomMode, setIsCustomMode] = useState(!isPreset && Boolean(value));
  const [customText, setCustomText] = useState(!isPreset ? value : '');

  // Keep internal state aligned if value prop changes externally
  useEffect(() => {
    const isValPreset = allPresetIds.has((value || '').toLowerCase().trim());
    if (isValPreset) {
      setIsCustomMode(false);
    } else if (value && value !== '__custom__') {
      setIsCustomMode(true);
      setCustomText(value);
    }
  }, [value]);

  const handleSelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selected = e.target.value;
    if (selected === '__custom__') {
      setIsCustomMode(true);
      if (customText) {
        onChange(customText);
      }
    } else {
      setIsCustomMode(false);
      onChange(selected);
    }
  };

  const handleCustomTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const txt = e.target.value;
    setCustomText(txt);
    onChange(txt);
  };

  const handleShortcutClick = (shortcutId: string) => {
    setIsCustomMode(false);
    onChange(shortcutId);
  };

  const currentInfo = getRelationTypeInfo(value);

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between">
        <label className="font-semibold text-[var(--text-secondary)] block text-xs">
          {label}
        </label>
        {isCustomMode && (
          <span className="text-[10px] font-mono text-[var(--accent)] bg-[var(--accent)]/10 px-1.5 py-0.5 rounded">
            Personalizado
          </span>
        )}
      </div>

      {/* Quick shortcuts pills for 1-click selection */}
      <div>
        <div className="text-[10px] text-[var(--text-muted)] font-medium mb-1.5 flex items-center gap-1">
          <Sparkles size={11} className="text-[var(--accent)]" />
          <span>Escolha rápida:</span>
        </div>
        <div className="flex flex-wrap gap-1.5 max-h-20 overflow-y-auto pr-1">
          {QUICK_RELATION_SHORTCUTS.map((sc) => {
            const isSelected = !isCustomMode && (value || '').toLowerCase() === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => handleShortcutClick(sc.id)}
                className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer border ${
                  isSelected
                    ? 'border-white/40 shadow-xs scale-102 font-bold'
                    : 'border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] text-[var(--text-primary)]'
                }`}
                style={{
                  backgroundColor: isSelected ? `${sc.color}25` : undefined,
                  borderColor: isSelected ? sc.color : undefined,
                  color: isSelected ? sc.color : undefined,
                }}
                title={sc.label}
              >
                <span>{sc.icon}</span>
                <span>{sc.label}</span>
                {isSelected && <Check size={11} className="ml-0.5" />}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setIsCustomMode(true);
              if (!customText) {
                setCustomText('outro');
                onChange('outro');
              }
            }}
            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer border ${
              isCustomMode
                ? 'border-[var(--accent)] bg-[var(--accent)]/20 text-[var(--accent)] font-bold'
                : 'border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--text-muted)] text-[var(--text-muted)]'
            }`}
          >
            <span>✏️</span>
            <span>Outro...</span>
          </button>
        </div>
      </div>

      {/* Main Dropdown Select */}
      <div className="relative">
        <select
          value={isCustomMode ? '__custom__' : value || 'amizade'}
          onChange={handleSelectChange}
          className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] cursor-pointer"
        >
          {PRESET_RELATION_CATEGORIES.map((cat) => (
            <optgroup key={cat.name} label={`${cat.icon} ${cat.name}`}>
              {cat.types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </optgroup>
          ))}
          <optgroup label="✏️ Personalizado">
            <option value="__custom__">Outro (Digitar personalizado...)</option>
          </optgroup>
        </select>
      </div>

      {/* Custom Text Input if in Custom Mode */}
      {isCustomMode && (
        <div className="pt-1 animate-fadeIn">
          <label className="block text-[11px] text-[var(--text-muted)] mb-1">
            Digite o nome da ligação customizada:
          </label>
          <input
            type="text"
            placeholder="Ex: Simbiose, Juramento de Honra, Duelo Pendente..."
            value={customText}
            onChange={handleCustomTextChange}
            autoFocus
            className="w-full px-3 py-2 rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] shadow-2xs"
          />
        </div>
      )}

      {/* Visual Badge Preview of Selected Relation */}
      <div
        className="flex items-center gap-2 p-2 rounded-lg border text-xs"
        style={{
          borderColor: `${currentInfo.color}35`,
          backgroundColor: `${currentInfo.color}10`,
        }}
      >
        <span className="text-sm shrink-0">{currentInfo.icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span
              className="font-bold text-xs capitalize"
              style={{ color: currentInfo.color }}
            >
              {currentInfo.label}
            </span>
            {currentInfo.categoryName && (
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                • {currentInfo.categoryName}
              </span>
            )}
          </div>
          {currentInfo.desc && (
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {currentInfo.desc}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
