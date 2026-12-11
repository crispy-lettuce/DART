import { describe, expect, test } from 'vitest';
import { type ReportFacts, URL_MAX, reportBody, reportUrl } from './report';

const facts: ReportFacts = {
  version: '2026-12-11.1',
  page: '#/more/help',
  look: 'modernist, dark',
  screen: '390 x 844, in the browser, online',
  browser: 'Test browser',
};

describe('report', () => {
  test('a bug: "Bug: " title, bug label, the words then the facts', () => {
    const url = new URL(reportUrl('bug', ' Score wrong ', 'I scored 60.', facts) ?? '');
    expect(url.origin + url.pathname).toBe('https://github.com/crispy-lettuce/DART/issues/new');
    expect(url.searchParams.get('title')).toBe('Bug: Score wrong');
    expect(url.searchParams.get('labels')).toBe('bug');
    const body = url.searchParams.get('body') ?? '';
    expect(body.startsWith('I scored 60.\n\n---\n')).toBe(true);
    expect(body).toContain('- Version 2026-12-11.1');
    expect(body).toContain('- Look: modernist, dark');
  });

  test('an idea: "Idea: " title, enhancement label', () => {
    const url = new URL(reportUrl('idea', 'Shanghai', '', facts) ?? '');
    expect(url.searchParams.get('title')).toBe('Idea: Shanghai');
    expect(url.searchParams.get('labels')).toBe('enhancement');
    expect(url.searchParams.get('body')).toBe(reportBody('', facts));
  });

  test('too long is refused, not cut', () => {
    expect(reportUrl('bug', 'Long', 'x'.repeat(URL_MAX), facts)).toBeNull();
  });
});
