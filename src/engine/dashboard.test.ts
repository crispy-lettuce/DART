import { describe, expect, test } from 'vitest';
import { type ProfileGame, type ProfileState } from './profile';
import { ALL_TIME, type Window, dashboard, personalRecords } from './dashboard';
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

  test('[DB8] a 501 leg won in nine darts is a 9-darter', () => {
    const s = new Script({ participants: players('A', 'B'), startScore: 501 });
    s.darts('T20 T20 T20 / M M M / T20 T20 T20 / M M M / T20 T19 D12 /');
    const nine = personalRecords('A', [game('nine', s.state(), day(6, 2))]).find((x) => x.label === '9-darter');
    expect(nine).toMatchObject({ value: 9, gameId: 'nine', format: 'darts' });
  });
});
