import { type ReactNode, useEffect, useRef } from 'react';
import ui from '../ui.module.css';
import { useModal } from './useModal';

/**
 * A modal panel from the bottom of the screen. Focus moves into it and the page behind is inert; on
 * closing, focus goes back to the button that opened it. Escape and the backdrop close it if allowed.
 */
export function Sheet({
  title,
  children,
  onClose,
  labelledBy = 'sheet-title',
}: {
  title: ReactNode;
  children: ReactNode;
  onClose?: () => void;
  labelledBy?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref, 'button:not([disabled]), input');
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className={ui.scrim} onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy} className={ui.sheet} tabIndex={-1}>
        <h2 id={labelledBy} className={ui.sheetTitle}>
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
