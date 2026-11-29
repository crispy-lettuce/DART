import { useEffect } from 'react';
import { useSetting } from '../data/hooks';

/** Applies the theme setting to <html data-theme>. "system" follows the phone's dark mode. */
export function useTheme(): void {
  const [theme] = useSetting('theme');
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    const dark = theme === 'night' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#141414' : '#F2F0EB');
  }, [theme]);
}
