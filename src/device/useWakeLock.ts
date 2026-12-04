import { useEffect } from 'react';
import { useSetting } from '../data/hooks';

/** Keeps the screen on while `active`, re-acquiring the lock when the app comes back to the front. */
export function useWakeLock(wanted: boolean): void {
  const [keepAwake] = useSetting('keepAwake');
  const active = wanted && keepAwake;
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) void lock.release();
      } catch {
        // refused (battery saver) or not supported
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [active]);
}
