import { describe, expect, test } from 'vitest';
import { type ProfileGame, type ProfileState } from './profile';
import { parseDart } from './core/dart';
import type { GameEvent } from './core/events';
import { ALL_TIME, type Window, dashboard, hitsByNumber, personalRecords, recordLines } from './dashboard';
import { replayPractice } from './practice/game';
import type { PracticeSettings } from './practice/rules';
import { Script, players } from './test-utils';

const names = { A: 'Alex', B: 'Sam' };
const game = (id: string, state: ProfileState, endedAt: number): ProfileGame => ({ id, state, names, endedAt });

/** A leg won by A: 101 in 3 darts, 4 darts or 6 darts (averages 101, 75.75, 50.5). B misses. */
function leg(darts: 3 | 4 | 6, startScore = 101): ProfileState {
  const s = new Script({ participants: players('A', 'B'), startScore });
  if (darts === 3) s.darts(startScore === 121 ? 'T20 T11 D14 /' : 'T20 T11 D4 /');
  else if (darts === 4) s.darts('T20 S1 M / M M M / D20 /');
  else s.darts('T20 M M / M M M / S1 S20 D10 /');
  return s.state();
}

const day = (m: number, d: number) => new Date(2026, m - 1, d, 12).getTime();
// June 2026 and the month before it, as windows.
const june: Window = { from: new Date(2026, 5, 1).getTime(), to: new Date(2026, 6, 1).getTime() };
const may: Window = { from: new Date(2026, 4, 1).getTime(), to: june.from };
const x01 = { game: 'x01', startScore: null, finishRule: null } as const;

describe('dashboard', () => {
  const games = [
    game('may', leg(6), day(5, 20)),
    game('jun1', leg(3), day(6, 3)),
    game('jun2', leg(4), day(6, 10)),
    game('s121', leg(3, 121), day(6, 12)),
  ];

  test('[DB3] a statistic over the period, the period before, and one point per match', () => {
    const d = dashboard('A', games, { ...x01, startScore: 101 }, june, may);
    const avg = d.rows.find((r) => r.id === 'average');
    // June: 101 + 101 points in 3 + 4 darts; May: 101 points in 6 darts.
    expect(avg?.value).toBeCloseTo((202 / 7) * 3, 5);
    expect(avg?.previous).toBeCloseTo(50.5, 5);
    expect(avg?.points.map((p) => [p.gameId, p.value])).toEqual([
      ['jun1', 101],
      ['jun2', 75.75],
    ]);
    expect(avg?.lowerIsBetter).toBe(false);
    expect(d.rows.find((r) => r.id === 'bestLeg')?.lowerIsBetter).toBe(true);
    expect(d.record).toEqual({ played: 2, wins: 2, losses: 0, draws: 0 });
  });

  test('[DB4] the filters narrow by start score and finish rule; the tabs and start scores list what was played', () => {
    const d = dashboard('A', games, x01, june, may);
    expect(d.available).toEqual(['x01']);
    expect(d.startScores).toEqual([101, 121]);
    expect(d.record.played).toBe(3);
    const only121 = dashboard('A', games, { ...x01, startScore: 121 }, june, may);
    expect(only121.record.played).toBe(1);
    expect(only121.rows.find((r) => r.id === 'average')?.value).toBe(121);
    expect(only121.rows.find((r) => r.id === 'average')?.previous).toBeNull();
    const straight = dashboard('A', games, { ...x01, finishRule: 'straight' }, june, may);
    expect(straight.record.played).toBe(0);
    expect(straight.rows.every((r) => r.value === null || r.value === 0)).toBe(true);
  });

  test('[DB5] all time has no previous period; a player with no matches gets an empty dashboard', () => {
    const all = dashboard('A', games, { ...x01, startScore: 101 }, ALL_TIME, null);
    expect(all.rows.find((r) => r.id === 'average')?.previous).toBeNull();
    expect(all.record.played).toBe(3);
    const nobody = dashboard('B', [], x01, june, may);
    expect(nobody).toMatchObject({ available: [], rows: [], record: { played: 0 } });
  });

  test('[DB6] head to head covers every kind of game in the period', () => {
    const d = dashboard('A', games, { ...x01, startScore: 101 }, june, may);
    expect(d.headToHead).toEqual([expect.objectContaining({ opponentId: 'B', played: 3, won: 3 })]);
  });
});

describe('personal records', () => {
  const games = [game('slow', leg(6), day(5, 1)), game('fast', leg(3), day(6, 1)), game('mid', leg(4), day(7, 1))];

  test('[DB7] the best figure with the match and date it was set; fewer is better for legs', () => {
    const r = personalRecords('A', games);
    const get = (label: string) => r.find((x) => x.label === label);
    expect(get('Highest match average')).toMatchObject({ value: 101, gameId: 'fast', at: day(6, 1) });
    expect(get('Best leg')).toMatchObject({ value: 3, gameId: 'fast', format: 'darts' });
    expect(get('Highest checkout')).toMatchObject({ value: 101 });
    expect(r.some((x) => x.label === '9-darter')).toBe(false);
    expect(personalRecords('B', [])).toEqual([]);
  });

  test('[DB9] records for several players share a line, in order, with the best marked', () => {
    // A won every leg, so B has no figure for the leg records: their cells are empty, not missing.
    const withB = [...games, game('b-leg', leg(6), day(8, 1))];
    const lines = recordLines([
      { id: 'A', games: withB },
      { id: 'B', games: withB },
    ]);
    const best = lines.find((l) => l.label === 'Best leg');
    expect(best?.cells[0]).toMatchObject({ value: 3, gameId: 'fast' });
    expect(best?.cells[1]).toBeNull();
    expect(best?.best).toBeNull(); // only one has a figure
    // A line appears if any player has it, and the lines keep the usual order.
    const onlyB = recordLines([
      { id: 'B', games: [] },
      { id: 'A', games: games },
    ]);
    const avg = onlyB.find((l) => l.label === 'Highest match average');
    expect(avg?.cells[0]).toBeNull();
    expect(avg?.cells[1]).toMatchObject({ value: 101 });
    expect(onlyB.map((l) => l.label).slice(0, 2)).toEqual(['Highest match average', 'Best leg']);
  });

  test('[DB10] the better record is marked: higher for scores, lower for darts, nobody on a tie', () => {
    const s = (id: string, who: string, other: string, darts: 3 | 4 | 6) => {
      const sc = new Script({ participants: players(who, other), startScore: 101 });
      if (darts === 3) sc.darts('T20 T11 D4 /');
      else if (darts === 4) sc.darts('T20 S1 M / M M M / D20 /');
      else sc.darts('T20 M M / M M M / S1 S20 D10 /');
      return game(id, sc.state(), day(6, 1));
    };
    // Alex (A) wins in 3 darts; Sam (B) wins in 6 darts in another match, as the first thrower.
    const a = s('a', 'A', 'B', 3);
    const b = s('b', 'B', 'A', 6);
    const lines = recordLines([
      { id: 'A', games: [a, b] },
      { id: 'B', games: [a, b] },
    ]);
    const leg3 = lines.find((l) => l.label === 'Best leg');
    expect(leg3?.cells.map((c) => c?.value)).toEqual([3, 6]);
    expect(leg3?.best).toBe(0); // fewer darts is better
    const avg = lines.find((l) => l.label === 'Highest match average');
    expect(avg?.best).toBe(0); // higher is better
    const same = recordLines([
      { id: 'A', games: [a] },
      { id: 'A', games: [a] },
    ]);
    expect(same.every((l) => l.best === null)).toBe(true);
  });

  test('[DB8] a 501 leg won in nine darts is a 9-darter', () => {
    const s = new Script({ participants: players('A', 'B'), startScore: 501 });
    s.darts('T20 T20 T20 / M M M / T20 T20 T20 / M M M / T20 T19 D12 /');
    const nine = personalRecords('A', [game('nine', s.state(), day(6, 2))]).find((x) => x.label === '9-darter');
    expect(nine).toMatchObject({ value: 9, gameId: 'nine', format: 'darts' });
  });
});

describe('hit rate by number', () => {
  /** Doubles training on D5 then D6, one player (A), from a line of darts. */
  const doubles = (text: string): ProfileState => {
    const settings = { targets: [5, 6], order: 'ascending', firstStarter: { kind: 'chosen', index: 0 } } as const;
    const events: Record<string, unknown>[] = [{ kind: 'start', seq: 1, settings, participants: players('A') }];
    text
      .split(/\s+/)
      .filter(Boolean)
      .forEach((t, i) =>
        events.push(t === '/' ? { kind: 'submit', seq: i + 2 } : { kind: 'dart', seq: i + 2, dart: parseDart(t) }),
      );
    return replayPractice('doubles', events as unknown as GameEvent<PracticeSettings>[]).state;
  };
  const games = [
    game('may', doubles('M D5 D6 /'), day(5, 20)), // D5 1 of 2, D6 1 of 1
    game('jun', doubles('M M M / D5 D6 /'), day(6, 10)), // D5 1 of 4, D6 1 of 1
  ];

  test("[DB11] each double's rate is added up from every dart, not averaged from matches", () => {
    const all = hitsByNumber('A', games, 'doubles', ALL_TIME, null);
    // D5: 2 hits from 6 darts (33%, not the 37.5% an average of 50% and 25% would give).
    expect(all.rows).toEqual([
      { aim: 5, darts: 6, hits: 2, rate: (2 / 6) * 100 },
      { aim: 6, darts: 2, hits: 2, rate: 100 },
    ]);
  });

  test('[DB12] a period shows its own figures and the period before, for watching a double move', () => {
    const d = hitsByNumber('A', games, 'doubles', june, may);
    expect(d.rows[0]).toMatchObject({ aim: 5, darts: 4, hits: 1, rate: 25 });
    expect(d.previous.get(5)).toBe(50);
    expect(d.previous.get(6)).toBe(100);
  });

  test('[DB13] other games, other players and unfinished numbers give nothing', () => {
    expect(hitsByNumber('A', games, 'x01', ALL_TIME, null).rows).toEqual([]);
    expect(hitsByNumber('B', games, 'doubles', ALL_TIME, null).rows).toEqual([]);
    expect(hitsByNumber('A', games, 'doubles', { from: 0, to: 1 }, null).rows).toEqual([]);
  });
});
