import React, { useState, useEffect } from 'react';
import { BookOpen, Plus, Check, X, FolderPlus, Edit3, Image as ImageIcon, Type, Trash2, AlertCircle, Info } from 'lucide-react';
import { Project, FontSetting, VisualTheme } from '../types/codex';
import { FONT_OPTIONS, resolveFontFamily, getFontOption } from '../utils/fontSystem';
import { useSpellcheck } from '../contexts/SpellcheckContext';
import { ModalPortal } from './ModalPortal';

interface ProjectModalProps {
  mode: 'edit' | 'create';
  currentProject?: Project;
  canDelete?: boolean;
  onClose: () => void;
  onSave: (project: Project) => void | Promise<void>;
  onDelete?: (projectId: string) => void;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  mode,
  currentProject,
  canDelete = false,
  onClose,
  onSave,
  onDelete
}) => {
  const { nativeSpellCheckAttr, spellcheckLangAttr } = useSpellcheck();
  const [name, setName] = useState(mode === 'edit' && currentProject ? currentProject.name : '');
  const [description, setDescription] = useState(mode === 'edit' && currentProject ? currentProject.description : '');
  const [fontSetting, setFontSetting] = useState<FontSetting>(
    mode === 'edit' && currentProject ? currentProject.fontSetting : 'serif'
  );
  const [coverImage, setCoverImage] = useState(
    mode === 'edit' && currentProject ? currentProject.coverImage || '' : ''
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (mode === 'edit' && currentProject) {
      setName(currentProject.name);
      setDescription(currentProject.description);
      setFontSetting(currentProject.fontSetting || 'serif');
      setCoverImage(currentProject.coverImage || '');
      setError(null);
      setConfirmDelete(false);
    } else if (mode === 'create') {
      setName('');
      setDescription('');
      setFontSetting('serif');
      setCoverImage('');
      setError(null);
      setConfirmDelete(false);
    }
  }, [mode, currentProject]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCoverImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Por favor, informe o nome do projeto.');
      return;
    }

    const now = new Date().toISOString();
    const updatedProject: Project = {
      id: mode === 'edit' && currentProject ? currentProject.id : `proj_${Date.now()}`,
      name: name.trim(),
      description: description.trim(),
      coverImage: coverImage.trim() || undefined,
      theme: currentProject?.theme || 'preto',
      fontSetting: fontSetting,
      createdAt: currentProject?.createdAt || now,
      updatedAt: now
    };

    onSave(updatedProject);
    onClose();
  };

  return (
    <ModalPortal>
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn"
      >
      <div className="codex-modal border w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[var(--border-color)] flex items-center justify-between bg-[var(--bg-secondary)]">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)]">
              {mode === 'edit' ? <Edit3 size={18} /> : <FolderPlus size={18} />}
            </div>
            <div>
              <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
                {mode === 'edit' ? 'Editar Projeto' : 'Criar Novo Projeto / Universo'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {mode === 'edit'
                  ? 'Altere o nome e as configurações do universo narrativo atual.'
                  : 'Inicie um novo livro, campanha de RPG ou enciclopédia independente.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-[var(--text-primary)] font-semibold mb-1">
              Nome do Projeto <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              placeholder="Ex: O Farol das Marés Mortas, Crônicas da Órbita Baixa..."
              className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] text-sm"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-[var(--text-primary)] font-semibold mb-1">
              Sinopse / Descrição
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              spellCheck={nativeSpellCheckAttr}
              lang={spellcheckLangAttr}
              placeholder="Uma breve introdução ao mundo, premissa ou tema..."
              className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
            />
          </div>

          {/* Typography Preference & Realtime Preview */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[var(--text-primary)] font-semibold mb-1 flex items-center gap-1">
                  <Type size={13} />
                  <span>Tipografia Preferida</span>
                </label>
                <select
                  value={fontSetting}
                  onChange={(e) => setFontSetting(e.target.value as FontSetting)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="serif">Serifada Clássica (Georgia)</option>
                  <option value="sans">Sem Serifa Moderna (Plus Jakarta Sans)</option>
                  <option value="mono">Monoespaçada (JetBrains Mono)</option>
                  <option value="cormorant">Literária (Cormorant Garamond)</option>
                  <option value="cinzel">Ornamental (Cinzel)</option>
                </select>
              </div>

              <div>
                <label className="block text-[var(--text-primary)] font-semibold mb-1 flex items-center gap-1">
                  <ImageIcon size={13} />
                  <span>Imagem de Capa (Opcional)</span>
                </label>
                <label className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer transition-colors text-[var(--text-secondary)]">
                  <ImageIcon size={14} />
                  <span className="truncate">{coverImage ? 'Imagem Selecionada' : 'Escolher Imagem...'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Live Typography Preview Box */}
            <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)]/80 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] text-[var(--text-muted)]">
                <span className="font-semibold uppercase tracking-wider text-[10px] font-mono text-[var(--text-secondary)]">
                  Prévia: {getFontOption(fontSetting).name} ({getFontOption(fontSetting).fontFamilyName})
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">{getFontOption(fontSetting).description}</span>
              </div>
              <div
                className="text-base text-[var(--text-primary)] p-2.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-color)]/60 transition-all select-none"
                style={{ fontFamily: resolveFontFamily(fontSetting) }}
              >
                “Era uma vez, em um universo ainda desconhecido.”
              </div>
              {getFontOption(fontSetting).warning && (
                <div
                  className="flex items-start gap-1.5 text-[11px] p-2 rounded border"
                  style={{
                    color: 'var(--semantic-warn-fg)',
                    backgroundColor: 'var(--semantic-warn-bg)',
                    borderColor: 'var(--semantic-warn-border)',
                  }}
                >
                  <AlertCircle size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--semantic-warn-fg)' }} />
                  <span>{getFontOption(fontSetting).warning}</span>
                </div>
              )}
            </div>
          </div>

          {coverImage && (
            <div className="relative rounded-lg overflow-hidden border border-[var(--border-color)] max-h-32">
              <img src={coverImage} alt="Capa" className="w-full h-32 object-cover" />
              <button
                type="button"
                onClick={() => setCoverImage('')}
                className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white hover:bg-black cursor-pointer"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {error && (
            <div
              className="flex items-center gap-2 p-2.5 rounded-md border text-xs"
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
              }}
            >
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Buttons */}
          <div className="pt-3 border-t border-[var(--border-color)] flex items-center justify-between gap-2">
            <div>
              {mode === 'edit' && canDelete && currentProject && onDelete && (
                <div>
                  {!confirmDelete ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer hover:opacity-85"
                      style={{ color: 'var(--semantic-danger-fg)' }}
                    >
                      <Trash2 size={13} />
                      <span>Excluir Projeto</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs" style={{ color: 'var(--semantic-danger-fg)' }}>Tem certeza?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onDelete(currentProject.id);
                          onClose();
                        }}
                        className="px-2 py-1 rounded bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="px-2 py-1 rounded text-xs text-[var(--text-muted)] cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="codex-btn-primary flex items-center gap-1.5 px-4 py-1.5 cursor-pointer shadow-xs"
              >
                <Check size={14} />
                <span>{mode === 'edit' ? 'Salvar Alterações' : 'Criar Projeto'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
