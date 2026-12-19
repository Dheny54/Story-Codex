import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Image as ImageIcon,
  Loader2,
  Map,
  Upload,
  X,
} from 'lucide-react';
import { AtlasMap, AtlasMapType } from '../../types/atlas';
import { DEFAULT_VIEW_SETTINGS, MAP_TYPE_OPTIONS } from './atlasConstants';
import { ModalPortal } from '../ModalPortal';

export interface AtlasMapModalResult {
  name: string;
  description: string;
  type: AtlasMapType | string;
  parentMapId?: string;
  newImage?: {
    blob: Blob;
    mimeType: string;
    width: number;
    height: number;
    sizeBytes: number;
    fileName: string;
  };
}

interface AtlasMapModalProps {
  mode: 'create' | 'edit' | 'replace-image';
  initialMap?: AtlasMap;
  allMaps: AtlasMap[];
  defaultParentMapId?: string;
  onClose: () => void;
  onConfirm: (data: AtlasMapModalResult) => Promise<void>;
}

const ACCEPTED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ACCEPTED_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const MAX_ORIGINAL_DIMENSION_RECOMMENDED = 3000;
const MAX_RAW_FILE_BYTES = 45 * 1024 * 1024; // 45 MB hard guard

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function downscaleLargeImageBlob(
  sourceUrl: string,
  width: number,
  height: number,
  maxDim: number,
  preferredMime: string
): Promise<{ blob: Blob; width: number; height: number; mimeType: string }> {
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(16, Math.round(width * scale));
  const targetH = Math.max(16, Math.round(height * scale));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Contexto gráfico indisponível para redimensionamento.'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const outMime =
        preferredMime === 'image/png' || preferredMime === 'image/webp'
          ? preferredMime
          : 'image/jpeg';
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Falha ao gerar imagem otimizada.'));
            return;
          }
          resolve({ blob, width: targetW, height: targetH, mimeType: outMime });
        },
        outMime,
        0.92
      );
    };
    img.onerror = () => reject(new Error('Falha ao decodificar imagem para otimização.'));
    img.src = sourceUrl;
  });
}

export const AtlasMapModal: React.FC<AtlasMapModalProps> = ({
  mode,
  initialMap,
  allMaps,
  defaultParentMapId,
  onClose,
  onConfirm,
}) => {
  const [name, setName] = useState(initialMap?.name || '');
  const [description, setDescription] = useState(initialMap?.description || '');
  const [type, setType] = useState<string>(initialMap?.type || 'continente');
  const [parentMapId, setParentMapId] = useState<string>(
    initialMap?.parentMapId || defaultParentMapId || ''
  );

  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);
  const [autoOptimizeLarge, setAutoOptimizeLarge] = useState(true);

  const [stagedImage, setStagedImage] = useState<{
    blob: Blob;
    previewUrl: string;
    mimeType: string;
    width: number;
    height: number;
    sizeBytes: number;
    fileName: string;
    isLarge: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (stagedImage?.previewUrl) {
        URL.revokeObjectURL(stagedImage.previewUrl);
      }
    };
  }, [stagedImage]);

  // Exclude self & descendants as valid parentMapId to prevent cycles
  const invalidParentIds = new Set<string>();
  if (initialMap) {
    invalidParentIds.add(initialMap.id);
    let added = true;
    while (added) {
      added = false;
      for (const m of allMaps) {
        if (m.parentMapId && invalidParentIds.has(m.parentMapId) && !invalidParentIds.has(m.id)) {
          invalidParentIds.add(m.id);
          added = true;
        }
      }
    }
  }
  const availableParents = allMaps.filter((m) => !invalidParentIds.has(m.id));

  const validateAndLoadImage = async (file: File) => {
    setErrorMsg(null);
    const lowerName = (file.name || '').toLowerCase();
    const extOk = ACCEPTED_EXT.some((ext) => lowerName.endsWith(ext));
    const mimeOk = ACCEPTED_MIME.has(file.type);

    if (!extOk && !mimeOk) {
      setErrorMsg(
        'Formato não suportado. Selecione uma imagem PNG, JPG, JPEG ou WebP.'
      );
      return;
    }

    if (file.size === 0) {
      setErrorMsg('O arquivo selecionado está vazio.');
      return;
    }

    if (file.size > MAX_RAW_FILE_BYTES) {
      setErrorMsg(
        `A imagem excede o limite de segurança (${formatBytes(MAX_RAW_FILE_BYTES)}). Reduza a resolução antes de importar.`
      );
      return;
    }

    setIsLoadingFile(true);
    const tempUrl = URL.createObjectURL(file);

    try {
      const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            reject(new Error('Dimensões inválidas na imagem carregada.'));
            return;
          }
          resolve({ width: w, height: h });
        };
        img.onerror = () => reject(new Error('Arquivo de imagem corrompido ou ilegível.'));
        img.src = tempUrl;
      });

      const resolvedMime = mimeOk
        ? file.type
        : lowerName.endsWith('.webp')
        ? 'image/webp'
        : lowerName.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';

      const isLarge =
        Math.max(dims.width, dims.height) > MAX_ORIGINAL_DIMENSION_RECOMMENDED ||
        file.size > 6 * 1024 * 1024;

      if (stagedImage?.previewUrl) {
        URL.revokeObjectURL(stagedImage.previewUrl);
      }

      setStagedImage({
        blob: file,
        previewUrl: tempUrl,
        mimeType: resolvedMime,
        width: dims.width,
        height: dims.height,
        sizeBytes: file.size,
        fileName: file.name,
        isLarge,
      });

      if (!name.trim() && mode === 'create') {
        const baseName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (baseName) setName(baseName);
      }
    } catch (err: any) {
      URL.revokeObjectURL(tempUrl);
      setErrorMsg(err?.message || 'Não foi possível validar a imagem selecionada.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode !== 'replace-image' && !name.trim()) {
      setErrorMsg('Informe um nome para o mapa.');
      return;
    }

    if (mode === 'replace-image' && !stagedImage) {
      setErrorMsg('Selecione uma nova imagem de referência para substituir a atual.');
      return;
    }

    setIsSubmitting(true);
    try {
      let newImagePayload: AtlasMapModalResult['newImage'] = undefined;
      if (stagedImage) {
        if (stagedImage.isLarge && autoOptimizeLarge) {
          const scaled = await downscaleLargeImageBlob(
            stagedImage.previewUrl,
            stagedImage.width,
            stagedImage.height,
            2600,
            stagedImage.mimeType
          );
          newImagePayload = {
            blob: scaled.blob,
            mimeType: scaled.mimeType,
            width: scaled.width,
            height: scaled.height,
            sizeBytes: scaled.blob.size,
            fileName: stagedImage.fileName,
          };
        } else {
          newImagePayload = {
            blob: stagedImage.blob,
            mimeType: stagedImage.mimeType,
            width: stagedImage.width,
            height: stagedImage.height,
            sizeBytes: stagedImage.sizeBytes,
            fileName: stagedImage.fileName,
          };
        }
      }

      await onConfirm({
        name: name.trim() || initialMap?.name || 'Mapa sem título',
        description: description.trim(),
        type,
        parentMapId: parentMapId || undefined,
        newImage: newImagePayload,
      });
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao salvar mapa.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const title =
    mode === 'create'
      ? 'Novo Mapa no Atlas'
      : mode === 'replace-image'
      ? 'Substituir Imagem de Referência'
      : 'Configurações do Mapa';

  void DEFAULT_VIEW_SETTINGS;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        data-atlas-overlay="true"
      >
      <div className="codex-modal w-full max-w-2xl rounded-xl border border-[var(--border-color)] shadow-2xl overflow-hidden flex flex-col max-h-[calc(100dvh-1.5rem)]">
        <div className="relative z-[2] shrink-0 px-5 py-4 border-b border-[var(--border-color)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Map size={18} className="text-[var(--accent)]" />
            <h2 className="codex-theme-heading text-base font-bold text-[var(--text-primary)]">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="relative z-[2] flex-1 min-h-0 p-5 overflow-y-auto overscroll-contain space-y-4">
          {errorMsg && (
            <div
              className="p-3 rounded-lg border text-xs flex items-start gap-2"
              style={{
                backgroundColor: 'var(--semantic-danger-bg)',
                borderColor: 'var(--semantic-danger-border)',
                color: 'var(--semantic-danger-fg)',
              }}
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode !== 'replace-image' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Nome do Mapa *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Arquipélago de Bruma Branca, Setor Boreal..."
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                    Tipo de Mapa
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                  >
                    {MAP_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Mapa Superior (Hierarquia Opcional)
                </label>
                <select
                  value={parentMapId}
                  onChange={(e) => setParentMapId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  <option value="">Nenhum (Mapa raiz / independente)</option>
                  {availableParents.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({MAP_TYPE_OPTIONS.find((t) => t.value === m.type)?.label || m.type})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                  Descrição Cartográfica
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Contexto geográfico, época retratada ou notas sobre este mapa..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-color)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)] resize-none"
                />
              </div>
            </>
          )}

          {/* Reference Image Import Section */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                {mode === 'create'
                  ? 'Imagem de Referência (PNG, JPG, JPEG ou WebP — opcional)'
                  : 'Nova Imagem de Referência (PNG, JPG, JPEG ou WebP)'}
              </label>
              {mode === 'edit' && initialMap?.imageFileName && !stagedImage && (
                <span className="text-[11px] text-[var(--text-muted)] font-mono">
                  Atual: {initialMap.imageFileName} ({initialMap.imageWidth}×{initialMap.imageHeight})
                </span>
              )}
            </div>

            {mode === 'replace-image' && (
              <p className="text-xs text-[var(--text-muted)] mb-2">
                A imagem original nunca é alterada diretamente pelas ferramentas vetoriais. Ao substituir a referência, suas camadas, regiões e marcadores serão preservados em coordenadas proporcionais.
              </p>
            )}

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragActive(true);
              }}
              onDragLeave={() => setIsDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragActive(false);
                const file = e.dataTransfer.files?.[0];
                if (file) validateAndLoadImage(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
                isDragActive
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10'
                  : 'border-[var(--border-color)] bg-[var(--bg-primary)]/60 hover:border-[var(--border-strong)]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) validateAndLoadImage(file);
                }}
              />

              {isLoadingFile ? (
                <div className="py-6 flex flex-col items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Loader2 size={24} className="animate-spin text-[var(--accent)]" />
                  <span>Validando e preparando pré-visualização...</span>
                </div>
              ) : stagedImage ? (
                <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
                  <div className="relative rounded-lg overflow-hidden border border-[var(--border-color)] bg-black/20 max-h-60 flex items-center justify-center">
                    <img
                      src={stagedImage.previewUrl}
                      alt="Pré-visualização do mapa"
                      referrerPolicy="no-referrer"
                      className="max-h-60 w-auto object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] px-1">
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <ImageIcon size={13} className="text-[var(--accent)]" />
                      <span className="truncate max-w-[200px]">{stagedImage.fileName}</span>
                      <span>·</span>
                      <span>
                        {stagedImage.width}×{stagedImage.height}px
                      </span>
                      <span>·</span>
                      <span>{formatBytes(stagedImage.sizeBytes)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[var(--accent)] hover:underline font-medium cursor-pointer"
                    >
                      Trocar arquivo
                    </button>
                  </div>

                  {stagedImage.isLarge && (
                    <label className="flex items-start gap-2 text-left p-2.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-color)] text-xs text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoOptimizeLarge}
                        onChange={(e) => setAutoOptimizeLarge(e.target.checked)}
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <span>
                        <strong>Imagem de alta resolução detectada:</strong> otimizar automaticamente para até 2600px de largura/altura para garantir zoom fluido, menor consumo de memória e backups mais rápidos.
                      </span>
                    </label>
                  )}
                </div>
              ) : (
                <div className="py-5 flex flex-col items-center gap-2">
                  <Upload size={22} className="text-[var(--accent)]" />
                  <p className="text-xs font-medium text-[var(--text-primary)]">
                    Arraste a imagem do mapa aqui ou clique para selecionar
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Aceita PNG, JPG, JPEG e WebP · A imagem original é preservada como referência
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-color)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[var(--border-color)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isLoadingFile}
              className="codex-btn-primary px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting && <Loader2 size={13} className="animate-spin" />}
              <span>
                {mode === 'create'
                  ? 'Criar Mapa'
                  : mode === 'replace-image'
                  ? 'Confirmar Substituição'
                  : 'Salvar Alterações'}
              </span>
            </button>
          </div>
        </form>
      </div>
      </div>
    </ModalPortal>
  );
};
