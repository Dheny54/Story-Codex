import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Resolves the active DOM container where global modals, overlays, and popovers
 * should portal so they always sit above Sticky Headers, Sidebars, and blurred panels,
 * while remaining visible when an element or the document enters browser fullscreen.
 */
export function resolveModalPortalTarget(doc?: Document | null): HTMLElement | null {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return null;

  const fsEl = targetDoc.fullscreenElement as HTMLElement | null;
  if (fsEl && fsEl !== targetDoc.documentElement && fsEl !== targetDoc.body) {
    return fsEl;
  }

  return targetDoc.body;
}

export const ModalPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [target, setTarget] = useState<HTMLElement | null>(() => resolveModalPortalTarget());

  useEffect(() => {
    const syncTarget = () => {
      setTarget(resolveModalPortalTarget());
    };
    syncTarget();
    document.addEventListener('fullscreenchange', syncTarget);
    document.addEventListener('webkitfullscreenchange', syncTarget);
    return () => {
      document.removeEventListener('fullscreenchange', syncTarget);
      document.removeEventListener('webkitfullscreenchange', syncTarget);
    };
  }, []);

  if (!target) return <>{children}</>;
  return createPortal(children, target);
};
