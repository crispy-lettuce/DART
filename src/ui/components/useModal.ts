import { type RefObject, useEffect, useState } from 'react';

/**
 * Makes the element a modal while it is mounted: focus moves into it, everything else on the page is
 * `inert` (it can't be tapped, tabbed to or read out), and focus goes back to whatever had it before,
 * normally the button that opened it, when it closes.
 *
 * `initialFocus` picks the element to focus first; with none, or none matching, the element itself is
 * focused (give it tabIndex={-1}).
 */
export function useModal(ref: RefObject<HTMLElement | null>, initialFocus?: string): void {
  // Read during the first render, before this modal's own focus move, so StrictMode's second effect run
  // still sees the opener.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Make every sibling of the modal and of each of its ancestors inert, up to <body>.
    const made: Element[] = [];
    for (let node: Element = el; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of Array.from(node.parentElement.children)) {
        if (sibling === node || sibling.hasAttribute('inert') || sibling instanceof HTMLScriptElement) continue;
        sibling.setAttribute('inert', '');
        made.push(sibling);
      }
    }
    if (!el.contains(document.activeElement)) {
      const first = initialFocus ? el.querySelector<HTMLElement>(initialFocus) : null;
      (first ?? el).focus();
    }
    return () => {
      for (const sibling of made) sibling.removeAttribute('inert');
      if (opener?.isConnected && !opener.closest('[inert]')) opener.focus();
    };
  }, [ref, initialFocus, opener]);
}
