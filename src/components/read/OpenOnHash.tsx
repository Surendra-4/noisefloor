'use client';

import { useEffect } from 'react';

/**
 * Opens the folded <details> that holds the element named in the URL fragment, on load and whenever the
 * fragment changes, so a link to a folded FAQ question (/faq#api-key) lands on an open answer.
 */
export function OpenOnHash() {
  useEffect(() => {
    const open = () => {
      let id: string;
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!id) return;
      const details = document.getElementById(id)?.closest('details');
      if (details && !details.open) details.open = true;
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  return null;
}
