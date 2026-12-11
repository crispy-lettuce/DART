import entries from '../../public/changelog.json';

/**
 * One release, newest first in public/changelog.json. That file is three things at once: the app's
 * version (its first entry, which vite.config.ts builds into __APP_VERSION__), Help → What's new, and,
 * fetched fresh, how the update bar names the version waiting.
 */
export type ChangelogEntry = {
  /** YYYY-MM-DD.N, from the UTC date; N counts releases that day. */
  version: string;
  date: string;
  /** GitHub issues this release closes. */
  issues: number[];
  /** Each starts New:, Changed:, Fixed: or Safer:, and says what someone will notice and where. */
  changes: string[];
};

export const CHANGELOG: readonly ChangelogEntry[] = entries;

export const REPO = 'crispy-lettuce/DART';
export const CHANGELOG_URL = `https://github.com/${REPO}/blob/main/public/changelog.json`;

const KINDS = ['New', 'Changed', 'Fixed', 'Safer'] as const;
export type ChangeKind = (typeof KINDS)[number];

/** Splits "Fixed: the thing" into its kind and its words. */
export function splitChange(change: string): { kind: ChangeKind | null; text: string } {
  const m = /^(\w+): (.*)$/s.exec(change);
  const kind = KINDS.find((k) => k === m?.[1]) ?? null;
  return kind && m ? { kind, text: m[2] ?? '' } : { kind: null, text: change };
}

/** Problems with the changelog's shape, for the unit test: empty when it is fine. */
export function changelogProblems(list: readonly ChangelogEntry[]): string[] {
  const problems: string[] = [];
  if (list.length === 0) problems.push('The changelog is empty.');
  const seen = new Set<string>();
  list.forEach((e, i) => {
    if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(e.version)) problems.push(`${e.version}: not YYYY-MM-DD.N`);
    if (!e.version.startsWith(`${e.date}.`)) problems.push(`${e.version}: its date is ${e.date}`);
    if (seen.has(e.version)) problems.push(`${e.version}: listed twice`);
    seen.add(e.version);
    const next = list[i + 1];
    if (next && compareVersions(e.version, next.version) <= 0) problems.push(`${e.version}: not newest first`);
    if (e.changes.length === 0) problems.push(`${e.version}: no changes`);
    for (const c of e.changes) if (splitChange(c).kind === null) problems.push(`${e.version}: "${c.slice(0, 40)}…"`);
  });
  return problems;
}

/** Orders two versions: negative if a is older. */
export function compareVersions(a: string, b: string): number {
  const [da = '', na = '0'] = a.split(/\.(?=\d+$)/);
  const [db = '', nb = '0'] = b.split(/\.(?=\d+$)/);
  return da === db ? Number(na) - Number(nb) : da < db ? -1 : 1;
}
