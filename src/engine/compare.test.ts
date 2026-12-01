import { describe, expect, test } from 'vitest';
import { compare } from './compare';
import { type ProfileGame, type ProfileState } from './profile';
import { Script, players } from './test-utils';

const names = { A: 'Alex', B: 'Sam', C: 'Jo' };
const game = (id: string, state: ProfileState, endedAt = 1000): ProfileGame => ({ id, state, names, endedAt });

/** A 101 leg: `winner` checks out T20 T11 D4 in 3 darts; the other (if they go first) misses three. */
function leg(ids: [string, string], winner: 0 | 1): ProfileState {
  const s = new Script({ participants: players(...ids), startScore: 101 });
  if (winner === 0) s.darts('T20 T11 D4 /');
  else s.darts('M M M / T20 T11 D4 /');
  return s.state();
}

describe('compare two players', () => {
  const games = [
    game('g1', leg(['A', 'B'], 0), 1000), // Alex beats Sam
    game('g2', leg(['A', 'B'], 1), 2000), // Sam beats Alex
    game('g3', leg(['A', 'B'], 0), 3000), // Alex beats Sam
    game('g4', leg(['A', 'C'], 1), 4000), // Jo beats Alex: nothing to do with Sam
    game('g5', leg(['B', 'C'], 0), 5000), // Sam beats Jo
  ];

  test('[CM1] their record against each other, over every match they played', () => {
    const c = compare('A', 'B', games, 'all');
    expect(c.direct).toEqual({ played: 3, aWon: 2, bWon: 1, drawn: 0 });
    const flipped = compare('B', 'A', games, 'all');
    expect(flipped.direct).toEqual({ played: 3, aWon: 1, bWon: 2, drawn: 0 });
  });

  test('[CM2] "all" counts everything each played; "between" only matches against each other', () => {
    const all = compare('A', 'B', games, 'all');
    expect(all.a).toMatchObject({ played: 4, wins: 2, losses: 2 });
    expect(all.b).toMatchObject({ played: 4, wins: 2, losses: 2 });
    const between = compare('A', 'B', games, 'between');
    expect(between.a).toMatchObject({ played: 3, wins: 2, losses: 1 });
    expect(between.b).toMatchObject({ played: 3, wins: 1, losses: 2 });
    // The record against each other is the same either way.
    expect(between.direct).toEqual(all.direct);
  });

  test('[CM3] each statistic is added up for its own player, and the better one is marked', () => {
    const c = compare('A', 'B', games, 'between');
    const x01 = c.sections.find((s) => s.key === 'x01');
    const row = (id: string) => x01?.rows.find((r) => r.id === id);
    expect(row('legsWon')).toMatchObject({ a: 2, b: 1, better: 'a' });
    // Alex: 202 points from 9 darts (two legs won in 3, one of three misses). Sam: 101 from 3 darts, because
    // in the two legs Alex won first Sam never threw. Averages are worked out from totals, not averaged.
    expect(row('average')).toMatchObject({ better: 'b' });
    expect(row('average')?.a).toBeCloseTo(67.33, 1);
    expect(row('average')?.b).toBeCloseTo(101, 1);
    expect(x01?.a).toMatchObject({ played: 3, wins: 2, losses: 1 });
    expect(x01?.b).toMatchObject({ played: 3, wins: 1, losses: 2 });
  });

  test('[CM4] for darts per leg and best leg, fewer is better; for legs won, more is', () => {
    const five = new Script({ participants: players('A', 'B'), startScore: 101 });
    five.darts('T20 S1 M / M M M / S20 D10 /'); // Alex leaves 40, Sam misses, Alex checks out in 5 darts in all
    const three = new Script({ participants: players('A', 'B'), startScore: 101 });
    three.darts('M M M / T20 T11 D4 /'); // Sam checks out in 3 darts
    const c = compare('A', 'B', [game('s', five.state()), game('t', three.state())], 'between');
    const x01 = c.sections.find((s) => s.key === 'x01');
    const row = (id: string) => x01?.rows.find((r) => r.id === id);
    expect(row('bestLeg')).toMatchObject({ a: 5, b: 3, better: 'b' });
    expect(row('dartsPerLeg')).toMatchObject({ a: 5, b: 3, better: 'b' });
    expect(row('legsWon')).toMatchObject({ a: 1, b: 1, better: null });
  });

  test('[CM5] a missing figure is never marked better', () => {
    const c = compare('A', 'C', [game('g4', leg(['A', 'C'], 1))], 'all');
    const row = c.sections[0]?.rows.find((r) => r.id === 'dartsPerLeg');
    // Alex won no leg, so has no darts-per-leg figure; Jo has one.
    expect(row).toMatchObject({ a: null, b: 3, better: null });
  });

  test('[CM6] players who never met have no record against each other, and an empty "between"', () => {
    const c = compare('A', 'C', [game('g1', leg(['A', 'B'], 0))], 'between');
    expect(c.direct.played).toBe(0);
    expect(c.a.played).toBe(0);
    expect(c.sections).toEqual([]);
  });

  test('[CM7] a game type only one of them has played still gets a row, with nothing for the other', () => {
    const c = compare('A', 'B', [game('g1', leg(['A', 'B'], 0)), game('g5', leg(['B', 'C'], 0))], 'all');
    expect(c.sections.map((s) => [s.key, s.a.played, s.b.played])).toEqual([['x01', 1, 2]]);
  });
});
