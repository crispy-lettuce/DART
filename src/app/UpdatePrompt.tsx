import { useRegisterSW } from 'virtual:pwa-register/react';
import styles from './UpdatePrompt.module.css';

/** "New version – Reload" bar, shown when a new service worker is waiting. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className={styles.bar} role="status">
      <span>New version</span>
      <button type="button" className={styles.primary} onClick={() => void updateServiceWorker(true)}>
        Reload
      </button>
      <button type="button" className={styles.secondary} onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  );
}
