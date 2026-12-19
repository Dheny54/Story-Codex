import React, { useState, useRef } from 'react';
import {
  X,
  Plus,
  Edit2,
  Trash2,
  Upload,
  Sparkles,
  Check,
  Search,
  AlertTriangle,
  RotateCcw,
  Palette,
  Image as ImageIcon,
  Tag,
  ArrowUp,
  ArrowDown,
  GripVertical
} from 'lucide-react';
import { CategoryDefinition, Entity } from '../types/codex';
import { CategoryIcon } from './CategoryIcon';
import { ICON_CATALOG, CATEGORY_PALETTE, DEFAULT_CATEGORIES } from '../db/categoryData';
import { ModalPortal } from './ModalPortal';

interface CategoryManagerModalProps {
  categories: CategoryDefinition[];
  entities: Entity[];
  projectId: string;
  onClose: () => void;
  onSaveCategory: (category: CategoryDefinition) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onResetDefaultCategories: () => Promise<void>;
  onReorderCategories?: (newCategories: CategoryDefinition[]) => Promise<void> | void;
}

export const CategoryManagerModal: React.FC<CategoryManagerModalProps> = ({
  categories,
  entities,
  projectId,
  onClose,
  onSaveCategory,
  onDeleteCategory,
  onResetDefaultCategories,
  onReorderCategories
}) => {
  const [localCategories, setLocalCategories] = useState<CategoryDefinition[]>(categories);
  const [editingCat, setEditingCat] = useState<CategoryDefinition | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [draggedCatIndex, setDraggedCatIndex] = useState<number | null>(null);
  const [dragOverCatIndex, setDragOverCatIndex] = useState<number | null>(null);

  // Synchronize localCategories whenever parent categories update
  React.useEffect(() => {
    setLocalCategories(categories);
  }, [categories]);

  const handleMoveCategory = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= localCategories.length) return;

    const updated = [...localCategories];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);

    const reordered = updated.map((c, i) => ({ ...c, order: i + 1 }));
    setLocalCategories(reordered);
    if (onReorderCategories) {
      await onReorderCategories(reordered);
    }
    setSaveSuccessMessage('Ordem das categorias atualizada!');
    setTimeout(() => setSaveSuccessMessage(null), 3000);
  };

  const handleDropCategory = async (targetIndex: number) => {
    if (draggedCatIndex === null || draggedCatIndex === targetIndex) {
      setDraggedCatIndex(null);
      setDragOverCatIndex(null);
      return;
    }

    const updated = [...localCategories];
    const [moved] = updated.splice(draggedCatIndex, 1);
    updated.splice(targetIndex, 0, moved);

    const reordered = updated.map((c, i) => ({ ...c, order: i + 1 }));
    setLocalCategories(reordered);
    setDraggedCatIndex(null);
    setDragOverCatIndex(null);

    if (onReorderCategories) {
      await onReorderCategories(reordered);
    }
    setSaveSuccessMessage('Ordem das categorias atualizada!');
    setTimeout(() => setSaveSuccessMessage(null), 3000);
  };

  // Form State
  const [formName, setFormName] = useState('');
  const [formSingular, setFormSingular] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formColor, setFormColor] = useState('#3b82f6');
  const [formIconName, setFormIconName] = useState('Bookmark');
  const [formCustomIconUrl, setFormCustomIconUrl] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'ready' | 'import'>('ready');
  const [iconSearch, setIconSearch] = useState('');
  const [iconFilterCat, setIconFilterCat] = useState<string>('all');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalBodyRef = useRef<HTMLDivElement>(null);

  // Counts by category
  const countMap = React.useMemo(() => {
    const map: Record<string, number> = {};
    entities.forEach((e) => {
      const type = e.type || 'outros';
      map[type] = (map[type] || 0) + 1;
    });
    return map;
  }, [entities]);

  const handleStartCreate = () => {
    setIsCreating(true);
    setEditingCat(null);
    setFormName('');
    setFormSingular('');
    setFormDesc('');
    setFormColor('#3b82f6');
    setFormIconName('Bookmark');
    setFormCustomIconUrl('');
    setActiveTab('ready');
    setFormError(null);
    setTimeout(() => {
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  const handleStartEdit = (cat: CategoryDefinition) => {
    setIsCreating(false);
    setEditingCat(cat);
    setFormName(cat.name);
    setFormSingular(cat.singularName || '');
    setFormDesc(cat.description || '');
    setFormColor(cat.color || '#3b82f6');
    setFormIconName(cat.iconName || 'Bookmark');
    setFormCustomIconUrl(cat.customIconUrl || '');
    setActiveTab(cat.customIconUrl ? 'import' : 'ready');
    setFormError(null);
    setTimeout(() => {
      modalBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
  };

  const handleCancelForm = () => {
    setIsCreating(false);
    setEditingCat(null);
    setFormError(null);
  };

  // Upload image or SVG from local disk
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setFormError('O arquivo de ícone deve ter no máximo 2MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      setFormCustomIconUrl(result);
      setActiveTab('import');
      setFormError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setFormError('Informe o nome da categoria.');
      return;
    }

    setIsSubmitting(true);
    try {
      let catId = editingCat ? editingCat.id : '';
      if (!catId) {
        // Generate clean slug from name
        const cleanSlug = formName
          .toLowerCase()
          .trim()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]/g, '_')
          .replace(/_+/g, '_');
        catId = cleanSlug || `cat_${Date.now()}`;

        // Ensure unique
        if (categories.some((c) => c.id === catId)) {
          catId = `${catId}_${Date.now().toString().slice(-4)}`;
        }
      }

      // Preserve existing position/order so the category stays exactly in place!
      const currentList = localCategories.length > 0 ? localCategories : categories;
      const existingIdx = currentList.findIndex((c) => c.id === catId);
      const catOrder = existingIdx >= 0 ? (currentList[existingIdx].order ?? (existingIdx + 1)) : currentList.length + 1;

      const categoryToSave: CategoryDefinition = {
        id: catId,
        name: formName.trim(),
        singularName: formSingular.trim() || formName.trim(),
        description: formDesc.trim() || undefined,
        color: formColor,
        iconName: formCustomIconUrl ? undefined : formIconName,
        customIconUrl: formCustomIconUrl.trim() || undefined,
        isDefault: editingCat ? editingCat.isDefault : false,
        order: catOrder,
        projectId
      };

      // Instant optimistic local update - strictly preserves list index
      setLocalCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === categoryToSave.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = categoryToSave;
          return next;
        }
        return [...prev, categoryToSave];
      });

      await onSaveCategory(categoryToSave);
      setIsCreating(false);
      setEditingCat(null);
      setFormError(null);
      setSaveSuccessMessage(`Categoria "${categoryToSave.name}" salva com sucesso!`);
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: any) {
      setFormError(err.message || 'Erro ao salvar categoria.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter icon catalog
  const filteredIcons = React.useMemo(() => {
    return ICON_CATALOG.filter((item) => {
      const matchesSearch =
        !iconSearch.trim() ||
        item.name.toLowerCase().includes(iconSearch.toLowerCase()) ||
        item.label.toLowerCase().includes(iconSearch.toLowerCase());
      const matchesCategory = iconFilterCat === 'all' || item.category === iconFilterCat;
      return matchesSearch && matchesCategory;
    });
  }, [iconSearch, iconFilterCat]);

  const iconCategories = ['all', 'Pessoas', 'Lugares', 'Combate', 'Itens', 'Tempo', 'Conceitos'];

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
      <div className="codex-modal border w-full max-w-3xl max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-secondary)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
              <Tag size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                Gerenciador de Categorias do Universo
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Crie novas categorias personalizadas ou edite os nomes e ícones existentes deste projeto.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body Content */}
        <div ref={modalBodyRef} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Create or Edit Form */}
          {(isCreating || editingCat) ? (
            <form onSubmit={handleSubmit} className="border border-[var(--accent)]/40 bg-[var(--accent)]/5 rounded-xl p-5 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <div className="flex items-center gap-2">
                  <CategoryIcon
                    iconName={formIconName}
                    customIconUrl={formCustomIconUrl}
                    size={20}
                    className="text-[var(--accent)]"
                  />
                  <h3 className="font-bold text-sm text-[var(--text-primary)]">
                    {isCreating ? 'Criar Nova Categoria' : `Editar Categoria: ${editingCat?.name}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleCancelForm}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>

              {formError && (
                <div
                  className="p-3 border rounded-lg text-xs flex items-center gap-2"
                  style={{
                    backgroundColor: 'var(--semantic-danger-bg)',
                    borderColor: 'var(--semantic-danger-border)',
                    color: 'var(--semantic-danger-fg)',
                  }}
                >
                  <AlertTriangle size={16} />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Nome Plural */}
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                    Nome da Categoria (Exibição no Menu) *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ex: Personagens, Naves, Feitiços..."
                    required
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                {/* Nome Singular */}
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                    Nome no Singular (Para títulos de fichas)
                  </label>
                  <input
                    type="text"
                    value={formSingular}
                    onChange={(e) => setFormSingular(e.target.value)}
                    placeholder="Ex: Personagem, Nave, Feitiço..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Descrição */}
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-1">
                  Descrição / Finalidade Narrativa
                </label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Ex: Todas as embarcações espaciais e frotas estelares da coalizão."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>

              {/* Cor de Destaque */}
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 flex items-center gap-1.5">
                  <Palette size={14} className="text-[var(--text-muted)]" />
                  <span>Cor de Destaque & Etiquetas</span>
                </label>
                <div className="flex flex-wrap gap-2 items-center">
                  {CATEGORY_PALETTE.map((pal) => (
                    <button
                      key={pal.hex}
                      type="button"
                      onClick={() => setFormColor(pal.hex)}
                      style={{ backgroundColor: pal.hex }}
                      title={pal.name}
                      className={`w-7 h-7 rounded-full transition-transform cursor-pointer flex items-center justify-center text-white ${
                        formColor === pal.hex ? 'ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-surface)] scale-110' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      {formColor === pal.hex && <Check size={14} strokeWidth={3} />}
                    </button>
                  ))}
                  <div className="flex items-center gap-1 ml-2">
                    <input
                      type="color"
                      value={formColor}
                      onChange={(e) => setFormColor(e.target.value)}
                      className="w-8 h-8 rounded border-0 cursor-pointer p-0 bg-transparent"
                      title="Escolher cor personalizada"
                    />
                    <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase">{formColor}</span>
                  </div>
                </div>
              </div>

              {/* SELEÇÃO DE ÍCONE: PRONTOS OU IMPORTAR */}
              <div className="space-y-3 pt-2 border-t border-[var(--border-color)]">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--text-primary)]">
                    Ícone da Categoria
                  </label>
                  <div className="flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('ready');
                        setFormCustomIconUrl('');
                      }}
                      className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                        activeTab === 'ready' && !formCustomIconUrl
                          ? 'codex-btn-primary'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Ícones Prontos
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('import')}
                      className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer flex items-center gap-1 ${
                        activeTab === 'import' || formCustomIconUrl
                          ? 'codex-btn-primary'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Upload size={12} />
                      <span>Importar de Fora</span>
                    </button>
                  </div>
                </div>

                {/* Live Preview Box */}
                <div className="flex items-center gap-3 p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border border-[var(--border-color)]"
                    style={{ backgroundColor: `${formColor}20`, color: formColor }}
                  >
                    <CategoryIcon
                      iconName={formIconName}
                      customIconUrl={formCustomIconUrl}
                      size={22}
                      style={{ color: formColor }}
                    />
                  </div>
                  <div className="text-xs min-w-0 flex-1">
                    <div className="font-bold text-[var(--text-primary)] truncate">
                      {formName || 'Nome da Categoria'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-2">
                      <span>{formCustomIconUrl ? 'Ícone importado externamente' : `Ícone: ${formIconName}`}</span>
                      <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: formColor }} />
                    </div>
                  </div>
                  {formCustomIconUrl && (
                    <button
                      type="button"
                      onClick={() => setFormCustomIconUrl('')}
                      className="text-[11px] text-red-500 hover:underline cursor-pointer"
                    >
                      Remover importação
                    </button>
                  )}
                </div>

                {/* Sub-tab 1: Ready-made catalog */}
                {activeTab === 'ready' && !formCustomIconUrl && (
                  <div className="space-y-3 bg-[var(--bg-secondary)] p-3 rounded-lg border border-[var(--border-color)]">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Search size={14} className="absolute left-2.5 top-2.5 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={iconSearch}
                          onChange={(e) => setIconSearch(e.target.value)}
                          placeholder="Buscar ícone..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto pb-1 text-xs">
                        {iconCategories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setIconFilterCat(cat)}
                            className={`px-2.5 py-1 rounded-md text-xs capitalize whitespace-nowrap cursor-pointer transition-colors ${
                              iconFilterCat === cat
                                ? 'codex-btn-primary shadow-xs'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)]'
                            }`}
                          >
                            {cat === 'all' ? 'Todos' : cat}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-10 gap-2 max-h-48 overflow-y-auto p-1">
                      {filteredIcons.map((item) => (
                        <button
                          key={item.name}
                          type="button"
                          onClick={() => {
                            setFormIconName(item.name);
                            setFormCustomIconUrl('');
                          }}
                          title={`${item.label} (${item.name})`}
                          className={`p-2 rounded-lg flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                            formIconName === item.name && !formCustomIconUrl
                              ? 'codex-btn-primary shadow-xs scale-105'
                              : 'bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] border border-[var(--border-color)]'
                          }`}
                        >
                          <CategoryIcon iconName={item.name} size={18} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sub-tab 2: Import external icon (file or URL) */}
                {(activeTab === 'import' || formCustomIconUrl) && (
                  <div className="space-y-3 bg-[var(--bg-secondary)] p-4 rounded-lg border border-[var(--border-color)]">
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-[var(--text-primary)]">
                        Importar Arquivo de Imagem ou SVG do seu Computador
                      </label>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Envie um arquivo <strong>SVG</strong>, <strong>PNG</strong> ou <strong>JPG</strong> para usar como ícone da categoria. O arquivo é armazenado localmente no banco do projeto e funciona 100% offline.
                      </p>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="codex-btn-primary px-4 py-2 text-xs flex items-center gap-2 cursor-pointer shadow-xs"
                        >
                          <Upload size={14} />
                          <span>Selecionar Arquivo de Ícone...</span>
                        </button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/svg+xml,image/png,image/jpeg,image/webp"
                          onChange={handleFileUpload}
                          className="hidden"
                        />
                        {formCustomIconUrl && (
                          <span
                            className="text-xs font-medium flex items-center gap-1"
                            style={{ color: 'var(--semantic-success-fg)' }}
                          >
                            <Check size={14} />
                            <span>Ícone carregado com sucesso</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[var(--border-color)] space-y-1">
                      <label className="block text-xs font-medium text-[var(--text-muted)]">
                        Ou cole uma URL externa de imagem/ícone
                      </label>
                      <input
                        type="text"
                        value={formCustomIconUrl}
                        onChange={(e) => setFormCustomIconUrl(e.target.value)}
                        placeholder="https://exemplo.com/icone.svg ou data:image/png;base64,..."
                        className="w-full px-3 py-1.5 text-xs rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Form Buttons */}
              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-color)]">
                <button
                  type="button"
                  onClick={handleCancelForm}
                  className="px-3 py-1.5 text-xs rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer shadow-xs"
                >
                  {isSubmitting ? 'Salvando...' : isCreating ? 'Adicionar Categoria' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {saveSuccessMessage && (
                <div
                  className="p-3 rounded-lg border text-xs font-semibold flex items-center justify-between"
                  style={{
                    backgroundColor: 'var(--semantic-success-bg)',
                    borderColor: 'var(--semantic-success-border)',
                    color: 'var(--semantic-success-fg)',
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Check size={16} />
                    <span>{saveSuccessMessage}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSaveSuccessMessage(null)}
                    className="hover:opacity-80 cursor-pointer"
                    style={{ color: 'var(--semantic-success-fg)' }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--text-muted)]">
                  Total de <strong>{localCategories.length}</strong> categorias configuradas para este universo.
                </span>
                <button
                  type="button"
                  onClick={handleStartCreate}
                  className="codex-btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus size={14} />
                  <span>Nova Categoria</span>
                </button>
              </div>
            </>
          )}

          {/* Categories Table / List */}
          <div className="border border-[var(--border-color)] rounded-xl overflow-hidden bg-[var(--bg-surface)] shadow-2xs">
            <div className="divide-y divide-[var(--border-color)]">
              {localCategories.map((cat, catIdx) => {
                const count = countMap[cat.id] || 0;
                const isDragOver = dragOverCatIndex === catIdx;
                const isDragging = draggedCatIndex === catIdx;

                return (
                  <div
                    key={cat.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggedCatIndex(catIdx);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverCatIndex !== catIdx) {
                        setDragOverCatIndex(catIdx);
                      }
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        if (dragOverCatIndex === catIdx) setDragOverCatIndex(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropCategory(catIdx);
                    }}
                    onDragEnd={() => {
                      setDraggedCatIndex(null);
                      setDragOverCatIndex(null);
                    }}
                    className={`p-3.5 flex items-center justify-between gap-3 transition-colors ${
                      isDragging
                        ? 'opacity-40 bg-[var(--bg-secondary)]'
                        : isDragOver
                        ? 'bg-[var(--accent)]/10 border-t-2 border-b-2 border-[var(--accent)]'
                        : 'hover:bg-[var(--bg-secondary)]/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {/* Reorder Grip Handle */}
                      <div
                        className="cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 rounded transition-colors"
                        title="Arrastar para reordenar categorias"
                      >
                        <GripVertical size={16} />
                      </div>

                      {/* Up / Down Buttons */}
                      <div className="flex flex-col -space-y-0.5">
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(catIdx, 'up')}
                          disabled={catIdx === 0}
                          className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 disabled:hover:text-[var(--text-muted)] cursor-pointer disabled:cursor-not-allowed transition-colors"
                          title="Mover categoria para cima"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(catIdx, 'down')}
                          disabled={catIdx === localCategories.length - 1}
                          className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-20 disabled:hover:text-[var(--text-muted)] cursor-pointer disabled:cursor-not-allowed transition-colors"
                          title="Mover categoria para baixo"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </div>

                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-[var(--border-color)] shadow-2xs"
                        style={{ backgroundColor: `${cat.color || '#3b82f6'}15`, color: cat.color || '#3b82f6' }}
                      >
                        <CategoryIcon
                          category={cat}
                          size={18}
                          style={{ color: cat.color || '#3b82f6' }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-xs text-[var(--text-primary)] truncate">
                            {cat.name}
                          </span>
                          {cat.isDefault && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-[var(--border-color)] text-[var(--text-muted)] font-mono">
                              Padrão
                            </span>
                          )}
                          {cat.customIconUrl && (
                            <span
                              className="text-[10px] px-1.5 py-0.2 rounded font-mono flex items-center gap-0.5"
                              style={{
                                backgroundColor: 'var(--semantic-info-bg)',
                                color: 'var(--semantic-info-fg)',
                              }}
                            >
                              <ImageIcon size={10} />
                              <span>Ícone Próprio</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] truncate max-w-md">
                          {cat.description || (cat.singularName ? `Fichas do tipo ${cat.singularName}` : 'Categoria de fichas')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {/* Entity Count Badge */}
                      <span className="text-xs font-mono text-[var(--text-muted)] bg-[var(--bg-secondary)] px-2 py-0.5 rounded border border-[var(--border-color)]">
                        {count} {count === 1 ? 'ficha' : 'fichas'}
                      </span>

                      {/* Edit Button */}
                      <button
                        type="button"
                        onClick={() => handleStartEdit(cat)}
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] rounded cursor-pointer transition-colors"
                        title="Editar nome, ícone ou cor desta categoria"
                      >
                        <Edit2 size={14} />
                      </button>

                      {/* Delete Button (Only for non-default or with confirmation) */}
                      {confirmDeleteId === cat.id ? (
                        <div className="flex items-center gap-1 bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded text-xs">
                          <span className="text-red-500 text-[10px]">Excluir?</span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await onDeleteCategory(cat.id);
                                setLocalCategories((prev) => prev.filter((c) => c.id !== cat.id));
                                setConfirmDeleteId(null);
                                setSaveSuccessMessage(`Categoria "${cat.name}" excluída.`);
                                setTimeout(() => setSaveSuccessMessage(null), 3000);
                              } catch (err: any) {
                                setFormError(err?.message || 'Erro ao excluir categoria');
                              }
                            }}
                            className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[10px] hover:bg-red-500 cursor-pointer"
                          >
                            Sim
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-0.2 rounded text-[var(--text-muted)] text-[10px] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            Não
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(cat.id)}
                          className="p-1.5 text-[var(--text-muted)] hover:text-red-500 hover:bg-red-500/10 rounded cursor-pointer transition-colors"
                          title="Excluir categoria"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Reset Defaults button */}
          <div className="flex justify-between items-center pt-2">
            <button
              type="button"
              onClick={async () => {
                if (window.confirm('Deseja restaurar as categorias padrão do Story Codex? Categorias personalizadas serão mantidas.')) {
                  await onResetDefaultCategories();
                }
              }}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restaurar categorias padrão</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-[var(--border-color)] bg-[var(--bg-secondary)] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="codex-btn-primary px-4 py-1.5 text-xs cursor-pointer"
          >
            Concluir & Fechar
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
