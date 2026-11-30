import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import {
  type KillerSettings,
  alive,
  describeKiller,
  hintsKiller,
  killerStats,
  replayKiller,
  startKiller,
} from './killer';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));

const settings = (o: Partial<KillerSettings> = {}): KillerSettings => ({
  numbers: [20, 19, 18],
  lives: 3,
  hitsToKill: 1,
  ring: 'doubles',
  ownNumber: 'costsLife',
  loseStatus: false,
  firstStarter: { kind: 'chosen', index: 0 },
  ...o,
});

class K {
  log: GameEvent<KillerSettings>[] = [];
  private seq = 0;
  constructor(o: Partial<KillerSettings> = {}, participants: Participant[] = players('A', 'B', 'C')) {
    this.push({ kind: 'start', settings: settings(o), participants });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<KillerSettings>);
    return this;
  }
  /** "D20 D19 / M M M /" */
  d(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === '/') this.push({ kind: 'submit' });
      else if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }
  replay() {
    return replayKiller(this.log);
  }
  state() {
    const r = this.replay();
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
}

describe('Killer: becoming a Killer', () => {
  test('doubles only: a single or treble on your own number does nothing; the double makes you a Killer', () => {
    const g = new K().d('S20 T20');
    expect(g.state().players[0]).toMatchObject({ killer: false, progress: 0 });
    g.d('D20');
    expect(g.state().players[0]).toMatchObject({ killer: true, earned: true });
    expect(g.state().pending?.darts.map((x) => x.effect)).toEqual(['none', 'none', 'becameKiller']);
  });

  test('hits to become a Killer: 2 doubles needed', () => {
    const g = new K({ hitsToKill: 2 }).d('D20');
    expect(g.state().players[0]).toMatchObject({ killer: false, progress: 1 });
    g.d('D20');
    expect(g.state().players[0]).toMatchObject({ killer: true, progress: 2 });
  });

  test('[K1] Any ring, needing 1 hit: a treble on your own number makes you a Killer; the surplus is discarded', () => {
    const g = new K({ ring: 'any' }).d('T20');
    expect(g.state().players[0]).toMatchObject({ killer: true, progress: 1, lives: 3 });
    // Any ring, 3 hits: a double then a single completes it, and extra hits aren't kept.
    const h = new K({ ring: 'any', hitsToKill: 3 }).d('D20');
    expect(h.state().players[0]).toMatchObject({ killer: false, progress: 2 });
    h.d('T20');
    expect(h.state().players[0]).toMatchObject({ killer: true, progress: 3 });
  });

  test("before being a Killer, hitting an opponent's number does nothing", () => {
    const g = new K().d('D19');
    expect(g.state().players[1]?.lives).toBe(3);
    expect(g.state().pending?.darts[0]).toMatchObject({ effect: 'notKiller', target: 1, livesLost: 0 });
  });
});

describe('Killer: attacking', () => {
  test("a Killer takes a life with each double on an opponent's number; lives never go below 0", () => {
    const g = new K().d('D20 D19 D19 /');
    expect(g.state().players[1]?.lives).toBe(1);
    expect(g.state().players[0]).toMatchObject({ livesTaken: 2 });
    expect(g.state().turn).toBe(1);
  });

  test('Any ring: a treble takes 3 lives, but never more than they have', () => {
    const g = new K({ ring: 'any', lives: 2 }).d('S20 T19');
    expect(g.state().players[1]).toMatchObject({ lives: 0, out: true });
    expect(g.state().pending?.darts[1]).toMatchObject({ effect: 'attack', livesLost: 2, eliminated: true });
    expect(g.state().players[0]).toMatchObject({ kills: 1, livesTaken: 2 });
  });

  test('a player at 0 lives is out at once; their number is dead and they are skipped', () => {
    const g = new K({ lives: 1 }).d('D20 D19 M /');
    expect(g.state().players[1]).toMatchObject({ out: true, lives: 0, place: 3 });
    expect(g.state().turn).toBe(2); // B is out: C throws next
    g.d('M M M /'); // C
    expect(g.state().turn).toBe(0);
    g.d('D19'); // B's number is dead
    expect(g.state().pending?.darts[0]).toMatchObject({ effect: 'none', target: 1 });
    expect(alive(g.state())).toEqual([0, 2]);
  });

  test('[K2] the game ends the moment one player is left: the visit locks, Submit confirms the winner', () => {
    const g = new K({ lives: 1 }).d('D20 D19 D18');
    expect(g.state().pending).toMatchObject({ finished: true });
    expect(hintsKiller(g.state())).toMatchObject({ finished: true, dartsLeft: 0 });
    g.d('M');
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['visitLocked']);
    g.log.pop();
    g.d('/');
    const s = g.state();
    expect(s).toMatchObject({ status: 'finished', score: { winner: 0 } });
    expect(s.players.map((p) => p.place)).toEqual([1, 3, 2]);
    expect(s.players[0]).toMatchObject({ kills: 2, livesTaken: 2, darts: 3 });
  });
});

describe('Killer: hitting your own number as a Killer', () => {
  test('it costs a life (a treble is 3 in Any ring)', () => {
    const g = new K().d('D20 D20');
    expect(g.state().players[0]?.lives).toBe(2);
    expect(g.state().pending?.darts[1]).toMatchObject({ effect: 'self', livesLost: 1, target: 0 });
    const h = new K({ ring: 'any' }).d('S20 T20');
    expect(h.state().players[0]?.lives).toBe(0);
    expect(h.state().players[0]).toMatchObject({ out: true });
    expect(h.state().pending?.finished).toBe(true);
  });

  test('removing your own last life puts you out; the others play on', () => {
    const g = new K({ lives: 1 }).d('D20 D20 /');
    // A becomes a Killer then loses the only life on the second D20... but the visit was locked, so a third dart is refused.
    expect(g.replay().rejected).toEqual([]);
    expect(g.state().players[0]).toMatchObject({ out: true, place: 3 });
    expect(g.state().status).toBe('playing');
    expect(g.state().turn).toBe(1);
  });

  test('"no effect" leaves your lives alone', () => {
    const g = new K({ ownNumber: 'nothing' }).d('D20 D20 D20');
    expect(g.state().players[0]).toMatchObject({ lives: 3, killer: true });
    expect(g.state().pending?.darts[1]).toMatchObject({ effect: 'wasted' });
  });

  test('two players: hitting your own last life hands the game to the other', () => {
    const g = new K({ numbers: [20, 19], lives: 1 }, players('A', 'B')).d('D20 D20 /');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 1 } });
  });
});

describe('Killer: losing a life removes Killer status', () => {
  test('[K3] lose a life as a Killer with the setting on, then regain the status with one hit on your own number', () => {
    const k = new K({ loseStatus: true, hitsToKill: 1 }).d('D20 / D19 / D18 /'); // all three are Killers
    k.d('D19 M M /'); // A takes a life from B: B loses Killer status
    expect(k.state().players[1]).toMatchObject({ lives: 2, killer: false, earned: true });
    k.d('D19 M M /'); // B's turn: a hit on B's own number gets the status back, and costs nothing
    expect(k.state().players[1]).toMatchObject({ lives: 2, killer: true });
    // A Killer without status can't attack.
    const j = new K({ loseStatus: true }).d('D20 / D19 / D18 / D19 M M / ');
    j.d('D20'); // B (not a Killer now) hits A's number: nothing
    expect(j.state().pending?.darts[0]).toMatchObject({ effect: 'notKiller' });
    expect(j.state().players[0]?.lives).toBe(3);
  });

  test('with the setting on, losing a life to yourself removes the status too', () => {
    const g = new K({ loseStatus: true, hitsToKill: 3, ring: 'any' }).d('T20 D20');
    expect(g.state().players[0]).toMatchObject({ lives: 1, killer: false, earned: true });
    g.d('S20'); // one hit gets it back (not 3)
    expect(g.state().players[0]).toMatchObject({ killer: true, lives: 1 });
  });

  test('with the setting off, a Killer stays a Killer after losing lives', () => {
    const g = new K().d('D20 / D19 / D18 / D19 M M /');
    expect(g.state().players[1]).toMatchObject({ lives: 2, killer: true });
  });
});

describe('Killer: turns, starting and stats', () => {
  test('players take turns in order from the starter; out players are skipped; rounds count up', () => {
    const g = new K({ firstStarter: { kind: 'random' } });
    expect(g.state().status).toBe('awaitingStarter');
    g.push({ kind: 'starter', participantId: 'B' }).d('M /');
    expect(g.state()).toMatchObject({ order: [1, 2, 0], turn: 2, round: 0 });
    g.d('M / M /');
    expect(g.state()).toMatchObject({ turn: 1, round: 1 });
  });

  test('stats: darts, kills, lives taken, darts per kill, place', () => {
    const g = new K({ lives: 1 }).d('D20 M M / M M M / M M M / D19 D18');
    const s = killerStats(g.state());
    expect(s[0]).toMatchObject({ darts: 5, kills: 2, livesTaken: 2, dartsPerKill: 2.5, place: null, lives: 1 });
    expect(s[1]).toMatchObject({ kills: 0, dartsPerKill: null });
    g.d('/');
    expect(killerStats(g.state()).map((x) => x.place)).toEqual([1, 3, 2]);
  });

  test('settings are validated and described', () => {
    const ok = (o: Partial<KillerSettings>, p = players('A', 'B', 'C')) =>
      startKiller({ kind: 'start', seq: 1, settings: settings(o), participants: p }).ok;
    expect(ok({})).toBe(true);
    expect(ok({ numbers: [20, 20, 18] })).toBe(false);
    expect(ok({ numbers: [20, 19] })).toBe(false);
    expect(ok({ numbers: [21, 19, 18] })).toBe(false);
    expect(ok({ lives: 0 })).toBe(false);
    expect(ok({ lives: 10 })).toBe(false);
    expect(ok({ hitsToKill: 4 as 3 })).toBe(false);
    expect(ok({ firstStarter: { kind: 'chosen', index: 3 } })).toBe(false);
    expect(ok({ numbers: [20], lives: 3 }, players('A'))).toBe(false);
    expect(ok({}, [{ id: 't', members: [{ id: 'a' }, { id: 'b' }] }, ...players('B', 'C')])).toBe(false);
    expect(describeKiller(settings())).toBe('Killer · 3 lives');
    expect(describeKiller(settings({ lives: 5, hitsToKill: 2, ring: 'any' }))).toBe(
      'Killer · 5 lives · 2 hits · any ring',
    );
  });

  test('illegal inputs are refused; undo takes a dart back, even one that put a player out', () => {
    const g = new K().push({ kind: 'visit', total: 60 }).push({ kind: 'submit' });
    g.push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'B' });
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['notSupported', 'nothingToSubmit', 'wrongThrower']);
    const a = new K().push({ kind: 'abandon' });
    expect(a.state().status).toBe('abandoned');
    a.d('D20');
    expect(a.replay().rejected.map((r) => r.error)).toEqual(['gameOver']);
    expect(
      new K()
        .d('M M M M')
        .replay()
        .rejected.map((r) => r.error),
    ).toEqual(['visitFull']);
    const u = new K({ lives: 1 }).d('D20 D19');
    expect(u.state().players[1]?.out).toBe(true);
    u.d('undo');
    expect(u.state().players[1]).toMatchObject({ out: false, lives: 1, place: null });
    expect(u.state().players[0]).toMatchObject({ kills: 0 });
    const s = new K({ firstStarter: { kind: 'random' } });
    s.push({ kind: 'starter', participantId: 'Z' }).push({ kind: 'starter', participantId: 'A' });
    s.push({ kind: 'starter', participantId: 'B' });
    expect(s.replay().rejected.map((r) => r.error)).toEqual(['unknownParticipant', 'starterAlreadySet']);
    expect(
      new K({ firstStarter: { kind: 'random' } })
        .d('D20')
        .replay()
        .rejected.map((r) => r.error),
    ).toEqual(['awaitingStarter']);
  });
});

describe('Killer properties', () => {
  test('replay is deterministic; lives stay in range; a finished game has one player left and unique places', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 5 }),
        fc.constantFrom('doubles' as const, 'any' as const),
        fc.constantFrom('costsLife' as const, 'nothing' as const),
        fc.boolean(),
        fc.array(fc.oneof(fc.integer({ min: 0, max: ALL_DARTS.length - 1 }), fc.constant(-1), fc.constant(-2)), {
          maxLength: 250,
        }),
        (count, ring, ownNumber, loseStatus, actions) => {
          const ids = ['A', 'B', 'C', 'D', 'E'].slice(0, count);
          const g = new K(
            { numbers: [20, 19, 18, 17, 16].slice(0, count), ring, ownNumber, loseStatus, lives: 2 },
            players(...ids),
          );
          for (const a of actions) {
            const before = g.replay();
            if (a === -1) g.push({ kind: 'submit' });
            else if (a === -2) g.push({ kind: 'undo' });
            else g.push({ kind: 'dart', dart: ALL_DARTS[a]! });
            if (g.replay().rejected.length > before.rejected.length) g.log.pop();
          }
          const r = g.replay();
          expect(g.replay()).toEqual(r);
          for (const p of r.state.players) {
            expect(p.lives >= 0 && p.lives <= 2).toBe(true);
            expect(p.out).toBe(p.lives === 0);
            if (p.out) expect(p.killer).toBe(false);
          }
          if (r.state.status === 'finished') {
            expect(alive(r.state)).toHaveLength(1);
            const places = r.state.players.map((p) => p.place);
            expect(new Set(places).size).toBe(count);
            expect(places.every((x) => x !== null && x >= 1 && x <= count)).toBe(true);
          }
        },
      ),
      { numRuns: 150 },
    );
  });
});
