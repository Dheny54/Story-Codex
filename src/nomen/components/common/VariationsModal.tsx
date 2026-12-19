import React, { useState } from 'react';
import {
  Volume2,
  Copy,
  Check,
  FolderPlus,
  RefreshCw,
  Sparkles,
  BookmarkCheck,
  X,
} from 'lucide-react';
import { GeneratedName } from '../../types/nomen';
import { useNomen } from '../../context/NomenContext';
import { LinguisticEngine, StructuredVariationItem } from '../../engine/linguisticEngine';
import { speakName } from '../../utils/audioSynthesis';
import { ModalPortal } from '../../../components/ModalPortal';

interface VariationsModalProps {
  baseItem: GeneratedName;
  onClose: () => void;
}

export const VariationsModal: React.FC<VariationsModalProps> = ({ baseItem, onClose }) => {
  const { profiles, addToCatalog, catalog, showNotification } = useNomen();
  const profile = profiles.find((p) => p.id === baseItem.profileId) || profiles[0];

  const [copiedName, setCopiedName] = useState<string | null>(null);
  const [playingName, setPlayingName] = useState<string | null>(null);

  // Generate structured variations strictly validated against the profile's phonotactics
  const generateStructuredVariants = (): StructuredVariationItem[] => {
    return LinguisticEngine.generateStructuredVariations(baseItem, profile);
  };

  const [variationsList, setVariationsList] = useState<StructuredVariationItem[]>(generateStructuredVariants);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedName(text);
    showNotification(`"${text}" copiado para a área de transferência!`, 'info');
    setTimeout(() => setCopiedName(null), 2000);
  };

  const handlePlayAudio = async (text: string) => {
    setPlayingName(text);
    await speakName(text);
    setPlayingName(null);
  };

  const handleSaveVariant = (variant: StructuredVariationItem) => {
    const isAlready = catalog.some(
      (c) => c.name.toLowerCase() === variant.name.toLowerCase() && c.category === baseItem.category
    );
    if (isAlready) {
      showNotification(`"${variant.name}" já está no catálogo.`, 'info');
      return;
    }

    addToCatalog({
      name: variant.name,
      category: baseItem.category,
      subCategory: baseItem.subCategory,
      linguisticOrigin: profile.name,
      profileId: profile.id,
      pronunciation: variant.ipa,
      meaning: `Variação de "${baseItem.name}": ${variant.description}`,
      description: `Derivado morfológico gerado no laboratório NOMEN a partir de ${baseItem.name}.`,
      status: 'provisorio',
      isFavorite: false,
      notes: `Variação do tipo: ${variant.type}`,
      relations: [
        {
          id: 'rel_' + Math.random().toString(36).substring(2, 9),
          targetId: baseItem.id,
          targetName: baseItem.name,
          targetCategory: baseItem.category,
          relationType: 'Variante morfológica de',
        },
      ],
    });
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="codex-modal bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-xl max-w-2xl w-full p-4 sm:p-6 space-y-5 shadow-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
        <div className="flex items-start justify-between pb-4 border-b border-[var(--border-color)]">
          <div>
            <div className="flex items-center gap-2 text-xs text-[var(--accent)] font-medium mb-1">
              <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              <span>LABORATÓRIO DE VARIAÇÕES MORFOLÓGICAS</span>
            </div>
            <h3 className="text-xl font-semibold text-[var(--text-primary)] codex-theme-heading tracking-wide">
              Variações para "{baseItem.name}"
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Matriz linguística: <span className="text-[var(--accent)] font-medium">{profile.name}</span> · Categoria: {baseItem.category}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1.5 rounded-lg hover:bg-[var(--bg-secondary)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Variations List */}
        <div className="space-y-3">
          {variationsList.map((variant, idx) => {
            const isSaved = catalog.some(
              (c) => c.name.toLowerCase() === variant.name.toLowerCase() && c.category === baseItem.category
            );

            return (
              <div
                key={idx}
                className="bg-[var(--bg-secondary)] border border-[var(--border-color)] rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                      {variant.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <h4 className="text-lg font-semibold text-[var(--text-primary)] codex-theme-heading">
                      {variant.name}
                    </h4>
                    <span className="text-xs text-[var(--text-muted)] font-mono">
                      {variant.ipa}
                    </span>
                    <button
                      onClick={() => handlePlayAudio(variant.name)}
                      title="Ouvir pronúncia fonética sintetizada"
                      className={`p-1 rounded transition-colors ${
                        playingName === variant.name
                          ? 'text-[var(--accent)] bg-[var(--accent-light)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--accent)]'
                      }`}
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {variant.description}
                  </p>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-color)]">
                  <button
                    onClick={() => handleCopy(variant.name)}
                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] rounded transition-colors"
                    title="Copiar variação"
                  >
                    {copiedName === variant.name ? (
                      <Check className="w-4 h-4" style={{ color: 'var(--semantic-success-fg)' }} />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    onClick={() => handleSaveVariant(variant)}
                    className={`px-3 py-1.5 text-xs rounded font-medium transition-colors flex items-center gap-1.5 ${
                      isSaved
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)]'
                        : 'bg-[var(--accent-light)] hover:opacity-90 text-[var(--text-primary)] border border-[var(--border-strong)]'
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
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-[var(--border-color)]">
          <button
            onClick={() => setVariationsList(generateStructuredVariants())}
            className="px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] rounded transition-colors flex items-center gap-1.5 border border-[var(--border-color)]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Gerar Novas Alternativas</span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-surface)] text-[var(--text-primary)] rounded border border-[var(--border-color)] transition-colors"
          >
            Fechar Janela
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
