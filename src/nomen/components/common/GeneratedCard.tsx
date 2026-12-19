import React, { useState } from 'react';
import {
  BookmarkCheck,
  Copy,
  Check,
  Edit3,
  Volume2,
  RefreshCw,
  FolderPlus,
  BookPlus,
} from 'lucide-react';
import { GeneratedName } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { speakName } from '../../utils/audioSynthesis';
import { VariationsModal } from './VariationsModal';

interface GeneratedCardProps {
  item: GeneratedName;
  onEdit?: (item: GeneratedName) => void;
  onAddVariation?: (variationName: string) => void;
}

export const GeneratedCard: React.FC<GeneratedCardProps> = ({ item, onEdit }) => {
  const { catalog, addToCatalog, showNotification, onRegisterToCodex } = useNomen();
  const [copied, setCopied] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [showVariationsModal, setShowVariationsModal] = useState(false);
  const [registeredInCodex, setRegisteredInCodex] = useState(false);

  // Check if already in catalog
  const isSaved = catalog.some(
    (c) => c.name.toLowerCase() === item.name.toLowerCase() && c.category === item.category
  );

  const handleRegisterCodex = () => {
    if (onRegisterToCodex) {
      onRegisterToCodex(item);
      setRegisteredInCodex(true);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    showNotification(`"${text}" copiado para a área de transferência!`, 'info');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = () => {
    if (isSaved) {
      showNotification(`"${item.name}" já está registrado em seu catálogo.`, 'info');
      return;
    }
    addToCatalog({
      ...item,
      metadata: {
        ...(item.metadata || {}),
        ...(item.generationSource ? { generationSource: item.generationSource } : {}),
      },
    });
  };

  const handlePlayAudio = async () => {
    setIsPlayingAudio(true);
    await speakName(item.name);
    setIsPlayingAudio(false);
  };

  const originLabel =
    item.generationSource === 'ia_gemini'
      ? 'IA Gemini'
      : item.generationSource === 'motor_procedural'
      ? 'Motor Procedural'
      : null;

  return (
    <>
      <div className="codex-card border rounded-lg p-5 flex flex-col justify-between transition-all duration-150">
        <div>
          {/* Top unboxed metadata line */}
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)] mb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold uppercase tracking-wider text-[11px]" style={{ color: 'var(--accent)' }}>
                {item.category.toUpperCase()}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.subCategory || 'Geral'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--text-secondary)]">{item.linguisticOrigin}</span>
              {originLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono text-[10px] tracking-tight ${
                      item.generationSource === 'ia_gemini'
                        ? 'text-[var(--accent)] font-semibold'
                        : 'text-[var(--text-muted)]'
                    }`}
                    title={
                      item.generationSource === 'ia_gemini'
                        ? 'Gerado pela API Gemini no servidor e validado foneticamente'
                        : 'Gerado localmente pelo motor fonotático procedural'
                    }
                  >
                    {originLabel}
                  </span>
                </>
              )}
            </div>

            <button
              onClick={() => handleCopy(item.name)}
              title="Copiar nome"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors p-1 shrink-0"
            >
              {copied ? <Check className="w-4 h-4" style={{ color: 'var(--semantic-success-fg)' }} /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {/* Primary Name Display with audio speech trigger */}
          <div className="flex items-center justify-between gap-3 mb-2">
            <h3 className="text-xl md:text-2xl font-bold tracking-wide text-[var(--text-primary)] codex-theme-heading">
              {item.name}
            </h3>
            <button
              onClick={handlePlayAudio}
              disabled={isPlayingAudio}
              title="Ouvir pronúncia aproximada sintetizada"
              className={`p-1.5 rounded-md transition-colors ${
                isPlayingAudio
                  ? 'bg-[var(--accent-light)] text-[var(--accent)] animate-pulse'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
              }`}
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>

          {/* Detailed IPA Pronunciation */}
          {item.pronunciation && (
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] font-mono mb-3">
              <span className="text-[var(--text-muted)]">IPA:</span>
              <span className="font-medium">{item.pronunciation}</span>
            </div>
          )}

          {/* Special fields for creatures and entities */}
          {item.metadata?.trueName && (
            <div className="text-xs text-[var(--text-primary)] font-mono mb-1">
              <span className="text-[var(--text-muted)] font-sans">Nome Verdadeiro (Arcano):</span> {item.metadata.trueName}
            </div>
          )}
          {item.metadata?.popularName && (
            <div className="text-xs text-[var(--text-secondary)] mb-1">
              <span className="text-[var(--text-muted)]">Nome Popular:</span> {item.metadata.popularName}
            </div>
          )}
          {item.metadata?.epithet && (
            <div className="text-xs text-[var(--text-secondary)] italic mb-2">
              <span className="text-[var(--text-muted)] font-sans not-italic">Epíteto:</span> "{item.metadata.epithet}"
            </div>
          )}

          {/* Meaning / Interpretative suggestion */}
          {item.meaning && (
            <p className="text-xs text-[var(--text-secondary)] italic font-editorial leading-relaxed mb-3">
              {item.meaning}
            </p>
          )}

          {/* Notes or context */}
          {item.notes && (
            <div className="text-[11px] text-[var(--text-muted)] mb-4 pb-2 border-b border-[var(--border-color)]">
              {item.notes}
            </div>
          )}
        </div>

        {/* Action Buttons Row */}
        <div>
          <div className="flex items-center justify-between pt-2 border-t border-[var(--border-color)] text-xs">
            <div className="flex items-center gap-1">
              <button
                onClick={() => setShowVariationsModal(true)}
                className="px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1"
                title="Propor novas opções que sigam as mesmas regras deste nome"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Gerar Variações</span>
              </button>

              {onEdit && (
                <button
                  onClick={() => onEdit(item)}
                  className="px-2.5 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1"
                  title="Editar este nome antes de salvar"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {onRegisterToCodex && (
                <button
                  onClick={handleRegisterCodex}
                  title="Cadastrar diretamente no Story Codex como nova ficha"
                  className={`px-2.5 py-1.5 rounded font-medium transition-colors flex items-center gap-1.5 text-xs ${
                    registeredInCodex
                      ? 'bg-[var(--accent-light)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                      : 'bg-[var(--bg-secondary)] hover:bg-[var(--accent-light)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-color)]'
                  }`}
                >
                  <BookPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                  <span className="hidden sm:inline">{registeredInCodex ? 'No Codex' : 'Cadastrar no Codex'}</span>
                </button>
              )}

              <button
                onClick={handleSave}
                className={`px-3 py-1.5 rounded font-medium transition-colors flex items-center gap-1.5 ${
                  isSaved
                    ? 'bg-[var(--bg-secondary)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                    : 'bg-[var(--accent-light)] text-[var(--text-primary)] hover:border-[var(--accent)] border border-[var(--border-color)]'
                }`}
              >
                {isSaved ? (
                  <>
                    <BookmarkCheck className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>No Catálogo</span>
                  </>
                ) : (
                  <>
                    <FolderPlus className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
                    <span>Salvar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Variations Modal */}
      {showVariationsModal && (
        <VariationsModal
          baseItem={item}
          onClose={() => setShowVariationsModal(false)}
        />
      )}
    </>
  );
};

