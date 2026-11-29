/**
 * Every text/background pair the design uses must meet WCAG AA in day and night:
 * 4.5:1, or 3:1 for large text (24 px and up, or 18.7 px bold).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = readFileSync(new URL('../../src/ui/tokens.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`No block ${selector}`);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

function vars(text: string): Record<string, string> {
  return Object.fromEntries(
    [...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]),
  );
}

const day = vars(block(':root {'));
const night = { ...day, ...vars(block(":root[data-theme='night'] {")) };
const nightBySystem = { ...day, ...vars(block(":root:not([data-theme='day']) {")) };

function colour(theme: Record<string, string>, name: string): string {
  let v = theme[name];
  for (let i = 0; v?.startsWith('var(') && i < 5; i++) v = theme[v.slice(6, -1)];
  if (!v || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`--${name} is not a hex colour: ${v}`);
  return v;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** [text, background, minimum ratio] */
const PAIRS: [string, string, number][] = [
  ['color-fg', 'color-bg', 4.5],
  ['color-muted', 'color-bg', 4.5],
  ['color-fg', 'color-surface', 4.5],
  ['color-muted', 'color-surface', 4.5],
  ['color-accent-text', 'color-bg', 4.5],
  ['color-on-accent', 'color-accent', 4.5],
  ['color-bg', 'color-fg', 4.5], // inverted blocks (selected tab, primary button)
];

describe('design tokens', () => {
  test('contrast maths', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#141414', '#f2f0eb')).toBeCloseTo(16.18, 1);
  });

  test.each([
    ['day', day],
    ['night', night],
  ] as const)('%s: every text pair meets AA', (_, theme) => {
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(colour(theme, fg), colour(theme, bg));
      expect(ratio, `${fg} on ${bg}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
    }
  });

  test('night mode by system setting matches night mode by choice', () => {
    expect(nightBySystem).toEqual(night);
  });

  test('Signal red as text on the dark background needs the lighter tint (P9)', () => {
    expect(contrast(colour(day, 'signal'), colour(day, 'ink'))).toBeLessThan(4.5);
    expect(colour(night, 'color-accent-text')).not.toBe(colour(night, 'signal'));
  });

  test('corners are square', () => {
    expect(day.radius).toBe('0');
  });
});
