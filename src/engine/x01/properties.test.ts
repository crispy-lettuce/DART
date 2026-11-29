/** Property tests over random legal X01 games (docs/PHASE-0.md section 7). */
import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS } from '../core/dart';
import type { GameEvent } from '../core/events';
import { players, settings } from '../test-utils';
import { type X01State, applyX01, keypadHint, replayX01, startX01 } from './game';
import type { X01Settings } from './rules';

type Action =
  | { t: 'dart'; i: number }
  | { t: 'submit' }
  | { t: 'undo' }
  | { t: 'visit'; total: number; gameShot: boolean; darts: number; atDouble: number };

const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 12, arbitrary: fc.integer({ min: 0, max: ALL_DARTS.length - 1 }).map((i) => ({ t: 'dart' as const, i })) },
  { weight: 4, arbitrary: fc.constant({ t: 'submit' as const }) },
  { weight: 1, arbitrary: fc.constant({ t: 'undo' as const }) },
  {
    weight: 3,
    arbitrary: fc.record({
      t: fc.constant('visit' as const),
      total: fc.integer({ min: 0, max: 180 }),
      gameShot: fc.boolean(),
      darts: fc.integer({ min: 0, max: 2 }),
      atDouble: fc.integer({ min: 0, max: 3 }),
    }),
  },
);

const game = fc.record({
  startScore: fc.constantFrom(101, 170, 301, 501),
  startRule: fc.constantFrom('straight' as const, 'double' as const, 'master' as const),
  finishRule: fc.constantFrom('double' as const, 'master' as const, 'straight' as const),
  count: fc.integer({ min: 1, max: 3 }),
  actions: fc.array(action, { minLength: 1, maxLength: 150 }),
});

/** Builds a log of accepted events only, as the app would, and the states along the way. */
type Game = typeof game extends fc.Arbitrary<infer T> ? T : never;

function play(g: Game) {
  const s: X01Settings = settings({
    startScore: g.startScore,
    startRule: g.startRule,
    finishRule: g.finishRule,
    format: { legs: { kind: 'bestOf', n: 3 } },
  });
  const participants = players(...['A', 'B', 'C'].slice(0, g.count));
  const log: GameEvent<X01Settings>[] = [{ kind: 'start', seq: 1, settings: s, participants }];
  const started = startX01({ kind: 'start', seq: 1, settings: s, participants });
  if (!started.ok) throw new Error('bad start');
  let state: X01State = started.value;
  const states: X01State[] = [state];
  for (const a of g.actions) {
    const seq = log.length + 1;
    let e: GameEvent<X01Settings>;
    if (a.t === 'dart') e = { kind: 'dart', seq, dart: ALL_DARTS[a.i]! };
    else if (a.t === 'submit') e = { kind: 'submit', seq };
    else if (a.t === 'undo') e = { kind: 'undo', seq };
    else {
      const h = keypadHint(state, a.total);
      const dartsUsed = h.dartsUsed[a.darts % Math.max(1, h.dartsUsed.length)];
      const checkout = h.outcome === 'checkout' && (!h.askGameShot || a.gameShot);
      e = {
        kind: 'visit',
        seq,
        total: a.total,
        ...(h.askGameShot ? { gameShot: a.gameShot } : {}),
        ...(checkout && dartsUsed ? { darts: dartsUsed } : {}),
        ...(h.askDartsAtDouble
          ? { dartsAtDouble: Math.max(checkout ? 1 : 0, Math.min(a.atDouble, checkout ? (dartsUsed ?? 3) : 3)) }
          : {}),
      };
    }
    if (e.kind === 'undo') {
      log.push(e);
      state = replayX01(log).state;
    } else {
      const r = applyX01(state, e);
      if (!r.ok) continue;
      log.push(e);
      state = r.value;
    }
    states.push(state);
  }
  return { log, state, states };
}

const RUNS = { numRuns: 150 };

describe('X01 properties', () => {
  test('replaying the same log twice gives the same state, equal to applying events one by one', () => {
    fc.assert(
      fc.property(game, (g) => {
        const { log, state } = play(g);
        const a = replayX01(log);
        const b = replayX01(log);
        expect(a).toEqual(b);
        expect(a.rejected).toEqual([]);
        expect(a.state).toEqual(state);
      }),
      RUNS,
    );
  });

  test('undo after any dart or visit gives back exactly the state from before it', () => {
    fc.assert(
      fc.property(game, (g) => {
        const { log } = play(g);
        const effective = replayX01(log); // sanity
        expect(effective.rejected).toEqual([]);
        for (let i = 1; i < log.length; i++) {
          const e = log[i]!;
          if (e.kind !== 'dart' && e.kind !== 'visit') continue;
          const prefix = log.slice(0, i + 1);
          const undone = replayX01([...prefix, { kind: 'undo', seq: 10_000 }]).state;
          expect(undone).toEqual(replayX01(log.slice(0, i)).state);
        }
      }),
      { numRuns: 40 },
    );
  });

  test('the score never goes below 0, nor rests on 1 under Double or Master out; visits stay legal', () => {
    fc.assert(
      fc.property(game, (g) => {
        const { states } = play(g);
        for (const st of states) {
          for (const left of st.remaining) {
            expect(left).toBeGreaterThanOrEqual(0);
            if (st.settings.finishRule !== 'straight') expect(left).not.toBe(1);
          }
          if (st.pending) {
            expect(st.pending.darts.length).toBeLessThanOrEqual(3);
            expect(st.pending.remaining).toBeGreaterThanOrEqual(0);
          }
          for (const leg of st.legs) {
            leg.visits.forEach((v, i) => {
              expect(v.dartsThrown).toBeGreaterThanOrEqual(1);
              expect(v.dartsThrown).toBeLessThanOrEqual(3);
              expect(v.attempts).toBeLessThanOrEqual(v.dartsThrown);
              // A leg ends on its first finishing visit, and only a finishing visit ends it.
              expect(v.checkout).toBe(i === leg.visits.length - 1 && leg.winner !== null);
              if (v.checkout) expect(v.endScore).toBe(0);
              if (v.entry === 'darts' && v.checkout) expect(v.darts.at(-1)?.auto).toBe(false);
            });
          }
        }
      }),
      RUNS,
    );
  });
});
