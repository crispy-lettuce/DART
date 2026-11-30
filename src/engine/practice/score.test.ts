import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import type { GameEvent, Participant } from '../core/events';
import { type ScoreSettings, describeScore, replayScore, scoreStats, startScore } from './score';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

class S {
  log: GameEvent<ScoreSettings>[] = [];
  private seq = 0;
  constructor(o: Partial<ScoreSettings> = {}, participants: Participant[] = players('A')) {
    this.push({
      kind: 'start',
      settings: { visits: 3, target: 20, firstStarter: { kind: 'chosen', index: 0 }, ...o },
      participants,
    });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<ScoreSettings>);
    return this;
  }
  /** Visit totals, "undo" and so on: "60 100 undo 45". */
  v(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'visit', total: Number(t) });
    }
    return this;
  }
  replay() {
    return replayScore(this.log);
  }
  state() {
    const r = this.replay();
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
}

describe('Score training', () => {
  test('visit totals add up; the game ends after the set number of visits', () => {
    const g = new S().v('60 100');
    expect(g.state()).toMatchObject({ totals: [160], status: 'playing', round: 2 });
    g.v('180');
    expect(g.state()).toMatchObject({ totals: [340], status: 'finished', score: { winner: 0 } });
  });

  test('players take turns, and everyone gets the same number of visits; the highest total wins', () => {
    const g = new S({ visits: 2 }, players('A', 'B')).v('60 100 45 81');
    expect(g.state()).toMatchObject({ totals: [105, 181], status: 'finished', score: { winner: 1 } });
    const draw = new S({ visits: 1 }, players('A', 'B')).v('60 60');
    expect(draw.state()).toMatchObject({ status: 'finished', score: { winner: null } });
  });

  test('impossible totals are refused', () => {
    const g = new S().v('179 181 -1 163');
    expect(g.replay().rejected.map((r) => r.error)).toEqual([
      'impossibleTotal',
      'impossibleTotal',
      'impossibleTotal',
      'impossibleTotal',
    ]);
    expect(new S().v('0').state().totals).toEqual([0]);
  });

  test('undo takes back the last visit, including one that ended the game', () => {
    const g = new S({ visits: 1 }).v('60');
    expect(g.state().status).toBe('finished');
    g.v('undo');
    expect(g.state()).toMatchObject({ status: 'playing', totals: [0], visits: [] });
  });

  test('starter, abandon and illegal inputs', () => {
    const g = new S({ firstStarter: { kind: 'random' } }, players('A', 'B')).v('60');
    g.push({ kind: 'starter', participantId: 'Z' }).push({ kind: 'starter', participantId: 'B' });
    g.push({ kind: 'starter', participantId: 'A' }).push({ kind: 'visit', total: 60, throwerPlayerId: 'A' });
    g.push({ kind: 'dart', dart: { segment: 1, multiplier: 1 } }).push({ kind: 'submit' });
    expect(g.replay().rejected.map((r) => r.error)).toEqual([
      'awaitingStarter',
      'unknownParticipant',
      'starterAlreadySet',
      'wrongThrower',
      'notSupported',
      'notSupported',
    ]);
    expect(g.replay().state.order).toEqual([1, 0]);
    const a = new S().push({ kind: 'abandon' });
    expect(a.state().status).toBe('abandoned');
    a.v('60');
    expect(a.replay().rejected.map((r) => r.error)).toEqual(['gameOver']);
  });

  test('stats: average, best, worst, 100+ and 180s', () => {
    const g = new S({ visits: 4 }).v('60 100 180 0');
    expect(scoreStats(g.state())[0]).toEqual({
      visits: 4,
      total: 340,
      average: 85,
      best: 180,
      worst: 0,
      hundredPlus: 2,
      oneEighties: 1,
    });
    expect(scoreStats(new S().state())[0]).toMatchObject({ average: null, best: null, worst: null });
  });

  test('settings are validated and described', () => {
    const ok = (o: Partial<ScoreSettings>, p = players('A')) =>
      startScore({
        kind: 'start',
        seq: 1,
        settings: { visits: 10, target: 20, firstStarter: { kind: 'chosen', index: 0 }, ...o },
        participants: p,
      }).ok;
    expect(ok({})).toBe(true);
    expect(ok({ visits: 0 })).toBe(false);
    expect(ok({ visits: 100 })).toBe(false);
    expect(ok({ target: 18 as 20 })).toBe(false);
    expect(ok({ firstStarter: { kind: 'chosen', index: 4 } })).toBe(false);
    expect(ok({}, [{ id: 't', members: [{ id: 'a' }, { id: 'b' }] }])).toBe(false);
    expect(describeScore({ visits: 20, target: 19, firstStarter: { kind: 'bullUp' } })).toBe(
      'Score training · 20 visits · aim at 19',
    );
    expect(describeScore({ visits: 33, target: 'any', firstStarter: { kind: 'bullUp' } })).toBe(
      'Score training · 33 visits',
    );
  });

  test('property: replay is deterministic and totals are the sum of the accepted visits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.oneof(fc.integer({ min: -5, max: 185 }), fc.constant(-100)), { maxLength: 80 }),
        (count, actions) => {
          const g = new S({ visits: 5 }, players(...['A', 'B', 'C'].slice(0, count)));
          for (const a of actions) {
            if (a === -100) g.push({ kind: 'undo' });
            else g.push({ kind: 'visit', total: a });
          }
          const r = g.replay();
          expect(g.replay()).toEqual(r);
          const sum = r.state.visits.reduce((n, v) => n + v.total, 0);
          expect(r.state.totals.reduce((a, b) => a + b, 0)).toBe(sum);
          expect(r.state.visits.length).toBeLessThanOrEqual(5 * count);
        },
      ),
      { numRuns: 100 },
    );
  });
});
