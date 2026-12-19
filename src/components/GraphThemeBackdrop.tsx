import React from 'react';
import { useDocumentTheme } from './ThemeDecorations';

/**
 * Renders subtle, strictly non-interactive perimeter visual framing for interactive graph
 * and genealogical workspaces so each active theme conveys its atmosphere without hurting legibility.
 * Minimalist themes ("preto" and "branco") intentionally receive zero decorative ornaments.
 */
export const GraphThemeBackdrop: React.FC = () => {
  const theme = useDocumentTheme();

  if (theme === 'preto' || theme === 'branco') {
    return null;
  }

  if (theme === 'steampunk') {
    return (
      <div
        aria-hidden="true"
        data-theme-backdrop="steampunk"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <div className="absolute inset-2 border border-[#c87b29]/22 rounded-lg" />
        <svg
          className="absolute top-2.5 left-2.5 w-14 h-14 text-[#e0912d]/30"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M2 28V6l4-4h22" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="10" cy="10" r="3" stroke="currentColor" strokeWidth="1.1" />
          <path d="M8 8l4 4" stroke="currentColor" strokeWidth="1" />
        </svg>
        <svg
          className="absolute bottom-2.5 right-2.5 w-16 h-16 text-[#e0912d]/26"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M62 36v22l-4 4H36" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="48" cy="48" r="9" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="48" cy="48" r="3" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      </div>
    );
  }

  if (theme === 'vitoriano') {
    return (
      <div
        aria-hidden="true"
        data-theme-backdrop="vitoriano"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <div className="absolute inset-2 border border-[#d4af37]/20 rounded-lg" />
        <svg
          className="absolute top-2 left-2 w-16 h-16 text-[#d4af37]/28"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M2 36V6l4-4h30" stroke="currentColor" strokeWidth="1.2" />
          <path d="M4 22c10 0 18-8 18-18" stroke="currentColor" strokeWidth="1" />
          <polygon points="10,10 13,13 10,16 7,13" stroke="currentColor" strokeWidth="1" />
        </svg>
        <svg
          className="absolute bottom-2 right-2 w-16 h-16 text-[#d4af37]/28"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M62 28v30l-4 4H28" stroke="currentColor" strokeWidth="1.2" />
          <path d="M60 42c-10 0-18 8-18 18" stroke="currentColor" strokeWidth="1" />
        </svg>
      </div>
    );
  }

  if (theme === 'neon') {
    return (
      <div
        aria-hidden="true"
        data-theme-backdrop="neon"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <svg
          className="absolute top-2 left-2 w-16 h-16 text-[#00e5ff]/35"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M2 32V8l6-6h24" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="38" cy="2" r="1.8" fill="currentColor" />
        </svg>
        <svg
          className="absolute bottom-2 right-2 w-16 h-16 text-[#ec4899]/35"
          viewBox="0 0 64 64"
          fill="none"
        >
          <path d="M62 32v24l-6 6H32" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="26" cy="62" r="1.8" fill="currentColor" />
        </svg>
      </div>
    );
  }

  if (theme === 'cosmico') {
    return (
      <div
        aria-hidden="true"
        data-theme-backdrop="cosmico"
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        <svg
          className="absolute top-3 right-4 w-44 h-44 text-[#67e8f9]/18"
          viewBox="0 0 160 160"
          fill="none"
        >
          <circle cx="80" cy="80" r="64" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 5" />
          <circle cx="80" cy="80" r="42" stroke="#c084fc" strokeOpacity="0.24" strokeWidth="0.8" />
          <path d="M32 48L74 34L118 62L96 106L48 92Z" stroke="currentColor" strokeWidth="0.7" />
          <circle cx="32" cy="48" r="1.8" fill="currentColor" />
          <circle cx="74" cy="34" r="2.2" fill="#c084fc" />
          <circle cx="118" cy="62" r="1.6" fill="currentColor" />
          <circle cx="96" cy="106" r="1.8" fill="currentColor" />
        </svg>
        <svg
          className="absolute bottom-4 left-4 w-32 h-32 text-[#c084fc]/18"
          viewBox="0 0 120 120"
          fill="none"
        >
          <path d="M18 84L44 46L82 58L98 28" stroke="currentColor" strokeWidth="0.8" />
          <circle cx="18" cy="84" r="1.6" fill="currentColor" />
          <circle cx="44" cy="46" r="2" fill="#67e8f9" />
          <circle cx="82" cy="58" r="1.6" fill="currentColor" />
          <circle cx="98" cy="28" r="2" fill="#67e8f9" />
        </svg>
      </div>
    );
  }

  // Vintage / Pergaminho
  return (
    <div
      aria-hidden="true"
      data-theme-backdrop="vintage"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      <div className="absolute inset-2.5 border border-[#694a2b]/22 rounded-lg" />
      <svg
        className="absolute bottom-3 right-3 w-16 h-16 text-[#694a2b]/24"
        viewBox="0 0 64 64"
        fill="none"
      >
        <circle cx="32" cy="32" r="20" stroke="currentColor" strokeWidth="0.9" strokeDasharray="2 3" />
        <path d="M32 6v52M6 32h52" stroke="currentColor" strokeWidth="0.8" />
        <polygon points="32,14 35,29 32,26 29,29" fill="currentColor" />
      </svg>
    </div>
  );
};
