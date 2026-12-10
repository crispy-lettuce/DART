/**
 * The Modernist look (src/ui/modernist.css) must meet the same bar as Classic in Day, Night and
 * accessibility mode: 4.5:1 for text, 3:1 for marks (focus ring, hint bar, bars). Muted text and soft
 * rules are rgba tints, as Modernist writes them, so they are blended over the ground they sit on.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const css = readFileSync(new URL('../../src/ui/modernist.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No block ${selector}`);
  const open = css.indexOf('{', start);
  const text = css.slice(open + 1, css.indexOf('}', open));
  return Object.fromEntries(
    [...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]),
  );
}

const LOOK = ":root[data-look='modernist']";
const day = block(LOOK);
const night = { ...day, ...block(`${LOOK}[data-theme='night']`) };
const nightBySystem = { ...day, ...block(`${LOOK}:not([data-theme='day'])`) };
const dayAccess = { ...day, ...block(`${LOOK}[data-access='on']`) };
const nightAccess = { ...night, ...block(`${LOOK}[data-access='on'][data-theme='night']`) };
const nightAccessBySystem = { ...night, ...block(`${LOOK}[data-access='on']:not([data-theme='day'])`) };

type Rgb = [number, number, number];

function hex(v: string): Rgb {
  if (!/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`Not a hex colour: ${v}`);
  return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) as Rgb;
}

/** A token as an opaque colour, blending an rgba() tint over the ground it sits on. */
function solid(theme: Record<string, string>, name: string, ground?: Rgb): Rgb {
  const v = theme[name];
  if (!v) throw new Error(`No --${name}`);
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (!m) return hex(v);
  if (!ground) throw new Error(`--${name} is a tint and needs a ground`);
  const a = Number(m[4]);
  return [1, 2, 3].map((i, k) => Number(m[i]) * a + (ground[k] ?? 0) * (1 - a)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(theme: Record<string, string>, fg: string, bg: string): number {
  const ground = solid(theme, bg);
  const [hi, lo] = [luminance(solid(theme, fg, ground)), luminance(ground)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/** [foreground, ground, minimum ratio] */
const PAIRS: [string, string, number][] = [
  ['color-fg', 'color-bg', 4.5],
  ['color-muted', 'color-bg', 4.5],
  ['color-fg', 'color-surface', 4.5],
  ['color-muted', 'color-surface', 4.5],
  ['color-accent-text', 'color-bg', 4.5],
  ['color-accent-text', 'color-surface', 4.5],
  ['color-on-accent', 'color-accent', 4.5],
  ['color-bg', 'color-fg', 4.5], // inverted blocks (selected segment, selected tab)
  ['color-accent-line', 'color-bg', 3], // focus ring, hint bar, caret
  ['color-accent-line', 'color-surface', 3],
  ['color-accent-bar', 'color-bg', 3], // bars, chart fills
];

describe('Modernist look tokens', () => {
  test.each([
    ['day', day],
    ['night', night],
    ['day, large text and high contrast', dayAccess],
    ['night, large text and high contrast', nightAccess],
  ] as const)('%s: every pair meets its minimum', (_, theme) => {
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(theme, fg, bg);
      expect(ratio, `${fg} on ${bg}: ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
    }
  });

  test('accessibility mode makes muted text stronger', () => {
    expect(contrast(dayAccess, 'color-muted', 'color-bg')).toBeGreaterThan(contrast(day, 'color-muted', 'color-bg'));
    expect(contrast(nightAccess, 'color-muted', 'color-bg')).toBeGreaterThan(
      contrast(night, 'color-muted', 'color-bg'),
    );
  });

  test('night by the system setting matches night by choice', () => {
    expect(nightBySystem).toEqual(night);
    expect(nightAccessBySystem).toEqual(nightAccess);
  });

  test("the values are the design system's, apart from DART's Night fill", () => {
    expect([day['color-bg'], day['color-fg'], day['color-accent'], day['color-accent-text']]).toEqual([
      '#f3f2f2',
      '#201e1d',
      '#dd2b0f',
      '#ae1800',
    ]);
    expect(day['color-accent-line']).toBe('#ec3013');
    expect([night['color-bg'], night['color-fg'], night['color-accent-text'], night['color-accent-line']]).toEqual([
      '#161514',
      '#f1eeec',
      '#ff9783',
      '#ff563c',
    ]);
    // DART exception (docs/MODERNIST.md, Q3): a deeper red behind paper words at night.
    expect(night['color-accent']).toBe('#c42a12');
    expect(contrast(night, 'color-on-accent', 'color-accent')).toBeGreaterThanOrEqual(4.5);
  });

  test('controls take 1 px borders and Archivo', () => {
    expect(day['line-control']).toBe('var(--rule-width)');
    expect(day['font-sans']?.startsWith("'Archivo'")).toBe(true);
  });
});
