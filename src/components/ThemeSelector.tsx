import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Palette } from 'lucide-react';
import {
  CanonicalThemeId,
  getThemeDefinition,
  normalizeThemeId,
  STORY_CODEX_THEMES,
} from '../themes/themeConfig';
import { ThemeEmblem } from './ThemeDecorations';

interface ThemeSelectorProps {
  activeTheme: string;
  onChangeTheme: (themeId: CanonicalThemeId) => void;
  compactOnMobile?: boolean;
  align?: 'left' | 'right';
}

export const ThemeSelector: React.FC<ThemeSelectorProps> = ({
  activeTheme,
  onChangeTheme,
  compactOnMobile = true,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const current = getThemeDefinition(activeTheme);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleSelect = (themeId: CanonicalThemeId) => {
    onChangeTheme(normalizeThemeId(themeId));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Tema visual atual: ${current.label}. Clique para alterar`}
        title={`Tema visual: ${current.label} (${current.identitySubtitle})`}
        className="codex-theme-trigger flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--border-strong)] text-xs text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
      >
        <ThemeEmblem themeId={current.id} size={13} className="text-[var(--accent)] shrink-0" />
        <span className={compactOnMobile ? 'hidden xl:inline font-medium' : 'font-medium'}>
          {current.shortLabel}
        </span>

        {/* Palette swatch preview */}
        <span className="flex items-center gap-0.5 shrink-0" aria-hidden="true">
          <span
            className="w-2 h-2 rounded-full border border-white/20"
            style={{ backgroundColor: current.palette.bg }}
          />
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: current.palette.accent }}
          />
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: current.palette.secondaryAccent }}
          />
        </span>

        <ChevronDown
          size={12}
          className={`text-[var(--text-muted)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Selecionar tema visual do Story Codex"
          className={`codex-modal absolute mt-2 w-[min(18rem,calc(100vw-1.5rem))] rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl p-1.5 z-50 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="px-2.5 py-1.5 mb-1 border-b border-[var(--border-color)] flex items-center justify-between">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <Palette size={12} className="text-[var(--accent)]" />
              <span>Identidade Visual</span>
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)]">7 temas</span>
          </div>

          <div className="space-y-0.5 max-h-[min(70dvh,calc(100dvh-6rem))] overflow-y-auto">
            {STORY_CODEX_THEMES.map((item) => {
              const isSelected = item.id === current.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--bg-secondary)] border border-[var(--accent)]/60 text-[var(--text-primary)]'
                      : 'border border-transparent hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Miniature theme emblem tile */}
                    <span
                      className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: item.palette.bg,
                        color: item.palette.accent,
                        borderColor: item.palette.border,
                      }}
                    >
                      <ThemeEmblem themeId={item.id} size={15} />
                    </span>

                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                        <span>{item.label}</span>
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)] truncate">
                        {item.identitySubtitle}
                      </div>
                    </div>
                  </div>

                  {/* Palette swatch + active indicator */}
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="flex items-center rounded overflow-hidden border border-[var(--border-color)] h-4 w-9"
                      aria-hidden="true"
                      title={`Paleta de ${item.label}`}
                    >
                      <span className="flex-1 h-full" style={{ backgroundColor: item.palette.bg }} />
                      <span className="flex-1 h-full" style={{ backgroundColor: item.palette.surface }} />
                      <span className="flex-1 h-full" style={{ backgroundColor: item.palette.accent }} />
                      <span
                        className="flex-1 h-full"
                        style={{ backgroundColor: item.palette.secondaryAccent }}
                      />
                    </div>
                    <span className="w-4 flex items-center justify-center">
                      {isSelected && <Check size={14} className="text-[var(--accent)]" />}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default ThemeSelector;
