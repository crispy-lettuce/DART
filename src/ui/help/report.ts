import { REPO } from '../../app/changelog';

/** Help → Report a bug or an idea: GitHub's own new-issue page, filled in, sent by the person signed in as themselves. */
export type ReportKind = 'bug' | 'idea';

/** What the app adds under the words: nothing from anyone's matches or names. */
export type ReportFacts = {
  version: string;
  page: string;
  look: string;
  screen: string;
  browser: string;
};

export const TITLE_MAX = 120;
/** GitHub refuses very long addresses; longer is refused here, never cut. */
export const URL_MAX = 7500;

export function reportBody(details: string, facts: ReportFacts): string {
  const words = details.trim();
  return [
    ...(words ? [words, ''] : []),
    '---',
    'From the app (no matches, names or other personal details):',
    `- Version ${facts.version}`,
    `- Page: ${facts.page}`,
    `- Look: ${facts.look}`,
    `- Screen: ${facts.screen}`,
    `- Browser: ${facts.browser}`,
  ].join('\n');
}

/**
 * The new-issue address, or null if it would be too long. The title is prefixed "Bug: " or "Idea: ":
 * GitHub applies a label from a link only for someone allowed to label, so the prefix is what sorts it.
 */
export function reportUrl(kind: ReportKind, title: string, details: string, facts: ReportFacts): string | null {
  const params = new URLSearchParams({
    title: `${kind === 'bug' ? 'Bug' : 'Idea'}: ${title.trim()}`,
    labels: kind === 'bug' ? 'bug' : 'enhancement',
    body: reportBody(details, facts),
  });
  const url = `https://github.com/${REPO}/issues/new?${params.toString()}`;
  return url.length > URL_MAX ? null : url;
}

let lastPage = '';

/** Remembers the last page before Help, so a report says where the person was. Returns a stop function. */
export function startPageTrail(): () => void {
  const note = () => {
    if (!window.location.hash.startsWith('#/more/help')) lastPage = window.location.hash || '#/';
  };
  note();
  window.addEventListener('hashchange', note);
  return () => window.removeEventListener('hashchange', note);
}

/** The facts from the browser this is running in. */
export function currentFacts(version: string): ReportFacts {
  const root = document.documentElement;
  const look = root.dataset.look === 'modernist' ? 'modernist' : 'classic';
  const theme = root.dataset.theme;
  const dark = theme === 'night' || (theme !== 'day' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const installed = window.matchMedia('(display-mode: standalone)').matches;
  return {
    version,
    page: lastPage && lastPage !== window.location.hash ? `${lastPage}, then Help` : window.location.hash || '#/',
    look: `${look}, ${dark ? 'dark' : 'light'}`,
    screen: `${window.innerWidth} x ${window.innerHeight}, ${installed ? 'installed' : 'in the browser'}, ${
      navigator.onLine ? 'online' : 'offline'
    }`,
    browser: navigator.userAgent,
  };
}
