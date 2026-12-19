import React, { useState } from 'react';
import { X, BookOpen, Upload, Trash2, Star } from 'lucide-react';
import { LiteraryWork, WorkStatus, WorkType } from '../../../types/codex';
import {
  sanitizeCoverImageUrl,
  WORK_STATUS_LABELS,
  WORK_TYPE_LABELS,
} from '../../../utils/manuscriptUtils';
import { ModalPortal } from '../../ModalPortal';

interface WorkFormModalProps {
  projectId: string;
  initialWork?: LiteraryWork;
  onSave: (work: LiteraryWork) => Promise<void> | void;
  onClose: () => void;
}

export const WorkFormModal: React.FC<WorkFormModalProps> = ({
  projectId,
  initialWork,
  onSave,
  onClose,
}) => {
  const isEditing = Boolean(initialWork);
  const [title, setTitle] = useState(initialWork?.title || '');
  const [subtitle, setSubtitle] = useState(initialWork?.subtitle || '');
  const [type, setType] = useState<WorkType>(initialWork?.type || 'romance');
  const [status, setStatus] = useState<WorkStatus>(initialWork?.status || 'planejamento');
  const [synopsis, setSynopsis] = useState(initialWork?.synopsis || '');
  const [coverImage, setCoverImage] = useState(initialWork?.coverImage || '');
  const [wordTarget, setWordTarget] = useState<string>(
    initialWork?.wordTarget ? String(initialWork.wordTarget) : ''
  );
  const [isPrimary, setIsPrimary] = useState<boolean>(Boolean(initialWork?.isPrimary));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const safeCoverPreview = sanitizeCoverImageUrl(coverImage);

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Selecione um arquivo de imagem válido (PNG, JPG, WebP ou GIF).');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setErrorMsg('A imagem de capa deve ter no máximo 3 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const verified = sanitizeCoverImageUrl(reader.result);
        if (verified) {
          setCoverImage(verified);
          setErrorMsg(null);
        } else {
          setErrorMsg('Formato de imagem não suportado.');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Informe o título da obra.');
      return;
    }

    if (coverImage.trim() && !sanitizeCoverImageUrl(coverImage)) {
      setErrorMsg('Informe uma URL de capa válida (http://, https:// ou upload de imagem).');
      return;
    }

    const parsedTarget = Number(wordTarget);
    const now = new Date().toISOString();

    const payload: LiteraryWork = {
      ...(initialWork || {}),
      id: initialWork?.id || `work_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: initialWork?.projectId || projectId,
      title: trimmedTitle,
      subtitle: subtitle.trim() || undefined,
      type,
      status,
      synopsis: synopsis.trim() || undefined,
      coverImage: sanitizeCoverImageUrl(coverImage),
      wordTarget: Number.isFinite(parsedTarget) && parsedTarget > 0 ? Math.round(parsedTarget) : undefined,
      isPrimary,
      workNotes: initialWork?.workNotes,
      narrativePlanning: initialWork?.narrativePlanning,
      linkedCharacterIds: initialWork?.linkedCharacterIds || [],
      writingHistory: initialWork?.writingHistory || [],
      createdAt: initialWork?.createdAt || now,
      updatedAt: now,
    };

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await onSave(payload);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível salvar a obra.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="codex-modal border w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-2.5">
            <BookOpen size={18} className="text-[var(--accent)]" />
            <h2 className="text-base font-bold codex-theme-heading text-[var(--text-primary)]">
              {isEditing ? 'Editar Obra Literária' : 'Nova Obra na Biblioteca'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            title="Fechar"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {errorMsg && (
            <div
              className="p-3 rounded-lg border text-xs font-medium"
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
              }}
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Capa */}
            <div className="space-y-2">
              <label className="block font-semibold text-[var(--text-secondary)]">
                Capa (opcional)
              </label>
              <div className="aspect-[2/3] rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden flex flex-col items-center justify-center p-3 text-center">
                {safeCoverPreview ? (
                  <img
                    src={safeCoverPreview}
                    alt={title || 'Capa da obra'}
                    className="w-full h-full object-cover rounded"
                  />
                ) : (
                  <div className="space-y-1.5 text-[var(--text-muted)]">
                    <BookOpen size={24} className="mx-auto opacity-60" />
                    <span className="block text-[11px] leading-snug">
                      Capa opcional
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <label className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] cursor-pointer font-medium">
                  <Upload size={12} />
                  <span>Enviar</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                </label>
                {coverImage && (
                  <button
                    type="button"
                    onClick={() => setCoverImage('')}
                    className="p-1.5 rounded-md border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--semantic-danger-fg)] cursor-pointer"
                    title="Remover capa"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Campos principais */}
            <div className="sm:col-span-2 space-y-3">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Título da Obra *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: As Crônicas da Torre de Vidro"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Subtítulo / Série (opcional)
                </label>
                <input
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Ex: Livro I — O Ciclo de Cinzas"
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    Tipo de Obra
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as WorkType)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {(Object.keys(WORK_TYPE_LABELS) as WorkType[]).map((t) => (
                      <option key={t} value={t}>
                        {WORK_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    Status Editorial
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as WorkStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {(Object.keys(WORK_STATUS_LABELS) as WorkStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {WORK_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    URL da Capa (opcional)
                  </label>
                  <input
                    type="text"
                    value={coverImage.startsWith('data:') ? '' : coverImage}
                    onChange={(e) => setCoverImage(e.target.value)}
                    placeholder={coverImage.startsWith('data:') ? 'Imagem local carregada' : 'https://...'}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                    Meta de Palavras (opcional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={wordTarget}
                    onChange={(e) => setWordTarget(e.target.value)}
                    placeholder="Ex: 80000"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Sinopse / Premissa (opcional)
                </label>
                <textarea
                  rows={3}
                  value={synopsis}
                  onChange={(e) => setSynopsis(e.target.value)}
                  placeholder="Breve resumo literário da obra..."
                  className="w-full px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] leading-relaxed focus:outline-none focus:border-[var(--accent)]"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="rounded border-[var(--border-color)] accent-[var(--accent)]"
                />
                <Star size={13} className={isPrimary ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
                <span>Marcar como obra principal do universo</span>
              </label>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-color)]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="codex-btn-primary px-4 py-2 rounded-lg font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Salvando...' : isEditing ? 'Salvar Alterações' : 'Criar Obra'}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
};
