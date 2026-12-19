import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  getEditorInstanceId,
  getElementFieldKey,
  isEligibleTextEditorElement,
  useSpellcheck,
} from '../contexts/SpellcheckContext';
import {
  buildNonOverlappingHighlightSpans,
  HighlightTextSegment,
  SpellcheckIssue,
} from '../services/spellcheckService';

/**
 * Ondas SVG nítidas inspiradas no Google Docs:
 * - Vermelho (#ef4444): palavras erradas (ortografia / acentuação / digitação)
 * - Azul (#3b82f6): palavras ou trechos potencialmente errados (gramática / contexto / estilo)
 */
const RED_WAVE_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3' viewBox='0 0 6 3'%3E%3Cpath d='M0 2.1 Q 1.5 0.3 3 2.1 T 6 2.1' fill='none' stroke='%23ef4444' stroke-width='1.35' stroke-linecap='round'/%3E%3C/svg%3E")`;
const BLUE_WAVE_SVG = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='3' viewBox='0 0 6 3'%3E%3Cpath d='M0 2.1 Q 1.5 0.3 3 2.1 T 6 2.1' fill='none' stroke='%233b82f6' stroke-width='1.35' stroke-linecap='round'/%3E%3C/svg%3E")`;

interface ClipBox {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

interface MirrorDescriptor {
  instanceId: string;
  fieldKey: string;
  isTextarea: boolean;
  zIndex: number;
  clipBox: ClipBox;
  contentBox: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  scrollLeft: number;
  scrollTop: number;
  typography: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    fontStyle: string;
    lineHeight: string;
    letterSpacing: string;
    wordSpacing: string;
    textAlign: string;
    textIndent: string;
    textTransform: string;
    paddingTop: string;
    paddingRight: string;
    paddingBottom: string;
    paddingLeft: string;
  };
  segments: HighlightTextSegment[];
}

function computeAncestorStackAndClip(
  el: HTMLElement,
  viewportW: number,
  viewportH: number
): { clipBox: ClipBox; ancestorZ: number } {
  const elRect = el.getBoundingClientRect();
  let top = Math.max(0, elRect.top);
  let left = Math.max(0, elRect.left);
  let right = Math.min(viewportW, elRect.right);
  let bottom = Math.min(viewportH, elRect.bottom);
  let ancestorZ = 0;

  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const cs = window.getComputedStyle(parent);
    const zParsed = parseInt(cs.zIndex, 10);
    if (!Number.isNaN(zParsed) && zParsed > ancestorZ) {
      ancestorZ = zParsed;
    }

    const ox = cs.overflowX;
    const oy = cs.overflowY;
    if (
      ox === 'auto' ||
      ox === 'scroll' ||
      ox === 'hidden' ||
      ox === 'clip' ||
      oy === 'auto' ||
      oy === 'scroll' ||
      oy === 'hidden' ||
      oy === 'clip'
    ) {
      const pr = parent.getBoundingClientRect();
      top = Math.max(top, pr.top);
      left = Math.max(left, pr.left);
      right = Math.min(right, pr.right);
      bottom = Math.min(bottom, pr.bottom);
    }

    parent = parent.parentElement;
  }

  return {
    clipBox: {
      top,
      left,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    },
    ancestorZ,
  };
}

function getHighestOpenBackdropZIndex(): number {
  if (typeof document === 'undefined') return 0;
  let maxBackdropZ = 0;
  const backdrops = document.querySelectorAll('.fixed.inset-0');
  backdrops.forEach((node) => {
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.spellcheckUi === 'true') return;
    const cs = window.getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) {
      return;
    }
    const z = parseInt(cs.zIndex, 10);
    if (!Number.isNaN(z) && z > maxBackdropZ) {
      maxBackdropZ = z;
    }
  });
  return maxBackdropZ;
}

export const SpellcheckUnderlinesOverlay: React.FC = () => {
  const { settings, analyzeFieldText, analysisRevision, inspection } = useSpellcheck();
  const [mirrors, setMirrors] = useState<MirrorDescriptor[]>([]);

  const issueCacheRef = useRef<
    Map<string, { text: string; rev: number; issues: SpellcheckIssue[] }>
  >(new Map());
  const rafRef = useRef<number | null>(null);

  const activeSelectionSignature = useMemo(() => {
    if (!inspection || !inspection.popoverOpen) return '';
    const active = inspection.issues[inspection.activeIssueIndex];
    return active ? `${inspection.instanceId}::${active.id}` : '';
  }, [inspection]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    if (!settings.enabled || !settings.inlineUnderlinesEnabled) {
      setMirrors([]);
      return;
    }

    const rebuildMirrors = () => {
      rafRef.current = null;
      const viewportW = window.innerWidth;
      const viewportH = window.innerHeight;
      const activeBackdropZ = getHighestOpenBackdropZIndex();

      const candidates = document.querySelectorAll('textarea, input');
      const nextMirrors: MirrorDescriptor[] = [];

      candidates.forEach((node) => {
        if (!isEligibleTextEditorElement(node)) return;
        const text = node.value || '';
        if (!text.trim() || text.length > 25000) return;

        const rect = node.getBoundingClientRect();
        if (
          rect.width < 28 ||
          rect.height < 16 ||
          rect.bottom <= 0 ||
          rect.top >= viewportH ||
          rect.right <= 0 ||
          rect.left >= viewportW
        ) {
          return;
        }

        const { clipBox, ancestorZ } = computeAncestorStackAndClip(node, viewportW, viewportH);
        if (clipBox.width < 8 || clipBox.height < 8) return;

        // Se houver um modal aberto (ex.: z-50), não desenha sublinhados de editores atrás dele
        if (activeBackdropZ > 0 && ancestorZ < activeBackdropZ) {
          return;
        }

        const instanceId = getEditorInstanceId(node);
        const fieldKey = getElementFieldKey(node);
        const cacheKey = `${instanceId}::${fieldKey}`;
        const cached = issueCacheRef.current.get(cacheKey);

        let issues: SpellcheckIssue[];
        if (cached && cached.text === text && cached.rev === analysisRevision) {
          issues = cached.issues;
        } else {
          issues = analyzeFieldText(text, fieldKey);
          issueCacheRef.current.set(cacheKey, {
            text,
            rev: analysisRevision,
            issues,
          });
        }

        // Mescla eventuais sugestões externas ativas no campo inspecionado
        if (inspection && inspection.element === node && inspection.issues.length > issues.length) {
          issues = inspection.issues;
        }

        if (issues.length === 0) return;

        const cs = window.getComputedStyle(node);
        const borderLeft = parseFloat(cs.borderLeftWidth || '0') || 0;
        const borderTop = parseFloat(cs.borderTopWidth || '0') || 0;

        const innerLeft = rect.left + borderLeft;
        const innerTop = rect.top + borderTop;
        const innerWidth = node.clientWidth || Math.max(0, rect.width - borderLeft * 2);
        const innerHeight = node.clientHeight || Math.max(0, rect.height - borderTop * 2);

        // Interseção final entre o clip dos ancestrais e a caixa interna (excluindo barra de rolagem do textarea)
        const finalLeft = Math.max(clipBox.left, innerLeft);
        const finalTop = Math.max(clipBox.top, innerTop);
        const finalRight = Math.min(clipBox.right, innerLeft + innerWidth);
        const finalBottom = Math.min(clipBox.bottom, innerTop + innerHeight);

        if (finalRight - finalLeft <= 4 || finalBottom - finalTop <= 4) {
          return;
        }

        const segments = buildNonOverlappingHighlightSpans(text, issues);

        nextMirrors.push({
          instanceId,
          fieldKey,
          isTextarea: node instanceof HTMLTextAreaElement,
          zIndex: ancestorZ > 0 ? ancestorZ + 1 : 8,
          clipBox: {
            left: finalLeft,
            top: finalTop,
            right: finalRight,
            bottom: finalBottom,
            width: finalRight - finalLeft,
            height: finalBottom - finalTop,
          },
          contentBox: {
            left: innerLeft - finalLeft,
            top: innerTop - finalTop,
            width: innerWidth,
            height: innerHeight,
          },
          scrollLeft: node.scrollLeft || 0,
          scrollTop: node.scrollTop || 0,
          typography: {
            fontFamily: cs.fontFamily,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            fontStyle: cs.fontStyle,
            lineHeight: cs.lineHeight,
            letterSpacing: cs.letterSpacing,
            wordSpacing: cs.wordSpacing,
            textAlign: cs.textAlign,
            textIndent: cs.textIndent,
            textTransform: cs.textTransform,
            paddingTop: cs.paddingTop,
            paddingRight: cs.paddingRight,
            paddingBottom: cs.paddingBottom,
            paddingLeft: cs.paddingLeft,
          },
          segments,
        });
      });

      setMirrors(nextMirrors);
    };

    const scheduleRebuild = () => {
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(rebuildMirrors);
    };

    rebuildMirrors();

    const observer = new MutationObserver(() => {
      scheduleRebuild();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'value'],
    });

    document.addEventListener('input', scheduleRebuild, true);
    document.addEventListener('focusin', scheduleRebuild, true);
    window.addEventListener('scroll', scheduleRebuild, true);
    window.addEventListener('resize', scheduleRebuild);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      observer.disconnect();
      document.removeEventListener('input', scheduleRebuild, true);
      document.removeEventListener('focusin', scheduleRebuild, true);
      window.removeEventListener('scroll', scheduleRebuild, true);
      window.removeEventListener('resize', scheduleRebuild);
    };
  }, [
    settings.enabled,
    settings.inlineUnderlinesEnabled,
    analyzeFieldText,
    analysisRevision,
    inspection,
  ]);

  if (!settings.enabled || !settings.inlineUnderlinesEnabled || mirrors.length === 0) {
    return null;
  }

  return (
    <>
      {mirrors.map((mirror) => (
        <div
          key={mirror.instanceId}
          aria-hidden="true"
          data-spellcheck-mirror="true"
          style={{
            position: 'fixed',
            left: `${mirror.clipBox.left}px`,
            top: `${mirror.clipBox.top}px`,
            width: `${mirror.clipBox.width}px`,
            height: `${mirror.clipBox.height}px`,
            overflow: 'hidden',
            pointerEvents: 'none',
            userSelect: 'none',
            zIndex: mirror.zIndex,
          }}
        >
          <div
            style={{
              position: 'absolute',
              left: `${mirror.contentBox.left}px`,
              top: `${mirror.contentBox.top}px`,
              width: `${mirror.contentBox.width}px`,
              height: mirror.isTextarea ? 'auto' : `${mirror.contentBox.height}px`,
              minHeight: `${mirror.contentBox.height}px`,
              boxSizing: 'border-box',
              paddingTop: mirror.typography.paddingTop,
              paddingRight: mirror.typography.paddingRight,
              paddingBottom: mirror.typography.paddingBottom,
              paddingLeft: mirror.typography.paddingLeft,
              fontFamily: mirror.typography.fontFamily,
              fontSize: mirror.typography.fontSize,
              fontWeight: mirror.typography.fontWeight,
              fontStyle: mirror.typography.fontStyle,
              lineHeight: mirror.typography.lineHeight,
              letterSpacing: mirror.typography.letterSpacing,
              wordSpacing: mirror.typography.wordSpacing,
              textAlign: mirror.typography.textAlign as any,
              textIndent: mirror.typography.textIndent,
              textTransform: mirror.typography.textTransform as any,
              whiteSpace: mirror.isTextarea ? 'pre-wrap' : 'pre',
              wordWrap: mirror.isTextarea ? 'break-word' : 'normal',
              overflowWrap: mirror.isTextarea ? 'break-word' : 'normal',
              display: mirror.isTextarea ? 'block' : 'flex',
              alignItems: mirror.isTextarea ? undefined : 'center',
              color: 'transparent',
              WebkitTextFillColor: 'transparent',
              transform: `translate3d(${-mirror.scrollLeft}px, ${-mirror.scrollTop}px, 0)`,
            }}
          >
            <div>
              {mirror.segments.map((seg, idx) => {
                if (!seg.issue) {
                  return <span key={idx}>{seg.text}</span>;
                }
                const spanKey = `${mirror.instanceId}::${seg.issue.id}`;
                const isSelected = activeSelectionSignature === spanKey;
                const isRed = seg.tone === 'red';
                return (
                  <span
                    key={spanKey}
                    data-spellcheck-span={spanKey}
                    data-spellcheck-tone={seg.tone}
                    style={{
                      color: 'transparent',
                      WebkitTextFillColor: 'transparent',
                      backgroundImage: isRed ? RED_WAVE_SVG : BLUE_WAVE_SVG,
                      backgroundRepeat: 'repeat-x',
                      backgroundPosition: '0 100%',
                      backgroundSize: '6px 3px',
                      paddingBottom: '2px',
                      backgroundColor: isSelected
                        ? isRed
                          ? 'rgba(239, 68, 68, 0.14)'
                          : 'rgba(59, 130, 246, 0.16)'
                        : 'transparent',
                      borderRadius: isSelected ? '2px' : undefined,
                    }}
                  >
                    {seg.text}
                  </span>
                );
              })}
              {mirror.isTextarea && mirror.segments[mirror.segments.length - 1]?.text.endsWith('\n')
                ? '\u200b'
                : null}
            </div>
          </div>
        </div>
      ))}
    </>
  );
};

export default SpellcheckUnderlinesOverlay;
