import { useEffect, useRef, useState } from 'react';
import { dismissToast, useToast } from './toast';
import styles from './Toast.module.css';

/**
 * Where toasts appear. The status region is always there, so a screen reader hears each message
 * as it arrives. The timer stops while the pointer is over the toast or focus is in it.
 */
export function ToastHost() {
  const toast = useToast();
  // The id of the toast being held open, so a new toast starts its own timer.
  const [heldId, setHeldId] = useState<number | null>(null);
  const held = toast !== null && heldId === toast.id;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toast || held) return;
    const t = window.setTimeout(() => dismissToast(toast.id), toast.ms);
    return () => window.clearTimeout(t);
  }, [toast, held]);

  return (
    <div
      ref={ref}
      role="status"
      className={toast ? styles.toast : styles.empty}
      onPointerEnter={() => setHeldId(toast?.id ?? null)}
      onPointerLeave={() => setHeldId(null)}
      onFocus={() => setHeldId(toast?.id ?? null)}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget)) setHeldId(null);
      }}
    >
      {toast && (
        <>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              className={styles.action}
              onClick={() => {
                toast.action?.run();
                dismissToast(toast.id);
              }}
            >
              {toast.action.label}
            </button>
          )}
        </>
      )}
    </div>
  );
}
