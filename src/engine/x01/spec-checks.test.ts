/**
 * Every X01 check from the spec's "Acceptance checks" and "Rules checks" that phase 0
 * covers, one named test each (docs/PHASE-0.md section 6).
 */
import { describe, expect, test } from 'vitest';
import { label } from '../core/dart';
import { validateFormat, winsNeeded } from '../core/match';
import { Script, players, settings, teams } from '../test-utils';
import { bestCheckout, bogeyNumbers, routeLabel } from './checkout';
import { hintsX01, keypadHint, replayX01, startX01 } from './game';
import { IMPOSSIBLE_TOTALS, isPossibleTotal } from './keypad';
import { x01Stats } from './stats';

/** One player, 501, brought down to `left` by keypad visits (180s, then the rest). */
function soloAt(left: number, o: ConstructorParameters<typeof Script>[0] = {}): Script {
  const s = new Script({ participants: players('A'), ...o });
  let rest = 501 - left;
  while (rest > 0) {
    const total = Math.min(180, rest);
    const hint = keypadHint(s.state(), total);
    s.visit(total, hint.askDartsAtDouble ? { dartsAtDouble: 0 } : {});
    rest -= total;
  }
  return s;
}

describe('X01 acceptance checks', () => {
  test('[AC1] 501 double out: T20 T20 T20 / T20 T20 T20 / T20 T19 D12 → leg won in 9 darts, average 167.00', () => {
    const s = new Script({ participants: players('A') }).darts('T20 T20 T20 / T20 T20 T20 / T20 T19 D12 /');
    const state = s.state();
    expect(state.status).toBe('finished');
    expect(state.legs[0]?.winner).toBe(0);
    const stats = x01Stats(state).participants[0];
    expect(stats?.darts).toBe(9);
    expect(stats?.bestLeg).toBe(9);
    expect(stats?.average?.toFixed(2)).toBe('167.00');
  });

  test('[AC2] Remaining 32, S20 then S12 → bust; score back to 32', () => {
    const s = soloAt(32).darts('S20 S12');
    const pending = s.state();
    expect(pending.pending?.status).toBe('bust');
    expect(hintsX01(pending)?.remaining).toBe(32);
    expect(hintsX01(pending)?.locked).toBe('bust');
    const after = s.darts('/').state();
    expect(after.remaining[0]).toBe(32);
    const visit = after.legs[0]?.visits.at(-1);
    expect(visit?.bust).toBe(true);
    expect(visit?.points).toBe(0);
  });

  test("[AC3] Remaining 2, S1 → bust (can't leave 1 on double out)", () => {
    const s = soloAt(2).darts('S1');
    expect(s.state().pending?.status).toBe('bust');
    expect(s.darts('/').state().remaining[0]).toBe(2);
  });

  test('[AC4] Keypad rejects 179 and 181; accepts 180', () => {
    expect(isPossibleTotal(179)).toBe(false);
    expect(isPossibleTotal(181)).toBe(false);
    expect(isPossibleTotal(180)).toBe(true);
    for (const t of IMPOSSIBLE_TOTALS) expect(isPossibleTotal(t)).toBe(false);
    const s = new Script();
    expect(keypadHint(s.state(), 179).valid).toBe(false);
    expect(keypadHint(s.state(), 180).valid).toBe(true);
    expect(s.visit(179).replay().rejected).toEqual([{ seq: 2, error: 'impossibleTotal' }]);
    expect(new Script().visit(181).replay().rejected[0]?.error).toBe('impossibleTotal');
    expect(new Script().visit(180).state().remaining[0]).toBe(321);
  });

  test("[AC6] Undo back across a finished leg restores the previous leg's state", () => {
    const s = new Script({ format: { legs: { kind: 'bestOf', n: 3 } } })
      .darts('T20 T20 T20 /')
      .visit(0)
      .darts('T20 T20 T20 /')
      .visit(0)
      .darts('T20 T19');
    const before = s.state();
    s.darts('D12 /');
    const won = s.state();
    expect(won.legs).toHaveLength(2);
    expect(won.score.legs).toEqual([1, 0]);
    s.undo();
    expect(s.state()).toEqual(before);
  });
});

describe('X01 rules checks', () => {
  test('[RC1] Best of 4 is rejected at setup; First to 4 is accepted', () => {
    expect(validateFormat({ legs: { kind: 'bestOf', n: 4 } })).not.toEqual([]);
    expect(validateFormat({ legs: { kind: 'firstTo', n: 4 } })).toEqual([]);
    const start = (format: Parameters<typeof settings>[0]) =>
      startX01({ kind: 'start', seq: 1, settings: settings(format), participants: players('A', 'B') });
    expect(start({ format: { legs: { kind: 'bestOf', n: 4 } } }).ok).toBe(false);
    expect(start({ format: { legs: { kind: 'firstTo', n: 4 } } }).ok).toBe(true);
  });

  test('[RC2] Double in: S20, D20, T20 → scores 0 + 40 + 60 = 100, with 3 darts thrown', () => {
    const s = new Script({ startRule: 'double', participants: players('A') }).darts('S20 D20 T20');
    expect(s.state().pending?.darts.map((d) => d.points)).toEqual([0, 40, 60]);
    const visit = s.darts('/').state().legs[0]?.visits[0];
    expect(visit?.points).toBe(100);
    expect(visit?.dartsThrown).toBe(3);
    expect(s.state().remaining[0]).toBe(401);
  });

  test('[RC3] Master in: T20 opens and scores 60', () => {
    const s = new Script({ startRule: 'master', participants: players('A') }).darts('T20');
    expect(s.state().pending?.darts[0]?.points).toBe(60);
    expect(s.state().pending?.opened).toBe(true);
  });

  test('[RC4] Master out: 60 left, T20 → leg won; 50 left, bull → leg won; 20 left, S20 → bust', () => {
    const o = { finishRule: 'master' as const };
    expect(soloAt(60, o).darts('T20').state().pending?.status).toBe('checkout');
    expect(soloAt(60, o).darts('T20 /').state().status).toBe('finished');
    expect(soloAt(50, o).darts('BULL /').state().status).toBe('finished');
    expect(soloAt(20, o).darts('S20').state().pending?.status).toBe('bust');
  });

  test('[RC5] Straight out: 2 left, S1 → 1 left, no bust', () => {
    const s = soloAt(2, { finishRule: 'straight' }).darts('S1');
    expect(s.state().pending?.status).toBe('open');
    expect(s.state().pending?.remaining).toBe(1);
  });

  test('[RC6] Keypad: 40 left, visit of 20 with 2 darts at a double; next visit D10 to finish → checkouts 1/3', () => {
    const s = soloAt(40).visit(20, { dartsAtDouble: 2 }).visit(20, { gameShot: true, darts: 1, dartsAtDouble: 1 });
    const stats = x01Stats(s.state()).participants[0];
    expect(`${stats?.checkouts}/${stats?.attempts}`).toBe('1/3');
  });

  test('[RC7] Best of 5 needs 3 wins; First to 4 needs 4 wins', () => {
    expect(winsNeeded({ kind: 'bestOf', n: 5 })).toBe(3);
    expect(winsNeeded({ kind: 'firstTo', n: 4 })).toBe(4);
    const winLeg = (s: Script) => s.visit(180).visit(180).visit(141, { gameShot: true, darts: 3, dartsAtDouble: 1 });
    const bo5 = new Script({ participants: players('A'), format: { legs: { kind: 'bestOf', n: 5 } } });
    for (let i = 0; i < 2; i++) winLeg(bo5);
    expect(bo5.state().status).toBe('playing');
    expect(winLeg(bo5).state().status).toBe('finished');
    const ft4 = new Script({ participants: players('A'), format: { legs: { kind: 'firstTo', n: 4 } } });
    for (let i = 0; i < 3; i++) winLeg(ft4);
    expect(ft4.state().status).toBe('playing');
    expect(winLeg(ft4).state().status).toBe('finished');
  });

  test('[RC8] Starter sequence across two sets of best of 3 legs: A, B, A | B, A, B', () => {
    const s = new Script({
      format: { sets: { kind: 'firstTo', n: 2 }, legs: { kind: 'bestOf', n: 3 } },
    });
    const finish = { gameShot: true, darts: 3, dartsAtDouble: 1 } as const;
    // The starter wins each leg: 180, (0), 180, (0), 141 checkout.
    const starterWins = () => s.visits(180, 0, 180, 0).visit(141, finish);
    starterWins(); // set 1, leg 1: A starts and wins
    starterWins(); // leg 2: B starts and wins
    starterWins(); // leg 3: A starts and wins → set 1 to A
    starterWins(); // set 2, leg 1: B starts and wins
    starterWins(); // leg 2: A starts and wins → set 2 at one leg all; leg 3 is next
    expect(s.state().score.sets).toEqual([1, 0]);
    expect(s.state().score.legs).toEqual([1, 1]);
    const state = s.state();
    const starters = state.legs.map((l) => `${l.setNo}:${state.participants[l.starter]?.id}`);
    expect(starters).toEqual(['1:A', '1:B', '1:A', '2:B', '2:A', '2:B']);
  });

  test('[RC9] Per-dart bust on dart 1 ends the visit and counts 1 dart thrown', () => {
    const s = soloAt(32).darts('T20');
    expect(s.state().pending?.status).toBe('bust');
    const locked = replayX01([...s.log, { kind: 'dart', seq: 999, dart: { segment: 1, multiplier: 1 } }]);
    expect(locked.rejected).toEqual([{ seq: 999, error: 'visitLocked' }]);
    const state = s.darts('/').state();
    const visit = state.legs[0]?.visits.at(-1);
    expect(visit?.dartsThrown).toBe(1);
    expect(visit?.bust).toBe(true);
  });

  test('[RC10] 170 finishes (T20 T20 bull); all seven bogey numbers show no checkout', () => {
    const r170 = bestCheckout(170, 3, 'double');
    expect(r170 && routeLabel(r170)).toBe('T20 T20 BULL');
    expect(r170?.map(label)).toEqual(['T20', 'T20', 'BULL']);
    for (const n of [159, 162, 163, 165, 166, 168, 169]) expect(bestCheckout(n, 3, 'double')).toBeNull();
    expect(bogeyNumbers('double')).toEqual([159, 162, 163, 165, 166, 168, 169]);
    const at169 = hintsX01(soloAt(169).state());
    expect(at169?.checkout).toBeNull();
    expect(at169?.noCheckout).toBe(true);
  });

  test('[RC11] Teams 2 v 2 in X01: members alternate; personal and team averages both update; rotation carries into leg 2', () => {
    const finish = { gameShot: true, darts: 3, dartsAtDouble: 1 } as const;
    const s = new Script({
      participants: teams(['A1', 'A2'], ['B1', 'B2']),
      format: { legs: { kind: 'bestOf', n: 3 } },
    })
      .visits(180, 60, 100, 45, 80, 26)
      .visit(141, finish); // A2 checks out 141: team A wins leg 1
    const state = s.state();
    const leg1 = state.legs[0]?.visits.map((v) => v.thrower);
    expect(leg1).toEqual(['A1', 'B1', 'A2', 'B2', 'A1', 'B1', 'A2']);
    expect(state.legs[0]?.winner).toBe(0);

    const stats = x01Stats(state);
    expect(stats.players.A1?.average).toBe(((180 + 80) / 6) * 3);
    expect(stats.players.A2?.average).toBe(((100 + 141) / 6) * 3);
    expect(stats.participants[0]?.average).toBe(((180 + 100 + 80 + 141) / 12) * 3);
    expect(stats.players.A2?.checkouts).toBe(1);
    expect(stats.participants[0]?.checkouts).toBe(1);

    // Leg 2: team B starts. Each team carries on with its next member.
    const leg2 = s
      .visits(0, 0, 0, 0)
      .state()
      .legs[1]?.visits.map((v) => v.thrower);
    expect(leg2).toEqual(['B2', 'A1', 'B1', 'A2']);
  });
});
