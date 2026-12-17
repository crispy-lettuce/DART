import { type ReactNode, useEffect, useRef } from 'react';
import styles from './celebrate.module.css';

/**
 * A full-screen celebration over the scoreboard. It starts by itself; a tap anywhere or any key
 * closes it (the tap is caught here, so it never presses a key underneath). With `autoMs` it also
 * closes by itself. Reduce Motion and accessibility mode show its last frame without movement.
 */
export function Overlay({
  label,
  onDone,
  autoMs,
  className,
  children,
}: {
  /** What a screen reader says: "Leg won by Jojo", "180". */
  label: string;
  onDone: () => void;
  /** Close by itself after this long (the notable shots); left out, it waits for a tap. */
  autoMs?: number;
  className?: string | undefined;
  children: ReactNode;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    button.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      done.current();
    };
    window.addEventListener('keydown', onKey, true);
    const t = autoMs === undefined ? undefined : setTimeout(() => done.current(), autoMs);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (t !== undefined) clearTimeout(t);
    };
  }, [autoMs]);

  return (
    <div
      className={`${styles.overlay} ${className ?? ''}`}
      role={autoMs === undefined ? 'dialog' : 'status'}
      aria-modal={autoMs === undefined ? true : undefined}
      aria-label={label}
      data-testid="celebration"
    >
      {children}
      <button
        ref={button}
        type="button"
        className={styles.catcher}
        aria-label={autoMs === undefined ? 'Continue' : 'Close'}
        onClick={() => done.current()}
      />
    </div>
  );
}
