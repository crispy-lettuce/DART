import { useEffect } from 'react';
import { useSetting } from '../data/hooks';

/** Keeps a copy of a display setting in localStorage, where index.html reads it before the first paint. */
function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private browsing or storage full: the look is still applied, just after the first paint.
  }
}

/** Applies the theme setting to <html data-theme>. "system" follows the phone's dark mode. */
export function useTheme(): void {
  const [theme, , loaded] = useSetting('theme');
  useEffect(() => {
    // Until the setting is read, keep what index.html applied rather than flashing the default.
    if (!loaded) return;
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    remember('dart.theme', theme === 'system' ? null : theme);
    const dark = theme === 'night' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141414' : '#F2F0EB');
  }, [theme, loaded]);
}

/** Applies the display and hand settings to <html data-access> and <html data-hand>. */
export function useDisplayPrefs(): void {
  const [accessible, , accessLoaded] = useSetting('accessible');
  const [leftHanded, , handLoaded] = useSetting('leftHanded');
  useEffect(() => {
    if (!accessLoaded) return;
    const root = document.documentElement;
    if (accessible) root.dataset.access = 'on';
    else delete root.dataset.access;
    remember('dart.access', accessible ? 'on' : null);
  }, [accessible, accessLoaded]);
  useEffect(() => {
    if (!handLoaded) return;
    const root = document.documentElement;
    if (leftHanded) root.dataset.hand = 'left';
    else delete root.dataset.hand;
    remember('dart.hand', leftHanded ? 'left' : null);
  }, [leftHanded, handLoaded]);
}
