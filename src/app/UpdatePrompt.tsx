import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { showToast } from '../ui/components/toast';
import type { ChangelogEntry } from './changelog';
import styles from './UpdatePrompt.module.css';

/**
 * "UPDATE · A new version is ready. · RELOAD", shown when a new service worker is waiting. It names the
 * version from changelog.json, fetched fresh (the service worker doesn't keep that file).
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const [next, setNext] = useState('');
  useEffect(() => {
    if (!needRefresh) return;
    let live = true;
    fetch(`${import.meta.env.BASE_URL}changelog.json`, { cache: 'no-store' })
      .then((r) => (r.ok ? (r.json() as Promise<ChangelogEntry[]>) : []))
      .then((list) => {
        const v = list[0]?.version;
        if (live && v && v !== __APP_VERSION__) setNext(v);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [needRefresh]);
  if (!needRefresh) return null;
  return (
    <div className={styles.bar} role="status">
      <b className={styles.tag}>Update</b>
      <span className={styles.text}>A new version{next ? ` (${next})` : ''} is ready.</span>
      <button type="button" className={styles.primary} onClick={() => void updateServiceWorker(true)}>
        Reload
      </button>
      <button type="button" className={styles.secondary} onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  );
}

const SEEN_KEY = 'dart.version';

/**
 * Once per device after an update: "Updated to 2026-12-14.1: see what's new in More → Help".
 * Nothing on a first visit; the version is remembered either way.
 */
export function useUpdatedNote(): void {
  useEffect(() => {
    let seen: string | null;
    try {
      seen = localStorage.getItem(SEEN_KEY);
      localStorage.setItem(SEEN_KEY, __APP_VERSION__);
    } catch {
      return;
    }
    if (seen === null || seen === __APP_VERSION__) return;
    showToast(`Updated to ${__APP_VERSION__}: see what's new in More → Help`, {
      label: 'Open',
      run: () => {
        window.location.hash = '#/more/help';
      },
    });
  }, []);
}
