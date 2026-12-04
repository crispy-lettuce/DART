import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { type Dart, SCORING_DARTS, label, score } from '../core/dart';
import { allCheckouts, bestCheckout, bogeyNumbers, canFinish, minDartsToFinish, routeLabel } from './checkout';
import { CHECKOUT_OVERRIDES } from './checkout-overrides';
import { type FinishRule, isFinishingDart, maxFinish } from './rules';

const RULES: FinishRule[] = ['double', 'master', 'straight'];

/**
 * Independent oracle: every sequence of 1–3 scoring darts, played with the bust rule
 * written out longhand, bucketed by the score it finishes.
 */
function oracle(rule: FinishRule): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  const legalLast = (d: Dart) =>
    rule === 'straight' ? true : d.multiplier === 2 || (rule === 'master' && d.multiplier === 3);
  const visit = (seq: Dart[]) => {
    const start = seq.reduce((n, d) => n + score(d), 0);
    let left = start;
    for (let i = 0; i < seq.length; i++) {
      const d = seq[i] as Dart;
      left -= score(d);
      const last = i === seq.length - 1;
      if (left === 0) {
        if (last && legalLast(d)) {
          const set = out.get(start) ?? new Set<string>();
          set.add(seq.map(label).join(' '));
          out.set(start, set);
        }
        return;
      }
      if (left < 0 || (left === 1 && rule !== 'straight')) return;
    }
  };
  for (const a of SCORING_DARTS) {
    visit([a]);
    for (const b of SCORING_DARTS) {
      visit([a, b]);
      for (const c of SCORING_DARTS) visit([a, b, c]);
    }
  }
  return out;
}

describe('checkout finder', () => {
  test.each(RULES)(
    'matches a brute-force oracle for every score from 1 to 181 (%s out)',
    (rule) => {
      const truth = oracle(rule);
      for (let s = 1; s <= 181; s++) {
        const expected = truth.get(s) ?? new Set<string>();
        const found = new Set(allCheckouts(s, 3, rule).map(routeLabel));
        expect(found, `score ${s}`).toEqual(expected);
        const best = bestCheckout(s, 3, rule, { ignoreOverrides: true });
        if (expected.size === 0) {
          expect(best).toBeNull();
          expect(canFinish(s, 3, rule)).toBe(false);
        } else {
          expect(best).not.toBeNull();
          const min = Math.min(...[...expected].map((r) => r.split(' ').length));
          expect(best?.length).toBe(min);
          expect(minDartsToFinish(s, rule)).toBe(min);
          expect(expected.has(routeLabel(best ?? []))).toBe(true);
        }
        for (const darts of [1, 2]) {
          const shorter = new Set([...expected].filter((r) => r.split(' ').length <= darts));
          expect(new Set(allCheckouts(s, darts, rule).map(routeLabel))).toEqual(shorter);
          expect(canFinish(s, darts, rule)).toBe(shorter.size > 0);
        }
      }
      // Exhaustive: about a second locally, several on a busy CI runner measuring coverage.
    },
    30_000,
  );

  test('bogey numbers depend on the finish rule (P4)', () => {
    expect(bogeyNumbers('double')).toEqual([159, 162, 163, 165, 166, 168, 169]);
    expect(bogeyNumbers('master')).toEqual([163, 166, 169, 172, 173, 175, 176, 178, 179]);
    expect(bogeyNumbers('straight')).toEqual([163, 166, 169, 172, 173, 175, 176, 178, 179]);
  });

  test('highest finish: 170 for Double out, 180 otherwise (P5)', () => {
    expect(maxFinish('double')).toBe(170);
    expect(bestCheckout(171, 3, 'double')).toBeNull();
    expect(routeLabel(bestCheckout(180, 3, 'master') ?? [])).toBe('T20 T20 T20');
    expect(routeLabel(bestCheckout(180, 3, 'straight') ?? [])).toBe('T20 T20 T20');
  });

  test('well-known routes', () => {
    const route = (s: number, darts = 3, rule: FinishRule = 'double') => routeLabel(bestCheckout(s, darts, rule) ?? []);
    expect(route(121)).toBe('T20 T11 D14');
    expect(route(100)).toBe('T20 D20');
    expect(route(60)).toBe('S20 D20');
    expect(route(50)).toBe('BULL');
    expect(route(41)).toBe('S9 D16');
    expect(route(32)).toBe('D16');
    expect(route(3)).toBe('S1 D1');
    expect(route(120)).toBe('T20 S20 D20');
    expect(route(100, 1)).toBe('');
    expect(route(57, 3, 'master')).toBe('T19');
    expect(route(20, 3, 'straight')).toBe('S20');
    expect(route(1, 3, 'straight')).toBe('S1');
  });

  test('a preferred double wins when it needs no extra darts, and over the override table', () => {
    expect(routeLabel(bestCheckout(121, 3, 'double', { preferredDouble: 20 }) ?? [])).toMatch(/D20$/);
    expect(routeLabel(bestCheckout(40, 3, 'double', { preferredDouble: 16 }) ?? [])).toBe('D20');
    expect(routeLabel(bestCheckout(50, 2, 'double', { preferredDouble: 25 }) ?? [])).toBe('BULL');
    expect(routeLabel(bestCheckout(121, 3, 'double', { ignoreOverrides: true }) ?? [])).not.toBe('T20 T11 D14');
  });

  test('every override is a legal route; one dart more than the fewest only to avoid the bull', () => {
    for (const [s, { route, source }] of Object.entries(CHECKOUT_OVERRIDES)) {
      const score = Number(s);
      const legal = new Set(allCheckouts(score, 3, 'double').map(routeLabel));
      expect(legal.has(route), `${s}: ${route}`).toBe(true);
      const min = minDartsToFinish(score, 'double') ?? 0;
      const darts = route.split(' ').length;
      if (darts === min) continue;
      expect(darts, `${s}: ${route}`).toBe(min + 1);
      expect(source).toBe('both charts avoid the bull');
      expect(route).not.toContain('BULL');
      expect(routeLabel(bestCheckout(score, min, 'double') ?? [])).toContain('BULL');
    }
  });

  test('a longer override applies only when the darts left allow it', () => {
    expect(routeLabel(bestCheckout(110, 3, 'double') ?? [])).toBe('T20 S18 D16');
    expect(routeLabel(bestCheckout(110, 2, 'double') ?? [])).toBe('T20 BULL');
  });

  test('routes taken from the charts', () => {
    const route = (s: number) => routeLabel(bestCheckout(s, 3, 'double') ?? []);
    expect(route(129)).toBe('T19 T16 D12');
    expect(route(99)).toBe('T19 S10 D16');
    expect(route(64)).toBe('T16 D8');
    expect(route(170)).toBe('T20 T20 BULL');
  });

  test('nonsense scores have no route', () => {
    expect(allCheckouts(0, 3, 'double')).toEqual([]);
    expect(allCheckouts(2.5, 3, 'double')).toEqual([]);
    expect(minDartsToFinish(0, 'double')).toBeNull();
    expect(minDartsToFinish(181, 'straight')).toBeNull();
    expect(bestCheckout(1, 3, 'double')).toBeNull();
  });

  test('property: a suggested route adds up and ends on a legal finishing dart', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 1, max: 3 }),
        fc.constantFrom(...RULES),
        fc.option(fc.constantFrom(...[...Array.from({ length: 20 }, (_, i) => i + 1), 25]), { nil: undefined }),
        (left, darts, rule, preferred) => {
          const r = bestCheckout(left, darts, rule, preferred === undefined ? {} : { preferredDouble: preferred });
          if (r === null) return !canFinish(left, darts, rule);
          const last = r[r.length - 1] as Dart;
          return (
            r.length <= darts &&
            r.reduce((n, d) => n + score(d), 0) === left &&
            isFinishingDart(last, rule) &&
            r.every((d) => d.multiplier > 0)
          );
        },
      ),
      { numRuns: 2000 },
    );
  });
});
