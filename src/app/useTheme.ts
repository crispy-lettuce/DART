import { useEffect } from 'react';
import { useSetting } from '../data/hooks';
import type { Look } from '../data/settings';

/** Keeps a copy of a display setting in localStorage, where index.html reads it before the first paint. */
function remember(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private browsing or storage full: the look is still applied, just after the first paint.
  }
}

/** The browser bar colour: the page background of the look and theme. Matches index.html. */
export function themeColour(look: Look, dark: boolean): string {
  if (look === 'modernist') return dark ? '#161514' : '#F3F2F2';
  return dark ? '#141414' : '#F2F0EB';
}

/**
 * Applies the theme setting to <html data-theme> ("system" follows the phone's dark mode) and the look
 * to <html data-look>.
 */
export function useTheme(): void {
  const [theme, , themeLoaded] = useSetting('theme');
  const [look, , lookLoaded] = useSetting('look');
  useEffect(() => {
    // Until the settings are read, keep what index.html applied rather than flashing the defaults.
    if (!themeLoaded || !lookLoaded) return;
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    if (look === 'modernist') root.dataset.look = 'modernist';
    else delete root.dataset.look;
    remember('dart.theme', theme === 'system' ? null : theme);
    remember('dart.look', look === 'modernist' ? look : null);
    const dark = theme === 'night' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColour(look, dark));
  }, [theme, themeLoaded, look, lookLoaded]);
}

/**
 * The look in use, for the few layouts that differ between Classic and Modernist (stage 4). Until the
 * setting is read it trusts what index.html applied, so a Modernist screen never starts as Classic.
 */
export function useLook(): Look {
  const [look, , loaded] = useSetting('look');
  if (loaded) return look;
  return document.documentElement.dataset.look === 'modernist' ? 'modernist' : 'classic';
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
