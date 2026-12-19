import React, { useEffect, useState } from 'react';
import { NomenProvider, useNomen } from './context/NomenContext';
import { Header } from './components/layout/Header';
import { HubGenerator } from './components/generator/HubGenerator';
import { CategoryGeneratorView } from './components/categories/CategoryGeneratorView';
import { CreaturesView } from './components/categories/CreaturesView';
import { ProfilesView } from './components/profiles/ProfilesView';
import { FamiliesView } from './components/families/FamiliesView';
import { CatalogView } from './components/catalog/CatalogView';
import { SettingsView } from './components/settings/SettingsView';
import { ThemeCanvasBackdrop } from '../components/ThemeDecorations';
import { ALL_THEME_CLASSES, getThemeDefinition, normalizeThemeId } from '../themes/themeConfig';
import { ArrowLeft } from 'lucide-react';

const MainContent: React.FC = () => {
  const { activeSection, setActiveSection, notification } = useNomen();
  const [activeTheme, setActiveTheme] = useState<string>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('story_codex_theme') : null;
      return normalizeThemeId(saved);
    } catch {
      return 'preto';
    }
  });

  useEffect(() => {
    const canonical = normalizeThemeId(activeTheme);
    const def = getThemeDefinition(canonical);
    document.documentElement.classList.remove(...ALL_THEME_CLASSES);
    document.documentElement.classList.add(`theme-${canonical}`);
    document.documentElement.setAttribute('data-theme-mode', def.isLight ? 'light' : 'dark');
  }, [activeTheme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'story_codex_theme') {
        setActiveTheme(normalizeThemeId(e.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const renderSection = () => {
    switch (activeSection) {
      case 'gerador':
        return <HubGenerator />;
      case 'personagens':
        return <CategoryGeneratorView category="personagens" />;
      case 'sobrenomes':
        return <CategoryGeneratorView category="sobrenomes" />;
      case 'lugares':
        return <CategoryGeneratorView category="lugares" />;
      case 'nacoes':
        return <CategoryGeneratorView category="nacoes" />;
      case 'astronomia':
        return <CategoryGeneratorView category="astronomia" />;
      case 'especies':
        return <CategoryGeneratorView category="especies" />;
      case 'criaturas':
        return <CreaturesView />;
      case 'organizacoes':
        return <CategoryGeneratorView category="organizacoes" />;
      case 'religioes':
        return <CategoryGeneratorView category="religioes" />;
      case 'perfis':
        return <ProfilesView />;
      case 'familias':
        return <FamiliesView />;
      case 'catalogo':
        return <CatalogView />;
      case 'configuracoes':
        return <SettingsView />;
      default:
        return <HubGenerator />;
    }
  };

  return (
    <div className="codex-stage-bg nomen-scope relative h-screen w-screen overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)] flex flex-col">
      <ThemeCanvasBackdrop theme={activeTheme} />
      <div className="relative z-10 flex-1 h-full min-h-0 overflow-y-auto flex flex-col bg-transparent">
        <Header showFullscreenButton />

        <main className="flex-1 p-4 md:p-8 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto pb-16 bg-transparent">
        {activeSection !== 'gerador' && (
          <div className="mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setActiveSection('gerador')}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] transition-all shadow-xs cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>← Voltar à Visão Geral das Categorias</span>
            </button>
          </div>
        )}
        {renderSection()}
      </main>

        {/* Global Toast Notification */}
        {notification && (
          <div className="fixed bottom-5 right-5 z-50">
            <div
              className="codex-panel px-4 py-2.5 rounded-lg border shadow-xl text-xs font-medium flex items-center gap-2 transition-all"
              style={
                notification.type === 'error'
                  ? {
                      backgroundColor: 'var(--semantic-danger-bg)',
                      color: 'var(--semantic-danger-fg)',
                      borderColor: 'var(--semantic-danger-border)',
                    }
                  : notification.type === 'success'
                  ? {
                      backgroundColor: 'var(--semantic-success-bg)',
                      color: 'var(--semantic-success-fg)',
                      borderColor: 'var(--semantic-success-border)',
                    }
                  : undefined
              }
            >
              <span>{notification.message}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default function App() {
  return (
    <NomenProvider>
      <MainContent />
    </NomenProvider>
  );
}
