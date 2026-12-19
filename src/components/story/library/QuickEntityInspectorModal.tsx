import React from 'react';
import { X, ExternalLink, User, Layers } from 'lucide-react';
import { Entity } from '../../../types/codex';
import { sanitizeCoverImageUrl } from '../../../utils/manuscriptUtils';
import { ModalPortal } from '../../ModalPortal';

interface QuickEntityInspectorModalProps {
  entity: Entity;
  allEntities: Entity[];
  onClose: () => void;
  onNavigateToFullEntity?: (entityId: string) => void;
}

export const QuickEntityInspectorModal: React.FC<QuickEntityInspectorModalProps> = ({
  entity,
  allEntities,
  onClose,
  onNavigateToFullEntity,
}) => {
  const entityMap = React.useMemo(() => {
    const map = new Map<string, string>();
    allEntities.forEach((e) => map.set(e.id, e.name));
    return map;
  }, [allEntities]);

  const safeImage = sanitizeCoverImageUrl(entity.image);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="codex-modal border w-full max-w-lg max-h-[min(85dvh,calc(100dvh-1.5rem))] flex flex-col overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-color)] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {safeImage ? (
              <img
                src={safeImage}
                alt={entity.name}
                className="w-9 h-9 rounded-lg object-cover border border-[var(--border-color)] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] flex items-center justify-center text-[var(--accent)] shrink-0">
                {entity.type === 'personagem' ? <User size={16} /> : <Layers size={16} />}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-mono text-[var(--text-muted)]">
                {entity.type} · {entity.status}
              </div>
              <h3 className="text-base font-bold codex-theme-heading text-[var(--text-primary)] truncate">
                {entity.name}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-xs">
          {entity.subtitle && (
            <p className="text-sm italic text-[var(--text-secondary)] border-b border-[var(--border-color)] pb-3">
              {entity.subtitle}
            </p>
          )}

          {(entity.sections || []).map((sec) => {
            const filledFields = (sec.fields || []).filter(
              (f) => f.visible && f.value !== '' && f.value !== null && f.value !== undefined && !(Array.isArray(f.value) && f.value.length === 0)
            );
            if (filledFields.length === 0) return null;

            return (
              <div key={sec.id} className="space-y-2">
                <h4 className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-color)] pb-1">
                  {sec.title}
                </h4>
                <div className="space-y-2">
                  {filledFields.map((f) => {
                    let displayVal = f.value;
                    if (f.type === 'reference') {
                      displayVal = entityMap.get(String(f.value)) || f.value;
                    } else if (f.type === 'multi-reference' && Array.isArray(f.value)) {
                      displayVal = f.value.map((id: string) => entityMap.get(id) || id).join(', ');
                    } else if (f.type === 'checkbox') {
                      displayVal = f.value ? 'Sim' : 'Não';
                    } else if (Array.isArray(f.value)) {
                      displayVal = f.value.join(', ');
                    }

                    return (
                      <div key={f.id} className="leading-relaxed">
                        <span className="font-semibold text-[var(--text-secondary)]">
                          {f.label}:{' '}
                        </span>
                        <span className="text-[var(--text-primary)] whitespace-pre-wrap">
                          {String(displayVal)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {entity.authorNotes && (
            <div className="p-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]/40 space-y-1">
              <div className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                Notas da Ficha
              </div>
              <p className="text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                {entity.authorNotes}
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-[var(--border-color)] shrink-0">
          {onNavigateToFullEntity ? (
            <button
              type="button"
              onClick={() => onNavigateToFullEntity(entity.id)}
              className="text-xs font-medium text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Abrir Ficha Completa na Enciclopédia</span>
              <ExternalLink size={12} />
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-primary)] hover:bg-[var(--bg-secondary)] cursor-pointer font-medium"
          >
            Voltar à Escrita
          </button>
        </div>
      </div>
      </div>
    </ModalPortal>
  );
};
