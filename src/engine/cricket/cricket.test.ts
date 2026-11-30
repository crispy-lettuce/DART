import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import type { MatchFormat } from '../core/match';
import { applyCricket, closedByAll, hintsCricket, replayCricket, startCricket } from './game';
import { type CricketScoring, type CricketSettings, type CricketVariant, describeCricket, targetsFor } from './rules';
import { cricketStats } from './stats';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

class C {
  log: GameEvent<CricketSettings>[] = [];
  private seq = 0;
  constructor(
    o: {
      variant?: CricketVariant;
      scoring?: CricketScoring;
      format?: MatchFormat;
      participants?: Participant[];
      firstStarter?: CricketSettings['firstStarter'];
    } = {},
  ) {
    this.push({
      kind: 'start',
      settings: {
        variant: o.variant ?? 'cricket',
        scoring: o.scoring ?? 'standard',
        format: o.format ?? { legs: { kind: 'bestOf', n: 1 } },
        firstStarter: o.firstStarter ?? { kind: 'chosen', index: 0 },
      },
      participants: o.participants ?? players('A', 'B'),
    });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<CricketSettings>);
    return this;
  }
  /** "T20 T20 /" — darts, "/" to submit, "undo". */
  d(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === '/') this.push({ kind: 'submit' });
      else if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }
  state() {
    const r = replayCricket(this.log);
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
  replay() {
    return replayCricket(this.log);
  }
}

const T = (s: ReturnType<C['state']>, n: number) => s.targets.indexOf(n);

describe('Cricket spec checks', () => {
  test('[CC1] Standard: a player who closes everything while behind on points does not win', () => {
    // B scores on 20 first; A then closes everything but is behind.
    const g = new C()
      .d('S1 /') // A: nothing
      .d('T20 T20 T20 /') // B: closes 20, +120 (A has 20 open)
      .d('T20 T19 T18 /') // A
      .d('S1 /')
      .d('T17 T16 T15 /') // A
      .d('S1 /')
      .d('BULL S25 S1'); // A closes the bull: everything closed, 0 v 120
    const s = g.state();
    expect(s.marks[0]?.every((m) => m === 3)).toBe(true);
    expect(s.points).toEqual([0, 120]);
    expect(s.pending?.winner).toBeNull();
    expect(s.status).toBe('playing');
  });

  test('[CC2] 2 marks on 20, T20 while an opponent has 20 open → 20 closed, +40 points', () => {
    const s = new C().d('D20 T20').state();
    expect(s.marks[0]?.[T(s, 20)]).toBe(3);
    expect(s.points[0]).toBe(40);
    expect(s.pending?.darts[1]).toMatchObject({ marks: 3, points: 40 });
  });

  test('[CC3] Standard: closing everything level on points wins. Cut-throat: closing everything level-lowest wins', () => {
    const closeAll = (c: C) => c.d('T20 T19 T18 /').d('S1 /').d('T17 T16 T15 /').d('S1 /').d('BULL');
    const std = closeAll(new C()).d('S25').state();
    expect(std.points).toEqual([0, 0]);
    expect(std.pending?.winner).toBe(0); // level on points wins
    const ct = closeAll(new C({ scoring: 'cutthroat' }))
      .d('S25')
      .state();
    expect(ct.pending?.winner).toBe(0); // level-lowest wins
    // Cut-throat with more points than an opponent: not a win yet.
    const behind = new C({ scoring: 'cutthroat' })
      .d('S1 /')
      .d('T20 T20 /') // B closes 20 and gives A 60 (A has 20 open)
      .d('T20 T19 T18 /')
      .d('S1 /')
      .d('T17 T16 T15 /')
      .d('S1 /')
      .d('BULL S25 S1')
      .state();
    expect(behind.points).toEqual([60, 0]);
    expect(behind.pending?.winner).toBeNull();
  });

  test('[CC4] A number one player has closed stays in play until all have closed it', () => {
    const g = new C().d('T20 /');
    let s = g.state();
    expect(hintsCricket(s)?.dead[T(s, 20)]).toBe(false);
    g.d('T20 /'); // B closes it too
    s = g.state();
    expect(closedByAll(s, T(s, 20))).toBe(true);
    expect(hintsCricket(s)?.dead[T(s, 20)]).toBe(true);
    // A hit on a number everyone has closed counts nothing, not even for MPR.
    g.d('T20');
    expect(g.state().pending?.darts[0]).toMatchObject({ target: null, marks: 0, points: 0 });
  });
});

describe('Cricket rules', () => {
  test('targets: Cricket 20–15 and bull, Tactics 20–10 and bull', () => {
    expect(targetsFor('cricket')).toEqual([20, 19, 18, 17, 16, 15, 25]);
    expect(targetsFor('tactics')).toEqual([20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 25]);
    expect(new C({ variant: 'tactics' }).d('T10').state().marks[0]?.[10]).toBe(3);
    expect(new C().d('T10').state().pending?.darts[0]).toMatchObject({ target: null, marks: 0 });
    expect(describeCricket({ variant: 'tactics', scoring: 'cutthroat' })).toBe('Tactics · Cut-throat');
  });

  test('marks: outer bull 1, bull 2; three close', () => {
    const s = new C().d('S25 BULL').state();
    expect(s.marks[0]?.[T(s, 25)]).toBe(3);
    expect(s.points[0]).toBe(0);
    const more = new C().d('BULL BULL').state();
    expect(more.points[0]).toBe(25); // one extra mark on the bull, B has it open
  });

  test('cut-throat: extra marks go to every opponent who has the number open', () => {
    const s = new C({ scoring: 'cutthroat', participants: players('A', 'B', 'C') })
      .d('S1 /')
      .d('T19 /') // B closes 19
      .d('S1 /')
      .d('T20 T20') // A closes 20, 3 extra marks: B and C both open → +60 each
      .state();
    expect(s.points).toEqual([0, 60, 60]);
  });

  test('no score: extra marks score nothing; the first to close everything wins', () => {
    const s = new C({ scoring: 'noscore' })
      .d('T20 T20 T19 /')
      .d('S1 /')
      .d('T18 T17 T16 /')
      .d('S1 /')
      .d('T15 BULL S25')
      .state();
    expect(s.points).toEqual([0, 0]);
    expect(s.pending?.winner).toBe(0);
  });

  test('a player who has closed everything but is behind keeps scoring on open numbers, and wins on getting level', () => {
    const g = new C()
      .d('S1 /')
      .d('T20 T20 T20 /') // B: closes 20, +120
      .d('T20 T19 T18 /')
      .d('S1 /')
      .d('T17 T16 T15 /')
      .d('S1 /')
      .d('BULL BULL S1 /') // A has closed everything but trails: bull extra +25 (B has it open) → 25 v 120
      .d('S1 /')
      .d('T19 T19'); // A scores on 19, which B still has open: 25 + 57 + 57 = 139 ≥ 120 → wins on the second T19
    const s = g.state();
    expect(s.points).toEqual([139, 120]);
    expect(s.pending?.winner).toBe(0);
    expect(s.pending?.darts).toHaveLength(2);
  });

  test('the leg ends on the winning dart: the visit locks until Submit, and Undo re-opens it', () => {
    const g = new C().d('T20 T19 T18 /').d('S1 /').d('T17 T16 T15 /').d('S1 /').d('BULL S25');
    expect(g.state().pending?.winner).toBe(0);
    expect(hintsCricket(g.state())).toMatchObject({ winner: 0, dartsLeft: 0, canSubmit: true });
    expect(g.replay().rejected).toEqual([]);
    const locked = new C().d('T20 T19 T18 /').d('S1 /').d('T17 T16 T15 /').d('S1 /').d('BULL S25 S1');
    expect(locked.replay().rejected[0]?.error).toBe('visitLocked');
    g.d('undo');
    expect(g.state().pending?.winner).toBeNull();
    g.d('S25 /');
    expect(g.state().status).toBe('finished');
    expect(g.state().legs[0]?.winner).toBe(0);
  });

  test('Submit with fewer darts adds misses; a fourth dart is refused; nothing to submit is refused', () => {
    const s = new C().d('T20 /').state();
    expect(s.legs[0]?.visits[0]).toMatchObject({ dartsThrown: 3, marks: 3 });
    expect(new C().d('S1 S1 S1 S1').replay().rejected[0]?.error).toBe('visitFull');
    expect(new C().d('/').replay().rejected[0]?.error).toBe('nothingToSubmit');
    expect(hintsCricket(new C().d('S1 S1 S1').state())).toMatchObject({ full: true, dartsLeft: 0 });
  });

  test('a match: legs alternate starters, marks reset each leg, best of 3 ends at 2', () => {
    const win = (c: C, starterWins: boolean) => {
      const close = 'T20 T19 T18 / S1 / T17 T16 T15 / S1 / BULL S25 /';
      if (starterWins) c.d(close);
      else c.d('S1 / T20 T19 T18 / S1 / T17 T16 T15 / S1 / BULL S25 /');
    };
    const g = new C({ format: { legs: { kind: 'bestOf', n: 3 } } });
    win(g, true); // A starts, A wins
    expect(g.state().legs).toHaveLength(2);
    expect(g.state().turn).toBe(1); // B starts leg 2
    expect(
      g
        .state()
        .marks.flat()
        .every((m) => m === 0),
    ).toBe(true);
    win(g, true); // B starts, B wins
    win(g, true); // A starts, A wins → 2–1
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0, legs: [2, 1] } });
  });

  test('keypad visits are not part of Cricket; other errors', () => {
    expect(new C().push({ kind: 'visit', total: 60 }).replay().rejected[0]?.error).toBe('notSupported');
    expect(new C().push({ kind: 'dart', dart: { segment: 25, multiplier: 3 } }).replay().rejected[0]?.error).toBe(
      'invalidDart',
    );
    expect(
      new C().push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'B' }).replay().rejected[0]?.error,
    ).toBe('wrongThrower');
    const st = new C().state();
    expect(applyCricket(st, { kind: 'start', seq: 9, settings: st.settings, participants: st.participants }).ok).toBe(
      false,
    );
    expect(new C().push({ kind: 'abandon' }).d('S1').replay().rejected[0]?.error).toBe('gameOver');
    expect(new C().push({ kind: 'abandon' }).push({ kind: 'abandon' }).replay().rejected[0]?.error).toBe('gameOver');
    expect(() => replayCricket([])).toThrow();
  });

  test('bull-up and random starters', () => {
    const g = new C({ firstStarter: { kind: 'bullUp' } });
    expect(g.state().status).toBe('awaitingStarter');
    expect(hintsCricket(g.state())).toBeNull();
    expect(g.replay().state.status).toBe('awaitingStarter');
    expect(new C({ firstStarter: { kind: 'bullUp' } }).d('S1').replay().rejected[0]?.error).toBe('awaitingStarter');
    g.push({ kind: 'starter', participantId: 'B' });
    expect(g.state().turn).toBe(1);
    expect(
      new C({ firstStarter: { kind: 'random' } }).push({ kind: 'starter', participantId: 'Z' }).replay().rejected[0]
        ?.error,
    ).toBe('unknownParticipant');
    expect(new C().push({ kind: 'starter', participantId: 'A' }).replay().rejected[0]?.error).toBe('starterAlreadySet');
    expect(new C({ participants: players('A'), firstStarter: { kind: 'random' } }).state().status).toBe('playing');
    expect(
      startCricket({
        kind: 'start',
        seq: 1,
        settings: {
          variant: 'cricket',
          scoring: 'standard',
          format: { legs: { kind: 'bestOf', n: 2 } },
          firstStarter: { kind: 'chosen', index: 0 },
        },
        participants: players('A'),
      }).ok,
    ).toBe(false);
  });

  test('teams: members alternate and share marks and points', () => {
    const g = new C({
      participants: [
        { id: 'A', members: [{ id: 'a1' }, { id: 'a2' }] },
        { id: 'B', members: [{ id: 'b1' }] },
      ],
    })
      .d('T20 /')
      .d('S1 /')
      .d('T20 /');
    const s = g.state();
    expect(s.legs[0]?.visits.map((v) => v.thrower)).toEqual(['a1', 'b1', 'a2']);
    expect(s.points[0]).toBe(60);
    const stats = cricketStats(s);
    expect(stats.players.a1?.marks).toBe(3);
    expect(stats.players.a2?.marks).toBe(3);
    expect(stats.participants[0]?.marks).toBe(6);
  });
});

describe('Cricket stats', () => {
  test('MPR counts every mark on a target in play, extra marks included; 5–9 mark rounds', () => {
    const s = new C().d('T20 T20 T19 /').d('S1 /').d('T18 S5 S17 /').state();
    const a = cricketStats(s).participants[0]!;
    expect(a.marks).toBe(9 + 4);
    expect(a.darts).toBe(6);
    expect(a.mpr).toBeCloseTo((13 / 6) * 3);
    expect(a.markRounds).toMatchObject({ 9: 1, 5: 0 });
    expect(cricketStats(new C().state()).participants[0]?.mpr).toBeNull();
  });

  test('best leg and legs won', () => {
    const g = new C({ format: { sets: { kind: 'firstTo', n: 1 }, legs: { kind: 'firstTo', n: 1 } } }).d(
      'T20 T19 T18 / S1 / T17 T16 T15 / S1 / BULL S25 /',
    );
    const a = cricketStats(g.state()).participants[0]!;
    expect(a).toMatchObject({ legsWon: 1, setsWon: 1, bestLeg: 8 });
  });
});

describe('Cricket properties', () => {
  const game = fc.record({
    scoring: fc.constantFrom('standard' as const, 'cutthroat' as const, 'noscore' as const),
    variant: fc.constantFrom('cricket' as const, 'tactics' as const),
    count: fc.integer({ min: 1, max: 3 }),
    actions: fc.array(fc.oneof(fc.integer({ min: 0, max: ALL_DARTS.length - 1 }), fc.constant(-1), fc.constant(-2)), {
      maxLength: 150,
    }),
  });

  test('replay is deterministic; undo restores; marks stay 0–3; a leg ends on its first winning visit', () => {
    fc.assert(
      fc.property(game, (g) => {
        const c = new C({
          scoring: g.scoring,
          variant: g.variant,
          participants: players(...['A', 'B', 'C'].slice(0, g.count)),
        });
        for (const a of g.actions) {
          const before = c.replay();
          if (a === -1) c.push({ kind: 'submit' });
          else if (a === -2) c.push({ kind: 'undo' });
          else c.push({ kind: 'dart', dart: ALL_DARTS[a]! });
          const after = c.replay();
          if (after.rejected.length > before.rejected.length) c.log.pop();
          else if (a >= 0) {
            // undo right after a dart gives back the state before it
            const undone = replayCricket([...c.log, { kind: 'undo', seq: 99_999 }]).state;
            expect(undone).toEqual(before.state);
          }
        }
        const r1 = c.replay();
        expect(c.replay()).toEqual(r1);
        for (const m of r1.state.marks.flat()) expect(m >= 0 && m <= 3).toBe(true);
        for (const leg of r1.state.legs) {
          leg.visits.forEach((v, i) => expect(v.won).toBe(i === leg.visits.length - 1 && leg.winner !== null));
        }
      }),
      { numRuns: 120 },
    );
  });
});
