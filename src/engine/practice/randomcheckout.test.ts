import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import { bestCheckout, routeLabel } from '../x01/checkout';
import {
  type Bracket,
  DEFAULT_BRACKETS,
  type RandomCheckoutSettings,
  describeRandomCheckout,
  finishableScores,
  hintsRandomCheckout,
  randomCheckoutStats,
  replayRandomCheckout,
  startRandomCheckout,
} from './randomcheckout';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

const settings = (o: Partial<RandomCheckoutSettings> = {}): RandomCheckoutSettings => ({
  brackets: DEFAULT_BRACKETS,
  order: 'easy',
  dartsPerAttempt: 6,
  mode: 'points',
  attempts: 7,
  firstStarter: { kind: 'chosen', index: 0 },
  ...o,
});

class R {
  log: GameEvent<RandomCheckoutSettings>[] = [];
  private seq = 0;
  constructor(o: Partial<RandomCheckoutSettings> = {}, participants: Participant[] = players('A'), seed = 1234) {
    this.push({ kind: 'start', settings: settings(o), participants, seed });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<RandomCheckoutSettings>);
    return this;
  }
  d(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === '/') this.push({ kind: 'submit' });
      else if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }
  replay() {
    return replayRandomCheckout(this.log);
  }
  state() {
    const r = this.replay();
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
  /** Finishes the score dealt, with the usual route. */
  finish(): this {
    const s = this.state();
    const left = s.current.target - 0;
    const route = bestCheckout(left, s.settings.dartsPerAttempt >= 3 ? 3 : 3, 'double');
    if (route) return this.d(`${routeLabel(route)} /`);
    // A finish that needs more than one visit: two visits of the best route in 6 darts.
    const six = bestCheckout(left, 6, 'double');
    if (!six) throw new Error(`Cannot finish ${left}`);
    const first = six
      .slice(0, 3)
      .map((d) => routeLabel([d]))
      .join(' ');
    const rest = six
      .slice(3)
      .map((d) => routeLabel([d]))
      .join(' ');
    return this.d(`${first} / ${rest} /`);
  }
  /** Uses up the whole attempt with misses. */
  fail(): this {
    const visits = this.state().settings.dartsPerAttempt / 3;
    for (let i = 0; i < visits; i++) this.d('M M M /');
    return this;
  }
}

describe('Random Checkout dealing', () => {
  test('only finishes that fit the dart limit are dealt: no bogey numbers with 3 darts', () => {
    const three = finishableScores(131, 170, 3);
    for (const bogey of [159, 162, 163, 165, 166, 168, 169]) expect(three).not.toContain(bogey);
    expect(three).toContain(170);
    expect(three).toHaveLength(40 - 7);
    expect(finishableScores(131, 170, 6)).toHaveLength(40);
    expect(finishableScores(2, 40, 3)).toHaveLength(39);
    expect(finishableScores(171, 200, 9)).toEqual([]);
  });

  test('the same game deals the same finishes, always inside the bracket and finishable', () => {
    const g = new R({ attempts: 7, dartsPerAttempt: 3 });
    const dealt: number[] = [];
    for (let i = 0; i < 7; i++) {
      const s = g.state();
      dealt.push(s.current.target);
      const b = s.settings.brackets[s.current.bracket] as Bracket;
      expect(s.current.target >= b.lo && s.current.target <= b.hi).toBe(true);
      expect(finishableScores(b.lo, b.hi, 3)).toContain(s.current.target);
      g.fail();
    }
    const again = new R({ attempts: 7, dartsPerAttempt: 3 });
    const dealt2: number[] = [];
    for (let i = 0; i < 7; i++) {
      dealt2.push(again.state().current.target);
      again.fail();
    }
    expect(dealt2).toEqual(dealt);
    expect(new Set(dealt).size).toBeGreaterThan(1);
    // A different seed deals differently.
    expect(new R({}, players('A'), 99).state().current.target).not.toBe(
      new R({}, players('A'), 1234).state().current.target,
    );
  });

  test('brackets come up easy to hard, or in a shuffled order that stays the same all game', () => {
    expect(new R().state().sequence).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const a = new R({ order: 'random' }, players('A'), 7).state().sequence;
    expect(a).toEqual(new R({ order: 'random' }, players('A'), 7).state().sequence);
    expect([...a].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(a).not.toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(new R({ brackets: [DEFAULT_BRACKETS[3]!, DEFAULT_BRACKETS[0]!] }).state().sequence).toEqual([1, 0]);
  });
});

describe('Random Checkout points mode', () => {
  test('a finish earns the bracket points; a failed attempt earns nothing; the brackets come round in turn', () => {
    const g = new R({ attempts: 3 });
    expect(g.state().current.bracket).toBe(0);
    g.finish();
    expect(g.state().players[0]).toMatchObject({ points: 1, successes: 1, done: 1 });
    expect(g.state().current.bracket).toBe(1);
    g.fail();
    expect(g.state().players[0]).toMatchObject({ points: 1, successes: 1, done: 2 });
    g.finish(); // bracket 61–80: 3 points
    expect(g.state().players[0]).toMatchObject({ points: 4, done: 3 });
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('the highest points wins; equal points are a draw', () => {
    const g = new R({ attempts: 2 }, players('A', 'B'));
    g.finish().fail().fail().finish(); // A: 1 (bracket 1), B fails, A fails (bracket 2), B finishes bracket 2: 2
    expect(g.state().status).toBe('finished');
    expect(g.state().players.map((p) => p.points)).toEqual([1, 2]);
    expect(g.state().score.winner).toBe(1);
    const d = new R({ attempts: 1 }, players('A', 'B'));
    d.finish().finish();
    expect(d.state()).toMatchObject({ status: 'finished', score: { winner: null } });
  });

  test('a bust ends the visit only; the dart limit ends the attempt', () => {
    const g = new R({ dartsPerAttempt: 3, attempts: 2 });
    const target = g.state().current.target;
    expect(target).toBeGreaterThanOrEqual(2);
    g.d('T20'); // 60 is always more than the target (2 to 40): a bust, and the visit locks
    expect(g.state().pending?.status).toBe('bust');
    g.d('/');
    expect(g.state().attempts[0]).toMatchObject({ success: false, darts: 3 });
  });

  test('stats: points, success rate, darts per finish, finishes by bracket', () => {
    const g = new R({ attempts: 3 }).finish().fail().finish();
    const s = randomCheckoutStats(g.state())[0]!;
    expect(s).toMatchObject({ attempts: 3, successes: 2, points: 4 });
    expect(s.successRate).toBeCloseTo(66.67, 1);
    expect(s.averageDarts).toBeGreaterThan(0);
    expect(s.perBracket.slice(0, 3)).toEqual([
      { bracket: 0, attempts: 1, successes: 1 },
      { bracket: 1, attempts: 1, successes: 0 },
      { bracket: 2, attempts: 1, successes: 1 },
    ]);
  });
});

describe('Random Checkout race mode', () => {
  const race = (o: Partial<RandomCheckoutSettings> = {}) =>
    ({ mode: 'race', brackets: DEFAULT_BRACKETS.slice(0, 3), ...o }) as Partial<RandomCheckoutSettings>;

  test('a finish moves you to the next bracket; a miss tries the same bracket again; the last bracket wins', () => {
    const g = new R(race());
    g.finish();
    expect(g.state().players[0]?.stage).toBe(1);
    expect(g.state().current.bracket).toBe(1);
    g.fail();
    expect(g.state().players[0]?.stage).toBe(1);
    expect(g.state().current.bracket).toBe(1); // another finish from the same bracket
    g.finish().finish();
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('the round is completed: the first to finish the last bracket wins; the same round is a draw', () => {
    const one = new R(race({ brackets: [DEFAULT_BRACKETS[0]!] }), players('A', 'B'));
    one.finish();
    expect(one.state().status).toBe('playing'); // B still has their attempt this round
    one.fail();
    expect(one.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
    const both = new R(race({ brackets: [DEFAULT_BRACKETS[0]!] }), players('A', 'B'));
    both.finish().finish();
    expect(both.state()).toMatchObject({ status: 'finished', score: { winner: null } });
    const later = new R(race({ brackets: [DEFAULT_BRACKETS[0]!] }), players('A', 'B'));
    later.fail().fail().fail().finish();
    expect(later.state()).toMatchObject({ status: 'finished', score: { winner: 1 } });
  });
});

describe('Random Checkout hints, validation and inputs', () => {
  test('hints show the bracket, the darts left and a suggested finish', () => {
    const g = new R({ dartsPerAttempt: 3 });
    const h = hintsRandomCheckout(g.state())!;
    expect(h).toMatchObject({ bracketNo: 1, bracketCount: 7, attemptNo: 1, attemptDartsLeft: 3, dartsLeft: 3 });
    expect(h.bracket).toEqual(DEFAULT_BRACKETS[0]);
    expect(h.checkout).not.toBeNull();
    expect(hintsRandomCheckout(new R().push({ kind: 'abandon' }).state())).toBeNull();
  });

  test('settings are validated and described', () => {
    const ok = (o: Partial<RandomCheckoutSettings>, p = players('A')) =>
      startRandomCheckout({ kind: 'start', seq: 1, settings: settings(o), participants: p }).ok;
    expect(ok({})).toBe(true);
    expect(ok({ brackets: [] })).toBe(false);
    expect(ok({ brackets: [{ lo: 171, hi: 180, points: 1 }] })).toBe(false);
    expect(ok({ brackets: [{ lo: 1, hi: 40, points: 1 }] })).toBe(false);
    expect(ok({ brackets: [{ lo: 2, hi: 40, points: 0 }] })).toBe(false);
    expect(ok({ brackets: [{ lo: 159, hi: 159, points: 5 }], dartsPerAttempt: 3 })).toBe(false); // a bogey
    expect(ok({ brackets: [{ lo: 159, hi: 159, points: 5 }], dartsPerAttempt: 6 })).toBe(true);
    expect(ok({ dartsPerAttempt: 4 })).toBe(false);
    expect(ok({ attempts: 0 })).toBe(false);
    expect(ok({ firstStarter: { kind: 'chosen', index: 3 } })).toBe(false);
    expect(ok({}, [{ id: 't', members: [{ id: 'a' }, { id: 'b' }] }])).toBe(false);
    expect(describeRandomCheckout(settings())).toBe('Random Checkout · 7 attempts · 6 darts · 7 brackets');
    expect(
      describeRandomCheckout(settings({ mode: 'race', order: 'random', brackets: DEFAULT_BRACKETS.slice(0, 1) })),
    ).toBe('Random Checkout · race · 6 darts · 1 bracket · random order');
  });

  test('starter, abandon and illegal inputs', () => {
    const g = new R({}, players('A', 'B')).d('M');
    expect(g.replay().state.current.target).toBeGreaterThan(0);
    const h = new R({ firstStarter: { kind: 'random' } }, players('A', 'B')).d('M');
    h.push({ kind: 'starter', participantId: 'Z' }).push({ kind: 'starter', participantId: 'B' });
    h.push({ kind: 'starter', participantId: 'A' }).push({ kind: 'visit', total: 60 }).push({ kind: 'submit' });
    h.push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'A' });
    expect(h.replay().rejected.map((r) => r.error)).toEqual([
      'awaitingStarter',
      'unknownParticipant',
      'starterAlreadySet',
      'notSupported',
      'nothingToSubmit',
      'wrongThrower',
    ]);
    expect(h.replay().state.order).toEqual([1, 0]);
    const a = new R().push({ kind: 'abandon' });
    expect(a.state().status).toBe('abandoned');
    a.d('S1');
    expect(a.replay().rejected.map((r) => r.error)).toEqual(['gameOver']);
    expect(
      new R()
        .d('M M M M')
        .replay()
        .rejected.map((r) => r.error),
    ).toEqual(['visitFull']);
    const lock = new R({ dartsPerAttempt: 3 }).d('T20 M');
    expect(lock.replay().rejected.map((r) => r.error)).toEqual(['visitLocked']);
  });

  test('undo takes back a dart, and re-opens a submitted attempt', () => {
    const g = new R().finish();
    expect(g.state().players[0]?.successes).toBe(1);
    g.d('undo');
    expect(g.state().players[0]).toMatchObject({ successes: 0, done: 0 });
    expect(g.state().current.remaining).toBe(g.state().current.target);
  });

  test('property: replay is deterministic; the target is always a finishable score in its bracket', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.constantFrom('points' as const, 'race' as const),
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.array(fc.oneof(fc.integer({ min: 0, max: ALL_DARTS.length - 1 }), fc.constant(-1), fc.constant(-2)), {
          maxLength: 200,
        }),
        (count, mode, seed, actions) => {
          const g = new R({ mode, attempts: 4, order: 'random' }, players(...['A', 'B', 'C'].slice(0, count)), seed);
          for (const a of actions) {
            const before = g.replay();
            if (a === -1) g.push({ kind: 'submit' });
            else if (a === -2) g.push({ kind: 'undo' });
            else g.push({ kind: 'dart', dart: ALL_DARTS[a]! });
            if (g.replay().rejected.length > before.rejected.length) g.log.pop();
          }
          const r = g.replay();
          expect(g.replay()).toEqual(r);
          const b = r.state.settings.brackets[r.state.current.bracket] as Bracket;
          expect(finishableScores(b.lo, b.hi, r.state.settings.dartsPerAttempt)).toContain(r.state.current.target);
          for (const a of r.state.attempts) expect(a.darts >= 1 && a.darts <= 6).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
