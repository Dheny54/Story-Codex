import React, { useMemo, useState } from 'react';
import {
  Users,
  Link2,
  Plus,
  X,
  Search,
  Eye,
  Clapperboard,
  Calendar,
  Layers,
  StickyNote,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import {
  Chapter,
  Entity,
  StoryScene,
  TimelineEvent,
} from '../../../types/codex';
import { sanitizeCoverImageUrl } from '../../../utils/manuscriptUtils';

interface ChapterInspectorPanelProps {
  chapter: Chapter;
  entities: Entity[];
  scenes: StoryScene[];
  timeline: TimelineEvent[];
  onUpdateChapter: (updated: Chapter) => Promise<void> | void;
  onInspectEntity: (entity: Entity) => void;
  onUpdateSceneStatus?: (scene: StoryScene, status: StoryScene['status']) => void;
  onJumpToScenesTool?: () => void;
  readOnly?: boolean;
}

export const ChapterInspectorPanel: React.FC<ChapterInspectorPanelProps> = ({
  chapter,
  entities,
  scenes,
  timeline,
  onUpdateChapter,
  onInspectEntity,
  onUpdateSceneStatus,
  onJumpToScenesTool,
  readOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<'cast' | 'refs' | 'notes'>('cast');
  const effectiveTab = readOnly && activeTab === 'notes' ? 'cast' : activeTab;
  const [charSearch, setCharSearch] = useState('');
  const [refSearch, setRefSearch] = useState('');

  const characters = useMemo(
    () => entities.filter((e) => e.type === 'personagem'),
    [entities]
  );

  const nonCharacterEntities = useMemo(
    () => entities.filter((e) => e.type !== 'personagem'),
    [entities]
  );

  const entityMap = useMemo(() => {
    const map = new Map<string, Entity>();
    entities.forEach((e) => map.set(e.id, e));
    return map;
  }, [entities]);

  const linkedCharacters = useMemo(
    () =>
      (chapter.characterIds || [])
        .map((id) => entityMap.get(id))
        .filter((e): e is Entity => Boolean(e)),
    [chapter.characterIds, entityMap]
  );

  const availableCharacters = useMemo(() => {
    const linkedSet = new Set(chapter.characterIds || []);
    const q = charSearch.trim().toLowerCase();
    return characters.filter(
      (c) =>
        !linkedSet.has(c.id) &&
        (!q ||
          c.name.toLowerCase().includes(q) ||
          (c.subtitle || '').toLowerCase().includes(q))
    );
  }, [characters, chapter.characterIds, charSearch]);

  const linkedScenes = useMemo(
    () =>
      (chapter.references?.sceneIds || [])
        .map((id) => scenes.find((s) => s.id === id))
        .filter((s): s is StoryScene => Boolean(s)),
    [chapter.references?.sceneIds, scenes]
  );

  const availableScenes = useMemo(() => {
    const set = new Set(chapter.references?.sceneIds || []);
    const q = refSearch.trim().toLowerCase();
    return scenes.filter(
      (s) =>
        !set.has(s.id) &&
        (!q ||
          s.title.toLowerCase().includes(q) ||
          (s.summary || '').toLowerCase().includes(q))
    );
  }, [scenes, chapter.references?.sceneIds, refSearch]);

  const linkedEvents = useMemo(
    () =>
      (chapter.references?.timelineEventIds || [])
        .map((id) => timeline.find((ev) => ev.id === id))
        .filter((ev): ev is TimelineEvent => Boolean(ev)),
    [chapter.references?.timelineEventIds, timeline]
  );

  const availableEvents = useMemo(() => {
    const set = new Set(chapter.references?.timelineEventIds || []);
    const q = refSearch.trim().toLowerCase();
    return timeline.filter(
      (ev) =>
        !set.has(ev.id) &&
        (!q ||
          ev.title.toLowerCase().includes(q) ||
          (ev.dateDisplay || '').toLowerCase().includes(q))
    );
  }, [timeline, chapter.references?.timelineEventIds, refSearch]);

  const linkedElements = useMemo(
    () =>
      (chapter.references?.entityIds || [])
        .map((id) => entityMap.get(id))
        .filter((e): e is Entity => Boolean(e)),
    [chapter.references?.entityIds, entityMap]
  );

  const availableElements = useMemo(() => {
    const set = new Set(chapter.references?.entityIds || []);
    const q = refSearch.trim().toLowerCase();
    return nonCharacterEntities.filter(
      (e) =>
        !set.has(e.id) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.type.toLowerCase().includes(q))
    );
  }, [nonCharacterEntities, chapter.references?.entityIds, refSearch]);

  const toggleCharacter = (id: string, add: boolean) => {
    if (readOnly) return;
    const current = chapter.characterIds || [];
    const nextIds = add
      ? Array.from(new Set([...current, id]))
      : current.filter((cid) => cid !== id);
    onUpdateChapter({
      ...chapter,
      characterIds: nextIds,
      updatedAt: new Date().toISOString(),
    });
  };

  const toggleReference = (
    bucket: 'sceneIds' | 'timelineEventIds' | 'entityIds',
    id: string,
    add: boolean
  ) => {
    if (readOnly) return;
    const current = chapter.references || {
      sceneIds: [],
      timelineEventIds: [],
      entityIds: [],
    };
    const arr = current[bucket] || [];
    const nextBucket = add ? Array.from(new Set([...arr, id])) : arr.filter((x) => x !== id);
    onUpdateChapter({
      ...chapter,
      references: {
        ...current,
        [bucket]: nextBucket,
      },
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="flex flex-col h-full min-h-0 text-xs">
      {/* Sub-navigation Tabs */}
      <div className="px-2 py-2 border-b border-[var(--border-color)] flex items-center gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('cast')}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-md font-medium cursor-pointer ${
            effectiveTab === 'cast'
              ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Users size={13} />
          <span>Elenco ({linkedCharacters.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('refs')}
          className={`flex-1 flex items-center justify-center gap-1 py-1.5 rounded-md font-medium cursor-pointer ${
            effectiveTab === 'refs'
              ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-semibold'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Link2 size={13} />
          <span>
            Refs ({linkedScenes.length + linkedEvents.length + linkedElements.length})
          </span>
        </button>

        {!readOnly && (
          <button
            type="button"
            onClick={() => setActiveTab('notes')}
            className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
              effectiveTab === 'notes'
                ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            title="Notas privadas do capítulo"
          >
            <StickyNote size={13} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* TAB 1: ELENCO DO CAPÍTULO */}
        {effectiveTab === 'cast' && (
          <>
            <div className="space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Personagens presentes neste capítulo
              </div>
              {linkedCharacters.length === 0 ? (
                <div className="p-3 rounded-lg border border-dashed border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
                  Nenhum personagem vinculado a este capítulo.
                </div>
              ) : (
                <div className="space-y-2">
                  {linkedCharacters.map((char) => {
                    const safeImg = sanitizeCoverImageUrl(char.image);
                    return (
                      <div
                        key={char.id}
                        className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/35 flex items-start justify-between gap-2"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {safeImg ? (
                            <img
                              src={safeImg}
                              alt={char.name}
                              className="w-8 h-8 rounded-md object-cover border border-[var(--border-color)] shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] flex items-center justify-center font-bold text-[var(--accent)] shrink-0">
                              {char.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--text-primary)] truncate">
                              {char.name}
                            </div>
                            {char.subtitle && (
                              <div className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                                {char.subtitle}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => onInspectEntity(char)}
                              className="mt-1 text-[11px] text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye size={11} />
                              <span>Ver ficha</span>
                            </button>
                          </div>
                        </div>

                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => toggleCharacter(char.id, false)}
                            title="Remover do elenco do capítulo"
                            className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {!readOnly && (
              <div className="pt-2 border-t border-[var(--border-color)] space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Adicionar da Enciclopédia
              </div>
              <div className="relative">
                <Search
                  size={12}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                />
                <input
                  type="text"
                  value={charSearch}
                  onChange={(e) => setCharSearch(e.target.value)}
                  placeholder="Buscar personagem..."
                  className="w-full pl-7 pr-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1">
                {availableCharacters.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)] py-2">
                    {characters.length === 0
                      ? 'Cadastre personagens na enciclopédia do universo.'
                      : 'Nenhum personagem disponível para adicionar.'}
                  </p>
                ) : (
                  availableCharacters.map((char) => (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => toggleCharacter(char.id, true)}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[var(--bg-secondary)] text-left cursor-pointer"
                    >
                      <span className="truncate text-[var(--text-primary)]">{char.name}</span>
                      <Plus size={13} className="text-[var(--accent)] shrink-0" />
                    </button>
                  ))
                )}
              </div>
            </div>
            )}
          </>
        )}

        {/* TAB 2: REFERÊNCIAS NARRATIVAS */}
        {effectiveTab === 'refs' && (
          <div className="space-y-4">
            <div className="relative">
              <Search
                size={12}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={refSearch}
                onChange={(e) => setRefSearch(e.target.value)}
                placeholder="Filtrar cenas, cronologia ou elementos..."
                className="w-full pl-7 pr-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* 1. Cenas Planejadas */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                  <Clapperboard size={12} />
                  <span>Cenas Planejadas ({linkedScenes.length})</span>
                </span>
                {!readOnly && onJumpToScenesTool && (
                  <button
                    type="button"
                    onClick={onJumpToScenesTool}
                    className="text-[10px] text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <span>Planejamento</span>
                    <ExternalLink size={10} />
                  </button>
                )}
              </div>

              {linkedScenes.map((scene) => (
                <div
                  key={scene.id}
                  className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/35 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Cena #{scene.sceneNumber} — {scene.title}
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => toggleReference('sceneIds', scene.id, false)}
                        className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  {scene.summary && (
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {scene.summary}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] pt-1">
                    <span>Planejamento: {scene.status}</span>
                    {!readOnly && onUpdateSceneStatus && scene.status !== 'escrita' && scene.status !== 'finalizada' && (
                      <button
                        type="button"
                        onClick={() => onUpdateSceneStatus(scene, 'escrita')}
                        className="text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 size={10} />
                        <span>Marcar cena como escrita</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {!readOnly && availableScenes.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) toggleReference('sceneIds', e.target.value, true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                >
                  <option value="">+ Vincular cena planejada...</option>
                  {availableScenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      Cena #{s.sceneNumber} — {s.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 2. Eventos da Cronologia */}
            <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Calendar size={12} />
                <span>Eventos da Cronologia ({linkedEvents.length})</span>
              </div>

              {linkedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/35 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[var(--text-primary)]">{ev.title}</div>
                      {ev.dateDisplay && (
                        <div className="text-[10px] font-mono text-[var(--accent)]">
                          {ev.dateDisplay}
                        </div>
                      )}
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => toggleReference('timelineEventIds', ev.id, false)}
                        className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                  {ev.description && (
                    <p className="text-[11px] text-[var(--text-secondary)] line-clamp-3">
                      {ev.description}
                    </p>
                  )}
                </div>
              ))}

              {!readOnly && availableEvents.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) toggleReference('timelineEventIds', e.target.value, true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                >
                  <option value="">+ Vincular evento cronológico...</option>
                  {availableEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.dateDisplay ? `[${ev.dateDisplay}] ` : ''}
                      {ev.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* 3. Elementos da Enciclopédia */}
            <div className="pt-3 border-t border-[var(--border-color)] space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Layers size={12} />
                <span>Elementos da Enciclopédia ({linkedElements.length})</span>
              </div>

              {linkedElements.map((el) => (
                <div
                  key={el.id}
                  className="p-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/35 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)] truncate">
                      {el.name}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)] truncate">
                      {el.type}
                      {el.subtitle ? ` · ${el.subtitle}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onInspectEntity(el)}
                      title="Visualizar ficha"
                      className="p-1 text-[var(--accent)] cursor-pointer"
                    >
                      <Eye size={12} />
                    </button>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => toggleReference('entityIds', el.id, false)}
                        title="Remover referência"
                        className="p-1 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {!readOnly && availableElements.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) toggleReference('entityIds', e.target.value, true);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-secondary)]"
                >
                  <option value="">+ Vincular lugar, organização, objeto...</option>
                  {availableElements.map((el) => (
                    <option key={el.id} value={el.id}>
                      [{el.type}] {el.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: NOTAS PRIVADAS DO CAPÍTULO */}
        {!readOnly && effectiveTab === 'notes' && (
          <div className="space-y-2">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
              Notas privadas do capítulo
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Anotações de revisão ou lembretes exclusivos deste capítulo. Não aparecem na leitura nem nas exportações DOCX/PDF.
            </p>
            <textarea
              rows={10}
              value={chapter.authorNotes || ''}
              onChange={(e) =>
                onUpdateChapter({
                  ...chapter,
                  authorNotes: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              placeholder="Escreva lembretes, ajustes de ritmo ou continuidade deste capítulo..."
              className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        )}
      </div>
    </div>
  );
};
