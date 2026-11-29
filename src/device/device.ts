/**
 * Device features, each optional: the app works without any of them.
 * Vibration works on Android Chrome but not on iPhone (R14).
 */

export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
  } catch {
    // not supported
  }
}

export const VIBRATE_BUST = [60, 60, 60];
export const VIBRATE_GAME_SHOT = [200];

/** Asks the browser not to clear our storage when space is short. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // not supported
  }
  return false;
}
