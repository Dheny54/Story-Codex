import React, { useState, useMemo } from 'react';
import { Search, Link as LinkIcon, Hash, Copy, Check, X, FileText, ArrowRight, CornerDownRight, ExternalLink } from 'lucide-react';
import { Entity, TagDef, CategoryDefinition } from '../types/codex';
import { CategoryIcon } from './CategoryIcon';
import { ModalPortal } from './ModalPortal';

export interface WikiLinkPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  allEntities?: Entity[];
  entities?: Entity[];
  categories?: CategoryDefinition[];
  tagDefs?: TagDef[];
  currentEntity?: Entity | null;
  currentEntityId?: string;
  onInsertLink?: (wikilink: string) => void;
  onSelectLink?: (wikilink: string) => void;
  onNavigateToEntity?: (id: string) => void;
}

export const WikiLinkPickerModal: React.FC<WikiLinkPickerModalProps> = ({
  isOpen,
  onClose,
  allEntities = [],
  entities,
  categories = [],
  tagDefs = [],
  currentEntity,
  currentEntityId,
  onInsertLink,
  onSelectLink,
  onNavigateToEntity
}) => {
  const safeEntities = useMemo(() => {
    return (allEntities && allEntities.length > 0 ? allEntities : entities) || [];
  }, [allEntities, entities]);

  const effectiveCurrentEntity = useMemo(() => {
    if (currentEntity) return currentEntity;
    if (currentEntityId) return safeEntities.find((e) => e.id === currentEntityId) || null;
    return null;
  }, [currentEntity, currentEntityId, safeEntities]);

  const [activeTab, setActiveTab] = useState<'all' | 'outbound' | 'backlinks'>('all');
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  // Extract outbound links from effectiveCurrentEntity
  const outboundLinks = useMemo(() => {
    if (!effectiveCurrentEntity) return [];
    const linkMap = new Map<string, { raw: string; label: string; targetEntity?: Entity }>();
    const regex = /\[\[([^\]]+)\]\]/g;

    const extractFromText = (text: string) => {
      let match;
      while ((match = regex.exec(text)) !== null) {
        const rawContent = match[1].trim();
        const parts = rawContent.split('|');
        const targetName = parts[0].trim();
        const displayLabel = parts.length > 1 ? parts[1].trim() : targetName;
        const found = safeEntities.find(
          (e) => e.name.toLowerCase() === targetName.toLowerCase()
        );
        linkMap.set(rawContent.toLowerCase(), {
          raw: `[[${rawContent}]]`,
          label: displayLabel,
          targetEntity: found
        });
      }
    };

    if (effectiveCurrentEntity.authorNotes) extractFromText(effectiveCurrentEntity.authorNotes);
    if (effectiveCurrentEntity.sections) {
      effectiveCurrentEntity.sections.forEach((sec) => {
        sec.fields.forEach((f) => {
          if (typeof f.value === 'string') {
            extractFromText(f.value);
          } else if (f.type === 'reference' && f.value) {
            const found = safeEntities.find((e) => e.id === f.value);
            if (found) {
              linkMap.set(found.name.toLowerCase(), {
                raw: `[[${found.name}]]`,
                label: found.name,
                targetEntity: found
              });
            }
          }
        });
      });
    }

    return Array.from(linkMap.values());
  }, [effectiveCurrentEntity, safeEntities]);

  // Extract backlinks: entities that mention effectiveCurrentEntity
  const backlinks = useMemo(() => {
    if (!effectiveCurrentEntity) return [];
    const currentName = effectiveCurrentEntity.name.toLowerCase().trim();
    if (!currentName) return [];

    const list: { entity: Entity; occurrencesCount: number }[] = [];

    safeEntities.forEach((ent) => {
      if (ent.id === effectiveCurrentEntity.id) return;
      let count = 0;
      const textToSearch = JSON.stringify(ent).toLowerCase();
      if (textToSearch.includes(`[[${currentName}`) || textToSearch.includes(`"${effectiveCurrentEntity.id}"`)) {
        count++;
        list.push({ entity: ent, occurrencesCount: count });
      }
    });

    return list;
  }, [effectiveCurrentEntity, safeEntities]);

  // Extract all distinct tags from entities and tagDefs
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    (tagDefs || []).forEach((t) => tagSet.add(t.name.startsWith('#') ? t.name : `#${t.name}`));
    safeEntities.forEach((e) => {
      if (e.tags) {
        e.tags.forEach((t) => tagSet.add(t.startsWith('#') ? t : `#${t}`));
      }
    });
    return Array.from(tagSet);
  }, [safeEntities, tagDefs]);

  // Filtered entities
  const filteredEntities = useMemo(() => {
    return safeEntities.filter((e) => {
      const matchSearch =
        !search.trim() ||
        e.name.toLowerCase().includes(search.toLowerCase()) ||
        (e.subtitle && e.subtitle.toLowerCase().includes(search.toLowerCase())) ||
        (e.type && e.type.toLowerCase().includes(search.toLowerCase()));

      const matchType = selectedType === 'all' || e.type === selectedType;
      return matchSearch && matchType;
    });
  }, [safeEntities, search, selectedType]);

  // Filtered tags
  const filteredTags = useMemo(() => {
    if (selectedType !== 'all' && selectedType !== 'tags') return [];
    return allTags.filter((t) => !search.trim() || t.toLowerCase().includes(search.toLowerCase()));
  }, [allTags, search, selectedType]);

  if (!isOpen) return null;

  const handleCopy = (linkText: string) => {
    navigator.clipboard.writeText(linkText);
    setCopiedLink(linkText);
    setTimeout(() => setCopiedLink(null), 2000);
  };

  const handleSelect = (linkText: string) => {
    const callback = onInsertLink || onSelectLink;
    if (callback) {
      callback(linkText);
      onClose();
    } else {
      handleCopy(linkText);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in">
      <div className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl w-full max-w-2xl max-h-[min(85dvh,calc(100dvh-1.5rem))] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-secondary)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center">
              <LinkIcon size={16} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Central de Links &amp; Referências
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {effectiveCurrentEntity
                  ? `Gerenciando conexões para "${effectiveCurrentEntity.name}"`
                  : 'Navegue, insira ou copie referências cruzadas e tags do universo'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--border-color)]/50 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mode Navigation Tabs */}
        <div className="flex items-center border-b border-[var(--border-color)] px-3 sm:px-4 bg-[var(--bg-surface)] text-xs font-semibold shrink-0 gap-3 sm:gap-4 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`py-2.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              activeTab === 'all'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText size={14} />
            <span>Todos os Registros ({safeEntities.length})</span>
          </button>

          {effectiveCurrentEntity && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('outbound')}
                className={`py-2.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'outbound'
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ArrowRight size={14} />
                <span>Links Desta Ficha ({outboundLinks.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('backlinks')}
                className={`py-2.5 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'backlinks'
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CornerDownRight size={14} />
                <span>Backlinks / Quem Cita ({backlinks.length})</span>
              </button>
            </>
          )}
        </div>

        {/* Tab 1: All Entities and Tags (Searchable and Filterable) */}
        {activeTab === 'all' && (
          <>
            {/* Search & Filter Bar */}
            <div className="p-3 border-b border-[var(--border-color)] space-y-2 bg-[var(--bg-surface)] shrink-0">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar por ficha, lugar, facção ou #tag..."
                  autoFocus
                  className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1 text-[11px] scrollbar-none">
                <button
                  type="button"
                  onClick={() => setSelectedType('all')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    selectedType === 'all'
                      ? 'bg-[var(--accent)] text-white font-bold'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Todos ({safeEntities.length + allTags.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedType('tags')}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1 ${
                    selectedType === 'tags'
                      ? 'bg-[var(--accent)] text-white font-bold'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Hash size={12} />
                  <span>Tags ({allTags.length})</span>
                </button>
                {categories.map((cat) => {
                  const count = safeEntities.filter((e) => e.type === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedType(cat.id)}
                      className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors flex items-center gap-1 ${
                        selectedType === cat.id
                          ? 'bg-[var(--accent)] text-white font-bold'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <CategoryIcon category={cat} size={12} />
                      <span>
                        {cat.name} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Results List */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
              {/* Tags section */}
              {filteredTags.length > 0 && (
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] mb-2 flex items-center gap-1">
                    <Hash size={12} />
                    <span>Tags Disponíveis ({filteredTags.length})</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {filteredTags.map((tag) => {
                      const tagLink = `[[${tag}]]`;
                      const isCopied = copiedLink === tagLink;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleSelect(tagLink)}
                          className="px-2.5 py-1 rounded-md bg-[var(--bg-secondary)] hover:bg-[var(--accent)]/15 border border-[var(--border-color)] hover:border-[var(--accent)] text-xs text-[var(--accent)] font-mono flex items-center gap-1.5 cursor-pointer transition-all group"
                          title="Clique para inserir ou copiar"
                        >
                          <span>{tag}</span>
                          {isCopied ? (
                            <Check size={12} className="text-green-500" />
                          ) : (
                            <Copy
                              size={11}
                              className="opacity-0 group-hover:opacity-100 text-[var(--text-muted)]"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Entities list */}
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] mb-2 flex items-center gap-1">
                  <FileText size={12} />
                  <span>Fichas &amp; Artigos ({filteredEntities.length})</span>
                </div>

                {filteredEntities.length === 0 && filteredTags.length === 0 ? (
                  <div className="text-center py-8 text-[var(--text-muted)] text-xs">
                    Nenhum link ou ficha encontrada para "{search}".
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {filteredEntities.map((ent) => {
                      const wikilink = `[[${ent.name}]]`;
                      const isCopied = copiedLink === wikilink;
                      const catDef = categories.find((c) => c.id === ent.type);

                      return (
                        <div
                          key={ent.id}
                          onClick={() => handleSelect(wikilink)}
                          className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] hover:border-[var(--accent)] cursor-pointer transition-all flex items-start justify-between gap-2 group"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              {catDef ? (
                                <CategoryIcon category={catDef} size={13} style={{ color: catDef.color }} />
                              ) : (
                                <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" />
                              )}
                              <span className="font-bold text-xs text-[var(--text-primary)] truncate group-hover:text-[var(--accent)]">
                                {ent.name}
                              </span>
                            </div>
                            {ent.subtitle && (
                              <div className="text-[10px] text-[var(--text-muted)] italic truncate pl-4">
                                {ent.subtitle}
                              </div>
                            )}
                            <div className="text-[10px] font-mono text-[var(--text-muted)] pl-4">
                              <code className="bg-[var(--border-color)]/30 px-1 py-0.2 rounded text-[var(--accent)]">
                                {wikilink}
                              </code>
                            </div>
                          </div>

                          <div className="shrink-0 pt-0.5 flex items-center gap-1">
                            {onNavigateToEntity && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigateToEntity(ent.id);
                                  onClose();
                                }}
                                className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10"
                                title="Abrir esta ficha"
                              >
                                <ExternalLink size={12} />
                              </button>
                            )}
                            {isCopied ? (
                              <span className="text-[10px] font-bold text-green-500 flex items-center gap-0.5">
                                <Check size={12} /> Copiado!
                              </span>
                            ) : (
                              <button
                                type="button"
                                className="p-1 rounded text-[var(--text-muted)] group-hover:text-[var(--accent)] group-hover:bg-[var(--accent)]/10 transition-colors"
                                title="Inserir ou Copiar link"
                              >
                                <Copy size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* Tab 2: Outbound links mentioned in currentEntity */}
        {activeTab === 'outbound' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              Estes são todos os links <code className="text-[var(--accent)]">[[...]]</code> citados no corpo deste artigo:
            </p>
            {outboundLinks.length === 0 ? (
              <div className="text-center py-8 text-xs text-[var(--text-muted)] italic">
                Nenhum link para outra ficha foi inserido neste artigo ainda. Digite [[ para adicionar referências.
              </div>
            ) : (
              <div className="space-y-2">
                {outboundLinks.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[var(--accent)] font-mono text-xs font-semibold">{item.raw}</span>
                      {item.targetEntity ? (
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded font-medium border"
                          style={{
                            backgroundColor: 'var(--semantic-success-bg)',
                            color: 'var(--semantic-success-fg)',
                            borderColor: 'var(--semantic-success-border)',
                          }}
                        >
                          Existe ({item.targetEntity.type})
                        </span>
                      ) : (
                        <span
                          className="text-[10px] px-1.5 py-0.2 rounded font-medium border"
                          style={{
                            backgroundColor: 'var(--semantic-warn-bg)',
                            color: 'var(--semantic-warn-fg)',
                            borderColor: 'var(--semantic-warn-border)',
                          }}
                        >
                          Não criada ainda
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.targetEntity && onNavigateToEntity && (
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateToEntity(item.targetEntity!.id);
                            onClose();
                          }}
                          className="px-2 py-1 rounded text-xs bg-[var(--accent)] text-white hover:opacity-90 cursor-pointer flex items-center gap-1"
                        >
                          <span>Abrir</span>
                          <ExternalLink size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopy(item.raw)}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        title="Copiar código do link"
                      >
                        <Copy size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Backlinks to currentEntity */}
        {activeTab === 'backlinks' && (
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            <p className="text-xs text-[var(--text-muted)]">
              Fichas e artigos que mencionam <strong>{effectiveCurrentEntity?.name}</strong>:
            </p>
            {backlinks.length === 0 ? (
              <div className="text-center py-8 text-xs text-[var(--text-muted)] italic">
                Nenhuma outra ficha menciona este artigo diretamente ainda.
              </div>
            ) : (
              <div className="space-y-2">
                {backlinks.map(({ entity: ent }) => (
                  <div
                    key={ent.id}
                    className="p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between gap-3 hover:border-[var(--accent)] transition-colors"
                  >
                    <div>
                      <div className="font-bold text-xs text-[var(--text-primary)]">{ent.name}</div>
                      <div className="text-[10px] text-[var(--text-muted)]">{ent.subtitle || ent.type}</div>
                    </div>
                    {onNavigateToEntity && (
                      <button
                        type="button"
                        onClick={() => {
                          onNavigateToEntity(ent.id);
                          onClose();
                        }}
                        className="px-2 py-1 rounded text-xs bg-[var(--bg-surface)] border border-[var(--border-color)] text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer flex items-center gap-1"
                      >
                        <span>Visitar Ficha</span>
                        <ExternalLink size={11} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="p-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between text-xs text-[var(--text-muted)] shrink-0">
          <span>
            Dica: Digite <kbd className="px-1 py-0.5 rounded bg-[var(--border-color)] font-mono text-[10px]">[[</kbd> ou <kbd className="px-1 py-0.5 rounded bg-[var(--border-color)] font-mono text-[10px]">#</kbd> para acionar o autocompletar ao escrever.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--border-color)] hover:bg-[var(--border-color)]/80 text-[var(--text-primary)] cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
