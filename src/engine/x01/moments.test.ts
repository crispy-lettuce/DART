import { describe, expect, test } from 'vitest';
import { Script, players } from '../test-utils';
import { latestMoment, topVisits } from './moments';

describe('notable moments', () => {
  test('a 180 is a maximum, typed or dart by dart', () => {
    expect(latestMoment(new Script().visit(180).state())).toBe('max');
    expect(latestMoment(new Script().darts('T20 T20 T20 /').state())).toBe('max');
  });

  test('the bull (50) is a bullseye; the outer bull is not', () => {
    expect(latestMoment(new Script().darts('S20 S1 BULL /').state())).toBe('bull');
    expect(latestMoment(new Script().darts('S20 S1 25 /').state())).toBeNull();
  });

  test('a 180 outranks a match high', () => {
    expect(latestMoment(new Script().visits(60, 45, 180).state())).toBe('max');
  });

  test('a match high needs everyone to have thrown and must beat every earlier visit', () => {
    expect(latestMoment(new Script().visits(60).state())).toBeNull();
    expect(latestMoment(new Script().visits(60, 45).state())).toBeNull();
    expect(latestMoment(new Script().visits(60, 45, 61).state())).toBe('matchHigh');
    expect(latestMoment(new Script().visits(60, 45, 60).state())).toBeNull();
  });

  test('solo: a match high from the second visit on', () => {
    const s = new Script({ participants: players('A') });
    expect(latestMoment(s.visits(41).state())).toBeNull();
    expect(latestMoment(s.visits(85).state())).toBe('matchHigh');
  });

  test('three misses: dart by dart, or a keypad 0', () => {
    expect(latestMoment(new Script().darts('M M M /').state())).toBe('threeMisses');
    expect(latestMoment(new Script().visit(0).state())).toBe('threeMisses');
  });

  test('misses that Submit adds are not three misses', () => {
    expect(latestMoment(new Script().darts('M /').state())).toBeNull();
  });

  test('a keypad 0 before a Double-in player opens is left out', () => {
    expect(latestMoment(new Script({ startRule: 'double' }).visit(0).state())).toBeNull();
    expect(latestMoment(new Script({ startRule: 'double' }).darts('M M M /').state())).toBe('threeMisses');
  });

  test('a bust is its own moment; a checkout is never one', () => {
    const bust = new Script({ startScore: 101, participants: players('A') })
      .visit(60, { dartsAtDouble: 0 })
      .visit(60, { dartsAtDouble: 0 });
    expect(latestMoment(bust.state())).toBe('bust');
    const out = new Script({ startScore: 101, participants: players('A') }).darts('T20 S1 D20 /');
    expect(latestMoment(out.state())).toBeNull();
  });

  test('top visits: highest first, earlier first on a tie, busts left out', () => {
    const st = new Script().visits(60, 100, 60, 26).state();
    expect(topVisits(st, 3).map((t) => [t.visit.participant, t.visit.points, t.number])).toEqual([
      [1, 100, 1],
      [0, 60, 1],
      [0, 60, 2],
    ]);
  });
});
