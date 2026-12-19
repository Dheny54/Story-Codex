import React, { useState, useRef } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Search,
  Filter,
  Download,
  Upload,
  Plus,
  Trash2,
  Edit3,
  Copy,
  Check,
  Volume2,
  RefreshCw,
  FolderOpen,
  Link2,
  BookPlus,
  ArrowLeft,
} from 'lucide-react';
import { CatalogItem, CatalogStatus, Category } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { speakName } from '../../utils/audioSynthesis';
import { CatalogItemModal } from './CatalogItemModal';
import { VariationsModal } from '../common/VariationsModal';

export const CatalogView: React.FC = () => {
  const {
    catalog,
    addToCatalog,
    updateCatalogItem,
    deleteCatalogItem,
    toggleFavoriteCatalogItem,
    setCatalogItemStatus,
    exportCatalogCSV,
    importCatalogCSV,
    exportFullJSON,
    showNotification,
    onRegisterToCodex,
    setActiveSection,
  } = useNomen();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('todos');
  const [selectedStatus, setSelectedStatus] = useState<string>('todos');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [isCreatingManual, setIsCreatingManual] = useState(false);
  const [variationsTarget, setVariationsTarget] = useState<CatalogItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const csvInputRef = useRef<HTMLInputElement>(null);

  const handleImportCSVFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      const res = importCatalogCSV(text);
      if (res.success) {
        showNotification(res.message, 'success');
      } else {
        showNotification(res.message, 'error');
      }
    };
    reader.onerror = () => {
      showNotification('Não foi possível ler o arquivo selecionado.', 'error');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Filter items
  const filteredItems = catalog.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.linguisticOrigin.toLowerCase().includes(search.toLowerCase()) ||
      item.meaning.toLowerCase().includes(search.toLowerCase()) ||
      item.notes.toLowerCase().includes(search.toLowerCase()) ||
      item.subCategory?.toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;
    if (selectedCategory !== 'todos' && item.category !== selectedCategory) return false;
    if (selectedStatus !== 'todos' && item.status !== selectedStatus) return false;
    if (onlyFavorites && !item.isFavorite) return false;

    return true;
  });

  const handleCopyText = (item: CatalogItem) => {
    const fullText = `[NOMEN — ${item.category.toUpperCase()}]\nNome: ${item.name}\nOrigem: ${item.linguisticOrigin}\nPronúncia: ${item.pronunciation || 'N/A'}\nSignificado ficcional: ${item.meaning || 'N/A'}\nEstado: ${item.status}\nNotas: ${item.notes || 'N/A'}`;
    navigator.clipboard.writeText(fullText);
    setCopiedId(item.id);
    showNotification(`Ficha de "${item.name}" copiada em texto formatado!`, 'info');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDownloadCSV = () => {
    const csv = exportCatalogCSV();
    if (!csv) {
      showNotification('O catálogo está vazio.', 'error');
      return;
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nomen_catalogo_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('Catálogo exportado em CSV com sucesso!', 'success');
  };

  const handleDownloadJSON = () => {
    const jsonStr = exportFullJSON();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `nomen_completo_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showNotification('Backup completo em JSON exportado!', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Botão de Retorno e Breadcrumbs */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveSection('gerador')}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)] hover:border-[var(--border-strong)] transition-all shadow-xs cursor-pointer"
          title="Retornar à visão geral das categorias"
        >
          <ArrowLeft className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
          <span>← Voltar às Categorias</span>
        </button>

        <div className="text-xs text-[var(--text-muted)] hidden sm:flex items-center gap-1.5 font-mono">
          <span className="cursor-pointer hover:text-[var(--text-primary)]" onClick={() => setActiveSection('gerador')}>NOMEN</span>
          <span>/</span>
          <span>Ferramentas</span>
          <span>/</span>
          <span className="text-[var(--text-primary)] font-semibold">Meu Catálogo</span>
        </div>
      </div>

      {/* Top Banner */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium mb-1" style={{ color: 'var(--accent)' }}>
              <span>ACERVO ONTOLÓGICO</span>
              <span aria-hidden="true" className="opacity-50">·</span>
              <span>CATÁLOGO PESSOAL DO AUTOR</span>
            </div>
            <h2 className="text-2xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              Meu Catálogo de Nomes
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-3xl leading-relaxed">
              Registros salvos, aprovados e vinculados do seu universo ficcional. Os dados são preservados com segurança no navegador sem exigir criação de conta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsCreatingManual(true)}
              className="codex-btn-primary px-4 py-2 text-xs font-semibold rounded-lg shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Registro Manual</span>
            </button>

            {/* Hidden file input for CSV import */}
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,.txt"
              onChange={handleImportCSVFile}
              className="hidden"
            />

            <button
              onClick={() => csvInputRef.current?.click()}
              className="px-3 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-surface)] bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5"
              title="Importar catálogo a partir de planilha CSV"
            >
              <Upload className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>Importar CSV</span>
            </button>

            <button
              onClick={handleDownloadCSV}
              className="px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5"
              title="Exportar planilha CSV do catálogo"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV</span>
            </button>

            <button
              onClick={handleDownloadJSON}
              className="px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg transition-colors flex items-center gap-1.5"
              title="Exportar backup completo em JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar JSON</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="codex-panel bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-4 space-y-3 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Search box */}
          <div className="md:col-span-5 relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar registros por nome, origem, notas, relações..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md pl-9 pr-3 py-2 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-hidden focus:border-[var(--accent)]"
            />
          </div>

          {/* Category Filter */}
          <div className="md:col-span-3">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="todos" className="bg-[var(--bg-surface)]">Todas as Categorias</option>
              <option value="personagens" className="bg-[var(--bg-surface)]">Personagens</option>
              <option value="sobrenomes" className="bg-[var(--bg-surface)]">Sobrenomes</option>
              <option value="lugares" className="bg-[var(--bg-surface)]">Lugares</option>
              <option value="nacoes" className="bg-[var(--bg-surface)]">Nações e Regiões</option>
              <option value="astronomia" className="bg-[var(--bg-surface)]">Astronomia</option>
              <option value="especies" className="bg-[var(--bg-surface)]">Espécies</option>
              <option value="criaturas" className="bg-[var(--bg-surface)]">Criaturas</option>
              <option value="organizacoes" className="bg-[var(--bg-surface)]">Organizações</option>
              <option value="religioes" className="bg-[var(--bg-surface)]">Religiões</option>
              <option value="livre" className="bg-[var(--bg-surface)]">Criação Livre</option>
            </select>
          </div>

          {/* Status Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-md px-3 py-2 text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="todos" className="bg-[var(--bg-surface)]">Todos os Estados</option>
              <option value="aprovado" className="bg-[var(--bg-surface)]">Aprovados</option>
              <option value="provisorio" className="bg-[var(--bg-surface)]">Provisórios</option>
              <option value="arquivado" className="bg-[var(--bg-surface)]">Arquivados</option>
              <option value="descartado" className="bg-[var(--bg-surface)]">Descartados</option>
            </select>
          </div>

          {/* Favorites Toggle */}
          <div className="md:col-span-2 flex items-center justify-end">
            <button
              type="button"
              onClick={() => setOnlyFavorites(!onlyFavorites)}
              className={`w-full py-2 px-3 rounded border text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                onlyFavorites
                  ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border-[var(--border-strong)]'
                  : 'bg-[var(--bg-secondary)] text-[var(--text-muted)] border-[var(--border-color)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" style={{ color: onlyFavorites ? 'var(--accent)' : 'inherit' }} />
              <span>Apenas Favoritos</span>
            </button>
          </div>
        </div>
      </div>

      {/* Catalog Table / Cards List */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span>
            Registros encontrados (<strong className="text-[var(--text-primary)]">{filteredItems.length}</strong> de {catalog.length})
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const isPlaying = false;

            return (
              <div
                key={item.id}
                className="codex-card bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg p-5 flex flex-col justify-between hover:border-[var(--border-strong)] transition-all shadow-xs"
              >
                <div>
                  {/* Top unboxed metadata line */}
                  <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold uppercase tracking-wider text-[11px]" style={{ color: 'var(--accent)' }}>
                        {item.category.toUpperCase()}
                      </span>
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span>{item.subCategory || 'Geral'}</span>
                      <span aria-hidden="true" className="opacity-50">·</span>
                      <span className="font-medium text-[var(--text-secondary)]">{item.linguisticOrigin}</span>
                    </div>

                    <button
                      onClick={() => toggleFavoriteCatalogItem(item.id)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
                      title={item.isFavorite ? 'Desfavoritar' : 'Favoritar'}
                    >
                      {item.isFavorite ? (
                        <BookmarkCheck className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* Primary Name Display */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-xl font-semibold text-[var(--text-primary)] codex-theme-heading">
                      {item.name}
                    </h3>
                    <button
                      onClick={() => speakName(item.name)}
                      title="Ouvir pronúncia aproximada"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* IPA Transcription */}
                  {item.pronunciation && (
                    <div className="text-xs text-[var(--text-secondary)] font-mono mb-2">
                      IPA: {item.pronunciation}
                    </div>
                  )}

                  {/* Meaning */}
                  {item.meaning && (
                    <p className="text-xs text-[var(--text-secondary)] italic font-editorial leading-relaxed mb-2">
                      {item.meaning}
                    </p>
                  )}

                  {/* Description */}
                  {item.description && (
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed mb-3">
                      {item.description}
                    </p>
                  )}

                  {/* Relations Link List */}
                  {item.relations && item.relations.length > 0 && (
                    <div className="mb-3 p-2 bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded text-xs space-y-1">
                      <div className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 uppercase tracking-wider font-medium">
                        <Link2 className="w-3 h-3" style={{ color: 'var(--accent)' }} />
                        <span>Relações Ontológicas:</span>
                      </div>
                      {item.relations.map((r) => (
                        <div key={r.id} className="text-[var(--text-secondary)] flex items-center gap-1.5">
                          <span style={{ color: 'var(--accent)' }}>{r.relationType}:</span>
                          <span className="font-semibold text-[var(--text-primary)]">{r.targetName}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Notes */}
                  {item.notes && (
                    <div className="text-[11px] text-[var(--text-muted)] pb-2 border-b border-[var(--border-color)] mb-3">
                      {item.notes}
                    </div>
                  )}
                </div>

                {/* Footer Controls */}
                <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-between text-xs">
                  {/* Status selector */}
                  <select
                    value={item.status}
                    onChange={(e) => setCatalogItemStatus(item.id, e.target.value as CatalogStatus)}
                    className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded px-2 py-1 text-[11px] text-[var(--text-primary)] font-medium focus:outline-none focus:border-[var(--accent)]"
                  >
                    <option value="aprovado" className="bg-[var(--bg-surface)]">Aprovado</option>
                    <option value="provisorio" className="bg-[var(--bg-surface)]">Provisório</option>
                    <option value="arquivado" className="bg-[var(--bg-surface)]">Arquivado</option>
                    <option value="descartado" className="bg-[var(--bg-surface)]">Descartado</option>
                  </select>

                  <div className="flex items-center gap-1">
                    {onRegisterToCodex && (
                      <button
                        onClick={() => onRegisterToCodex(item)}
                        title="Cadastrar esta ficha diretamente no Story Codex"
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1"
                      >
                        <BookPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                        <span className="text-[10px] hidden md:inline text-[var(--accent)] font-medium">Codex</span>
                      </button>
                    )}
                    <button
                      onClick={() => setVariationsTarget(item)}
                      title="Gerar variações"
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => handleCopyText(item)}
                      title="Copiar ficha de texto"
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5" style={{ color: 'var(--semantic-success-fg)' }} />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      onClick={() => setEditingItem(item)}
                      title="Editar registro e relações"
                      className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {deleteConfirmId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            deleteCatalogItem(item.id);
                            setDeleteConfirmId(null);
                          }}
                          style={{
                            backgroundColor: 'var(--semantic-danger-bg)',
                            color: 'var(--semantic-danger-fg)',
                            borderColor: 'var(--semantic-danger-border)',
                          }}
                          className="px-1.5 py-0.5 border rounded text-[10px] font-semibold cursor-pointer"
                        >
                          Sim
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-1.5 py-0.5 bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-color)] rounded text-[10px] cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setDeleteConfirmId(item.id)}
                        title="Remover do catálogo"
                        className="p-1.5 text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] hover:bg-[var(--bg-secondary)] rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Empty Catalog State */}
        {filteredItems.length === 0 && (
          <div className="codex-panel p-12 text-center bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-lg space-y-3">
            <FolderOpen className="w-8 h-8 text-[var(--text-muted)] mx-auto" />
            <h4 className="text-base font-semibold text-[var(--text-primary)] codex-theme-heading">
              Nenhum registro encontrado no catálogo
            </h4>
            <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
              Utilize os geradores de nomes para salvar novas entradas ou clique em <strong className="text-[var(--text-primary)]">Novo Registro Manual</strong> para cadastrar termos pré-existentes.
            </p>
          </div>
        )}
      </div>

      {/* Edit Modal */}
      {(editingItem || isCreatingManual) && (
        <CatalogItemModal
          item={editingItem || undefined}
          onSave={(saved) => {
            if (editingItem) {
              updateCatalogItem(saved);
            } else {
              // Add new manual entry
              addToCatalog(saved);
            }
            setEditingItem(null);
            setIsCreatingManual(false);
          }}
          onClose={() => {
            setEditingItem(null);
            setIsCreatingManual(false);
          }}
        />
      )}

      {/* Variations Modal */}
      {variationsTarget && (
        <VariationsModal
          baseItem={{
            id: variationsTarget.id,
            name: variationsTarget.name,
            category: variationsTarget.category,
            subCategory: variationsTarget.subCategory,
            linguisticOrigin: variationsTarget.linguisticOrigin,
            profileId: variationsTarget.profileId,
            pronunciation: variationsTarget.pronunciation,
            meaning: variationsTarget.meaning,
            notes: variationsTarget.notes,
            createdAt: variationsTarget.createdAt,
          }}
          onClose={() => setVariationsTarget(null)}
        />
      )}
    </div>
  );
};
