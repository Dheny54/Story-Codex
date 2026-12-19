import React from 'react';
import { NomenProvider, useNomen } from '../nomen/context/NomenContext';
import { Header as NomenHeader } from '../nomen/components/layout/Header';
import { HubGenerator } from '../nomen/components/generator/HubGenerator';
import { CategoryGeneratorView } from '../nomen/components/categories/CategoryGeneratorView';
import { CreaturesView } from '../nomen/components/categories/CreaturesView';
import { ProfilesView } from '../nomen/components/profiles/ProfilesView';
import { FamiliesView } from '../nomen/components/families/FamiliesView';
import { CatalogView } from '../nomen/components/catalog/CatalogView';
import { SettingsView } from '../nomen/components/settings/SettingsView';
import { GeneratedName, CatalogItem } from '../nomen/types/nomen';
import { ArrowLeft } from 'lucide-react';

interface NomenLabViewProps {
  onRegisterToCodex?: (item: GeneratedName | CatalogItem, categoryHint?: string) => void;
  activeProjectName?: string;
}

const SECTION_LABELS: Record<string, string> = {
  gerador: 'Visão Geral & Hub',
  personagens: 'Personagens',
  sobrenomes: 'Sobrenomes & Famílias',
  lugares: 'Lugares & Toponímia',
  nacoes: 'Nações & Regiões',
  astronomia: 'Planetas & Astronomia',
  especies: 'Espécies & Linhagens',
  criaturas: 'Criaturas & Entidades',
  organizacoes: 'Organizações & Instituições',
  religioes: 'Religiões & Divindades',
  perfis: 'Perfis Linguísticos',
  familias: 'Casas & Famílias',
  catalogo: 'Meu Catálogo',
  configuracoes: 'Configurações',
};

const NomenLabContent: React.FC<{
  activeProjectName?: string;
}> = ({ activeProjectName }) => {
  const { activeSection, setActiveSection, notification } = useNomen();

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
    <div className="w-full min-h-full nomen-scope bg-transparent text-[var(--text-primary)] flex flex-col relative transition-colors duration-150">
      {/* Barra Superior Integrada do NOMEN */}
      <NomenHeader />

      {/* Banner de Sincronia com o Story Codex */}
      {activeProjectName && (
        <div className="bg-[var(--bg-secondary)]/72 backdrop-blur-xs border-b border-[var(--border-color)] px-4 md:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] transition-colors">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: 'var(--accent)' }}></span>
              <span className="relative inline-flex rounded-full h-2 w-2" style={{ backgroundColor: 'var(--accent)' }}></span>
            </span>
            <span className="font-semibold" style={{ color: 'var(--accent)' }}>NOMEN lab conectado:</span>
            <span>Projeto ativo no Codex: <strong className="text-[var(--text-primary)] font-bold">{activeProjectName}</strong></span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] hidden md:inline">
            Use o botão "Cadastrar no Codex" em qualquer nome gerado para criar uma ficha instantaneamente.
          </span>
        </div>
      )}

      {/* Área Principal de Conteúdo do NOMEN — Ocupa toda a largura disponível sem a barra lateral interna */}
      <div className="flex-1 flex flex-col min-w-0 bg-transparent text-[var(--text-primary)]">
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl 2xl:max-w-[1600px] w-full mx-auto pb-16 bg-transparent text-[var(--text-primary)]">
          {/* Barra de Retorno Rápido à Visão Geral das Categorias */}
          {activeSection !== 'gerador' && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-color)]">
              <button
                type="button"
                onClick={() => setActiveSection('gerador')}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all shadow-xs cursor-pointer"
                title="Retornar à tela principal com todos os 14 cartões de categorias"
              >
                <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                <span>← Voltar à Visão Geral das Categorias</span>
              </button>

              <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 font-mono">
                <span className="cursor-pointer hover:text-[var(--text-primary)]" onClick={() => setActiveSection('gerador')}>
                  NOMEN Lab
                </span>
                <span className="opacity-40">/</span>
                <span className="text-[var(--text-primary)] font-semibold">
                  {SECTION_LABELS[activeSection] || activeSection}
                </span>
              </div>
            </div>
          )}

          {renderSection()}
        </main>

        {/* Global Toast Notification do NOMEN */}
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

export const NomenLabView: React.FC<NomenLabViewProps> = ({
  onRegisterToCodex,
  activeProjectName,
}) => {
  return (
    <NomenProvider onRegisterToCodex={onRegisterToCodex}>
      <NomenLabContent activeProjectName={activeProjectName} />
    </NomenProvider>
  );
};

export default NomenLabView;
