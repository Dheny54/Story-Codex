import React from 'react';
import { BookOpen, Languages, Shield, Settings, Sparkles } from 'lucide-react';
import { useNomen } from '../../context/NomenContext';
import { ThemeHeaderOrnament } from '../../../components/ThemeDecorations';
import { FullscreenButton } from '../../../components/FullscreenButton';

interface HeaderProps {
  onToggleSidebar?: () => void;
  showFullscreenButton?: boolean;
}

export const Header: React.FC<HeaderProps> = ({ showFullscreenButton = false }) => {
  const { activeSection, setActiveSection, catalog, profiles, families } = useNomen();

  return (
    <header className="sticky top-0 z-30 codex-header backdrop-blur-md border-b border-[var(--border-color)] px-3 sm:px-6 lg:px-8 py-2 flex flex-wrap md:flex-nowrap items-center justify-between gap-2 md:gap-4 transition-colors relative">
      {/* Zone 1: Brand Wordmark */}
      <div className="order-1 flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSection('gerador')}
          className="flex items-center gap-2 group text-left cursor-pointer hover:opacity-90 transition-opacity"
          title="Ir para o Hub Inicial e Categorias do NOMEN"
        >
          <span className="text-base sm:text-xl font-bold codex-theme-heading text-[var(--text-primary)] tracking-wider whitespace-nowrap">
            NOMEN
          </span>
          <span
            className="text-[10px] font-mono tracking-widest uppercase px-1.5 py-0.5 rounded border border-[var(--border-color)] hidden sm:inline-block"
            style={{ color: 'var(--accent)', backgroundColor: 'var(--accent-light)' }}
          >
            LAB
          </span>
        </button>
      </div>

      {/* Zone 2: Quick access tabs (Meu Catálogo, Perfis Linguísticos, Casas e Famílias, Configurações) */}
      <nav className="order-3 md:order-2 w-full md:w-auto flex items-center gap-1.5 sm:gap-4 md:gap-6 text-xs font-medium text-[var(--text-secondary)] overflow-x-auto no-scrollbar pt-1.5 md:pt-0 border-t border-[var(--border-color)]/60 md:border-t-0">
        <button
          type="button"
          onClick={() => setActiveSection('catalogo')}
          className={`hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2 py-1 rounded cursor-pointer ${
            activeSection === 'catalogo'
              ? 'font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-strong)]'
              : 'hover:bg-[var(--bg-surface)]'
          }`}
          title="Ver nomes aprovados, salvos e relações no catálogo"
        >
          <BookOpen
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: activeSection === 'catalogo' ? 'var(--accent)' : 'inherit' }}
          />
          <span>Meu Catálogo</span>
          {catalog.length > 0 && (
            <span className="text-[10px] bg-[var(--accent-light)] text-[var(--text-primary)] px-1.5 py-0.2 rounded border border-[var(--border-color)] font-mono">
              {catalog.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('perfis')}
          className={`hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2 py-1 rounded cursor-pointer ${
            activeSection === 'perfis'
              ? 'font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-strong)]'
              : 'hover:bg-[var(--bg-surface)]'
          }`}
          title="Gerenciar identidades e regras fonéticas"
        >
          <Languages
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: activeSection === 'perfis' ? 'var(--accent)' : 'inherit' }}
          />
          <span className="hidden sm:inline">Perfis Linguísticos</span>
          <span className="sm:hidden">Perfis</span>
          {profiles.length > 0 && (
            <span className="text-[10px] text-[var(--text-muted)] font-mono hidden md:inline">
              ({profiles.length})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('familias')}
          className={`hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2 py-1 rounded cursor-pointer ${
            activeSection === 'familias'
              ? 'font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-strong)]'
              : 'hover:bg-[var(--bg-surface)]'
          }`}
          title="Registro de Casas Nobres, Dinastias e Linhagens"
        >
          <Shield
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: activeSection === 'familias' ? 'var(--accent)' : 'inherit' }}
          />
          <span className="hidden md:inline">Registro de Casas e Famílias</span>
          <span className="md:hidden">Casas</span>
          {families.length > 0 && (
            <span className="text-[10px] text-[var(--text-muted)] font-mono hidden lg:inline">
              ({families.length})
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSection('configuracoes')}
          className={`hover:text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 px-2 py-1 rounded cursor-pointer ${
            activeSection === 'configuracoes'
              ? 'font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-strong)]'
              : 'hover:bg-[var(--bg-surface)]'
          }`}
          title="Backups, importação e exportação de dados"
        >
          <Settings
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: activeSection === 'configuracoes' ? 'var(--accent)' : 'inherit' }}
          />
          <span>Configurações</span>
        </button>
      </nav>

      {/* Zone 3: Primary action to open generator hub / categories */}
      <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveSection('gerador')}
          className={`px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer ${
            activeSection === 'gerador' ? 'codex-btn-primary' : ''
          }`}
          style={{
            backgroundColor: activeSection === 'gerador' ? 'var(--accent)' : 'var(--bg-surface)',
            color: activeSection === 'gerador' ? 'var(--accent-contrast)' : 'var(--text-primary)',
            border: '1px solid var(--border-color)',
          }}
          title="Voltar à visão geral das 14 categorias e gerador"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>
            Gerador<span className="hidden sm:inline"> de Nomes</span>
          </span>
        </button>

        {showFullscreenButton && <FullscreenButton variant="nomen" />}
      </div>
      <ThemeHeaderOrnament />
    </header>
  );
};
