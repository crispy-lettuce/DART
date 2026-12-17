import { describe, expect, test } from 'vitest';
import { parseDart } from './core/dart';
import type { GameEvent, Participant } from './core/events';
import { latestCricketMoment } from './cricket/moments';
import { replayCricket } from './cricket/game';
import type { CricketSettings } from './cricket/rules';
import { type KillerSettings, replayKiller } from './practice/killer';
import { latestKillerMoment } from './practice/killer-moments';
import { Script, players, teams } from './test-utils';
import { EMPTY_HISTORY, isNineDarter, legBests, x01History } from './x01/bests';
import { latestMoment } from './x01/moments';

const solo = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

/** Darts and "/" for submit, as events with sequence numbers. */
function log<S>(start: Record<string, unknown>, text: string): GameEvent<S>[] {
  const out: Record<string, unknown>[] = [{ kind: 'start', ...start }];
  for (const t of text.split(/\s+/).filter(Boolean)) {
    out.push(t === '/' ? { kind: 'submit' } : { kind: 'dart', dart: parseDart(t) });
  }
  return out.map((e, i) => ({ ...e, seq: i + 1 })) as GameEvent<S>[];
}

describe('X01: bust', () => {
  test('a bust is a moment of its own', () => {
    const s = new Script({ startScore: 101, participants: players('A') })
      .visit(60, { dartsAtDouble: 0 })
      .visit(60, { dartsAtDouble: 0 });
    expect(latestMoment(s.state())).toBe('bust');
    expect(latestMoment(new Script({ startScore: 101, participants: players('A') }).darts('T20 T20').state())).toBe(
      null,
    );
  });
});

const NINE = 'T20 T20 T20 / S1 S1 S1 / T20 T20 T20 / S1 S1 S1 / T20 T19 D12 /';

describe('X01: nine-darter', () => {
  test('a 501 leg won in nine darts, double out', () => {
    const s = new Script({ format: { legs: { kind: 'bestOf', n: 3 } } }).darts(NINE).state();
    expect(s.legs[0]?.winner).toBe(0);
    expect(isNineDarter(s, 0)).toBe(true);
  });

  test('not in ten darts, and not straight out', () => {
    const ten = new Script({ format: { legs: { kind: 'bestOf', n: 3 } } })
      .darts('T20 T20 T20 / S1 S1 S1 / T20 T20 T20 / S1 S1 S1 / T20 T19 S2 / S1 S1 S1 / D5 /')
      .state();
    expect(isNineDarter(ten, 0)).toBe(false);
    const straight = new Script({ finishRule: 'straight', format: { legs: { kind: 'bestOf', n: 3 } } })
      .darts(NINE)
      .state();
    expect(isNineDarter(straight, 0)).toBe(false);
  });
});

describe('X01: personal bests', () => {
  const opts = {
    startScore: 101,
    participants: players('A', 'B'),
    format: { legs: { kind: 'bestOf', n: 5 } },
  } as const;
  // A checks out 60 for 101 in six darts.
  const leg1 = 'S20 S20 S1 / S1 S1 S1 / S20 S20 D10 /';

  test('nothing without an earlier figure to beat', () => {
    const s = new Script(opts).darts(leg1).state();
    expect(legBests(s, 0, 'A', EMPTY_HISTORY)).toEqual([]);
  });

  test('beats the best from finished matches', () => {
    const past = x01History('A', [
      new Script({ ...opts, format: { legs: { kind: 'bestOf', n: 1 } } })
        .darts('S20 S20 S1 / S1 S1 S1 / S1 S1 S18 / S1 S1 S1 / S20 D10 /')
        .state(),
    ]);
    expect(past.checkout).toBe(40);
    expect(past.legDarts.get(101)).toBe(8);
    const s = new Script(opts).darts(leg1).state();
    expect(legBests(s, 0, 'A', past)).toEqual([
      { label: 'Highest checkout', value: '60', was: 'was 40' },
      { label: 'Best 101 leg', value: '6 darts', was: 'was 8' },
    ]);
  });

  test("an earlier leg of the match raises the bar, and the loser's figures don't count", () => {
    const s = new Script(opts).darts(`${leg1} S1 S1 S1 / S20 S20 S1 / S1 S1 S1 / S20 S20 D10 /`).state();
    // Leg 2: B started, A won again with the same figures: no better than leg 1.
    expect(s.legs[1]?.winner).toBe(0);
    expect(legBests(s, 1, 'A', { checkout: 40, legDarts: new Map([[101, 8]]) })).toEqual([]);
    expect(legBests(s, 0, 'B', { checkout: 40, legDarts: new Map() })).toEqual([]);
  });

  test('teams are left out', () => {
    const s = new Script({ ...opts, participants: teams(['A', 'C'], ['B', 'D']) }).darts(leg1).state();
    expect(legBests(s, 0, 'A', { checkout: 2, legDarts: new Map([[101, 30]]) })).toEqual([]);
  });
});

describe('Cricket: nine marks', () => {
  const cricket = (text: string) =>
    replayCricket(
      log<CricketSettings>(
        {
          settings: {
            variant: 'cricket',
            scoring: 'standard',
            format: { legs: { kind: 'bestOf', n: 1 } },
            firstStarter: { kind: 'chosen', index: 0 },
          },
          participants: solo('A', 'B'),
        },
        text,
      ),
    ).state;

  test('three different trebles: nine marks and a white horse', () => {
    expect(latestCricketMoment(cricket('T20 T19 T18 /'))).toEqual({
      kind: 'nine',
      whiteHorse: true,
      targets: [20, 19, 18],
    });
  });

  test('three trebles on one number: nine marks, no white horse', () => {
    expect(latestCricketMoment(cricket('T20 T20 T20 /'))).toMatchObject({ kind: 'nine', whiteHorse: false });
  });

  test('fewer marks is nothing', () => {
    expect(latestCricketMoment(cricket('T20 T19 S18 /'))).toBeNull();
    expect(latestCricketMoment(cricket('T20 T19 T3 /'))).toBeNull();
  });
});

describe('Killer: a new Killer', () => {
  const killer = (text: string) =>
    replayKiller(
      log<KillerSettings>(
        {
          settings: {
            numbers: [20, 19, 18],
            lives: 3,
            hitsToKill: 1,
            ring: 'doubles',
            ownNumber: 'costsLife',
            loseStatus: false,
            firstStarter: { kind: 'chosen', index: 0 },
          },
          participants: solo('A', 'B', 'C'),
        },
        text,
      ),
    ).state;

  test('the visit in which a player becomes a Killer', () => {
    expect(latestKillerMoment(killer('S1 D20 S1 /'))).toEqual({
      participant: 0,
      number: 20,
      regained: false,
      dart: 'D20',
    });
    expect(latestKillerMoment(killer('S1 D20 S1 / S1 S1 S1 /'))).toBeNull();
    expect(latestKillerMoment(killer('S20 S1 S1 /'))).toBeNull();
  });
});
