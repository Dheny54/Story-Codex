import React, { useState, useEffect } from 'react';
import {
  X,
  Check,
  RotateCcw,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  GripVertical,
  Eye,
  EyeOff,
  SlidersHorizontal,
  Layers,
  Sparkles
} from 'lucide-react';
import { Entity, EntityInfoboxConfig, InfoboxItemConfig, Relation } from '../types/codex';
import { getDefaultInfoboxConfig, resolveInfoboxConfig, getAllSectionFields } from '../utils/infoboxHelper';
import { renderWikiText } from '../utils/wikiLinks';
import { ModalPortal } from './ModalPortal';

interface InfoboxConfigModalProps {
  entity: Entity;
  allEntities?: Entity[];
  relations?: Relation[];
  isOpen: boolean;
  onClose: () => void;
  onSave: (config: EntityInfoboxConfig) => void;
}

export const InfoboxConfigModal: React.FC<InfoboxConfigModalProps> = ({
  entity,
  allEntities = [],
  relations = [],
  isOpen,
  onClose,
  onSave
}) => {
  const [currentConfig, setCurrentConfig] = useState<EntityInfoboxConfig>(() =>
    resolveInfoboxConfig(entity)
  );
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [selectedFieldToAdd, setSelectedFieldToAdd] = useState<string>('');
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Global safety listener: ensure drag states are ALWAYS cleared even if mouse drops outside
  useEffect(() => {
    const handleGlobalDragEnd = () => {
      setDraggedIdx(null);
      setDragOverIdx(null);
    };
    window.addEventListener('dragend', handleGlobalDragEnd);
    window.addEventListener('mouseup', handleGlobalDragEnd);
    return () => {
      window.removeEventListener('dragend', handleGlobalDragEnd);
      window.removeEventListener('mouseup', handleGlobalDragEnd);
    };
  }, []);

  if (!isOpen) return null;

  const availableSectionFields = getAllSectionFields(entity);
  const existingFieldIds = new Set(
    currentConfig.items
      .filter((i) => i.type === 'field' && i.fieldId)
      .map((i) => `${i.sectionId}_${i.fieldId}`)
  );

  const addableFields = availableSectionFields.filter(
    (f) => !existingFieldIds.has(`${f.sectionId}_${f.fieldId}`)
  );

  const handleResetToDefault = () => {
    setCurrentConfig(getDefaultInfoboxConfig(entity));
    setShowResetConfirm(false);
  };

  const handleToggleVisibility = (itemId: string) => {
    setCurrentConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, visible: !item.visible } : item
      )
    }));
  };

  const handleUpdateItemLabel = (itemId: string, newLabel: string) => {
    setCurrentConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, label: newLabel } : item
      )
    }));
  };

  const handleUpdateCustomValue = (itemId: string, newVal: string) => {
    setCurrentConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, customValue: newVal } : item
      )
    }));
  };

  const handleMoveItem = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= currentConfig.items.length) return;

    const newItems = [...currentConfig.items];
    const temp = newItems[index];
    newItems[index] = newItems[targetIdx];
    newItems[targetIdx] = temp;

    // re-normalize order
    const updated = newItems.map((it, idx) => ({ ...it, order: idx }));
    setCurrentConfig((prev) => ({ ...prev, items: updated }));
  };

  const handleDropItem = (targetIdx: number) => {
    if (
      draggedIdx === null ||
      draggedIdx === targetIdx ||
      targetIdx < 0 ||
      targetIdx >= currentConfig.items.length
    ) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }
    const newItems = [...currentConfig.items];
    const [moved] = newItems.splice(draggedIdx, 1);
    if (!moved) {
      setDraggedIdx(null);
      setDragOverIdx(null);
      return;
    }
    newItems.splice(targetIdx, 0, moved);

    const updated = newItems.map((it, idx) => ({ ...it, order: idx }));
    setCurrentConfig((prev) => ({ ...prev, items: updated }));
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const handleRemoveItem = (itemId: string) => {
    const newItems = currentConfig.items
      .filter((i) => i.id !== itemId)
      .map((it, idx) => ({ ...it, order: idx }));
    setCurrentConfig((prev) => ({ ...prev, items: newItems }));
  };

  const handleAddFieldToInfobox = () => {
    if (!selectedFieldToAdd) return;
    const [secId, fId] = selectedFieldToAdd.split(':::');
    const fieldDef = availableSectionFields.find(
      (f) => f.sectionId === secId && f.fieldId === fId
    );
    if (!fieldDef) return;

    const newItem: InfoboxItemConfig = {
      id: `field_${secId}_${fId}`,
      type: 'field',
      label: fieldDef.label,
      sectionId: secId,
      fieldId: fId,
      visible: true,
      order: currentConfig.items.length
    };

    setCurrentConfig((prev) => ({
      ...prev,
      items: [...prev.items, newItem]
    }));
    setSelectedFieldToAdd('');
  };

  const handleAddCustomRow = () => {
    const newItem: InfoboxItemConfig = {
      id: `custom_${Date.now()}`,
      type: 'custom',
      label: 'Novo Campo',
      customValue: '',
      visible: true,
      order: currentConfig.items.length
    };

    setCurrentConfig((prev) => ({
      ...prev,
      items: [...prev.items, newItem]
    }));
  };

  const handleSave = () => {
    onSave(currentConfig);
    onClose();
  };

  // Helper to get sample/actual value for live preview
  const getItemPreviewValue = (item: InfoboxItemConfig): string => {
    if (item.type === 'category') return entity.type || 'Personagem';
    if (item.type === 'status') return (entity.status || 'canonico').toUpperCase();
    if (item.type === 'custom') return item.customValue || '(Sem valor)';
    if (item.type === 'field') {
      const fieldDef = availableSectionFields.find(
        (f) => f.sectionId === item.sectionId && f.fieldId === item.fieldId
      );
      if (fieldDef && fieldDef.value !== undefined && fieldDef.value !== null && fieldDef.value !== '') {
        const valStr = typeof fieldDef.value === 'string' ? fieldDef.value.trim() : '';
        const target = allEntities.find((e) => e.id === valStr);
        if (target) return target.name;
        if (Array.isArray(fieldDef.value)) {
          return fieldDef.value.map((id) => allEntities.find((e) => e.id === id)?.name || id).join(', ');
        }
        return String(fieldDef.value);
      }
      return '(vazio)';
    }
    return '';
  };

  const relevantRelations = relations.filter(
    (r) => r.sourceEntityId === entity.id || r.targetEntityId === entity.id
  );

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-50 overflow-y-auto">
      <div className="codex-modal border rounded-xl max-w-5xl w-full overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)]">
        {/* Modal Header */}
        <div className="p-4 sm:px-6 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">
              <SlidersHorizontal size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)] codex-theme-heading">
                Personalizar Ficha Wikipédia (Infobox)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Escolha o que aparece, edite o nome dos títulos e ordene os itens na ficha lateral.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body: Two columns on desktop (Controls on Left, Live Preview on Right) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Configuration List */}
          <div className="lg:col-span-7 space-y-4">
            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)]">
              <div className="flex items-center gap-1.5">
                {showResetConfirm ? (
                  <div
                    className="flex items-center gap-1.5 border px-2.5 py-1 rounded text-xs"
                    style={{
                      backgroundColor: 'var(--semantic-warn-bg)',
                      borderColor: 'var(--semantic-warn-border)',
                    }}
                  >
                    <span
                      className="font-medium text-[11px]"
                      style={{ color: 'var(--semantic-warn-fg)' }}
                    >
                      Restaurar padrão?
                    </span>
                    <button
                      type="button"
                      onClick={handleResetToDefault}
                      className="px-2 py-0.5 rounded font-semibold text-[11px] hover:opacity-90 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--semantic-warn-fg)',
                        color: 'var(--bg-primary)',
                      }}
                    >
                      Sim
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowResetConfirm(false)}
                      className="px-2 py-0.5 rounded border border-[var(--border-color)] text-[var(--text-muted)] text-[11px] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Não
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowResetConfirm(true)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] transition-colors cursor-pointer"
                    title="Restaurar o pre-set padrão original da Wikipédia"
                  >
                    <RotateCcw size={13} />
                    <span>Pre-set Padrão</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddCustomRow}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-medium border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                  title="Adicionar linha personalizada livre na ficha"
                >
                  <Plus size={13} />
                  <span>+ Linha Livre</span>
                </button>
              </div>

              {/* Add Field from Section dropdown */}
              {addableFields.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={selectedFieldToAdd}
                    onChange={(e) => setSelectedFieldToAdd(e.target.value)}
                    className="px-2 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:outline-none max-w-[180px] truncate"
                  >
                    <option value="">+ Adicionar campo...</option>
                    {addableFields.map((f) => (
                      <option
                        key={`${f.sectionId}:::${f.fieldId}`}
                        value={`${f.sectionId}:::${f.fieldId}`}
                      >
                        {f.label} ({f.sectionTitle})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedFieldToAdd}
                    onClick={handleAddFieldToInfobox}
                    className="px-2 py-1 codex-btn-primary text-xs disabled:opacity-40 cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
              )}
            </div>

            {/* Infobox Header Title config */}
            <div className="flex items-center gap-2 p-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
              <span className="text-xs font-semibold text-[var(--text-muted)] font-mono whitespace-nowrap">
                Título do Topo:
              </span>
              <input
                type="text"
                value={currentConfig.title || ''}
                onChange={(e) =>
                  setCurrentConfig((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder={entity.name}
                className="flex-1 px-2 py-1 text-xs rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] font-serif font-bold focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {/* List of items */}
            <div className="space-y-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Itens e Ordem na Ficha Lateral ({currentConfig.items.length})
              </span>

              {currentConfig.items.map((item, idx) => {
                const isDragging = draggedIdx === idx;
                const isOver = dragOverIdx === idx;

                return (
                  <div
                    key={item.id}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('application/x-codex-infobox-item')) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverIdx !== idx) {
                          setDragOverIdx(idx);
                        }
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        if (dragOverIdx === idx) {
                          setDragOverIdx(null);
                        }
                      }
                    }}
                    onDrop={(e) => {
                      const rawIdx = e.dataTransfer.getData('application/x-codex-infobox-item');
                      if (rawIdx !== '') {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropItem(idx);
                      }
                    }}
                    className={`p-2.5 rounded-lg border bg-[var(--bg-surface)] flex items-center justify-between gap-2 transition-all select-none ${
                      isOver
                        ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/30 scale-[1.01]'
                        : item.visible
                        ? 'border-[var(--border-color)]'
                        : 'border-[var(--border-color)] opacity-70 bg-[var(--bg-secondary)]/40'
                    } ${isDragging ? 'opacity-30 border-dashed border-[var(--accent)]' : ''}`}
                  >
                    {/* Drag Handle & Order: draggable ONLY on this handle! */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        draggable={true}
                        onDragStart={(e) => {
                          e.stopPropagation();
                          e.dataTransfer.setData('application/x-codex-infobox-item', String(idx));
                          e.dataTransfer.effectAllowed = 'move';
                          setDraggedIdx(idx);
                        }}
                        onDragEnd={() => {
                          setDraggedIdx(null);
                          setDragOverIdx(null);
                        }}
                        className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-grab active:cursor-grabbing rounded hover:bg-[var(--bg-secondary)] transition-colors select-none"
                        title="Segure e arraste para mudar a ordem deste item"
                      >
                        <GripVertical size={14} />
                      </div>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] font-bold w-4 text-center select-none">
                        {idx + 1}
                      </span>
                    </div>

                    {/* Visibility Toggle Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleVisibility(item.id);
                      }}
                      className={`p-1.5 rounded transition-colors cursor-pointer shrink-0 ${
                        item.visible
                          ? ''
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]'
                      }`}
                      style={item.visible ? { color: 'var(--semantic-success-fg)' } : undefined}
                      title={item.visible ? 'Visível na ficha (clique para ocultar)' : 'Oculto na ficha (clique para exibir)'}
                    >
                      {item.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                    </button>

                    {/* Title / Label input */}
                    <div className="flex-1 min-w-0 flex items-center gap-2 select-text">
                      <input
                        type="text"
                        value={item.label}
                        onMouseDown={(e) => e.stopPropagation()}
                        onChange={(e) => handleUpdateItemLabel(item.id, e.target.value)}
                        placeholder="Nome do campo..."
                        className={`text-xs font-semibold px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] flex-1 min-w-[120px] ${
                          !item.visible ? 'line-through text-[var(--text-muted)]' : ''
                        }`}
                        title="Editar o título/nome com o qual este item aparece na ficha"
                      />

                      {/* Custom item value editor */}
                      {item.type === 'custom' && (
                        <input
                          type="text"
                          value={item.customValue || ''}
                          onMouseDown={(e) => e.stopPropagation()}
                          onChange={(e) => handleUpdateCustomValue(item.id, e.target.value)}
                          placeholder="Valor personalizado..."
                          className="text-xs px-2 py-1 rounded border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] flex-1 min-w-[100px]"
                        />
                      )}

                      {/* Type Badge */}
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)] whitespace-nowrap shrink-0 select-none">
                        {item.type === 'image'
                          ? 'Imagem'
                          : item.type === 'subtitle'
                          ? 'Legenda'
                          : item.type === 'category'
                          ? 'Categoria'
                          : item.type === 'status'
                          ? 'Status'
                          : item.type === 'relations'
                          ? 'Vínculos'
                          : item.type === 'tags'
                          ? 'Tags'
                          : item.type === 'custom'
                          ? 'Livre'
                          : 'Campo'}
                      </span>
                    </div>

                    {/* Controls: Up, Down, Delete */}
                    <div className="flex items-center gap-0.5 shrink-0 select-none">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveItem(idx, 'up');
                        }}
                        disabled={idx === 0}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 cursor-pointer hover:bg-[var(--bg-secondary)]"
                        title="Mover para cima"
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleMoveItem(idx, 'down');
                        }}
                        disabled={idx === currentConfig.items.length - 1}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 cursor-pointer hover:bg-[var(--bg-secondary)]"
                        title="Mover para baixo"
                      >
                        <ChevronDown size={14} />
                      </button>

                      {(item.type === 'field' || item.type === 'custom') && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveItem(item.id);
                          }}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-rose-500 cursor-pointer ml-1 hover:bg-rose-500/10 transition-colors"
                          title="Remover este item da ficha"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Real-time Live Preview (Exact replica of Wikipedia Infobox) */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Sparkles size={13} className="text-[var(--accent)]" />
                <span>Prévia em Tempo Real da Ficha</span>
              </span>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">
                {currentConfig.items.filter((i) => i.visible).length} visíveis
              </span>
            </div>

            {/* Live Infobox Preview Box */}
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden shadow-md text-xs sticky top-2">
              {/* Infobox Header */}
              <div className="p-2.5 text-center font-bold font-serif text-sm bg-[var(--border-color)]/30 border-b border-[var(--border-color)] text-[var(--text-primary)]">
                {currentConfig.title || entity.name}
              </div>

              {/* Loop over visible items in order */}
              <div className="divide-y divide-[var(--border-color)]">
                {currentConfig.items
                  .filter((item) => item.visible)
                  .map((item) => {
                    if (item.type === 'image') {
                      if (!entity.image) {
                        return (
                          <div
                            key={item.id}
                            className="p-3 text-center text-[11px] text-[var(--text-muted)] italic bg-[var(--bg-surface)]"
                          >
                            [Sem imagem cadastrada]
                          </div>
                        );
                      }
                      return (
                        <div
                          key={item.id}
                          className="p-2.5 border-b border-[var(--border-color)] bg-[var(--bg-surface)] text-center"
                        >
                          <img
                            src={entity.image}
                            alt={entity.name}
                            className="w-full h-auto max-h-48 object-cover rounded border border-[var(--border-color)] shadow-2xs mx-auto"
                          />
                        </div>
                      );
                    }

                    if (item.type === 'subtitle') {
                      if (!entity.subtitle) return null;
                      return (
                        <div
                          key={item.id}
                          className="px-3 py-1.5 text-center text-[11px] font-serif italic text-[var(--text-muted)] bg-[var(--bg-surface)]"
                        >
                          {entity.subtitle}
                        </div>
                      );
                    }

                    if (item.type === 'relations') {
                      return (
                        <div key={item.id} className="p-3 bg-[var(--bg-surface)]">
                          <span className="font-semibold text-[11px] text-[var(--text-muted)] block mb-1.5">
                            {item.label} ({relevantRelations.length}):
                          </span>
                          {relevantRelations.length === 0 ? (
                            <span className="text-[10px] text-[var(--text-muted)] italic">
                              Nenhum vínculo registrado
                            </span>
                          ) : (
                            <div className="space-y-1">
                              {relevantRelations.slice(0, 3).map((r) => {
                                const targetId =
                                  r.sourceEntityId === entity.id
                                    ? r.targetEntityId
                                    : r.sourceEntityId;
                                const target = allEntities.find((e) => e.id === targetId);
                                return (
                                  <div
                                    key={r.id}
                                    className="flex items-center justify-between text-[11px] p-1 rounded bg-[var(--bg-secondary)]"
                                  >
                                    <span className="font-medium text-[var(--accent)] truncate">
                                      {target?.name || 'Entidade'}
                                    </span>
                                    <span className="text-[10px] text-[var(--text-muted)] capitalize shrink-0 ml-1">
                                      ({r.type})
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    }

                    if (item.type === 'tags') {
                      return (
                        <div key={item.id} className="p-3 bg-[var(--bg-secondary)]">
                          <span className="font-semibold text-[11px] text-[var(--text-muted)] block mb-1.5">
                            {item.label}:
                          </span>
                          {(entity.tags || []).length === 0 ? (
                            <span className="text-[10px] text-[var(--text-muted)] italic">
                              Sem tags
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {entity.tags.map((t) => (
                                <span
                                  key={t}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--accent)]/20 text-[var(--accent)] border border-[var(--accent)]/30"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    }

                    // Key-value rows (category, status, field, custom)
                    const val = getItemPreviewValue(item);
                    return (
                      <div
                        key={item.id}
                        className="flex items-baseline justify-between px-3 py-2 text-[11px] gap-2"
                      >
                        <span className="font-semibold text-[var(--text-muted)] shrink-0">
                          {item.label}:
                        </span>
                        <span className="font-medium text-[var(--text-primary)] text-right truncate">
                          {renderWikiText(val, { allEntities })}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:px-6 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex items-center gap-1.5 px-4 py-2 codex-btn-primary text-xs cursor-pointer"
          >
            <Check size={14} />
            <span>Salvar Configuração</span>
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
