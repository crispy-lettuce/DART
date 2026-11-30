import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import {
  type CheckoutSettings,
  checkoutStats,
  describeCheckout,
  hintsCheckout,
  replayCheckout,
  startCheckout,
} from './checkout';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

const settings = (o: Partial<CheckoutSettings> = {}): CheckoutSettings => ({
  start: 121,
  dartsPerAttempt: 9,
  safehouse: 6,
  increase: 1,
  attempts: 3,
  firstStarter: { kind: 'chosen', index: 0 },
  ...o,
});

class K {
  log: GameEvent<CheckoutSettings>[] = [];
  private seq = 0;
  constructor(o: Partial<CheckoutSettings> = {}, participants: Participant[] = players('A')) {
    this.push({ kind: 'start', settings: settings(o), participants });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<CheckoutSettings>);
    return this;
  }
  /** "T20 T11 D14 /" — darts, "/" to submit, "undo". */
  d(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === '/') this.push({ kind: 'submit' });
      else if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }
  replay() {
    return replayCheckout(this.log);
  }
  state() {
    const r = this.replay();
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
}

describe('121 Checkout spec checks', () => {
  test('[121] finish 121 in 3 darts, 122 in 7, fail 123: the next attempt is 121 (the safehouse)', () => {
    const g = new K({ safehouse: 6 });
    g.d('T20 T11 D14 /'); // 121 in 3 darts: the safehouse
    expect(g.state().players[0]).toMatchObject({ target: 122, safehouse: 121, successes: 1 });
    g.d('T20 S20 S2 /'); // 122: leaves 40
    g.d('M M M /');
    g.d('D20 /'); // finished on the 7th dart: too many darts to be a safehouse
    expect(g.state().players[0]).toMatchObject({ target: 123, safehouse: 121, successes: 2 });
    g.d('M M M / M M M / M M M /'); // 123 fails
    const s = g.state();
    expect(s.players[0]).toMatchObject({ target: 121, done: 3, streak: 0, bestStreak: 2, highest: 122 });
    expect(s).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('a finish within the safehouse limit moves the safehouse up each time', () => {
    const g = new K({ attempts: 5 });
    g.d('T20 T11 D14 /'); // 121 in 3
    g.d('T20 T20 D1 /'); // 122 in 3 (60 + 60 = 120, D1 = 2)
    expect(g.state().players[0]).toMatchObject({ target: 123, safehouse: 122 });
  });

  test('with no safehouse a failure goes back to the start score', () => {
    const g = new K({ safehouse: null, attempts: 5 });
    g.d('T20 T11 D14 /');
    expect(g.state().players[0]).toMatchObject({ target: 122, safehouse: null });
    g.d('M M M / M M M / M M M /');
    expect(g.state().players[0]).toMatchObject({ target: 121 });
  });

  test('the target goes up by the increase, and no higher than 170', () => {
    const g = new K({ increase: 10, attempts: 9, start: 160 });
    g.d('T20 T20 D20 /'); // 60 + 60 + 40 = 160
    expect(g.state().players[0]?.target).toBe(170);
    g.d('T20 T20 BULL /'); // 170
    expect(g.state().players[0]).toMatchObject({ target: 170, successes: 2 });
  });

  test('a bust ends the visit only: the score goes back and the visit counts all 3 darts', () => {
    const g = new K({ dartsPerAttempt: 6 });
    g.d('T20 T20'); // 121 → 61 → 1: leaving 1 is a bust on the 2nd dart, and the visit is locked
    expect(g.state().pending).toMatchObject({ status: 'bust', remaining: 121 });
    g.d('/');
    expect(g.state().current).toMatchObject({ remaining: 121, used: 3 });
    expect(g.state().attempts).toHaveLength(0); // 3 darts are left in the attempt
    g.d('S20 T20 T20 /'); // 121 → 101 → 41 → below zero on the 3rd dart: a bust
    expect(g.state().attempts).toHaveLength(1);
    expect(g.state().attempts[0]).toMatchObject({ success: false, darts: 6 });
  });

  test('leaving 1, or going to zero without a double, is a bust', () => {
    const one = new K({ start: 41 }).d('S20 S20');
    expect(one.state().pending).toMatchObject({ status: 'bust', remaining: 41 }); // 41 − 40 = 1
    const single = new K({ start: 41 }).d('S1 S20 S20');
    expect(single.state().pending).toMatchObject({ status: 'bust' }); // S1 (40), S20 (20), S20: 0 with a single
    const bad = new K({ start: 41 }).d('S1 S20 M /').d('S20'); // 40 − 20 = 20 left, then S20: zero on a single
    expect(bad.state().pending).toMatchObject({ status: 'bust' });
  });

  test('a finish locks the visit; the attempt used only the darts thrown', () => {
    const g = new K({ start: 41 }).d('S1 D20');
    expect(g.state().pending).toMatchObject({ status: 'checkout', remaining: 0 });
    expect(hintsCheckout(g.state())).toMatchObject({ locked: 'checkout', dartsLeft: 0 });
    g.d('S1');
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['visitLocked']);
    g.log.pop();
    g.d('/');
    expect(g.state().attempts[0]).toMatchObject({ success: true, darts: 2, target: 41 });
  });

  test('darts used add up across visits of an attempt', () => {
    const g = new K({ start: 100 }).d('S20 S20 S20 / M M M / ');
    expect(g.state().current).toMatchObject({ remaining: 40, used: 6 });
    g.d('D20 /');
    expect(g.state().attempts[0]).toMatchObject({ success: true, darts: 7 });
  });

  test('players take one attempt each in turn, and each has their own ladder', () => {
    const g = new K({ attempts: 2 }, players('A', 'B'));
    g.d('T20 T11 D14 /'); // A: 121 → 122
    expect(g.state()).toMatchObject({ turn: 1 });
    expect(g.state().current.remaining).toBe(121); // B starts on 121
    g.d('M M M / M M M / M M M /'); // B fails
    expect(g.state().players.map((p) => p.target)).toEqual([122, 121]);
    expect(g.state()).toMatchObject({ turn: 0 });
    expect(g.state().current.remaining).toBe(122);
  });

  test('the game ends when every player has had their attempts; the highest target finished wins', () => {
    const g = new K({ attempts: 1 }, players('A', 'B'));
    g.d('T20 T11 D14 /'); // A finishes 121
    expect(g.state().status).toBe('playing');
    g.d('M M M / M M M / M M M /'); // B fails
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('level on the highest target, more finishes wins; still level is a draw', () => {
    const win = (g: K) => g.d('T20 T11 D14 /');
    const lose = (g: K) => g.d('M M M / M M M / M M M /');
    // Both finish 121 once and fail 122: a draw.
    const draw = new K({ attempts: 2, safehouse: null }, players('A', 'B'));
    win(draw);
    win(draw);
    lose(draw);
    lose(draw);
    expect(draw.state()).toMatchObject({ status: 'finished', score: { winner: null } });
    // Both top out at 121, but A finishes it twice.
    const more = new K({ attempts: 3, safehouse: null }, players('A', 'B'));
    win(more);
    win(more);
    lose(more);
    lose(more);
    win(more);
    lose(more);
    expect(more.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
    expect(checkoutStats(more.state()).map((x) => [x.highest, x.successes])).toEqual([
      [121, 2],
      [121, 1],
    ]);
    // The same number of finishes: the higher target wins.
    const higher = new K({ attempts: 3, safehouse: null }, players('A', 'B'));
    win(higher);
    win(higher); // A 121 ✓, B 121 ✓
    higher.d('T20 T20 D1 /'); // A 122 ✓
    lose(higher); // B 122 ✗ → back to 121
    lose(higher); // A 123 ✗
    win(higher); // B 121 ✓
    expect(checkoutStats(higher.state()).map((x) => [x.highest, x.successes])).toEqual([
      [122, 2],
      [121, 2],
    ]);
    expect(higher.state().score.winner).toBe(0);
  });

  test('the starter throws first when chosen later; unsupported and illegal inputs are refused', () => {
    const g = new K({ firstStarter: { kind: 'random' } }, players('A', 'B'));
    g.d('M');
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['awaitingStarter']);
    g.push({ kind: 'starter', participantId: 'Z' }).push({ kind: 'starter', participantId: 'B' });
    g.push({ kind: 'starter', participantId: 'A' }).push({ kind: 'visit', total: 60 }).push({ kind: 'submit' });
    g.push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'A' });
    expect(g.replay().rejected.map((r) => r.error)).toEqual([
      'awaitingStarter',
      'unknownParticipant',
      'starterAlreadySet',
      'notSupported',
      'nothingToSubmit',
      'wrongThrower',
    ]);
    expect(g.replay().state.order).toEqual([1, 0]);
    const a = new K().push({ kind: 'abandon' });
    expect(a.state().status).toBe('abandoned');
    a.d('S1');
    expect(a.replay().rejected.map((r) => r.error)).toEqual(['gameOver']);
    const full = new K().d('M M M M');
    expect(full.replay().rejected.map((r) => r.error)).toEqual(['visitFull']);
  });

  test('undo takes back a dart, and re-opens a submitted visit', () => {
    const g = new K().d('T20 T11 D14 /');
    expect(g.state().players[0]?.successes).toBe(1);
    g.d('undo');
    expect(g.state().players[0]).toMatchObject({ successes: 0, target: 121 });
    expect(g.state().pending?.darts).toHaveLength(2);
  });

  test('hints: the live score, darts left in the attempt, and the suggested finish', () => {
    const g = new K();
    expect(hintsCheckout(g.state())).toMatchObject({
      target: 121,
      remaining: 121,
      attemptNo: 1,
      attemptDartsLeft: 9,
      dartsLeft: 3,
    });
    expect(hintsCheckout(g.state())?.checkout).toHaveLength(3);
    g.d('T20');
    expect(hintsCheckout(g.state())).toMatchObject({ remaining: 61, attemptDartsLeft: 8, dartsLeft: 2 });
    g.d('T11 D14');
    expect(hintsCheckout(g.state())?.locked).toBe('checkout');
  });

  test('stats: highest target, success rate, average darts per finish, best streak', () => {
    const g = new K({ attempts: 4, safehouse: null });
    g.d('T20 T11 D14 /'); // 121 in 3
    g.d('T20 S20 S2 / M M M / D20 /'); // 122 in 7
    g.d('M M M / M M M / M M M /'); // 123 fails
    g.d('T20 T11 D14 /'); // 121 in 3
    expect(checkoutStats(g.state())[0]).toEqual({
      attempts: 4,
      successes: 3,
      successRate: 75,
      highest: 122,
      target: 122,
      averageDarts: (3 + 7 + 3) / 3,
      bestStreak: 2,
    });
    expect(checkoutStats(new K().state())[0]).toMatchObject({ successRate: null, averageDarts: null, highest: null });
  });

  test('settings are validated and described', () => {
    const bad = (o: Partial<CheckoutSettings>, p = players('A')) =>
      startCheckout({ kind: 'start', seq: 1, settings: settings(o), participants: p }).ok;
    expect(bad({})).toBe(true);
    expect(bad({ start: 40 })).toBe(false);
    expect(bad({ start: 171 })).toBe(false);
    expect(bad({ dartsPerAttempt: 4 })).toBe(false);
    expect(bad({ safehouse: 4 })).toBe(false);
    expect(bad({ safehouse: null })).toBe(true);
    expect(bad({ increase: 0 })).toBe(false);
    expect(bad({ increase: 11 })).toBe(false);
    expect(bad({ attempts: 0 })).toBe(false);
    expect(bad({ firstStarter: { kind: 'chosen', index: 2 } })).toBe(false);
    expect(bad({}, [{ id: 't', members: [{ id: 'a' }, { id: 'b' }] }])).toBe(false);
    expect(describeCheckout(settings())).toBe('121 Checkout · 9 darts · +1 · safehouse 6');
    expect(describeCheckout(settings({ safehouse: null, start: 101, increase: 2 }))).toBe(
      '101 Checkout · 9 darts · +2 · no safehouse',
    );
  });
});

describe('121 Checkout properties', () => {
  test('replay is deterministic; undo restores; the score and darts stay in range', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.oneof(fc.integer({ min: 0, max: ALL_DARTS.length - 1 }), fc.constant(-1), fc.constant(-2)), {
          maxLength: 200,
        }),
        (count, actions) => {
          const c = new K({ attempts: 4 }, players(...['A', 'B', 'C'].slice(0, count)));
          for (const a of actions) {
            const before = c.replay();
            if (a === -1) c.push({ kind: 'submit' });
            else if (a === -2) c.push({ kind: 'undo' });
            else c.push({ kind: 'dart', dart: ALL_DARTS[a]! });
            if (c.replay().rejected.length > before.rejected.length) c.log.pop();
          }
          const r = c.replay();
          expect(c.replay()).toEqual(r);
          expect(r.state.current.remaining >= 2 && r.state.current.remaining <= 170).toBe(true);
          expect(r.state.current.used >= 0 && r.state.current.used < 15).toBe(true);
          for (const p of r.state.players) expect(p.target >= 41 && p.target <= 170).toBe(true);
          for (const a of r.state.attempts) expect(a.darts >= 1 && a.darts <= 9).toBe(true);
        },
      ),
      { numRuns: 150 },
    );
  });
});
