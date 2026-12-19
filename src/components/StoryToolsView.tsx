import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  GitBranch,
  Swords,
  Clapperboard,
  ListOrdered,
  BookMarked,
  KeyRound,
  Plus,
  Trash2,
  Edit2,
  Users,
  Target,
  ShieldAlert,
  Flame,
  CheckCircle,
  ExternalLink,
  Sparkles,
  HelpCircle,
  Compass,
  LayoutDashboard,
  Check,
  ChevronRight,
  Filter,
  Library
} from 'lucide-react';
import {
  CharacterArc,
  CharacterMotivation,
  StoryConflict,
  StoryScene,
  StoryBeat,
  StorySpine,
  ForeshadowingClue,
  Entity,
  TimelineEvent,
  LiteraryWork,
  WorkPart,
  Chapter
} from '../types/codex';
import { StorySparksGenerator } from './story/StorySparksGenerator';
import { StoryScenesKanban } from './story/StoryScenesKanban';
import { StoryBeatSheet } from './story/StoryBeatSheet';
import { StorySpineVisualizer } from './story/StorySpineVisualizer';
import { StoryCluesTracker } from './story/StoryCluesTracker';
import { NarrativeLibraryView } from './story/library/NarrativeLibraryView';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import { ModalPortal } from './ModalPortal';

interface StoryToolsViewProps {
  projectId?: string;
  currentTab?: string;
  onChangeTab?: (tab: StoryToolTab) => void;
  entities: Entity[];
  timeline?: TimelineEvent[];
  arcs: CharacterArc[];
  motivations: CharacterMotivation[];
  conflicts: StoryConflict[];
  scenes: StoryScene[];
  beats: StoryBeat[];
  spine?: StorySpine;
  clues: ForeshadowingClue[];
  onSaveArc: (arc: CharacterArc) => void;
  onSaveMotivation: (motivation: CharacterMotivation) => void;
  onSaveConflict: (conflict: StoryConflict) => void;
  onDeleteConflict: (conflictId: string) => void;
  onSaveScene: (scene: StoryScene) => void;
  onDeleteScene: (sceneId: string) => void;
  onSaveBeat: (beat: StoryBeat) => void;
  onDeleteBeat: (beatId: string) => void;
  onSaveSpine: (spine: StorySpine) => void;
  onSaveClue: (clue: ForeshadowingClue) => void;
  onDeleteClue: (clueId: string) => void;
  onOpenEntity?: (entityId: string) => void;
  readOnly?: boolean;
  preloadedWorks?: LiteraryWork[];
  preloadedParts?: WorkPart[];
  preloadedChapters?: Chapter[];
  reloadToken?: number;
}

export type StoryToolTab =
  | 'overview'
  | 'library'
  | 'arcs'
  | 'conflicts'
  | 'scenes'
  | 'beats'
  | 'storySpine'
  | 'clues';

export const ALL_STORY_TOOL_TABS: readonly StoryToolTab[] = [
  'overview',
  'library',
  'arcs',
  'conflicts',
  'scenes',
  'beats',
  'storySpine',
  'clues',
] as const;

export function resolveStoryToolTab(tab?: string | null): StoryToolTab {
  if (tab && (ALL_STORY_TOOL_TABS as readonly string[]).includes(tab)) {
    return tab as StoryToolTab;
  }
  return 'arcs';
}

export const StoryToolsView: React.FC<StoryToolsViewProps> = ({
  projectId,
  currentTab = 'arcs',
  onChangeTab,
  entities = [],
  timeline = [],
  arcs = [],
  motivations = [],
  conflicts = [],
  scenes = [],
  beats = [],
  spine,
  clues = [],
  onSaveArc,
  onSaveMotivation,
  onSaveConflict,
  onDeleteConflict,
  onSaveScene,
  onDeleteScene,
  onSaveBeat,
  onDeleteBeat,
  onSaveSpine,
  onSaveClue,
  onDeleteClue,
  onOpenEntity = (_entityId: string) => {},
  readOnly = false,
  preloadedWorks,
  preloadedParts,
  preloadedChapters,
  reloadToken,
}) => {
  const [activeTab, setActiveTab] = useState<StoryToolTab>(() => resolveStoryToolTab(currentTab));
  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();

  useEffect(() => {
    if (currentTab && (ALL_STORY_TOOL_TABS as readonly string[]).includes(currentTab)) {
      setActiveTab(currentTab as StoryToolTab);
    }
  }, [currentTab]);

  const handleSwitchToolTab = (tab: StoryToolTab) => {
    setActiveTab(tab);
    onChangeTab?.(tab);
  };

  const characters = useMemo(() => entities.filter((e) => e.type === 'personagem'), [entities]);
  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    entities.forEach((e) => map.set(e.id, e));
    return map;
  }, [entities]);

  // Selected character for arcs & motivations
  const [selectedCharId, setSelectedCharId] = useState<string>('');

  useEffect(() => {
    if (!selectedCharId && characters.length > 0) {
      setSelectedCharId(characters[0].id);
    }
  }, [characters, selectedCharId]);

  const pid = projectId || entities[0]?.projectId || 'proj_default';

  // Active Arc & Motivation data
  const currentArc = useMemo(() => {
    return (
      (arcs || []).find((a) => a.characterEntityId === selectedCharId) || {
        id: `arc_${selectedCharId}`,
        projectId: pid,
        characterEntityId: selectedCharId,
        initialStatus: '',
        initialBelief: '',
        catalyst: '',
        initialChanges: '',
        escalation: '',
        crisis: '',
        choice: '',
        finalStatus: '',
        newBelief: '',
        relatedEventIds: []
      }
    );
  }, [arcs, selectedCharId, pid]);

  const currentMotivation = useMemo(() => {
    return (
      (motivations || []).find((m) => m.characterEntityId === selectedCharId) || {
        id: `mot_${selectedCharId}`,
        projectId: pid,
        characterEntityId: selectedCharId,
        want: '',
        whyWant: '',
        believedNeed: '',
        realNeed: '',
        obstacle: '',
        fearOfLoss: '',
        failureStakes: '',
        successStakes: ''
      }
    );
  }, [motivations, selectedCharId, pid]);

  // Local state for Arc & Motivation with debounce to prevent typing lag
  const [localArc, setLocalArc] = useState<CharacterArc>(currentArc);
  const [localMotivation, setLocalMotivation] = useState<CharacterMotivation>(currentMotivation);
  const [isSavingArc, setIsSavingArc] = useState(false);

  useEffect(() => {
    setLocalArc(currentArc);
  }, [currentArc]);

  useEffect(() => {
    setLocalMotivation(currentMotivation);
  }, [currentMotivation]);

  const arcTimerRef = useRef<NodeJS.Timeout | null>(null);
  const handleArcChange = (field: keyof CharacterArc, value: any) => {
    if (readOnly) return;
    const updated = { ...localArc, [field]: value };
    setLocalArc(updated);
    setIsSavingArc(true);

    if (arcTimerRef.current) clearTimeout(arcTimerRef.current);
    arcTimerRef.current = setTimeout(() => {
      onSaveArc(updated);
      setIsSavingArc(false);
    }, 600);
  };

  const motTimerRef = useRef<NodeJS.Timeout | null>(null);
  const handleMotivationChange = (field: keyof CharacterMotivation, value: any) => {
    if (readOnly) return;
    const updated = { ...localMotivation, [field]: value };
    setLocalMotivation(updated);
    setIsSavingArc(true);

    if (motTimerRef.current) clearTimeout(motTimerRef.current);
    motTimerRef.current = setTimeout(() => {
      onSaveMotivation(updated);
      setIsSavingArc(false);
    }, 600);
  };

  // Conflict modal state
  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [editingConflict, setEditingConflict] = useState<Partial<StoryConflict>>({});
  const [conflictFilterStatus, setConflictFilterStatus] = useState<string>('todos');

  const filteredConflicts = useMemo(() => {
    if (conflictFilterStatus === 'todos') return conflicts;
    return conflicts.filter((c) => c.status === conflictFilterStatus);
  }, [conflicts, conflictFilterStatus]);

  const handleOpenNewConflict = () => {
    if (readOnly) return;
    setEditingConflict({
      id: `conf_${Date.now()}`,
      projectId: pid,
      name: '',
      sideA: '',
      sideB: '',
      origin: '',
      stakes: '',
      status: 'planejado'
    });
    setConflictModalOpen(true);
  };

  const handleOpenEditConflict = (c: StoryConflict) => {
    if (readOnly) return;
    setEditingConflict({ ...c });
    setConflictModalOpen(true);
  };

  const handleSaveConflictModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!editingConflict.name?.trim()) {
      return;
    }
    onSaveConflict({
      id: editingConflict.id || `conf_${Date.now()}`,
      projectId: editingConflict.projectId || pid,
      name: editingConflict.name.trim(),
      sideA: editingConflict.sideA?.trim() || '',
      sideB: editingConflict.sideB?.trim() || '',
      sideAIds: editingConflict.sideAIds || [],
      sideBIds: editingConflict.sideBIds || [],
      origin: editingConflict.origin?.trim() || '',
      goalA: editingConflict.goalA || '',
      goalB: editingConflict.goalB || '',
      obstacles: editingConflict.obstacles || '',
      consequences: editingConflict.consequences || '',
      stakes: editingConflict.stakes?.trim() || '',
      status: editingConflict.status || 'planejado',
      resolution: editingConflict.resolution?.trim() || undefined
    });
    setConflictModalOpen(false);
  };

  // Active Spine state
  const activeSpine: StorySpine = spine || {
    id: `spine_${pid}`,
    projectId: pid,
    onceUponATime: '',
    everyDay: '',
    untilOneDay: '',
    becauseOfThat1: '',
    becauseOfThat2: '',
    becauseOfThat3: '',
    untilFinally: '',
    andEverSince: ''
  };

  const selectedCharacter = characters.find((c) => c.id === selectedCharId);

  // Compute arc stages completion
  const arcCompletion = useMemo(() => {
    const fields: (keyof CharacterArc)[] = [
      'initialStatus',
      'initialBelief',
      'catalyst',
      'initialChanges',
      'crisis',
      'choice',
      'finalStatus',
      'newBelief'
    ];
    const filled = fields.filter((f) => Boolean(String(localArc[f] || '').trim())).length;
    return Math.round((filled / fields.length) * 100);
  }, [localArc]);

  if (activeTab === 'library') {
    return (
      <NarrativeLibraryView
        projectId={pid}
        entities={entities}
        arcs={arcs}
        conflicts={conflicts}
        scenes={scenes}
        timeline={timeline}
        onUpdateScene={onSaveScene}
        onOpenEntity={onOpenEntity}
        onJumpToStoryTab={handleSwitchToolTab}
        readOnly={readOnly}
        preloadedWorks={preloadedWorks}
        preloadedParts={preloadedParts}
        preloadedChapters={preloadedChapters}
        reloadToken={reloadToken}
      />
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* CONTEÚDO DA FERRAMENTA ATIVA (navegação global centralizada na barra lateral Story Tools) */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Header */}
          <div className="border-b border-[var(--border-color)] pb-4">
            <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
              Oficina Narrativa &amp; Ideação
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold codex-theme-heading text-[var(--text-primary)] mt-0.5">
              Painel do Diretor &amp; Visão Geral da Trama
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Visão consolidada da saúde da sua narrativa, progresso dos arcos de personagens, cenas e faíscas criativas.
            </p>
          </div>

          {/* Quick Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div
              onClick={() => handleSwitchToolTab('arcs')}
              className="codex-card p-4 border hover:border-[var(--accent)] transition-all cursor-pointer space-y-1 group"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)] group-hover:text-[var(--accent)]">
                <GitBranch size={16} />
                <ChevronRight size={14} />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">
                {arcs.length}
              </div>
              <p className="text-xs text-[var(--text-muted)]">Arcos de Personagem</p>
            </div>

            <div
              onClick={() => handleSwitchToolTab('conflicts')}
              className="codex-card p-4 border hover:border-[var(--accent)] transition-all cursor-pointer space-y-1 group"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)] group-hover:text-[var(--accent)]">
                <Swords size={16} />
                <ChevronRight size={14} />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">
                {conflicts.length}
              </div>
              <p className="text-xs text-[var(--text-muted)]">Conflitos Ativos</p>
            </div>

            <div
              onClick={() => handleSwitchToolTab('scenes')}
              className="codex-card p-4 border hover:border-[var(--accent)] transition-all cursor-pointer space-y-1 group"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)] group-hover:text-[var(--accent)]">
                <Clapperboard size={16} />
                <ChevronRight size={14} />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">
                {scenes.length}
              </div>
              <p className="text-xs text-[var(--text-muted)]">Cenas no Roteiro</p>
            </div>

            <div
              onClick={() => handleSwitchToolTab('clues')}
              className="codex-card p-4 border hover:border-[var(--accent)] transition-all cursor-pointer space-y-1 group"
            >
              <div className="flex items-center justify-between text-[var(--text-muted)] group-hover:text-[var(--accent)]">
                <KeyRound size={16} />
                <ChevronRight size={14} />
              </div>
              <div className="text-2xl font-bold text-[var(--text-primary)]">
                {clues.length}
              </div>
              <p className="text-xs text-[var(--text-muted)]">Pistas &amp; Foreshadowing</p>
            </div>
          </div>

          {/* Embedded Story Sparks Generator */}
          {!readOnly && <StorySparksGenerator />}
        </div>
      )}

      {/* 3. TAB CONTENT: ARCOS DE PERSONAGEM & MOTIVAÇÃO */}
      {activeTab === 'arcs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
            <div>
              <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
                Engrenagem Psicológica & Dramática
              </div>
              <h1 className="text-2xl font-bold codex-theme-heading text-[var(--text-primary)] flex items-center gap-2">
                <GitBranch size={22} />
                <span>Arco de Personagem & Motivação</span>
              </h1>
            </div>

            {/* Character Selector with completion status */}
            <div className="flex items-center gap-3">
              {!readOnly && isSavingArc && (
                <span
                  className="text-xs font-mono animate-pulse flex items-center gap-1"
                  style={{ color: 'var(--semantic-warn-fg)' }}
                >
                  <span>Salvando...</span>
                </span>
              )}
              {!readOnly && !isSavingArc && (
                <span
                  className="text-xs font-mono flex items-center gap-1"
                  style={{ color: 'var(--semantic-success-fg)' }}
                >
                  <Check size={12} />
                  <span>Sincronizado</span>
                </span>
              )}

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[var(--text-muted)] font-medium">Personagem:</span>
                <select
                  value={selectedCharId}
                  onChange={(e) => setSelectedCharId(e.target.value)}
                  disabled={characters.length === 0}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold focus:outline-none disabled:opacity-50"
                >
                  {characters.length === 0 ? (
                    <option value="">Nenhum personagem cadastrado</option>
                  ) : (
                    characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </div>

          {characters.length === 0 ? (
            <div className="p-8 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] text-xs text-[var(--text-muted)] space-y-2">
              <Users size={24} className="mx-auto text-[var(--text-muted)] opacity-60" />
              <p className="font-semibold text-[var(--text-primary)]">Nenhum personagem cadastrado ainda</p>
              <p>Crie personagens na enciclopédia para mapear seus arcos dramáticos e psicologia.</p>
            </div>
          ) : (
            <>
              {/* Progress & Contrast Banner */}
              <div className="codex-panel p-5 border space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Progresso do Arco: {selectedCharacter?.name}
                    </span>
                    <span className="text-xs font-mono font-bold text-[var(--accent)]">
                      {arcCompletion}% Completo
                    </span>
                  </div>
                  {selectedCharacter && (
                    <button
                      type="button"
                      onClick={() => onOpenEntity(selectedCharacter.id)}
                      className="text-xs text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <span>Abrir Ficha de {selectedCharacter.name}</span>
                      <ExternalLink size={11} />
                    </button>
                  )}
                </div>

                {/* Progress bar */}
                <div className="w-full h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent)] transition-all duration-300"
                    style={{ width: `${arcCompletion}%` }}
                  />
                </div>
              </div>

              {/* Want vs Need (Engrenagem do Desejo vs Necessidade) */}
              <div className="codex-panel p-6 border space-y-5">
                <h2 className="text-xs font-mono uppercase tracking-widest text-[var(--text-muted)] border-b border-[var(--border-color)] pb-2 flex items-center gap-2">
                  <Target size={15} />
                  Engrenagem Narrativa: Desejo (Want) vs. Necessidade Real (Need)
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 space-y-2">
                    <label className="font-bold text-[var(--text-primary)] block">
                      O que ele Quer? (Objetivo Consciente / Want)
                    </label>
                    {readOnly ? (
                      <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                        {localMotivation.want || <span className="italic text-[var(--text-muted)]">Não preenchido.</span>}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        spellCheck={nativeSpellCheckAttr}
                        lang={spellcheckLangAttr}
                        value={localMotivation.want || ''}
                        onChange={(e) => handleMotivationChange('want', e.target.value)}
                        placeholder="Qual troféu, título, vingança ou objeto o personagem persegue ativamente?"
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                      />
                    )}
                  </div>

                  <div className="p-4 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 space-y-2">
                    <label className="font-bold text-[var(--accent)] block">
                      O que ele Realmente Precisa? (Evolução Moral / Need)
                    </label>
                    {readOnly ? (
                      <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                        {localMotivation.realNeed || <span className="italic text-[var(--text-muted)]">Não preenchido.</span>}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        spellCheck={nativeSpellCheckAttr}
                        lang={spellcheckLangAttr}
                        value={localMotivation.realNeed || ''}
                        onChange={(e) => handleMotivationChange('realNeed', e.target.value)}
                        placeholder="Qual lição espiritual ou renúncia ele precisa abraçar para se tornar completo?"
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                      />
                    )}
                  </div>

                  <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 space-y-2">
                    <label className="font-bold text-[var(--text-primary)] block">
                      O Medo Central / O que Teme Perder
                    </label>
                    {readOnly ? (
                      <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                        {localMotivation.fearOfLoss || <span className="italic text-[var(--text-muted)]">Não preenchido.</span>}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        spellCheck={nativeSpellCheckAttr}
                        lang={spellcheckLangAttr}
                        value={localMotivation.fearOfLoss || ''}
                        onChange={(e) => handleMotivationChange('fearOfLoss', e.target.value)}
                        placeholder="Qual perda o aterroriza tanto a ponto de fazê-lo se prender à mentira inicial?"
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                      />
                    )}
                  </div>

                  <div className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]/30 space-y-2">
                    <label className="font-bold text-[var(--text-primary)] block">
                      O que Está em Jogo? (Stakes de Fracasso vs Sucesso)
                    </label>
                    {readOnly ? (
                      <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                        {localMotivation.failureStakes || <span className="italic text-[var(--text-muted)]">Não preenchido.</span>}
                      </div>
                    ) : (
                      <textarea
                        rows={2}
                        spellCheck={nativeSpellCheckAttr}
                        lang={spellcheckLangAttr}
                        value={localMotivation.failureStakes || ''}
                        onChange={(e) => handleMotivationChange('failureStakes', e.target.value)}
                        placeholder="O que é irrevogavelmente destruído se o protagonista falhar?"
                        className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* 8-Stage Transformation Journey */}
              <div className="codex-panel p-6 border space-y-5">
                <h2 className="text-xs font-mono uppercase tracking-widest text-[var(--text-muted)] border-b border-[var(--border-color)] pb-2 flex items-center gap-2">
                  <Compass size={15} />
                  Jornada de Transformação em 8 Estágios
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[
                    {
                      key: 'initialStatus' as keyof CharacterArc,
                      title: '1. Estado Inicial (Mundo Comum)',
                      placeholder: 'Quem é o personagem no início da história?',
                      highlight: false,
                    },
                    {
                      key: 'initialBelief' as keyof CharacterArc,
                      title: '2. Crença Falha / Mentira Inicial (The Lie)',
                      placeholder: 'Qual ilusão ou princípio falho ele adota para se proteger do mundo?',
                      highlight: false,
                    },
                    {
                      key: 'catalyst' as keyof CharacterArc,
                      title: '3. Incidente Catalisador (Chamado)',
                      placeholder: 'O que destrói a normalidade e força o início da jornada?',
                      highlight: false,
                    },
                    {
                      key: 'initialChanges' as keyof CharacterArc,
                      title: '4. Primeiras Mudanças & Resistência',
                      placeholder: 'Como ele tenta agir nos novos termos sem abandonar sua mentira inicial?',
                      highlight: false,
                    },
                    {
                      key: 'crisis' as keyof CharacterArc,
                      title: '5. Ponto de Crise / Noite Escura da Alma',
                      placeholder: 'Quando a mentira falha por completo e tudo parece perdido?',
                      highlight: false,
                    },
                    {
                      key: 'choice' as keyof CharacterArc,
                      title: '6. Escolha Decisiva (O Clímax Pessoal)',
                      placeholder: 'Qual sacrifício ele faz ao escolher a verdade sobre o conforto?',
                      highlight: false,
                    },
                    {
                      key: 'finalStatus' as keyof CharacterArc,
                      title: '7. Estado Final (Novo Normal)',
                      placeholder: 'Como ele vive agora após o confronto?',
                      highlight: false,
                    },
                    {
                      key: 'newBelief' as keyof CharacterArc,
                      title: '8. Nova Crença / Verdade Conquistada',
                      placeholder: 'Qual a verdade madura que agora guia suas decisões?',
                      highlight: true,
                    },
                  ].map((stage) => (
                    <div
                      key={stage.key}
                      className={`p-4 rounded-xl border space-y-1.5 ${
                        stage.highlight
                          ? 'border-[var(--accent)]/30 bg-[var(--accent)]/5'
                          : 'border-[var(--border-color)] bg-[var(--bg-secondary)]/30'
                      }`}
                    >
                      <span
                        className={`text-[10px] font-mono font-bold uppercase tracking-wider ${
                          stage.highlight ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {stage.title}
                      </span>
                      {readOnly ? (
                        <div className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed whitespace-pre-wrap min-h-[3.25rem]">
                          {String(localArc[stage.key] || '') || (
                            <span className="italic text-[var(--text-muted)]">Não preenchido.</span>
                          )}
                        </div>
                      ) : (
                        <textarea
                          rows={2}
                          value={String(localArc[stage.key] || '')}
                          onChange={(e) => handleArcChange(stage.key, e.target.value)}
                          placeholder={stage.placeholder}
                          className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. TAB CONTENT: CONFLITOS & FORÇAS */}
      {activeTab === 'conflicts' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-color)] pb-4">
            <div>
              <div className="text-xs font-mono text-[var(--text-muted)] uppercase tracking-wider">
                Dinamismo Dramático
              </div>
              <h1 className="text-2xl font-bold codex-theme-heading text-[var(--text-primary)] flex items-center gap-2">
                <Swords size={22} />
                <span>Conflitos & Forças Antagônicas</span>
              </h1>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Confrontos entre personagens, facções, reinos ou crenças morais irreconciliáveis.
              </p>
            </div>

            {!readOnly && (
              <button
                type="button"
                onClick={handleOpenNewConflict}
                className="codex-btn-primary flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer shadow-xs"
              >
                <Plus size={14} />
                <span>Novo Conflito</span>
              </button>
            )}
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--text-muted)] font-medium">Filtrar por Status:</span>
            <div className="flex flex-wrap items-center gap-1 bg-[var(--bg-secondary)] p-1 rounded-lg border border-[var(--border-color)] max-w-full">
              {['todos', 'planejado', 'iniciado', 'escalando', 'climatico', 'resolvido'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setConflictFilterStatus(st)}
                  className={`px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer transition-colors ${
                    conflictFilterStatus === st
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-bold shadow-2xs'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {/* Conflicts Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredConflicts.length === 0 ? (
              <div className="md:col-span-2 p-10 text-center border-2 border-dashed border-[var(--border-color)] rounded-2xl bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
                {readOnly
                  ? 'Nenhum conflito disponível para os filtros selecionados.'
                  : 'Nenhum conflito registrado com o filtro selecionado. Clique em "+ Novo Conflito" para mapear os confrontos do seu mundo.'}
              </div>
            ) : (
              filteredConflicts.map((c) => (
                <div
                  key={c.id}
                  className="codex-card p-5 border space-y-3 group"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
                    <div>
                      <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-[var(--bg-secondary)] text-[var(--text-secondary)] border border-[var(--border-color)]">
                        {c.status}
                      </span>
                      <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)] mt-1.5">
                        {c.name}
                      </h3>
                    </div>

                    {!readOnly && (
                      <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => handleOpenEditConflict(c)}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          title="Editar conflito"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteConflict(c.id)}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                          title="Excluir conflito"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Side A vs Side B Confrontation */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div
                      className="p-3 rounded-xl border space-y-1"
                      style={{
                        backgroundColor: 'var(--semantic-info-bg)',
                        borderColor: 'var(--semantic-info-border)',
                      }}
                    >
                      <span
                        className="font-bold text-[10px] uppercase block"
                        style={{ color: 'var(--semantic-info-fg)' }}
                      >
                        Lado A (Força / Aliança)
                      </span>
                      <p className="text-[var(--text-primary)] font-medium">
                        {c.sideA || 'Não informado'}
                      </p>
                    </div>

                    <div
                      className="p-3 rounded-xl border space-y-1"
                      style={{
                        backgroundColor: 'var(--semantic-danger-bg)',
                        borderColor: 'var(--semantic-danger-border)',
                      }}
                    >
                      <span
                        className="font-bold text-[10px] uppercase block"
                        style={{ color: 'var(--semantic-danger-fg)' }}
                      >
                        Lado B (Força Oposta)
                      </span>
                      <p className="text-[var(--text-primary)] font-medium">
                        {c.sideB || 'Não informado'}
                      </p>
                    </div>
                  </div>

                  {c.origin && (
                    <div className="text-xs text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">Origem do Conflito:</strong> {c.origin}
                    </div>
                  )}

                  {c.stakes && (
                    <div className="text-xs text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">O que está em jogo:</strong> {c.stakes}
                    </div>
                  )}

                  {c.resolution && (
                    <div
                      className="p-2.5 rounded-xl border text-xs text-[var(--text-secondary)]"
                      style={{
                        backgroundColor: 'var(--semantic-success-bg)',
                        borderColor: 'var(--semantic-success-border)',
                      }}
                    >
                      <strong
                        className="block text-[10px] uppercase"
                        style={{ color: 'var(--semantic-success-fg)' }}
                      >
                        Resolução / Desfecho:
                      </strong>
                      <span>{c.resolution}</span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Modal for Conflict */}
          {!readOnly && conflictModalOpen && (
            <ModalPortal>
              <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
                <div className="codex-modal border max-w-lg w-full max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-6 space-y-4 my-auto animate-in fade-in zoom-in-95 duration-150">
                  <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)] border-b border-[var(--border-color)] pb-3">
                    {editingConflict.name ? 'Editar Conflito' : 'Novo Conflito'}
                  </h3>

                  <form onSubmit={handleSaveConflictModal} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                        Nome do Conflito *
                      </label>
                      <input
                        type="text"
                        required
                        value={editingConflict.name || ''}
                        onChange={(e) => setEditingConflict({ ...editingConflict, name: e.target.value })}
                        placeholder="Ex: A Disputa dos Portos do Norte, O Embargo da Órbita Baixa..."
                        className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                          Lado A
                        </label>
                        <input
                          type="text"
                          value={editingConflict.sideA || ''}
                          onChange={(e) => setEditingConflict({ ...editingConflict, sideA: e.target.value })}
                          placeholder="Ex: Liga dos Mercadores"
                          className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                          Lado B
                        </label>
                        <input
                          type="text"
                          value={editingConflict.sideB || ''}
                          onChange={(e) => setEditingConflict({ ...editingConflict, sideB: e.target.value })}
                          placeholder="Ex: Almirantado da Frota Livre"
                          className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                        />
                      </div>
                    </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      Status do Conflito
                    </label>
                    <select
                      value={editingConflict.status || 'planejado'}
                      onChange={(e) => setEditingConflict({ ...editingConflict, status: e.target.value as any })}
                      className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                    >
                      <option value="planejado">Planejado</option>
                      <option value="iniciado">Iniciado</option>
                      <option value="escalando">Escalando</option>
                      <option value="climatico">No Clímax</option>
                      <option value="resolvido">Resolvido</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      Origem do Conflito
                    </label>
                    <textarea
                      rows={2}
                      value={editingConflict.origin || ''}
                      onChange={(e) => setEditingConflict({ ...editingConflict, origin: e.target.value })}
                      placeholder="Qual evento passado ou discordância acendeu essa rivalidade?"
                      className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      O que está em jogo (Stakes)
                    </label>
                    <textarea
                      rows={2}
                      value={editingConflict.stakes || ''}
                      onChange={(e) => setEditingConflict({ ...editingConflict, stakes: e.target.value })}
                      placeholder="Quais as consequências para os povos ou personagens se um dos lados vencer?"
                      className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                      Resolução (se já houver)
                    </label>
                    <textarea
                      rows={2}
                      value={editingConflict.resolution || ''}
                      onChange={(e) => setEditingConflict({ ...editingConflict, resolution: e.target.value })}
                      placeholder="Como esse conflito se encerra?"
                      className="w-full px-3 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
                    <button
                      type="button"
                      onClick={() => setConflictModalOpen(false)}
                      className="px-3.5 py-1.5 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer shadow-xs"
                    >
                      Salvar Conflito
                    </button>
                  </div>
                  </form>
                </div>
              </div>
            </ModalPortal>
          )}
        </div>
      )}

      {/* 5. TAB CONTENT: CENAS & ROTEIRO */}
      {activeTab === 'scenes' && (
        <StoryScenesKanban
          scenes={scenes}
          entities={entities}
          onSaveScene={onSaveScene}
          onDeleteScene={onDeleteScene}
          onOpenEntity={onOpenEntity}
          readOnly={readOnly}
        />
      )}

      {/* 6. TAB CONTENT: STORY BEATS */}
      {activeTab === 'beats' && (
        <StoryBeatSheet
          beats={beats}
          entities={entities}
          onSaveBeat={onSaveBeat}
          onDeleteBeat={onDeleteBeat}
          onOpenEntity={onOpenEntity}
          readOnly={readOnly}
        />
      )}

      {/* 7. TAB CONTENT: THE STORY SPINE */}
      {activeTab === 'storySpine' && (
        <StorySpineVisualizer
          spine={activeSpine}
          onSaveSpine={onSaveSpine}
          readOnly={readOnly}
        />
      )}

      {/* 8. TAB CONTENT: PISTAS & FORESHADOWING */}
      {activeTab === 'clues' && (
        <StoryCluesTracker
          clues={clues}
          entities={entities}
          onSaveClue={onSaveClue}
          onDeleteClue={onDeleteClue}
          onOpenEntity={onOpenEntity}
          readOnly={readOnly}
        />
      )}
    </div>
  );
};
