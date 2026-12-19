import React, { useMemo } from 'react';
import {
  BookPlus,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Globe,
  Loader2,
  MoreHorizontal,
  Settings2,
  SpellCheck,
  X,
} from 'lucide-react';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import {
  getIssueUnderlineTone,
  LinguisticIssueCategory,
} from '../services/spellcheckService';
import { ModalPortal } from './ModalPortal';

function getCategoryMeta(category: LinguisticIssueCategory): {
  label: string;
  subtitle: string;
  tone: 'red' | 'blue';
  dotStyle: React.CSSProperties;
  badgeStyle: React.CSSProperties;
  underlineClass: string;
  primaryButtonStyle: React.CSSProperties;
  compactSuggestionStyle: React.CSSProperties;
} {
  const tone = getIssueUnderlineTone(category);

  if (tone === 'blue') {
    return {
      label: category === 'estilo' ? 'Estilo' : 'Potencial erro',
      subtitle: category === 'estilo' ? 'Sugestão de estilo' : 'Gramática / Contexto',
      tone: 'blue',
      dotStyle: { backgroundColor: 'var(--semantic-info-fg)' },
      badgeStyle: {
        backgroundColor: 'var(--semantic-info-bg)',
        color: 'var(--semantic-info-fg)',
        borderColor: 'var(--semantic-info-border)',
      },
      underlineClass: 'underline decoration-wavy decoration-blue-500 decoration-2 underline-offset-4',
      primaryButtonStyle: {
        backgroundColor: 'var(--semantic-info-fg)',
        color: 'var(--bg-primary)',
        borderColor: 'var(--semantic-info-border)',
      },
      compactSuggestionStyle: {
        color: 'var(--semantic-info-fg)',
        backgroundColor: 'var(--semantic-info-bg)',
        borderColor: 'var(--semantic-info-border)',
      },
    };
  }

  return {
    label: 'Ortografia',
    subtitle: 'Palavra não reconhecida ou grafia incorreta',
    tone: 'red',
    dotStyle: { backgroundColor: 'var(--semantic-danger-fg)' },
    badgeStyle: {
      backgroundColor: 'var(--semantic-danger-bg)',
      color: 'var(--semantic-danger-fg)',
      borderColor: 'var(--semantic-danger-border)',
    },
    underlineClass: 'underline decoration-wavy decoration-red-500 decoration-2 underline-offset-4',
    primaryButtonStyle: {
      backgroundColor: 'var(--semantic-danger-fg)',
      color: 'var(--bg-primary)',
      borderColor: 'var(--semantic-danger-border)',
    },
    compactSuggestionStyle: {
      color: 'var(--semantic-danger-fg)',
      backgroundColor: 'var(--semantic-danger-bg)',
      borderColor: 'var(--semantic-danger-border)',
    },
  };
}

export const SpellcheckPopover: React.FC = () => {
  const {
    settings,
    inspection,
    isDetailExpanded,
    setDetailExpanded,
    closePopover,
    selectIssueIndex,
    applySuggestionToActiveField,
    ignoreOccurrence,
    ignoreWordAll,
    addDictionaryWord,
    openSpellcheckModal,
    runExternalGrammarOnActiveField,
  } = useSpellcheck();

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;

  const activeIssue = useMemo(() => {
    if (!inspection || inspection.issues.length === 0) return null;
    const idx = Math.max(0, Math.min(inspection.activeIssueIndex, inspection.issues.length - 1));
    return inspection.issues[idx] || null;
  }, [inspection]);

  const contextSnippet = useMemo(() => {
    if (!inspection || !activeIssue) return null;
    const fullText = inspection.element.value || '';
    const start = Math.max(0, activeIssue.startOffset - 28);
    const end = Math.min(fullText.length, activeIssue.endOffset + 28);
    const prefix = (start > 0 ? '…' : '') + fullText.slice(start, activeIssue.startOffset);
    const highlighted = fullText.slice(activeIssue.startOffset, activeIssue.endOffset);
    const suffix = fullText.slice(activeIssue.endOffset, end) + (end < fullText.length ? '…' : '');
    return { prefix, highlighted, suffix };
  }, [inspection, activeIssue]);

  // Só exibe a popup quando uma palavra grifada estiver selecionada (fecha ao deselecionar)
  if (!settings.enabled || !inspection || !inspection.popoverOpen || !activeIssue) {
    return null;
  }

  const { rect, wordRect, issues, externalLoading, externalError } = inspection;

  if (rect.bottom < 16 || rect.top > viewportHeight - 16 || rect.width < 28) {
    return null;
  }

  const anchor = wordRect || rect;
  const meta = getCategoryMeta(activeIssue.category);

  // ============================================================================
  // NÍVEL 1: POPUP COMPACTA ESTILO GOOGLE DOCS (PADRÃO AO SELECIONAR A PALAVRA)
  // Contém: [Sugestão(ões)] | [Ignorar] | [Botão opcional que abre a janelinha maior]
  // ============================================================================
  if (!isDetailExpanded) {
    const compactMaxWidth = Math.min(440, viewportWidth - 24);
    const spaceBelow = viewportHeight - anchor.bottom;
    const openAbove = spaceBelow < 64 && anchor.top > 72;
    const barTop = openAbove
      ? Math.max(8, anchor.top - 48)
      : Math.min(viewportHeight - 52, Math.max(8, anchor.bottom + 6));
    const barLeft = Math.min(
      Math.max(12, anchor.left - 4),
      Math.max(12, viewportWidth - compactMaxWidth - 12)
    );

    const topSuggestions = activeIssue.suggestions.slice(0, 2);

    return (
      <ModalPortal>
        <div
          data-spellcheck-ui="true"
          role="dialog"
          aria-label="Sugestão rápida de correção"
          style={{
            position: 'fixed',
            top: `${barTop}px`,
            left: `${barLeft}px`,
            maxWidth: `${compactMaxWidth}px`,
          }}
          className="codex-panel z-[95] flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[var(--text-primary)] shadow-xl animate-fadeIn"
        >
        {/* Indicador cromático Google Docs (Vermelho = erro ortográfico | Azul = potencial erro) */}
        <span
          className="w-1.5 h-5 rounded-xs shrink-0 mr-0.5"
          style={meta.dotStyle}
          title={
            meta.tone === 'red'
              ? 'Erro ortográfico (vermelho)'
              : 'Potencial erro gramatical ou contextual (azul)'
          }
        />

        {/* Sugestão(ões) de substituição imediata */}
        {topSuggestions.length > 0 ? (
          <div className="flex items-center gap-1 min-w-0 overflow-hidden">
            {topSuggestions.map((suggestion, idx) => (
              <button
                key={`${suggestion}_${idx}`}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applySuggestionToActiveField(activeIssue, suggestion)}
                title={`Substituir "${activeIssue.word}" por "${suggestion}"`}
                style={idx === 0 ? meta.compactSuggestionStyle : undefined}
                className={`px-2.5 py-1 rounded-md text-xs font-bold truncate max-w-[165px] transition-colors cursor-pointer border hover:opacity-90 ${
                  idx === 0
                    ? ''
                    : 'text-[var(--text-primary)] border-transparent hover:bg-[var(--bg-secondary)]'
                }`}
              >
                {suggestion}
              </button>
            ))}
          </div>
        ) : (
          <span className="px-2 py-1 text-xs font-medium text-[var(--text-muted)] truncate max-w-[165px]">
            Sem sugestão
          </span>
        )}

        <div className="w-px h-4 bg-[var(--border-color)] mx-0.5 shrink-0" />

        {/* Botão de Ignorar aquele erro (permanente neste trecho; reaparece se apagar ou digitar novamente) */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => ignoreOccurrence(inspection.fieldKey, activeIssue)}
          title="Ignorar este erro permanentemente (volta a aparecer se você apagar ou digitar a palavra novamente)"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shrink-0"
        >
          <EyeOff size={13} />
          <span>Ignorar</span>
        </button>

        {/* Botão opcional (depois das sugestões) que abre a janelinha maior detalhada */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setDetailExpanded(true)}
          aria-label="Abrir detalhes do erro e mais opções"
          title="Ver explicação do erro, todas as sugestões e opções do dicionário"
          className="flex items-center gap-1 px-1.5 py-1 rounded-md text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shrink-0"
        >
          <MoreHorizontal size={15} />
        </button>
        </div>
      </ModalPortal>
    );
  }

  // ============================================================================
  // NÍVEL 2: "JANELINHA MAIOR" DETALHADA (AO CLICAR NO BOTÃO OPCIONAL DA POPUP)
  // Explica qual é o erro, trecho em contexto, todas as sugestões, dicionário e ajustes
  // ============================================================================
  const cardWidth = Math.min(368, viewportWidth - 24);
  const spaceBelow = viewportHeight - anchor.bottom;
  const openAbove = spaceBelow < 260 && anchor.top > 265;
  const cardTop = openAbove
    ? Math.max(12, anchor.top - 252)
    : Math.min(viewportHeight - 260, Math.max(12, anchor.bottom + 6));
  const cardLeft = Math.min(viewportWidth - cardWidth - 12, Math.max(12, anchor.left));

  const canAddWordToDict =
    activeIssue.category === 'ortografia' && !/\s/.test(activeIssue.word.trim());

  return (
    <ModalPortal>
      <div
        data-spellcheck-ui="true"
        role="dialog"
        aria-label="Detalhes da correção ortográfica e gramatical"
        style={{
          position: 'fixed',
          top: `${cardTop}px`,
          left: `${cardLeft}px`,
          width: `${cardWidth}px`,
        }}
        className="codex-modal z-[95] rounded-xl border text-[var(--text-primary)] p-3.5 space-y-3 animate-fadeIn"
      >
      {/* Cabeçalho da Janelinha Maior */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2">
        <div className="flex items-center gap-2 min-w-0">
          <SpellCheck
            size={14}
            className="shrink-0"
            style={{ color: meta.tone === 'red' ? 'var(--semantic-danger-fg)' : 'var(--semantic-info-fg)' }}
          />
          <span
            className="px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider font-bold border"
            style={meta.badgeStyle}
          >
            {meta.label}
          </span>

          {issues.length > 1 && (
            <div className="flex items-center gap-0.5 text-[11px] font-mono text-[var(--text-muted)]">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectIssueIndex(inspection.activeIssueIndex - 1)}
                className="p-0.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Ocorrência anterior neste campo"
              >
                <ChevronLeft size={13} />
              </button>
              <span>
                {inspection.activeIssueIndex + 1}/{issues.length}
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectIssueIndex(inspection.activeIssueIndex + 1)}
                className="p-0.5 rounded hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Próxima ocorrência neste campo"
              >
                <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setDetailExpanded(false)}
            title="Voltar para a popup compacta"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <ChevronUp size={14} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => openSpellcheckModal('dictionary')}
            title="Gerenciar dicionário personalizado e configurações"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <Settings2 size={13} />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={closePopover}
            title="Fechar sugestões (Esc)"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {externalLoading && (
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] py-1.5">
          <Loader2 size={14} className="animate-spin text-blue-500" />
          <span>Consultando verificador gramatical externo...</span>
        </div>
      )}

      {externalError && (
        <div
          className="text-[11px] border rounded-lg px-2.5 py-1.5"
          style={{
            color: 'var(--semantic-warn-fg)',
            backgroundColor: 'var(--semantic-warn-bg)',
            borderColor: 'var(--semantic-warn-border)',
          }}
        >
          {externalError}
        </div>
      )}

      {/* Trecho em contexto com sublinhado vermelho ou azul correspondente */}
      {contextSnippet && (
        <div className="px-2.5 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs leading-relaxed break-words">
          <span className="text-[var(--text-muted)]">{contextSnippet.prefix}</span>
          <span className={`font-semibold text-[var(--text-primary)] ${meta.underlineClass}`}>
            {contextSnippet.highlighted}
          </span>
          <span className="text-[var(--text-muted)]">{contextSnippet.suffix}</span>
        </div>
      )}

      {/* Explicação do erro / diagnóstico */}
      <div className="space-y-0.5">
        <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          {meta.subtitle}
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-snug">{activeIssue.message}</p>
      </div>

      {/* Todas as Sugestões Clicáveis */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
            Sugestões:
          </span>
          {settings.externalGrammarEnabled && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void runExternalGrammarOnActiveField()}
              disabled={externalLoading}
              className="flex items-center gap-1 text-[10px] font-medium text-blue-500 hover:underline cursor-pointer"
              title="Consultar serviço gramatical externo configurado"
            >
              <Globe size={11} />
              <span>Analisar frase (externo)</span>
            </button>
          )}
        </div>

        {activeIssue.suggestions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {activeIssue.suggestions.map((suggestion, idx) => (
                <button
                  key={`${suggestion}_${idx}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applySuggestionToActiveField(activeIssue, suggestion)}
                  style={idx === 0 ? meta.primaryButtonStyle : undefined}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                    idx === 0
                      ? 'shadow-2xs hover:opacity-90'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-primary)] border-[var(--border-color)] hover:border-[var(--accent)]'
                  }`}
                >
                  {suggestion}
                </button>
            ))}
          </div>
        ) : (
          <div className="text-[11px] text-[var(--text-muted)] italic py-0.5">
            Sem sugestão direta. Se for um nome próprio do universo, adicione-o ao dicionário.
          </div>
        )}
      </div>

      {/* Ações completas: Ignorar permanente, Ignorar tudo na sessão, Adicionar ao dicionário */}
      <div className="pt-2 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => ignoreOccurrence(inspection.fieldKey, activeIssue)}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Ignorar este erro permanentemente (volta a aparecer se apagar ou digitar a palavra novamente)"
          >
            <EyeOff size={12} />
            <span>Ignorar</span>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => ignoreWordAll(activeIssue.word)}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer"
            title="Ignorar todas as ocorrências desta palavra durante esta sessão"
          >
            <CheckCheck size={12} />
            <span>Ignorar tudo</span>
          </button>
        </div>

        {canAddWordToDict && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => addDictionaryWord(activeIssue.word)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 border border-[var(--accent)]/30 transition-colors cursor-pointer"
            title={`Salvar "${activeIssue.word}" permanentemente no dicionário personalizado`}
          >
            <BookPlus size={12} />
            <span>Adicionar ao dicionário</span>
          </button>
        )}
      </div>
      </div>
    </ModalPortal>
  );
};

export default SpellcheckPopover;
