import { describe, expect, test } from 'vitest';
import { type Dart, double, score, single, treble } from '../core/dart';
import { createRng } from '../core/rng';
import { Script, players } from '../test-utils';
import { type FinishRule, isBustLeave, isFinishingDart } from '../x01/rules';
import { chooseAim } from './aim';
import { measureBot } from './calibrate';
import {
  LEVELS,
  botScatter,
  botTargetAverage,
  doubleHitChance,
  levelInfo,
  sigmaForAverage,
  sigmaForDoublePct,
} from './levels';
import { type LegRules, STANDARD_LEG, simulateLeg } from './sim';
import { BOT_PREFIX, botId, botName, isBotId, parseBotId } from './spec';
import { throwDart } from './throw';
import { botMoveX01 } from './x01';

describe('bot ids', () => {
  test('[DBT1] a bot is named by its settings in its player id, and parsed back', () => {
    expect(botId({ kind: 'level', level: 7 }, 'k3f')).toBe(`${BOT_PREFIX}L07-k3f`);
    expect(parseBotId(`${BOT_PREFIX}L07-k3f`)).toEqual({ kind: 'level', level: 7 });
    const custom = botId({ kind: 'custom', average: 65, checkoutPct: 30 }, 'x');
    expect(custom).toBe(`${BOT_PREFIX}A065C030-x`);
    expect(parseBotId(custom)).toEqual({ kind: 'custom', average: 65, checkoutPct: 30 });
    expect(parseBotId(botId({ kind: 'custom', average: 120, checkoutPct: null }, 'x'))).toEqual({
      kind: 'custom',
      average: 120,
      checkoutPct: null,
    });
  });

  test('guests, people and out-of-range bots are not bots', () => {
    for (const id of [
      'guest-1',
      'abc',
      `${BOT_PREFIX}L00-x`,
      `${BOT_PREFIX}L21-x`,
      `${BOT_PREFIX}A009C---x`,
      `${BOT_PREFIX}A130C---x`,
      `${BOT_PREFIX}A065C000-x`,
    ]) {
      expect(isBotId(id)).toBe(false);
    }
    expect(botName({ kind: 'level', level: 12 })).toBe('DartBot 12');
    expect(botName({ kind: 'custom', average: 65, checkoutPct: 30 })).toBe('DartBot 65 avg · 30% finish');
    expect(botName({ kind: 'custom', average: 65, checkoutPct: null })).toBe('DartBot 65 avg');
  });
});

describe('throwing', () => {
  test('[DBT2] darts scatter around the aim by the stated spread, and keep their position', () => {
    const rng = createRng(1);
    const aim = treble(20); // 103 mm straight up
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const d = throwDart(aim, 8, rng);
      xs.push(d.x ?? NaN);
      ys.push(d.y ?? NaN);
    }
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const sd = (v: number[]) => {
      const m = mean(v);
      return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
    };
    expect(mean(xs)).toBeCloseTo(0, 0);
    expect(mean(ys)).toBeCloseTo(103, 0);
    expect(sd(xs)).toBeCloseTo(8, 0);
    expect(sd(ys)).toBeCloseTo(8, 0);
  });

  test('no scatter is a perfect throw; a wide scatter drifts to neighbouring numbers', () => {
    const rng = createRng(2);
    expect(throwDart(treble(20), 0, rng)).toMatchObject({ segment: 20, multiplier: 3 });
    const hits = new Set<number>();
    for (let i = 0; i < 2000; i++) hits.add(throwDart(treble(20), 12, rng).segment);
    expect(hits.has(1) && hits.has(5)).toBe(true); // T20 drifts to 1 and 5, as the spec says
  });
});

describe('where it aims', () => {
  const rules = { startRule: 'straight', finishRule: 'double', opened: true } as const;
  const at = (left: number, dartsLeft = 3) => chooseAim({ left, dartsLeft, ...rules });
  const label = (d: Dart) => `${'_SDT'[d.multiplier]}${d.segment}`;

  test('[DBT3] treble 20 while far from a finish, then the checkout route', () => {
    expect(label(at(501))).toBe('T20');
    expect(label(at(300))).toBe('T20');
    expect(label(at(170))).toBe('T20'); // T20 T20 BULL
    expect(label(at(40, 1))).toBe('D20');
    expect(label(at(32, 3))).toBe('D16');
    expect(label(at(50, 2))).toBe('D25');
  });

  test('[DBT4] with one dart left and no finish, set up the shortest finish and never bust', () => {
    expect(label(at(100, 1))).toBe('T20'); // leaves 40
    expect(at(101, 1)).toBeDefined();
    const d = at(41, 1);
    expect(41 - score(d)).toBeGreaterThanOrEqual(2);
    expect([16, 8, 20, 4, 12, 10].includes((41 - score(d)) / 2)).toBe(true); // leaves a good double
  });

  test('[DBT5] a Double in bot aims at the double 20 until it has opened; Master in aims at the treble 20', () => {
    expect(
      label(chooseAim({ left: 501, dartsLeft: 3, opened: false, startRule: 'double', finishRule: 'double' })),
    ).toBe('D20');
    expect(
      label(chooseAim({ left: 501, dartsLeft: 3, opened: false, startRule: 'master', finishRule: 'double' })),
    ).toBe('T20');
  });

  test('[DBT6] for every score and darts left, the aim never busts the bot unless it finishes', () => {
    for (const finishRule of ['double', 'master', 'straight'] as FinishRule[]) {
      for (let left = 2; left <= 501; left++) {
        for (const dartsLeft of [1, 2, 3]) {
          const d = chooseAim({ left, dartsLeft, opened: true, startRule: 'straight', finishRule });
          const after = left - score(d);
          const finishes = after === 0 && isFinishingDart(d, finishRule);
          expect(finishes || !(after === 0 || isBustLeave(after, finishRule))).toBe(true);
        }
      }
    }
  });
});

describe('the simulator keeps to the rules', () => {
  /** Replays a simulated leg through the real rules engine: it must see the same leg. */
  function agree(rules: LegRules, seed: number) {
    const trace: Dart[][] = [];
    const scatter = { sigma: 14, sigmaDouble: 14 };
    const r = simulateLeg(scatter, createRng(seed), rules, 60, trace);
    const s = new Script({
      participants: players('A'),
      startScore: rules.startScore,
      startRule: rules.startRule,
      finishRule: rules.finishRule,
    });
    s.log[0] = { ...s.log[0], rules: 2 } as never; // a bust counts three darts, as in the app
    for (const visit of trace) {
      for (const d of visit) s.push({ kind: 'dart', dart: d } as never);
      s.push({ kind: 'submit' } as never);
    }
    const replay = s.replay();
    expect(replay.rejected).toEqual([]);
    const visits = replay.state.legs.flatMap((l) => l.visits);
    expect(visits.reduce((n, v) => n + v.dartsThrown, 0)).toBe(r.darts);
    expect(visits.reduce((n, v) => n + v.points, 0)).toBe(r.points);
    expect(visits.filter((v) => v.bust).length).toBe(r.busts);
    expect(replay.state.status === 'finished').toBe(r.finished);
  }

  test('[DBT7] the same legs, darts, points and busts as the real engine, under every rule', () => {
    for (const startRule of ['straight', 'double', 'master'] as const) {
      for (const finishRule of ['double', 'master', 'straight'] as const) {
        for (let seed = 1; seed <= 6; seed++) agree({ startScore: 301, startRule, finishRule }, seed * 101);
      }
    }
    for (let seed = 1; seed <= 6; seed++) agree(STANDARD_LEG, seed);
  });
});

describe('levels', () => {
  test('[DBT8] the table is a straight line from 20 to 110, and the scatter shrinks as the level rises', () => {
    expect(LEVELS).toHaveLength(20);
    expect(botTargetAverage({ kind: 'level', level: 1 })).toBe(20);
    expect(botTargetAverage({ kind: 'level', level: 20 })).toBe(110);
    for (let i = 1; i < LEVELS.length; i++) {
      const a = LEVELS[i - 1];
      const b = LEVELS[i];
      expect(b && a && b.sigma < a.sigma && b.target > a.target && b.checkoutPct > a.checkoutPct).toBe(true);
    }
    expect(levelInfo(0).level).toBe(1);
    expect(levelInfo(99).level).toBe(20);
  });

  test('[DBT9] each level averages within 2 of its target over simulated legs', () => {
    const legs = 3000;
    for (const l of LEVELS) {
      const m = measureBot({ sigma: l.sigma, sigmaDouble: l.sigma }, legs);
      expect(Math.abs(m.average - l.target), `level ${l.level}: ${m.average.toFixed(2)} vs ${l.target}`).toBeLessThan(
        2,
      );
      // And the table's own figures are what the same bot gives.
      expect(Math.abs(l.average - l.target)).toBeLessThan(2);
    }
  }, 120000);

  test('[DBT10] a custom bot: the scatter follows its average, and its checkout percentage sets the scatter at a double', () => {
    expect(sigmaForAverage(10)).toBeGreaterThan(sigmaForAverage(60));
    expect(sigmaForAverage(60)).toBeGreaterThan(sigmaForAverage(120));
    expect(sigmaForAverage(65)).toBeCloseTo(12.06, 2);
    expect(sigmaForAverage(62.5)).toBeGreaterThan(sigmaForAverage(65));
    expect(sigmaForAverage(62.5)).toBeLessThan(sigmaForAverage(60));
    for (const pct of [5, 20, 30, 60, 90]) expect(doubleHitChance(sigmaForDoublePct(pct)) * 100).toBeCloseTo(pct, 1);
    const plain = botScatter({ kind: 'custom', average: 65, checkoutPct: null });
    expect(plain.sigmaDouble).toBe(plain.sigma);
    expect(botScatter({ kind: 'custom', average: 65, checkoutPct: 60 }).sigmaDouble).toBeLessThan(plain.sigma);
    // The simulated average stays near the target, and the checkout percentage near what was asked.
    const m = measureBot(botScatter({ kind: 'custom', average: 60, checkoutPct: 25 }), 3000);
    expect(Math.abs(m.average - 60)).toBeLessThan(5);
    expect(Math.abs(m.checkoutPct - 25)).toBeLessThan(4);
  }, 60000);

  test('the checkout percentage in the table is the chance of hitting a double', () => {
    for (const l of LEVELS) expect(Math.abs(doubleHitChance(l.sigma) * 100 - l.checkoutPct)).toBeLessThan(2.5);
  });
});

describe('a bot in a match', () => {
  test('[DBT11] it throws until the visit is over, then submits; a bust or a finish ends the visit at once', () => {
    const spec = { kind: 'level', level: 20 } as const;
    const g = new Script({ participants: players('A', 'B'), startScore: 101 });
    const rng = createRng(5);
    const first = botMoveX01(g.state(), spec, rng);
    expect(first?.kind).toBe('dart');
    g.push({ kind: 'dart', dart: treble(20) } as never);
    g.push({ kind: 'dart', dart: single(1) } as never);
    g.push({ kind: 'dart', dart: single(1) } as never);
    expect(botMoveX01(g.state(), spec, rng)).toEqual({ kind: 'submit' });
    g.push({ kind: 'submit' } as never);
    g.push({ kind: 'dart', dart: treble(20) } as never);
    g.push({ kind: 'dart', dart: treble(20) } as never); // 101 - 120: a bust ends the visit
    expect(botMoveX01(g.state(), spec, rng)).toEqual({ kind: 'submit' });
    g.push({ kind: 'submit' } as never);
  });

  test('a game that is over gives no move', () => {
    const spec = { kind: 'level', level: 1 } as const;
    const g = new Script({ participants: players('A'), startScore: 101 });
    g.push({ kind: 'dart', dart: treble(20) } as never);
    g.push({ kind: 'dart', dart: single(1) } as never);
    g.push({ kind: 'dart', dart: double(20) } as never);
    g.push({ kind: 'submit' } as never);
    expect(g.state().status).toBe('finished');
    expect(botMoveX01(g.state(), spec, createRng(1))).toBeNull();
  });
});
