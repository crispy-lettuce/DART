import { describe, expect, test } from 'vitest';
import { parseDart } from '../core/dart';
import { resolve } from '../core/resolve';
import { buildProfile } from '../profile';
import { Script, players } from '../test-utils';
import { PAUSE_CAP_MS, clockText, x01Timing } from './timing';

const S = 1000;
const HOUR = 3_600_000;

type Timed = Script;
const dart = (s: Timed, label: string, t: number) => s.push({ kind: 'dart', dart: parseDart(label), createdAt: t * S });
const submit = (s: Timed, t: number) => s.push({ kind: 'submit', createdAt: t * S });
const created = (s: Timed, t: number) => {
  const start = s.log[0];
  if (start) s.log[0] = { ...start, createdAt: t * S };
  return s;
};

/** 101, straight in and out. A: 60, then S20 + T7 for the finish. B: 60. Times in seconds. */
function leg1(s: Timed, pause = 0) {
  [10, 12, 14].forEach((t) => dart(s, 'S20', t));
  submit(s, 15);
  [25, 27, 29].forEach((t) => dart(s, 'S20', t + pause));
  submit(s, 30 + pause);
  dart(s, 'S20', 40 + pause);
  dart(s, 'T7', 43 + pause);
  submit(s, 44 + pause);
  return s;
}

const base = (extra = {}) => created(new Script({ startScore: 101, finishRule: 'straight', ...extra }), 0);

describe('x01Timing', () => {
  test('a match with nothing timed has no timing', () => {
    const s = new Script({ startScore: 101, finishRule: 'straight' }).visit(60).visit(60).visit(41, { darts: 3 });
    expect(x01Timing(s.state())).toBeNull();
  });

  test('a leg runs from its first dart to the checkout, and each visit is timed', () => {
    const t = x01Timing(leg1(base()).state());
    expect(t).toMatchObject({ startedAt: 10 * S, endedAt: 44 * S, wall: 34 * S, playing: 34 * S });
    expect(t?.legs).toEqual([
      { legIndex: 0, setNo: 1, legNo: 1, winner: 0, startedAt: 10 * S, endedAt: 44 * S, wall: 34 * S, playing: 34 * S },
    ]);
    // A: 5 s then 4 s; B: 5 s. Set-up time before the first dart is not part of the leg.
    expect(t?.pace).toEqual([
      { visits: 2, ms: 9 * S },
      { visits: 1, ms: 5 * S },
    ]);
  });

  test('a long break is on the clock but not in the playing time (the gap is capped)', () => {
    const t = x01Timing(leg1(base(), 3 * 3600).state());
    const lay = 3 * HOUR;
    expect(t?.wall).toBe(34 * S + lay);
    expect(t?.playing).toBe(34 * S + PAUSE_CAP_MS - 10 * S); // the 10 s gap (15 s → 25 s) becomes 5 min
    expect(t?.legs[0]?.playing).toBe(t?.playing);
  });

  test('a score edited later keeps the time of the throw it replaced', () => {
    const s = leg1(base());
    // Two hours after the match, A's first visit is corrected to the same darts in another order.
    s.push({
      kind: 'correction',
      targets: [2, 3, 4],
      replacement: { darts: [parseDart('S20'), parseDart('S20'), parseDart('S20')] },
      createdAt: 2 * HOUR,
    });
    const effective = resolve(s.log).filter((e) => e.kind === 'dart');
    expect(effective.slice(0, 3).map((e) => e.createdAt)).toEqual([10 * S, 10 * S, 10 * S]);
    const t = x01Timing(s.state());
    expect(t?.wall).toBe(34 * S);
    expect(t?.playing).toBe(34 * S);
  });

  test('an undone dart leaves no trace; its time stays inside the visit', () => {
    const s = base();
    dart(s, 'S20', 10);
    dart(s, 'S20', 12);
    dart(s, 'S5', 14);
    s.push({ kind: 'undo', createdAt: 16 * S });
    dart(s, 'S20', 18);
    submit(s, 19);
    expect(resolve(s.log).filter((e) => e.kind === 'dart')).toHaveLength(3);
    const t = x01Timing(s.state());
    // First dart at 10 s, Submit at 19 s: the undone dart's 14 s to 18 s is simply part of the visit.
    expect(t?.legs).toEqual([
      {
        legIndex: 0,
        setNo: 1,
        legNo: 1,
        winner: null,
        startedAt: 10 * S,
        endedAt: 19 * S,
        wall: 9 * S,
        playing: 9 * S,
      },
    ]);
    expect(t?.pace[0]).toEqual({ visits: 1, ms: 9 * S });
  });

  test('legs are timed one by one, with the gap between them counted (capped) in the match time', () => {
    const s = leg1(base({ format: { legs: { kind: 'firstTo', n: 2 } } }));
    // Leg 2, B starts: B 60, A 60, B S20 + T7.
    [60, 62, 64].forEach((t) => dart(s, 'S20', t));
    submit(s, 65);
    [75, 77, 79].forEach((t) => dart(s, 'S20', t));
    submit(s, 80);
    dart(s, 'S20', 90);
    dart(s, 'T7', 92);
    submit(s, 93);
    const t = x01Timing(s.state());
    expect(t?.legs.map((l) => [l.legNo, l.winner, l.playing / S])).toEqual([
      [1, 0, 34],
      [2, 1, 33],
    ]);
    expect(t).toMatchObject({ startedAt: 10 * S, endedAt: 93 * S, wall: 83 * S, playing: (34 + 16 + 33) * S });
  });

  test('keypad legs start when the previous one ended; the first, when the match was set up', () => {
    const s = created(
      new Script({ startScore: 101, finishRule: 'straight', format: { legs: { kind: 'firstTo', n: 2 } } }),
      5,
    );
    s.push({ kind: 'visit', total: 60, createdAt: 20 * S });
    s.push({ kind: 'visit', total: 60, createdAt: 40 * S });
    s.push({ kind: 'visit', total: 41, darts: 3, createdAt: 60 * S });
    s.push({ kind: 'visit', total: 60, createdAt: 100 * S });
    const t = x01Timing(s.state());
    expect(t?.legs.map((l) => [l.startedAt / S, l.endedAt / S, l.winner])).toEqual([
      [5, 60, 0],
      [60, 100, null],
    ]);
    // Keypad visits have no start time, so they say nothing about pace.
    expect(t?.pace).toEqual([
      { visits: 0, ms: 0 },
      { visits: 0, ms: 0 },
    ]);
  });
});

describe('leg times in the profile', () => {
  const names = { A: 'Alex', B: 'Sam' };
  const finished = () => {
    const s = leg1(base({ format: { legs: { kind: 'firstTo', n: 2 } } }));
    [60, 62, 64].forEach((t) => dart(s, 'S20', t));
    submit(s, 65);
    [75, 77, 79].forEach((t) => dart(s, 'S20', t));
    submit(s, 80);
    dart(s, 'S20', 90);
    dart(s, 'T7', 92);
    submit(s, 93);
    // Leg 3, A starts again: A 60, B 60, A S20 + T7 (35 s). A wins the match 2-1.
    [100, 102, 104].forEach((t) => dart(s, 'S20', t));
    submit(s, 105);
    [115, 117, 119].forEach((t) => dart(s, 'S20', t));
    submit(s, 120);
    dart(s, 'S20', 130);
    dart(s, 'T7', 134);
    submit(s, 135);
    return s.state();
  };
  const stat = (player: string, id: string) =>
    buildProfile(player, [{ id: 'g', state: finished(), names, endedAt: 1 }]).sections[0]?.stats.find(
      (x) => x.id === id,
    );

  test('fastest leg won counts the person’s own wins; average leg time counts every finished leg', () => {
    // Legs took 34 s (A won), 33 s (B won) and 35 s (A won).
    expect(stat('A', 'fastestLeg')).toMatchObject({ value: 34, format: 'time' });
    expect(stat('B', 'fastestLeg')).toMatchObject({ value: 33, format: 'time' });
    expect(stat('A', 'avgLegTime')?.value).toBeCloseTo(34, 5);
    expect(stat('A', 'avgLegTime')?.format).toBe('time');
  });

  test('a match without times gives no leg time', () => {
    const s = new Script({ startScore: 101, finishRule: 'straight', participants: players('A', 'B') })
      .visit(60)
      .visit(60)
      .visit(41, { darts: 3 })
      .state();
    const p = buildProfile('A', [{ id: 'g', state: s, names, endedAt: 1 }]);
    expect(p.sections[0]?.stats.find((x) => x.id === 'fastestLeg')?.value).toBeNull();
  });
});

describe('clockText', () => {
  test('minutes and seconds, then hours', () => {
    expect(clockText(0)).toBe('0:00');
    expect(clockText(59_400)).toBe('0:59');
    expect(clockText(252_000)).toBe('4:12');
    expect(clockText(3_600_000 + 4 * 60_000 + 12_000)).toBe('1:04:12');
  });
});
