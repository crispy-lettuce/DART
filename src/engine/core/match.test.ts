import { describe, expect, test } from 'vitest';
import type { Participant } from './events';
import {
  type MatchFormat,
  describeFormat,
  legStarter,
  newMatchScore,
  nextThrower,
  recordLegWin,
  validateFormat,
  validateParticipants,
  winsNeeded,
} from './match';

const team = (id: string, ...members: string[]): Participant => ({ id, members: members.map((m) => ({ id: m })) });

describe('formats', () => {
  test('wins needed', () => {
    expect(winsNeeded({ kind: 'bestOf', n: 1 })).toBe(1);
    expect(winsNeeded({ kind: 'bestOf', n: 99 })).toBe(50);
    expect(winsNeeded({ kind: 'firstTo', n: 1 })).toBe(1);
  });

  test('validation', () => {
    expect(validateFormat({ legs: { kind: 'bestOf', n: 99 } })).toEqual([]);
    expect(validateFormat({ legs: { kind: 'firstTo', n: 100 } })).toHaveLength(1);
    expect(validateFormat({ legs: { kind: 'firstTo', n: 0 } })).toHaveLength(1);
    expect(validateFormat({ legs: { kind: 'firstTo', n: 2.5 } })).toHaveLength(1);
    expect(validateFormat({ sets: { kind: 'bestOf', n: 2 }, legs: { kind: 'bestOf', n: 4 } })).toHaveLength(2);
    expect(validateFormat({ sets: { kind: 'bestOf', n: 3 }, legs: { kind: 'firstTo', n: 3 } })).toEqual([]);
  });

  test('description', () => {
    expect(describeFormat({ legs: { kind: 'bestOf', n: 5 } })).toBe('Best of 5 legs');
    expect(describeFormat({ legs: { kind: 'firstTo', n: 1 } })).toBe('First to 1 leg');
    expect(describeFormat({ sets: { kind: 'firstTo', n: 3 }, legs: { kind: 'bestOf', n: 5 } })).toBe(
      'First to 3 sets · Best of 5 legs',
    );
  });
});

describe('participants', () => {
  test('1 to 5 people, teams of any size up to that', () => {
    expect(validateParticipants([team('a', 'a')])).toEqual([]);
    expect(validateParticipants([team('a', 'a1', 'a2'), team('b', 'b1', 'b2', 'b3')])).toEqual([]);
    expect(validateParticipants([])).not.toEqual([]);
    expect(validateParticipants([team('a', '1', '2', '3'), team('b', '4', '5', '6')])).not.toEqual([]);
    expect(validateParticipants([team('a')])).not.toEqual([]);
    expect(validateParticipants([team('a', '1'), team('a', '2')])).not.toEqual([]);
    expect(validateParticipants([team('a', '1'), team('b', '1')])).not.toEqual([]);
  });

  test('team rotation never resets, including 2 v 3 (P6)', () => {
    const small = team('a', 'a1', 'a2');
    const big = team('b', 'b1', 'b2', 'b3');
    expect([0, 1, 2, 3, 4].map((n) => nextThrower(small, n))).toEqual(['a1', 'a2', 'a1', 'a2', 'a1']);
    expect([0, 1, 2, 3, 4].map((n) => nextThrower(big, n))).toEqual(['b1', 'b2', 'b3', 'b1', 'b2']);
    expect(() => nextThrower(team('x'), 0)).toThrow();
  });

  test('starters rotate across the whole match', () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => legStarter(1, i, 3))).toEqual([1, 2, 0, 1, 2, 0]);
  });
});

describe('match score', () => {
  const play = (format: MatchFormat, winners: number[], count = 2) =>
    winners.reduce((s, w) => recordLegWin(s, format, w), newMatchScore(count));

  test('legs only', () => {
    const f: MatchFormat = { legs: { kind: 'bestOf', n: 3 } };
    expect(play(f, [0, 1])).toMatchObject({ legs: [1, 1], legIndex: 2, legNo: 3, winner: null });
    expect(play(f, [0, 1, 0]).winner).toBe(0);
    expect(() => play(f, [0, 0, 1])).toThrow(/over/);
  });

  test('best of 3 with three players can run past 3 legs (P3)', () => {
    const f: MatchFormat = { legs: { kind: 'bestOf', n: 3 } };
    const s = play(f, [0, 1, 2], 3);
    expect(s.winner).toBeNull();
    expect(s.legIndex).toBe(3);
    expect(play(f, [0, 1, 2, 1], 3).winner).toBe(1);
  });

  test('sets: legs reset each set, sets decide the match', () => {
    const f: MatchFormat = { sets: { kind: 'bestOf', n: 3 }, legs: { kind: 'firstTo', n: 2 } };
    const afterSet1 = play(f, [0, 1, 0]);
    expect(afterSet1).toMatchObject({ sets: [1, 0], legs: [0, 0], setNo: 2, legNo: 1, legIndex: 3 });
    const done = play(f, [0, 1, 0, 1, 1, 0, 0]);
    expect(done).toMatchObject({ sets: [2, 1], winner: 0 });
    expect(play(f, [0, 0, 1, 1, 0, 1]).winner).toBeNull();
  });
});
