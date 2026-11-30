/**
 * A single dart: what it hit and, for tap-the-board entry, where it landed.
 *
 * - Numbers 1–20 take multiplier 1 (single), 2 (double) or 3 (treble).
 * - Segment 25 is the bull: multiplier 1 is the outer bull (25), 2 is the bull (50).
 * - A miss is segment 0, multiplier 0.
 *
 * The bull (50) counts as a double for double in and double out.
 */
export type NumberSegment = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20;
export type Segment = 0 | NumberSegment | 25;
export type Multiplier = 0 | 1 | 2 | 3;

export interface Dart {
  readonly segment: Segment;
  readonly multiplier: Multiplier;
  /** Millimetres from the board centre, x to the right, y up (tap-the-board only). */
  readonly x?: number;
  readonly y?: number;
}

export const BULL = 25 as const;
export const MISS: Dart = Object.freeze({ segment: 0, multiplier: 0 });

export function isNumberSegment(n: number): n is NumberSegment {
  return Number.isInteger(n) && n >= 1 && n <= 20;
}

/** True when the segment/multiplier pair can actually be hit. */
export function isValidDart(d: { segment: number; multiplier: number }): d is Dart {
  if (d.segment === 0) return d.multiplier === 0;
  if (d.segment === BULL) return d.multiplier === 1 || d.multiplier === 2;
  return isNumberSegment(d.segment) && (d.multiplier === 1 || d.multiplier === 2 || d.multiplier === 3);
}

export function score(d: Dart): number {
  return d.segment * d.multiplier;
}

/** Doubles and the bull (50). */
export function isDouble(d: Dart): boolean {
  return d.multiplier === 2;
}

export function isTreble(d: Dart): boolean {
  return d.multiplier === 3;
}

export function isMiss(d: Dart): boolean {
  return d.multiplier === 0;
}

export function single(n: NumberSegment): Dart {
  return { segment: n, multiplier: 1 };
}
export function double(n: NumberSegment): Dart {
  return { segment: n, multiplier: 2 };
}
export function treble(n: NumberSegment): Dart {
  return { segment: n, multiplier: 3 };
}
export const OUTER_BULL: Dart = Object.freeze({ segment: BULL, multiplier: 1 });
export const BULLSEYE: Dart = Object.freeze({ segment: BULL, multiplier: 2 });

/**
 * Short label: "S20", "D16", "T19", "25" (outer bull), "BULL" (50), "M" (miss).
 */
export function label(d: Dart): string {
  if (d.multiplier === 0) return 'M';
  if (d.segment === BULL) return d.multiplier === 2 ? 'BULL' : '25';
  return `${'SDT'[d.multiplier - 1] ?? '?'}${d.segment}`;
}

/**
 * Parses a label. Accepts S/D/T + 1–20, a bare number 1–20 (single), "25", "S25", "OB",
 * "SB" (outer bull), "BULL", "D25", "DB", "50" (bull), and "M", "MISS", "0" (miss). Case-insensitive.
 * Throws on anything else; it is meant for tests, fixtures and the override table.
 */
export function parseDart(text: string): Dart {
  const t = text.trim().toUpperCase();
  if (t === 'M' || t === 'MISS' || t === '0') return MISS;
  if (t === '25' || t === 'S25' || t === 'OB' || t === 'SB') return OUTER_BULL;
  if (t === 'BULL' || t === 'D25' || t === 'DB' || t === '50' || t === 'BULLSEYE') return BULLSEYE;
  const m = /^([SDT]?)(\d{1,2})$/.exec(t);
  if (m) {
    const n = Number(m[2]);
    if (isNumberSegment(n)) {
      const mult = m[1] === 'D' ? 2 : m[1] === 'T' ? 3 : 1;
      return { segment: n, multiplier: mult };
    }
  }
  throw new Error(`Not a dart: "${text}"`);
}

/** Parses a space-separated list such as "T20 T19 D12". */
export function parseDarts(text: string): Dart[] {
  return text
    .split(/[\s,]+/)
    .filter((s) => s.length > 0)
    .map(parseDart);
}

export function sameTarget(a: Dart, b: Dart): boolean {
  return a.segment === b.segment && a.multiplier === b.multiplier;
}

/** Every distinct scoring target (62: 20 numbers × 3 rings, outer bull, bull), without the miss. */
export const SCORING_DARTS: readonly Dart[] = Object.freeze([
  ...[1, 2, 3].flatMap((mult) =>
    Array.from({ length: 20 }, (_, i) => ({ segment: (i + 1) as NumberSegment, multiplier: mult as Multiplier })),
  ),
  OUTER_BULL,
  BULLSEYE,
]);

/** Every distinct dart outcome (63), including the miss. */
export const ALL_DARTS: readonly Dart[] = Object.freeze([...SCORING_DARTS, MISS]);
