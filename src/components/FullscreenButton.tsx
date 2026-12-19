import React, { useEffect, useState, useCallback } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';

interface FullscreenButtonProps {
  variant?: 'header' | 'home' | 'nomen';
  className?: string;
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  return (
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    null
  );
}

function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const docEl = document.documentElement as any;
  const canRequest =
    typeof docEl?.requestFullscreen === 'function' ||
    typeof docEl?.webkitRequestFullscreen === 'function';
  if (!canRequest) return false;
  if (document.fullscreenEnabled === false && (document as any).webkitFullscreenEnabled === false) {
    return false;
  }
  return true;
}

export const FullscreenButton: React.FC<FullscreenButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => Boolean(getFullscreenElement()));
  const [supported] = useState<boolean>(() => isFullscreenSupported());

  useEffect(() => {
    const syncState = () => {
      setIsFullscreen(Boolean(getFullscreenElement()));
    };

    syncState();
    document.addEventListener('fullscreenchange', syncState);
    document.addEventListener('webkitfullscreenchange', syncState);
    return () => {
      document.removeEventListener('fullscreenchange', syncState);
      document.removeEventListener('webkitfullscreenchange', syncState);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    if (!supported || typeof document === 'undefined') return;
    try {
      if (getFullscreenElement()) {
        if (typeof document.exitFullscreen === 'function') {
          await document.exitFullscreen();
        } else if (typeof (document as any).webkitExitFullscreen === 'function') {
          (document as any).webkitExitFullscreen();
        }
      } else {
        const docEl = document.documentElement as any;
        if (typeof docEl.requestFullscreen === 'function') {
          await docEl.requestFullscreen();
        } else if (typeof docEl.webkitRequestFullscreen === 'function') {
          docEl.webkitRequestFullscreen();
        }
      }
    } catch {
      // Alguns ambientes em iframe podem restringir tela cheia; mantém o botão seguro sem falhas
      setIsFullscreen(Boolean(getFullscreenElement()));
    }
  }, [supported]);

  const variantClasses =
    variant === 'home'
      ? 'flex items-center justify-center p-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer'
      : variant === 'nomen'
      ? 'p-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer'
      : 'p-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer';

  const iconSize = variant === 'home' ? 15 : 14;
  const label = isFullscreen ? 'Sair da tela cheia' : 'Ativar tela cheia';

  return (
    <button
      type="button"
      onClick={handleToggleFullscreen}
      disabled={!supported}
      aria-label={label}
      aria-pressed={isFullscreen}
      title={supported ? label : 'Tela cheia indisponível neste navegador'}
      className={`${variantClasses} disabled:opacity-40 disabled:cursor-not-allowed ${className}`.trim()}
    >
      {isFullscreen ? <Minimize2 size={iconSize} /> : <Maximize2 size={iconSize} />}
    </button>
  );
};

export default FullscreenButton;
