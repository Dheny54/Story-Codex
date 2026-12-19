import React, { useState } from 'react';
import {
  Sparkles,
  Shuffle,
  Flame,
  HelpCircle,
  Copy,
  Check,
  Compass,
  AlertOctagon,
  Eye,
  Key
} from 'lucide-react';

interface StorySpark {
  category: 'twist' | 'dilemma' | 'escalation' | 'secret';
  title: string;
  prompt: string;
  application: string;
}

const STORY_SPARKS: StorySpark[] = [
  {
    category: 'twist',
    title: 'A Promessa Traída por Devoção',
    prompt: 'O aliado mais leal do protagonista cometeu um ato terrível não por ganância ou maldade, mas para cumprir uma promessa que fez antes mesmo da história começar.',
    application: 'Coloque em cheque quem é o verdadeiro vilão e quem apenas herdou culpas alheias.'
  },
  {
    category: 'twist',
    title: 'A Profecia Auto-Realizável Reversa',
    prompt: 'A tentativa obstinada de evitar a catástrofe profetizada é exatamente o gatilho biológico ou mágico que desperta o evento.',
    application: 'Gera tragédia clássica e sensação de destino inexorável.'
  },
  {
    category: 'twist',
    title: 'O Mentor Escondeu o Preço',
    prompt: 'A dádiva ou poder que o mentor concedeu ao herói requer um sacrifício permanente que o herói só descobre quando o poder já é indispensável.',
    application: 'Força o protagonista a reconsiderar sua fé em suas figuras paternas/maternas.'
  },
  {
    category: 'dilemma',
    title: 'A Verdade Destrutiva vs. A Paz Ilusória',
    prompt: 'Revelar a fraude fundadora de um reino trará justiça imediata, mas desencadeará uma guerra civil sangrenta que destruirá a vida de milhões de inocentes.',
    application: 'Excelente para o Ponto de Virada ou Clímax do protagonista.'
  },
  {
    category: 'dilemma',
    title: 'Salvar o Inimigo Arrependido',
    prompt: 'O antagonista secundário, responsável por perdas dolorosas do herói, está agora indefeso diante de uma força implacável e pede clemência em nome de sua família.',
    application: 'Testa a moralidade e a humanidade do herói sob raiva extrema.'
  },
  {
    category: 'escalation',
    title: 'O Relógio Corre Mais Rápido',
    prompt: 'Um evento que deveria acontecer em um ano é acelerado subitamente para três dias devido à interferência impensada dos próprios heróis.',
    application: 'Corta o tempo de preparação e obriga decisões impulsivas e instintivas.'
  },
  {
    category: 'escalation',
    title: 'O Refúgio que se Torna Gaiola',
    prompt: 'A fortaleza que os personagens consideravam inviolável é cercada ou infiltrada por uma praga silenciosa trazida involuntariamente por eles mesmos.',
    application: 'Subverte a sensação de segurança no início do Ato 2.'
  },
  {
    category: 'secret',
    title: 'A Identidade Falsa do Campeão',
    prompt: 'O herói condecorado ou herdeiro legítimo é na verdade um sobrevivente plebeu que assumiu a armadura e o nome de um nobre morto na infância.',
    application: 'Cria tensão constante de desmascaramento e crise de pertencimento.'
  },
  {
    category: 'secret',
    title: 'O Antagonista Era a Vítima Original',
    prompt: 'O império que os heróis defendem cometeu um genocídio há décadas que foi completamente apagado dos livros de história; o vilão é o último sobrevivente buscando apenas justiça poética.',
    application: 'Equilibra o peso moral e faz o leitor questionar as estruturas estabelecidas.'
  }
];

export const StorySparksGenerator: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [activeSparkIndex, setActiveSparkIndex] = useState<number>(0);
  const [copied, setCopied] = useState(false);

  const filteredSparks = selectedCategory === 'todos'
    ? STORY_SPARKS
    : STORY_SPARKS.filter((s) => s.category === selectedCategory);

  const currentSpark = filteredSparks[activeSparkIndex % filteredSparks.length] || STORY_SPARKS[0];

  const rollRandom = () => {
    const nextIdx = Math.floor(Math.random() * filteredSparks.length);
    setActiveSparkIndex(nextIdx === activeSparkIndex ? (nextIdx + 1) % filteredSparks.length : nextIdx);
    setCopied(false);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(`${currentSpark.title}: ${currentSpark.prompt} (Como aplicar: ${currentSpark.application})`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getCategoryBadge = (cat: string) => {
    switch (cat) {
      case 'twist':
        return <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/30 flex items-center gap-1"><Sparkles size={11} /> Reviravolta (Plot Twist)</span>;
      case 'dilemma':
        return <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30 flex items-center gap-1"><HelpCircle size={11} /> Dilema Moral</span>;
      case 'escalation':
        return <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/30 flex items-center gap-1"><AlertOctagon size={11} /> Escalada de Tensão</span>;
      default:
        return <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/30 flex items-center gap-1"><Eye size={11} /> Segredo Oculto</span>;
    }
  };

  return (
    <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 shadow-sm space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500">
              <Sparkles size={16} />
            </div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Faísca Criativa & Gerador de Reviravoltas
            </h3>
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Dilemas, choques dramáticos e revelações para destravar nós de enredo e enriquecer sua trama.
          </p>
        </div>

        {/* Action Button */}
        <button
          type="button"
          onClick={rollRandom}
          className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-surface)] text-xs font-bold hover:opacity-90 transition-all cursor-pointer shadow-xs active:scale-95"
        >
          <Shuffle size={13} />
          <span>Sortear Outra Ideia</span>
        </button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <button
          type="button"
          onClick={() => { setSelectedCategory('todos'); setActiveSparkIndex(0); }}
          className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
            selectedCategory === 'todos'
              ? 'bg-[var(--accent)] text-white font-bold'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Todas
        </button>
        <button
          type="button"
          onClick={() => { setSelectedCategory('twist'); setActiveSparkIndex(0); }}
          className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
            selectedCategory === 'twist'
              ? 'bg-purple-600 text-white font-bold'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Reviravoltas
        </button>
        <button
          type="button"
          onClick={() => { setSelectedCategory('dilemma'); setActiveSparkIndex(0); }}
          className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
            selectedCategory === 'dilemma'
              ? 'bg-amber-600 text-white font-bold'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Dilemas Morais
        </button>
        <button
          type="button"
          onClick={() => { setSelectedCategory('escalation'); setActiveSparkIndex(0); }}
          className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
            selectedCategory === 'escalation'
              ? 'bg-red-600 text-white font-bold'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Escalada de Risco
        </button>
        <button
          type="button"
          onClick={() => { setSelectedCategory('secret'); setActiveSparkIndex(0); }}
          className={`px-3 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
            selectedCategory === 'secret'
              ? 'bg-blue-600 text-white font-bold'
              : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          Segredos Ocultos
        </button>
      </div>

      {/* Active Spark Card */}
      <div className="p-5 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/50 space-y-3 relative group">
        <div className="flex items-center justify-between">
          {getCategoryBadge(currentSpark.category)}

          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            title="Copiar premissa"
          >
            {copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            <span>{copied ? 'Copiado!' : 'Copiar'}</span>
          </button>
        </div>

        <h4 className="text-base font-bold text-[var(--text-primary)]">
          {currentSpark.title}
        </h4>

        <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
          "{currentSpark.prompt}"
        </p>

        <div className="p-3 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] space-y-1">
          <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5 text-[11px] uppercase tracking-wider font-mono">
            <Compass size={12} className="text-[var(--accent)]" />
            <span>Como aplicar na sua narrativa:</span>
          </span>
          <p className="leading-relaxed">
            {currentSpark.application}
          </p>
        </div>
      </div>
    </div>
  );
};
