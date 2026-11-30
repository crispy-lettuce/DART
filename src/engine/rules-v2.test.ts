import { describe, expect, test } from 'vitest';
import { parseDart } from './core/dart';
import { type GameEvent, RULES_VERSION } from './core/events';
import { cricketWinner, startCricket } from './cricket/game';
import type { CricketSettings } from './cricket/rules';
import { type CheckoutSettings, playableTarget, startCheckout } from './practice/checkout';
import { replayPractice } from './practice/game';
import { DEFAULT_BRACKETS, startRandomCheckout } from './practice/randomcheckout';
import { type BobsSettings, type PracticeSettings, sequenceFor } from './practice/rules';
import { Script, players } from './test-utils';
import { classifyTotal, dartsUsedOptions, isPossibleOpeningTotal } from './x01/keypad';
import { keypadHint } from './x01/game';
import { x01Stats } from './x01/stats';

/** A game's rules version is recorded on its start event; absent means 1. */
const withRules = <S extends Script>(s: S, rules: number | undefined): S => {
  const first = s.log[0] as GameEvent<never>;
  s.log[0] = (rules === undefined ? first : { ...first, rules }) as never;
  return s;
};

describe('rule versions', () => {
  test('new games are started under the current version', () => {
    expect(RULES_VERSION).toBe(2);
  });
});

describe('set play: who starts each leg (G-6, rules 2)', () => {
  // A wins both legs of set 1 (A starts leg 1, B starts leg 2), then set 2 begins.
  const play = (rules: number | undefined) => {
    const g = withRules(
      new Script({
        startScore: 101,
        format: { sets: { kind: 'bestOf', n: 3 }, legs: { kind: 'bestOf', n: 3 } },
      }),
      rules,
    );
    g.darts('T20 S1 D20 /'); // A wins leg 1
    g.darts('S1 / T20 S1 D20 /'); // B starts leg 2 and scores 1; A takes the leg
    return g.state();
  };

  test('[RV1] the first leg of set 2 is started by the player who did not start set 1', () => {
    const s = play(2);
    expect(s.legs.map((l) => [l.setNo, l.legNo, l.starter])).toEqual([
      [1, 1, 0],
      [1, 2, 1],
      [2, 1, 1],
    ]);
  });

  test('a game recorded under rules 1 still counts legs across the whole match', () => {
    const s = play(undefined);
    expect(s.legs.map((l) => l.starter)).toEqual([0, 1, 0]);
  });
});

describe('a bust counts three darts (X01-9, rules 2)', () => {
  const bust = (rules: number | undefined) => {
    const g = withRules(new Script({ startScore: 101, participants: players('A') }), rules);
    g.darts('T20 T20 /'); // 120 on 101: bust on the second dart
    return g.state().legs[0]?.visits[0];
  };
  test('[RV2] per-dart: three darts', () => {
    expect(bust(2)).toMatchObject({ bust: true, dartsThrown: 3, points: 0 });
  });
  test('rules 1 counted the darts entered', () => {
    expect(bust(undefined)).toMatchObject({ bust: true, dartsThrown: 2 });
  });
});

describe('averages with a bust (rules 2)', () => {
  const avg = (rules: number | undefined) => {
    const g = withRules(new Script({ participants: players('A'), startScore: 301 }), rules);
    g.darts('T20 T20 T20 / T20 S20 S20 / T20 /'); // 180, 100, then T20 on 21 left: a bust on the first dart
    return x01Stats(g.state()).participants[0];
  };
  test('[RV2b] 280 points in 9 darts: average 93.33, and the same first 9 average', () => {
    expect(avg(2)).toMatchObject({ points: 280, darts: 9 });
    expect(avg(2)?.average?.toFixed(2)).toBe('93.33');
    expect(avg(2)?.first9Average?.toFixed(2)).toBe('93.33');
  });
  test('rules 1: 7 darts, average 120.00', () => {
    expect(avg(undefined)?.average?.toFixed(2)).toBe('120.00');
  });
});

describe('opening totals under Double In and Master In (X01-11/12, rules 2)', () => {
  test('[RV3] before opening, the most three darts can score is 170 and some totals are impossible', () => {
    for (const t of [1, 162, 165, 168, 171, 174, 177, 180]) {
      expect(isPossibleOpeningTotal(t, 'double', 'double')).toBe(false);
    }
    for (const t of [0, 2, 40, 100, 160, 170]) expect(isPossibleOpeningTotal(t, 'double', 'double')).toBe(true);
    expect(isPossibleOpeningTotal(1, 'master', 'double')).toBe(false);
    expect(isPossibleOpeningTotal(3, 'master', 'double')).toBe(true); // an opening treble 1
    expect(isPossibleOpeningTotal(3, 'double', 'double')).toBe(true); // D1 then a single 1
    expect(isPossibleOpeningTotal(180, 'master', 'double')).toBe(true); // three opening trebles
  });

  test('an opening visit that equals the score left is a checkout only if it can open and finish', () => {
    const open = { start: 'double' as const };
    expect(classifyTotal(40, 40, 'double', open)).toEqual({ kind: 'askGameShot' }); // D20 opens and finishes
    expect(classifyTotal(162, 162, 'double', open)).toEqual({ kind: 'invalid' }); // 162 can't be made before opening
    expect(classifyTotal(161, 161, 'double', open)).toEqual({ kind: 'outcome', outcome: 'bust' }); // can be made, but not finished
    expect(classifyTotal(170, 170, 'double', open)).toEqual({ kind: 'outcome', outcome: 'bust' }); // can't open and finish
    expect(dartsUsedOptions(40, 'double', open)).toEqual([1, 2, 3]);
    expect(dartsUsedOptions(100, 'double', open)).toEqual([2, 3]);
  });

  test('the engine refuses an impossible opening total, and the hint says so', () => {
    const g = withRules(new Script({ startRule: 'double', participants: players('A') }), 2);
    expect(keypadHint(g.state(), 165).valid).toBe(false);
    expect(keypadHint(g.state(), 100).valid).toBe(true);
    g.push({ kind: 'visit', total: 165 } as never);
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['impossibleTotal']);
    // Under rules 1 the same total is accepted.
    const old = new Script({ startRule: 'double', participants: players('A') });
    old.push({ kind: 'visit', total: 165 } as never);
    expect(old.replay().rejected).toEqual([]);
  });
});

describe('121 Checkout with three darts skips bogey targets (CO-3, rules 2)', () => {
  const s = (o: Partial<CheckoutSettings>): CheckoutSettings => ({
    start: 121,
    dartsPerAttempt: 3,
    safehouse: null,
    increase: 1,
    attempts: 3,
    firstStarter: { kind: 'chosen', index: 0 },
    ...o,
  });
  test('[RV4] a bogey target moves up to the next one three darts can finish', () => {
    expect(playableTarget(159, s({}), 2)).toBe(160);
    expect(playableTarget(162, s({}), 2)).toBe(164);
    expect(playableTarget(168, s({}), 2)).toBe(170);
    expect(playableTarget(121, s({}), 2)).toBe(121);
  });
  test('only with three darts, and only from rules 2', () => {
    expect(playableTarget(159, s({ dartsPerAttempt: 6 }), 2)).toBe(159);
    expect(playableTarget(159, s({}), 1)).toBe(159);
  });
  test('the start target is fitted when a game starts', () => {
    const e = (rules?: number) =>
      startCheckout({
        kind: 'start',
        seq: 1,
        settings: s({ start: 159 }),
        participants: players('A'),
        ...(rules === undefined ? {} : { rules }),
      });
    const v2 = e(2);
    const v1 = e();
    expect(v2.ok && v2.value.players[0]?.target).toBe(160);
    expect(v1.ok && v1.value.players[0]?.target).toBe(159);
  });
});

describe("Bob's 27 ranking when players go below zero (BB-4, rules 2)", () => {
  const bobs: BobsSettings = { endBelowZero: true, firstStarter: { kind: 'chosen', index: 0 } };
  const play = (rules: number | undefined) => {
    const log: GameEvent<PracticeSettings>[] = [
      { kind: 'start', seq: 1, settings: bobs, participants: players('A', 'B'), ...(rules ? { rules } : {}) },
    ];
    let seq = 1;
    const push = (e: Record<string, unknown>) => log.push({ ...e, seq: ++seq } as GameEvent<PracticeSettings>);
    const miss = () => ['M', 'M', 'M'].forEach((t) => push({ kind: 'dart', dart: parseDart(t) }));
    // A misses everything and goes out on double 5 at -3 (27 -2 -4 -6 -8 -10).
    // B hits doubles 1 to 10, then misses and is out later with a far lower total.
    const rounds: ('A' | 'B')[] = [];
    for (let i = 0; i < 30; i++) rounds.push('A', 'B');
    const bState = { n: 1 };
    for (const who of rounds) {
      const st = replayPractice('bobs27', log).state;
      if (st.status === 'finished') break;
      if (st.players[who === 'A' ? 0 : 1]?.done) continue;
      if (st.turn !== (who === 'A' ? 0 : 1)) continue;
      if (who === 'A') miss();
      else {
        if (bState.n <= 10) push({ kind: 'dart', dart: parseDart(`D${bState.n}`) });
        else push({ kind: 'dart', dart: parseDart('M') });
        if (bState.n <= 10) ['M', 'M'].forEach((t) => push({ kind: 'dart', dart: parseDart(t) }));
        else ['M', 'M'].forEach((t) => push({ kind: 'dart', dart: parseDart(t) }));
        bState.n++;
      }
      push({ kind: 'submit' });
    }
    return replayPractice('bobs27', log).state;
  };

  test('[RV5] both out: the one who got further wins, not the one with the smaller negative', () => {
    const s = play(2);
    expect(s.status).toBe('finished');
    expect(s.players[0]).toMatchObject({ out: true, score: -3 });
    expect(s.players[1]?.out).toBe(true);
    expect((s.players[1]?.score ?? 0) < -3).toBe(true);
    expect(s.score.winner).toBe(1);
  });

  test('rules 1 gave it to the higher (less negative) total', () => {
    expect(play(undefined).score.winner).toBe(0);
  });
});

describe('Cut-throat: two other players qualify at once (CR-8, rules 2)', () => {
  const settings: CricketSettings = {
    variant: 'cricket',
    scoring: 'cutthroat',
    format: { legs: { kind: 'bestOf', n: 1 } },
    firstStarter: { kind: 'chosen', index: 0 },
  };
  const make = (rules: number | undefined) => {
    const started = startCricket({
      kind: 'start',
      seq: 1,
      settings,
      participants: players('A', 'B', 'C', 'D'),
      ...(rules === undefined ? {} : { rules }),
    });
    if (!started.ok) throw new Error('start');
    const s = started.value;
    const closed = s.targets.map(() => 3);
    const open = s.targets.map(() => 0);
    // B and D have closed everything and are level on 40; A and C are behind on closing. D closed first.
    return {
      ...s,
      marks: [open, closed, open, closed],
      points: [60, 40, 50, 40],
      closedOrder: [3, 1],
    };
  };
  test('[RV6] the one who closed everything first wins', () => {
    expect(cricketWinner(make(2), 2)).toBe(3);
  });
  test('rules 1 took the first in seat order', () => {
    expect(cricketWinner(make(undefined), 2)).toBe(1);
  });
  test('the thrower still wins first if they qualify too', () => {
    const s = make(2);
    const closed = s.targets.map(() => 3);
    expect(
      cricketWinner({ ...s, marks: [s.marks[0] as number[], closed, closed, closed], points: [60, 40, 40, 40] }, 2),
    ).toBe(2);
  });
});

describe('Around the Clock: finishing on the bull takes a bull hit (RC-4, rules 2)', () => {
  const atc: PracticeSettings = {
    ring: 'any',
    hitsNeeded: 1,
    moveOn: true,
    bull: true,
    firstStarter: { kind: 'chosen', index: 0 },
  };
  const reach20 = (rules: number | undefined) => {
    const log: GameEvent<PracticeSettings>[] = [
      { kind: 'start', seq: 1, settings: atc, participants: players('A'), ...(rules ? { rules } : {}) },
    ];
    let seq = 1;
    for (let n = 1; n <= 19; n++) {
      log.push(
        { kind: 'dart', seq: ++seq, dart: parseDart(`S${n}`) } as never,
        { kind: 'submit', seq: ++seq } as never,
      );
    }
    return { log, next: () => ++seq };
  };
  test('[RV7] D20 on 20 lands on the bull instead of winning; the bull then wins', () => {
    const { log, next } = reach20(2);
    log.push({ kind: 'dart', seq: next(), dart: parseDart('D20') } as never);
    let s = replayPractice('atc', log).state;
    expect(s.players[0]).toMatchObject({ done: false, index: 20 });
    log.push({ kind: 'submit', seq: next() } as never, { kind: 'dart', seq: next(), dart: parseDart('BULL') } as never);
    s = replayPractice('atc', log).state;
    expect(s.players[0]?.done).toBe(true);
  });
  test('rules 1 finished on the D20', () => {
    const { log, next } = reach20(undefined);
    log.push({ kind: 'dart', seq: next(), dart: parseDart('D20') } as never);
    expect(replayPractice('atc', log).state.players[0]?.done).toBe(true);
  });
});

describe('seeded games replay the same targets under rules 2', () => {
  // Dealt targets are worked out from the saved seed, not stored per dart. These values are frozen:
  // if one of these tests fails, the dealing has changed. Do not edit the expectations. Make the
  // change apply only to a new rules version, so games already played keep their targets.
  const first = { kind: 'chosen', index: 0 } as const;
  test('[RV8] Singles and Doubles training random orders for a given seed', () => {
    expect(sequenceFor('singles', { order: 'random', bull: true, firstStarter: first } as never, 12345).join(',')).toBe(
      '1,4,20,14,3,18,5,8,17,12,16,19,13,11,2,6,9,15,10,7,25',
    );
    expect(
      sequenceFor(
        'doubles',
        { targets: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], order: 'random', firstStarter: first } as never,
        12345,
      ).join(','),
    ).toBe('7,5,9,1,2,8,6,4,3,10');
  });
  test('[RV9] Random Checkout bracket order and first dealt target for a given seed', () => {
    const s = startRandomCheckout({
      kind: 'start',
      seq: 1,
      rules: 2,
      seed: 1234,
      participants: players('A'),
      settings: {
        brackets: DEFAULT_BRACKETS,
        order: 'easy',
        dartsPerAttempt: 6,
        mode: 'points',
        attempts: 7,
        firstStarter: first,
      },
    });
    expect(s.ok && [s.value.sequence.join(','), s.value.current.target]).toEqual(['0,1,2,3,4,5,6', 4]);
  });
});
