import { describe, expect, test } from 'vitest';
import { CHANGELOG, changelogProblems, compareVersions, splitChange } from './changelog';

describe('changelog.json', () => {
  test('is well formed: YYYY-MM-DD.N, newest first, every change New:, Changed:, Fixed: or Safer:', () => {
    expect(changelogProblems(CHANGELOG)).toEqual([]);
  });

  test('finds the problems it should', () => {
    const ok = { version: '2026-12-11.1', date: '2026-12-11', issues: [], changes: ['New: a thing'] };
    expect(changelogProblems([{ ...ok, version: '2026-12-11' }])).not.toEqual([]);
    expect(changelogProblems([{ ...ok, date: '2026-12-10' }])).not.toEqual([]);
    expect(changelogProblems([{ ...ok, changes: ['Added a thing'] }])).not.toEqual([]);
    expect(changelogProblems([ok, { ...ok, version: '2026-12-11.2' }])).not.toEqual([]);
    expect(changelogProblems([{ ...ok, version: '2026-12-11.2' }, ok])).toEqual([]);
  });
});

describe('compareVersions', () => {
  test('orders by date, then by the count', () => {
    expect(compareVersions('2026-12-11.1', '2026-12-11.2')).toBeLessThan(0);
    expect(compareVersions('2026-12-11.10', '2026-12-11.9')).toBeGreaterThan(0);
    expect(compareVersions('2026-12-10.5', '2026-12-11.1')).toBeLessThan(0);
    expect(compareVersions('2026-12-11.1', '2026-12-11.1')).toBe(0);
  });
});

describe('splitChange', () => {
  test('splits the kind from the words', () => {
    expect(splitChange('Fixed: the score')).toEqual({ kind: 'Fixed', text: 'the score' });
    expect(splitChange('Something else')).toEqual({ kind: null, text: 'Something else' });
  });
});
