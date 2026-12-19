import React, { useState } from 'react';
import { X, Plus, Trash2, Save, Link2, BookPlus } from 'lucide-react';
import { CatalogItem, CatalogRelation, CatalogStatus, Category } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { ModalPortal } from '../../../components/ModalPortal';

interface CatalogItemModalProps {
  item?: CatalogItem;
  onSave: (saved: CatalogItem) => void;
  onClose: () => void;
}

const ALL_CATEGORIES: { id: Category; label: string }[] = [
  { id: 'personagens', label: 'Personagens' },
  { id: 'sobrenomes', label: 'Sobrenomes' },
  { id: 'lugares', label: 'Lugares' },
  { id: 'nacoes', label: 'Nações e Regiões' },
  { id: 'astronomia', label: 'Astronomia' },
  { id: 'especies', label: 'Espécies' },
  { id: 'criaturas', label: 'Criaturas' },
  { id: 'organizacoes', label: 'Organizações' },
  { id: 'religioes', label: 'Religiões' },
  { id: 'livre', label: 'Criação Livre' },
];

export const CatalogItemModal: React.FC<CatalogItemModalProps> = ({ item, onSave, onClose }) => {
  const { catalog, profiles, onRegisterToCodex } = useNomen();

  const [name, setName] = useState(item?.name || '');
  const [category, setCategory] = useState<Category>(item?.category || 'personagens');
  const [subCategory, setSubCategory] = useState(item?.subCategory || 'Geral');
  const [linguisticOrigin, setLinguisticOrigin] = useState(item?.linguisticOrigin || profiles[0]?.name || 'Língua Comum');
  const [pronunciation, setPronunciation] = useState(item?.pronunciation || '');
  const [meaning, setMeaning] = useState(item?.meaning || '');
  const [description, setDescription] = useState(item?.description || '');
  const [status, setStatus] = useState<CatalogStatus>(item?.status || 'aprovado');
  const [isFavorite, setIsFavorite] = useState(item?.isFavorite || false);
  const [notes, setNotes] = useState(item?.notes || '');
  const [relations, setRelations] = useState<CatalogRelation[]>(item?.relations || []);

  // Form for new relation
  const [targetId, setTargetId] = useState('');
  const [relationType, setRelationType] = useState('Localizado em');

  const otherCatalogItems = catalog.filter((c) => c.id !== item?.id);

  const handleAddRelation = () => {
    if (!targetId) return;
    const targetItem = otherCatalogItems.find((c) => c.id === targetId);
    if (!targetItem) return;

    const newRel: CatalogRelation = {
      id: 'rel_' + Math.random().toString(36).substring(2, 9),
      targetId: targetItem.id,
      targetName: targetItem.name,
      targetCategory: targetItem.category,
      relationType,
    };

    setRelations([...relations, newRel]);
    setTargetId('');
  };

  const handleRemoveRelation = (id: string) => {
    setRelations(relations.filter((r) => r.id !== id));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const savedItem: CatalogItem = {
      id: item?.id || 'cat_' + Math.random().toString(36).substring(2, 9),
      name: name.trim(),
      category,
      subCategory: subCategory.trim(),
      linguisticOrigin: linguisticOrigin.trim(),
      pronunciation: pronunciation.trim(),
      meaning: meaning.trim(),
      description: description.trim(),
      status,
      isFavorite,
      notes: notes.trim(),
      createdAt: item?.createdAt || new Date().toISOString(),
      relations,
      metadata: item?.metadata || {},
    };

    onSave(savedItem);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-2xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[calc(100dvh-1.5rem)] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-[var(--border-color)] shrink-0">
          <div>
            <h3 className="text-xl font-semibold text-[var(--text-primary)] codex-theme-heading">
              {item ? `Editar Registro: ${item.name}` : 'Novo Registro no Catálogo'}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Defina metadados, status de aprovação e relacionamentos com outros elementos do universo.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Nome Principal *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {ALL_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Subcategoria / Função</label>
              <input
                type="text"
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Origem Linguística</label>
              <input
                type="text"
                value={linguisticOrigin}
                onChange={(e) => setLinguisticOrigin(e.target.value)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Pronúncia Fonética (AFI / IPA)</label>
              <input
                type="text"
                value={pronunciation}
                onChange={(e) => setPronunciation(e.target.value)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] font-mono focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-muted)] font-medium mb-1">Estado do Registro</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CatalogStatus)}
                className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="aprovado" className="bg-[var(--bg-surface)]">Aprovado pelo Autor</option>
                <option value="provisorio" className="bg-[var(--bg-surface)]">Provisório / Em Análise</option>
                <option value="arquivado" className="bg-[var(--bg-surface)]">Arquivado</option>
                <option value="descartado" className="bg-[var(--bg-surface)]">Descartado</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[var(--text-muted)] font-medium mb-1">
              Significado Pretendido (Sugestão Ficcional)
            </label>
            <input
              type="text"
              value={meaning}
              onChange={(e) => setMeaning(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-[var(--text-muted)] font-medium mb-1">Descrição e História</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div>
            <label className="block text-[var(--text-muted)] font-medium mb-1">Notas e Observações</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          {/* Relations Section */}
          <div className="pt-3 border-t border-[var(--border-color)]">
            <div className="flex items-center gap-1.5 text-xs font-semibold mb-2" style={{ color: 'var(--accent)' }}>
              <Link2 className="w-3.5 h-3.5" />
              <span>Vínculos e Relações Ontológicas (Opcional)</span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] mb-3">
              Relacione este elemento com outras entidades do catálogo (ex: vincular Cidade a Nação, Personagem a Família, Planeta a Sistema).
            </p>

            {/* Existing relations */}
            <div className="space-y-1.5 mb-3">
              {relations.map((rel) => (
                <div
                  key={rel.id}
                  className="p-2 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded flex items-center justify-between text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium" style={{ color: 'var(--accent)' }}>{rel.relationType}:</span>
                    <span className="text-[var(--text-primary)] font-semibold">{rel.targetName}</span>
                    <span className="text-[var(--text-muted)] text-[11px]">({rel.targetCategory})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveRelation(rel.id)}
                    className="text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] p-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {/* Add new relation */}
            {otherCatalogItems.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-[var(--bg-secondary)] p-2.5 rounded border border-[var(--border-color)]">
                <select
                  value={relationType}
                  onChange={(e) => setRelationType(e.target.value)}
                  className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1.5 text-[var(--text-primary)] text-xs"
                >
                  <option value="Localizado em" className="bg-[var(--bg-surface)]">Localizado em</option>
                  <option value="Membro da família" className="bg-[var(--bg-surface)]">Membro da família</option>
                  <option value="Governa" className="bg-[var(--bg-surface)]">Governa</option>
                  <option value="Venerado em" className="bg-[var(--bg-surface)]">Venerado em</option>
                  <option value="Orbita" className="bg-[var(--bg-surface)]">Orbita</option>
                  <option value="Aliado a" className="bg-[var(--bg-surface)]">Aliado a</option>
                  <option value="Pertence a" className="bg-[var(--bg-surface)]">Pertence a</option>
                </select>

                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="bg-[var(--bg-surface)] border border-[var(--border-color)] rounded px-2 py-1.5 text-[var(--text-primary)] text-xs"
                >
                  <option value="" className="bg-[var(--bg-surface)]">Selecione outro elemento do catálogo...</option>
                  {otherCatalogItems.map((c) => (
                    <option key={c.id} value={c.id} className="bg-[var(--bg-surface)]">
                      {c.name} ({c.category})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleAddRelation}
                  disabled={!targetId}
                  className="bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] disabled:opacity-40 text-[var(--text-primary)] rounded px-3 py-1.5 flex items-center justify-center gap-1 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Vincular</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[var(--border-color)] shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancelar
            </button>

            <div className="flex items-center gap-2">
              {onRegisterToCodex && (
                <button
                  type="button"
                  onClick={() => {
                    const currentItem: CatalogItem = {
                      id: item?.id || 'cat_' + Date.now(),
                      name,
                      category,
                      subCategory,
                      linguisticOrigin,
                      pronunciation,
                      meaning,
                      description,
                      notes,
                      status,
                      isFavorite,
                      relations,
                      createdAt: item?.createdAt || new Date().toISOString(),
                    };
                    onRegisterToCodex(currentItem);
                  }}
                  className="px-3.5 py-2 text-xs font-medium bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] border border-[var(--border-strong)] rounded-lg transition-all flex items-center gap-1.5"
                  title="Criar ficha desta entidade no Story Codex"
                >
                  <BookPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span>Cadastrar no Codex</span>
                </button>
              )}

              <button
                type="submit"
                className="codex-btn-primary px-5 py-2 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salvar Registro</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
};
