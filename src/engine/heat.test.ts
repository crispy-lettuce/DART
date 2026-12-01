import { describe, expect, test } from 'vitest';
import type { Dart } from './core/dart';
import type { GameEvent } from './core/events';
import { replayCricket } from './cricket/game';
import type { CricketSettings } from './cricket/rules';
import { dartSpots, heatCells, summariseSpots } from './heat';
import { Script, players, teams } from './test-utils';

const at = (segment: Dart['segment'], multiplier: Dart['multiplier'], x: number, y: number): Dart => ({
  segment,
  multiplier,
  x,
  y,
});
const dart = (d: Dart) => ({ kind: 'dart', dart: d }) as never;

describe('spots', () => {
  test('[HM1] only darts entered on the board have a position; padded misses and grid darts have none', () => {
    const s = new Script({ participants: players('A', 'B') });
    s.push(dart(at(20, 3, 0, 103)));
    s.push(dart({ segment: 20, multiplier: 1 })); // entered on the grid: no position
    s.push({ kind: 'submit' } as never); // the third dart is a miss added by Submit
    const state = s.state();
    const a = dartSpots(state, 'A');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ x: 0, y: 103 });
    expect(dartSpots(state, 'B')).toEqual([]);
  });

  test('[HM2] in a team match each member has only their own darts', () => {
    const s = new Script({ participants: teams(['a1', 'a2'], ['b1']) });
    s.push(dart(at(20, 1, 1, 100)));
    s.push(dart(at(20, 1, 2, 100)));
    s.push(dart(at(20, 1, 3, 100)));
    s.push({ kind: 'submit' } as never); // a1's visit
    s.push(dart(at(1, 1, 50, 5)));
    s.push({ kind: 'submit' } as never); // b1
    s.push(dart(at(5, 1, -40, 60)));
    s.push({ kind: 'submit' } as never); // a2's visit
    const state = s.state();
    expect(dartSpots(state, 'a1')).toHaveLength(3);
    expect(dartSpots(state, 'a2')).toHaveLength(1);
    expect(dartSpots(state, 'b1')).toHaveLength(1);
    expect(dartSpots(state, 'nobody')).toEqual([]);
  });

  test('[HM3] other kinds of game give their positioned darts too', () => {
    const settings: CricketSettings = {
      variant: 'cricket',
      scoring: 'standard',
      format: { legs: { kind: 'bestOf', n: 1 } },
      firstStarter: { kind: 'chosen', index: 0 },
    };
    const log = [
      { kind: 'start', seq: 1, settings, participants: players('A', 'B') },
      { kind: 'dart', seq: 2, dart: at(20, 3, 0, 103) },
      { kind: 'dart', seq: 3, dart: at(19, 1, 20, 90) },
      { kind: 'submit', seq: 4 },
    ] as unknown as GameEvent<CricketSettings>[];
    const state = replayCricket(log).state;
    expect(dartSpots(state, 'A').map((p) => [p.x, p.y])).toEqual([
      [0, 103],
      [20, 90],
    ]);
  });
});

describe('density', () => {
  test('[HM4] nothing gives nothing; one dart peaks next to it; the busiest cell is 1', () => {
    expect(heatCells([])).toEqual([]);
    const one = heatCells([{ x: 10, y: 10, dart: at(1, 1, 10, 10) }]);
    expect(Math.max(...one.map((c) => c.w))).toBe(1);
    const peak = one.reduce((a, b) => (b.w > a.w ? b : a));
    expect(Math.hypot(peak.x - 10, peak.y - 10)).toBeLessThan(6);
    expect(one.every((c) => c.w > 0 && c.w <= 1)).toBe(true);
  });

  test('[HM5] a cluster is brighter than a stray dart, and nothing is drawn far from any dart', () => {
    const spots = [
      ...Array.from({ length: 5 }, () => ({ x: 100, y: 100, dart: at(20, 1, 100, 100) })),
      { x: -100, y: -100, dart: at(3, 1, -100, -100) },
    ];
    const cells = heatCells(spots);
    const near = (x: number, y: number) =>
      Math.max(...cells.filter((c) => Math.hypot(c.x - x, c.y - y) < 8).map((c) => c.w));
    expect(near(100, 100)).toBe(1);
    expect(near(-100, -100)).toBeLessThan(0.3);
    expect(cells.some((c) => Math.hypot(c.x, c.y) < 50)).toBe(false);
  });
});

describe('summary', () => {
  test('[HM6] counts, misses and the most-hit segments', () => {
    const spots = [at(20, 3, 0, 103), at(20, 3, 1, 104), at(20, 1, 0, 120), at(19, 1, 20, 90), at(0, 0, 200, 200)].map(
      (d) => ({ x: d.x ?? 0, y: d.y ?? 0, dart: d }),
    );
    const sum = summariseSpots(spots, 2);
    expect(sum.count).toBe(5);
    expect(sum.misses).toBe(1);
    expect(sum.top).toEqual([
      { label: 'T20', count: 2 },
      { label: 'S19', count: 1 }, // ties break by name, so S19 ahead of S20
    ]);
  });
});
