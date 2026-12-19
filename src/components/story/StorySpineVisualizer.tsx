import React, { useState } from 'react';
import {
  BookMarked,
  Sparkles,
  Copy,
  Check,
  ArrowDown,
  Info,
  Layers,
  FileText
} from 'lucide-react';
import { StorySpine } from '../../types/codex';
import { useSpellcheck } from '../../contexts/SpellcheckContext';

interface StorySpineVisualizerProps {
  spine: StorySpine;
  onSaveSpine: (spine: StorySpine) => void;
  readOnly?: boolean;
}

export const StorySpineVisualizer: React.FC<StorySpineVisualizerProps> = ({
  spine,
  onSaveSpine,
  readOnly = false
}) => {
  const [copied, setCopied] = useState(false);
  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

  const steps: {
    key: keyof StorySpine;
    label: string;
    sublabel: string;
    placeholder: string;
    accent: string;
  }[] = [
    {
      key: 'onceUponATime',
      label: '1. Era uma vez...',
      sublabel: 'O Mundo Ordinário & Apresentação',
      placeholder: 'Quem é o protagonista e qual é a realidade inicial do seu mundo?',
      accent: 'border-l-blue-500'
    },
    {
      key: 'everyDay',
      label: '2. E todos os dias...',
      sublabel: 'A Rotina & A Falha Existencial',
      placeholder: 'Como era a vida rotineira antes da ruptura? Qual ilusão sustentava o dia a dia?',
      accent: 'border-l-indigo-500'
    },
    {
      key: 'untilOneDay',
      label: '3. Até que um dia...',
      sublabel: 'O Incidente Incitante / Catalisador',
      placeholder: 'Que evento inegável destrói a normalidade e força o início da jornada?',
      accent: 'border-l-amber-500'
    },
    {
      key: 'becauseOfThat1',
      label: '4. E por causa disso...',
      sublabel: 'A Primeira Ação & O Preço',
      placeholder: 'Qual é a primeira decisão ousada tomada para lidar com a quebra?',
      accent: 'border-l-orange-500'
    },
    {
      key: 'becauseOfThat2',
      label: '5. E por causa disso...',
      sublabel: 'A Escalada & O Ponto Sem Retorno',
      placeholder: 'Como as forças antagônicas reagem? Como a aposta se torna ainda mais alta?',
      accent: 'border-l-red-500'
    },
    {
      key: 'becauseOfThat3',
      label: '6. E por causa disso...',
      sublabel: 'A Crise Máxima / Noite Escura',
      placeholder: 'O plano original falha e tudo parece perdido. O que é destruído ou perdido?',
      accent: 'border-l-purple-500'
    },
    {
      key: 'untilFinally',
      label: '7. Até que finalmente...',
      sublabel: 'O Clímax & A Verdade Conquistada',
      placeholder: 'Qual verdade moral ou sacrifício permite a vitória sobre o conflito culminante?',
      accent: 'border-l-emerald-500'
    },
    {
      key: 'andEverSince',
      label: '8. E desde então...',
      sublabel: 'O Novo Normal & A Lição Final',
      placeholder: 'Como o mundo e o protagonista vivem transformados após essa jornada?',
      accent: 'border-l-teal-500'
    }
  ];

  const fullSynopsis = [
    spine.onceUponATime ? `Era uma vez ${spine.onceUponATime}.` : '',
    spine.everyDay ? `E todos os dias, ${spine.everyDay}.` : '',
    spine.untilOneDay ? `Até que um dia, ${spine.untilOneDay}.` : '',
    spine.becauseOfThat1 ? `E por causa disso, ${spine.becauseOfThat1}.` : '',
    spine.becauseOfThat2 ? `E por causa disso, ${spine.becauseOfThat2}.` : '',
    spine.becauseOfThat3 ? `E por causa disso, ${spine.becauseOfThat3}.` : '',
    spine.untilFinally ? `Até que finalmente, ${spine.untilFinally}.` : '',
    spine.andEverSince ? `E desde então, ${spine.andEverSince}.` : ''
  ]
    .filter(Boolean)
    .join(' ');

  const handleCopySynopsis = () => {
    navigator.clipboard.writeText(fullSynopsis || 'A história ainda está em desenvolvimento.');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFieldChange = (key: keyof StorySpine, value: string) => {
    if (readOnly) return;
    onSaveSpine({
      ...spine,
      [key]: value
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <h2 className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
            <BookMarked size={20} />
            <span>The Story Spine (Espinha Narrativa Pixar)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            A consagrada fórmula de causa e efeito criada por Kenn Adams e adotada pela Pixar para garantir coerência narrativa.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopySynopsis}
          disabled={!fullSynopsis}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
        >
          {copied ? <Check size={14} className="text-emerald-500" /> : <Copy size={14} />}
          <span>{copied ? 'Sinopse Copiada!' : 'Copiar Sinopse Unificada'}</span>
        </button>
      </div>

      {/* Synopsis Preview Card */}
      {fullSynopsis && (
        <div className="p-4 rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent)]">
            <FileText size={14} />
            <span>Sinopse Contínua Gerada Automaticamente:</span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed italic">
            "{fullSynopsis}"
          </p>
        </div>
      )}

      {/* 8 Connected Nodes */}
      <div className="space-y-4">
        {steps.map((st, idx) => (
          <div
            key={st.key}
            className={`p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--text-muted)] transition-colors space-y-2 shadow-2xs border-l-4 ${st.accent}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {st.label}
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)] ml-2">
                  — {st.sublabel}
                </span>
              </div>
              <span className="text-[10px] font-mono text-[var(--text-muted)]">
                Passo {idx + 1} de 8
              </span>
            </div>

            {readOnly ? (
              <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                {String(spine[st.key] || '') || (
                  <span className="italic text-[var(--text-muted)]">Não preenchido.</span>
                )}
              </div>
            ) : (
              <textarea
                rows={2}
                spellCheck={nativeSpellCheckAttr}
                lang={spellcheckLangAttr}
                value={String(spine[st.key] || '')}
                onChange={(e) => handleFieldChange(st.key, e.target.value)}
                placeholder={st.placeholder}
                className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)] transition-colors"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
