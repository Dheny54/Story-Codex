import React, { useEffect, useMemo, useState } from 'react';
import {
  BookA,
  Check,
  Globe,
  Info,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  SpellCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import {
  filterCustomDictionary,
  SupportedSpellcheckLanguage,
} from '../services/spellcheckService';
import { ModalPortal } from './ModalPortal';

export const SpellcheckModal: React.FC = () => {
  const {
    isModalOpen,
    closeSpellcheckModal,
    modalInitialTab,
    settings,
    updateSettings,
    customDictionary,
    addDictionaryWord,
    removeDictionaryWord,
    universeVocabulary,
    ignoredWordsSession,
    persistentIgnoredOccurrences,
    clearSessionIgnores,
    clearAllPermanentIgnores,
  } = useSpellcheck();

  const [activeTab, setActiveTab] = useState<'dictionary' | 'settings' | 'grammar'>(modalInitialTab);
  const [newWordInput, setNewWordInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (isModalOpen) {
      setActiveTab(modalInitialTab);
      setFeedback(null);
    }
  }, [isModalOpen, modalInitialTab]);

  const filteredEntries = useMemo(
    () => filterCustomDictionary(customDictionary, searchQuery),
    [customDictionary, searchQuery]
  );

  if (!isModalOpen) return null;

  const handleAddWord = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWordInput.trim();
    if (trimmed.length < 2) {
      setFeedback({ type: 'info', text: 'Digite um termo com pelo menos 2 caracteres.' });
      return;
    }
    const added = addDictionaryWord(trimmed);
    if (added) {
      setNewWordInput('');
      setFeedback({
        type: 'ok',
        text: `"${trimmed}" foi salvo no dicionário personalizado.`,
      });
    } else {
      setFeedback({
        type: 'info',
        text: `"${trimmed}" já consta no dicionário personalizado.`,
      });
    }
  };

  const sessionIgnoredTotal = ignoredWordsSession.size;
  const permanentIgnoredTotal = persistentIgnoredOccurrences.length;

  return (
    <ModalPortal>
      <div
        data-spellcheck-ui="true"
        data-spellcheck-ignore="true"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn"
        onClick={(e) => {
          if (e.target === e.currentTarget) closeSpellcheckModal();
        }}
      >
      <div className="codex-modal border w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] text-[var(--text-primary)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
              <SpellCheck size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Ortografia &amp; Dicionário do Universo
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Correção ortográfica local em Português (`pt-BR`) integrada às fichas e ao NOMEN
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={closeSpellcheckModal}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            title="Fechar janela"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sub-abas internas da modal */}
        <div className="px-5 pt-3 border-b border-[var(--border-color)] flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('dictionary')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'dictionary'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <BookA size={14} />
            <span>Dicionário Personalizado ({customDictionary.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'settings'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Settings2 size={14} />
            <span>Idioma &amp; Integração</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('grammar')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'grammar'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ShieldCheck size={14} />
            <span>Gramática &amp; Privacidade</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {activeTab === 'dictionary' && (
            <>
              {/* Resumo de integração automática com o universo */}
              <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[var(--text-secondary)]">
                  <Sparkles size={14} className="text-[var(--accent)] shrink-0" />
                  <span>
                    Vocabulário ficcional reconhecido automaticamente:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {universeVocabulary.codexTermCount} termos do Story Codex
                    </strong>{' '}
                    e{' '}
                    <strong className="text-[var(--text-primary)]">
                      {universeVocabulary.nomenTermCount} termos do NOMEN
                    </strong>
                    .
                  </span>
                </div>
              </div>

              {/* Adicionar nova palavra */}
              <form onSubmit={handleAddWord} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  data-spellcheck-ignore="true"
                  value={newWordInput}
                  onChange={(e) => setNewWordInput(e.target.value)}
                  placeholder="Adicionar palavra, neologismo ou nome próprio..."
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  className="codex-btn-primary flex items-center justify-center gap-1.5 px-4 py-2 text-xs cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>Adicionar Termo</span>
                </button>
              </form>

              {feedback && (
                <div
                  className="px-3 py-2 rounded-lg text-xs flex items-center gap-2 border"
                  style={
                    feedback.type === 'ok'
                      ? {
                          backgroundColor: 'var(--semantic-success-bg)',
                          color: 'var(--semantic-success-fg)',
                          borderColor: 'var(--semantic-success-border)',
                        }
                      : {
                          backgroundColor: 'var(--bg-secondary)',
                          color: 'var(--text-secondary)',
                          borderColor: 'var(--border-color)',
                        }
                  }
                >
                  <Check size={13} className="shrink-0" />
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Buscar / Filtrar palavras cadastradas */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
                <Search size={13} className="text-[var(--text-muted)] shrink-0" />
                <input
                  type="text"
                  data-spellcheck-ignore="true"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar ou filtrar palavras do dicionário personalizado..."
                  className="flex-1 bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Lista de palavras salvas */}
              <div className="rounded-xl border border-[var(--border-color)] divide-y divide-[var(--border-color)] max-h-64 overflow-y-auto">
                {filteredEntries.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                    {customDictionary.length === 0
                      ? 'Nenhuma palavra personalizada adicionada ainda. Você pode adicionar termos aqui ou clicar em "Adicionar ao dicionário" diretamente nas sugestões dos editores.'
                      : 'Nenhuma palavra corresponde ao filtro informado.'}
                  </div>
                ) : (
                  filteredEntries.map((entry) => (
                    <div
                      key={entry.normalized}
                      className="px-3.5 py-2 flex items-center justify-between gap-2 hover:bg-[var(--bg-secondary)]/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          {entry.word}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDictionaryWord(entry.word)}
                        className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                        title={`Remover "${entry.word}" do dicionário`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-4">
              {/* Toggle principal */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-[var(--text-primary)]">
                    Ativar corretor ortográfico e gramatical integrado
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Exibe sugestões ao selecionar uma palavra grifada nos editores de texto (fecha automaticamente ao deselecionar).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => updateSettings({ enabled: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Grifo em vermelho e azul estilo Google Docs */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Grifar palavras em vermelho e azul nos editores (estilo Google Docs)
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Marca erros ortográficos em <span className="text-red-500 font-semibold">vermelho</span> e potenciais erros de gramática, contexto ou estilo em <span className="text-blue-500 font-semibold">azul</span>.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.inlineUnderlinesEnabled}
                  onChange={(e) => updateSettings({ inlineUnderlinesEnabled: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Seletor de idioma */}
              <div className="p-3.5 rounded-xl border border-[var(--border-color)] space-y-2">
                <label className="block text-xs font-bold text-[var(--text-primary)]">
                  Idioma padrão da revisão
                </label>
                <select
                  value={settings.language}
                  onChange={(e) =>
                    updateSettings({ language: e.target.value as SupportedSpellcheckLanguage })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="pt-BR">Português (Brasil) — pt-BR (Motor offline completo + navegador)</option>
                  <option value="pt-PT">Português (Portugal) — pt-PT</option>
                  <option value="en-US">English — en-US (Sublinhado nativo do navegador)</option>
                  <option value="es-ES">Español — es-ES (Sublinhado nativo do navegador)</option>
                </select>
              </div>

              {/* Sublinhado nativo */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Sublinhado nativo do navegador (`spellcheck` HTML)
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Ativa o sublinhado em tempo real do sistema operacional. Nota: navegadores não permitem ocultar o sublinhado nativo para termos do dicionário do app, mas o corretor do Story Codex já reconhece todos os seus termos personalizados.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.useBrowserNative}
                  onChange={(e) => updateSettings({ useBrowserNative: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Reconhecer fichas do Story Codex */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Reconhecer nomes de fichas do Story Codex automaticamente
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Considera apenas nomes de entidades, subtítulos, tags, categorias e eras cadastradas, sem absorver textos livres para não mascarar erros reais.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.recognizeCodexEntities}
                  onChange={(e) => updateSettings({ recognizeCodexEntities: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Reconhecer termos do NOMEN */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Reconhecer catálogo, perfis, planetas e famílias do NOMEN
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Impede que nomes criados e salvos no laboratório NOMEN sejam marcados como erros ortográficos.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.recognizeNomenTerms}
                  onChange={(e) => updateSettings({ recognizeNomenTerms: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {/* Repetições e expressões locais */}
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-xl border border-[var(--border-color)] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Alertas locais de repetição imediata e expressões (`gramática/estilo offline`)
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    Detecta palavras duplicadas seguidas (ex.: &quot;o o&quot;) e casos comuns de impessoalidade sem conexão externa.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.checkBasicGrammarOffline}
                  onChange={(e) => updateSettings({ checkBasicGrammarOffline: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {permanentIgnoredTotal > 0 && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {permanentIgnoredTotal} ocorrência(s) ignorada(s) permanentemente nos textos (reaparecem automaticamente se apagadas ou redigitadas).
                  </span>
                  <button
                    type="button"
                    onClick={clearAllPermanentIgnores}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer font-medium shrink-0"
                  >
                    <RotateCcw size={12} />
                    <span>Restaurar todas</span>
                  </button>
                </div>
              )}

              {sessionIgnoredTotal > 0 && (
                <div className="flex items-center justify-between p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs gap-2">
                  <span className="text-[var(--text-secondary)]">
                    {sessionIgnoredTotal} palavra(s) ignorada(s) temporariamente nesta sessão.
                  </span>
                  <button
                    type="button"
                    onClick={clearSessionIgnores}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer font-medium shrink-0"
                  >
                    <RotateCcw size={12} />
                    <span>Restaurar sessão</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'grammar' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-color)] space-y-2 text-xs">
                <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                  <Info size={15} className="text-[var(--accent)] shrink-0" />
                  <span>Arquitetura de Revisão e Privacidade</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  O sistema separa as ocorrências em <strong>Ortografia</strong>, <strong>Gramática</strong> e <strong>Estilo</strong>:
                </p>
                <ul className="list-disc pl-5 space-y-1 text-[11px] text-[var(--text-secondary)]">
                  <li>
                    <strong>Ortografia (`pt-BR`):</strong> executada 100% localmente no dispositivo, com suporte offline integral e <strong>nenhuma chamada à API do Gemini</strong>.
                  </li>
                  <li>
                    <strong>Gramática e Estilo locais:</strong> verificação leve offline de palavras repetidas e concordâncias impessoais clássicas.
                  </li>
                  <li>
                    <strong>Verificação gramatical externa (Opcional):</strong> desativada por padrão. Só envia o texto do campo atual mediante sua ativação explícita abaixo e clique manual no botão <em>Gramática</em>.
                  </li>
                </ul>
              </div>

              <label
                className="flex items-start justify-between gap-4 p-3.5 rounded-xl border cursor-pointer"
                style={{
                  borderColor: 'var(--semantic-warn-border)',
                  backgroundColor: 'var(--semantic-warn-bg)',
                }}
              >
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                    <Globe size={14} style={{ color: 'var(--semantic-warn-fg)' }} />
                    <span>Habilitar botão manual de gramática externa (LanguageTool)</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    Aviso de privacidade e conectividade: quando ativado, clicar no botão &quot;Gramática&quot; em um campo enviará o texto daquele campo para o servidor configurado abaixo via HTTPS. Requer conexão com a internet (ou instância local do LanguageTool).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.externalGrammarEnabled}
                  onChange={(e) => updateSettings({ externalGrammarEnabled: e.target.checked })}
                  className="mt-0.5 accent-[var(--accent)] w-4 h-4 cursor-pointer"
                />
              </label>

              {settings.externalGrammarEnabled && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Endpoint da API compatível com LanguageTool (`/v2/check`)
                  </label>
                  <input
                    type="text"
                    data-spellcheck-ignore="true"
                    value={settings.externalGrammarEndpoint}
                    onChange={(e) => updateSettings({ externalGrammarEndpoint: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/40 flex items-center justify-between text-[11px] text-[var(--text-muted)] shrink-0">
          <span>Dica: clique sobre uma palavra ou pressione Alt+Enter para ver sugestões.</span>
          <button
            type="button"
            onClick={closeSpellcheckModal}
            className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer"
          >
            Concluído
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
export default SpellcheckModal;
