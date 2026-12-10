import { type ReactNode, useRef } from 'react';
import ui from '../ui.module.css';
import { useModal } from './useModal';

/** A full-screen modal (a leg or match result). Focus moves to it and the page behind is inert. */
export function Overlay({
  className,
  labelledBy,
  children,
}: {
  className: string | undefined;
  labelledBy: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      className={`${className ?? ''} ${ui.modal}`}
      tabIndex={-1}
    >
      {children}
    </div>
  );
}
