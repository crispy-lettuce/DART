import { describe, expect, test } from 'vitest';
import { Script, players } from '../test-utils';
import { SCORE_BANDS, scoreBand, x01Stats } from './stats';

describe('score bands', () => {
  test("bands don't overlap", () => {
    expect(scoreBand(180)).toBe('180');
    expect(scoreBand(179)).toBe('160+');
    expect(scoreBand(160)).toBe('160+');
    expect(scoreBand(159)).toBe('140+');
    expect(scoreBand(100)).toBe('100+');
    expect(scoreBand(99)).toBe('80+');
    expect(scoreBand(60)).toBe('60+');
    expect(scoreBand(40)).toBe('40+');
    expect(scoreBand(39)).toBeNull();
    expect(SCORE_BANDS).toHaveLength(8);
  });

  test('counted per visit; a bust is in no band', () => {
    const st = new Script({ participants: players('A'), startScore: 301 })
      .visit(180)
      .visit(100, { dartsAtDouble: 0 })
      .visit(0, { dartsAtDouble: 0 })
      .visit(60, { dartsAtDouble: 1 }) // 21 left → 60 is a bust
      .state();
    const s = x01Stats(st).participants[0];
    expect(s?.bands).toMatchObject({ '180': 1, '100+': 1, '60+': 0 });
    expect(s?.highestScore).toBe(180);
  });
});

describe('X01 stats', () => {
  test('a game with nothing thrown', () => {
    const s = x01Stats(new Script().state()).participants[0];
    expect(s).toMatchObject({
      average: null,
      first9Average: null,
      checkoutRate: null,
      highestScore: null,
      bestLeg: null,
    });
  });

  test('first nine darts per leg, with per-dart and keypad entry mixed', () => {
    const st = new Script({ participants: players('A') })
      .darts('T20 /') // 60 in 3 darts (2 auto misses)
      .visits(100, 100) // 200 in 6
      .visit(140) // not in the first nine
      .state();
    expect(x01Stats(st).participants[0]?.first9Average).toBe((260 / 9) * 3);
  });

  test('a keypad visit straddling dart nine counts pro rata', () => {
    const st = new Script({ participants: players('A'), startScore: 101 })
      .darts('T20 T20') // bust on dart 2: a 2-dart visit
      .darts('/')
      .visits(0, 0)
      .visit(60, { dartsAtDouble: 0 }) // darts 9–11: only one dart of it counts
      .state();
    const s = x01Stats(st).participants[0];
    expect(s?.darts).toBe(11);
    expect(s?.first9Average).toBeCloseTo((20 / 9) * 3);
  });

  test('legs, checkouts and leg darts', () => {
    const finish = { gameShot: true, darts: 2, dartsAtDouble: 1 } as const;
    const st = new Script({ format: { legs: { kind: 'firstTo', n: 2 } } })
      .visits(180, 0, 180, 0)
      .visit(141, { gameShot: true, darts: 3, dartsAtDouble: 1 }) // A wins leg 1 in 9
      .visits(100, 0, 100, 0, 100, 0, 100, 0)
      .visit(101, finish) // leg 2: B starts and wins in 14
      .visits(180, 0, 180, 0)
      .visit(141, { gameShot: true, darts: 3, dartsAtDouble: 2 }) // leg 3: A starts, A wins in 9
      .state();
    expect(st.status).toBe('finished');
    const [a, b] = x01Stats(st).participants;
    expect(a).toMatchObject({ legsWon: 2, setsWon: null, bestLeg: 9, worstLeg: 9, dartsPerLeg: 9, checkouts: 2 });
    expect(a?.attempts).toBe(3);
    expect(a?.checkoutRate).toBeCloseTo(66.667, 2);
    expect(a?.highestCheckout).toBe(141);
    expect(a?.tonPlusCheckouts).toBe(2);
    expect(b).toMatchObject({ legsWon: 1, bestLeg: 14, highestCheckout: 101, checkouts: 1 });
  });

  test('sets won are reported for set matches', () => {
    const st = new Script({
      participants: players('A'),
      format: { sets: { kind: 'firstTo', n: 1 }, legs: { kind: 'firstTo', n: 1 } },
    })
      .visits(180, 180)
      .visit(141, { gameShot: true, darts: 3, dartsAtDouble: 1 })
      .state();
    expect(x01Stats(st).participants[0]?.setsWon).toBe(1);
  });

  test('Straight out has no checkout rate', () => {
    const st = new Script({ participants: players('A'), finishRule: 'straight', startScore: 101 })
      .visit(101, { darts: 3 })
      .state();
    const s = x01Stats(st).participants[0];
    expect(s?.checkouts).toBe(1);
    expect(s?.checkoutRate).toBeNull();
  });

  test('a solo player is their own participant', () => {
    const st = new Script({ participants: players('A') }).visit(60).state();
    const stats = x01Stats(st);
    expect(stats.players.A).toBe(stats.participants[0]);
  });

  test('per-dart attempts: only darts thrown at a one-dart finish (R2)', () => {
    const st = new Script({ participants: players('A'), startScore: 101 })
      .darts('T20 S1') // 40 left
      .darts('S20 /') // 20 left; dart 3 was at D20: one attempt
      .darts('S10 S5 /') // S10 on 20 and S5 on 10 are attempts; the added miss on 5 is not
      .state();
    expect(x01Stats(st).participants[0]?.attempts).toBe(3);
  });
});

describe('X01 progress measures (busts, misses, reachable scores)', () => {
  /** 501 double out, one player: 180, 30, 100, 60, 99 (to 32), a miss at the double, a bust on 31, then the finish. */
  const solo = () =>
    new Script({ participants: players('A'), startScore: 501 })
      .visit(180)
      .visit(30)
      .visit(100)
      .visit(60)
      .visit(99, { dartsAtDouble: 0 })
      .visit(0, { dartsAtDouble: 2 })
      .visit(31, { dartsAtDouble: 1 }) // leaves 1: a bust
      .visit(32, { darts: 1, dartsAtDouble: 1, gameShot: true })
      .state();

  test('[PR1] busts and missed doubles are counted', () => {
    const s = x01Stats(solo()).participants[0];
    expect(s?.busts).toBe(1);
    // Two darts missed at the double, one more on the busted visit; the finishing dart is not a miss.
    expect(s?.missedDoubles).toBe(3);
    expect(s?.checkouts).toBe(1);
  });

  test('[PR2] 60+, 80+ and 100+ are shares of visits made from more than 180 left, and weak is under 40', () => {
    const s = x01Stats(solo()).participants[0];
    // 180, 30, 100 and 60 were all thrown with more than 180 left.
    expect(s).toMatchObject({ openVisits: 4, open60: 3, open80: 2, open100: 2, weakVisits: 1 });
  });

  test('[PR3] a missed dart is one entered dart that scored nothing; keypad totals and Submit misses are left out', () => {
    const st = new Script({ participants: players('A'), startScore: 501 })
      .darts('T20 M M / T20 /') // 3 entered darts with 2 misses, then 1 entered and 2 added by Submit
      .state();
    const s = x01Stats(st).participants[0];
    expect(s?.dartsEntered).toBe(4);
    expect(s?.missedDarts).toBe(2);
    const keypad = x01Stats(new Script({ participants: players('A') }).visit(60).state()).participants[0];
    expect(keypad).toMatchObject({ dartsEntered: 0, missedDarts: 0 });
  });

  test('[PR4] team members count only their own busts and misses', () => {
    const st = new Script({ participants: players('A', 'B'), startScore: 501 }).darts('M M M / T20 T20 T20 /').state();
    const all = x01Stats(st).players;
    expect(all.A).toMatchObject({ missedDarts: 3, weakVisits: 1, open60: 0 });
    expect(all.B).toMatchObject({ missedDarts: 0, weakVisits: 0, open60: 1 });
  });
});
