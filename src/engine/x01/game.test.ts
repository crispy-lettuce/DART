import { describe, expect, test } from 'vitest';
import { parseDart } from '../core/dart';
import { Script, players, settings, teams } from '../test-utils';
import { routeLabel } from './checkout';
import { type X01State, applyX01, hintsX01, keypadHint, matchShape, replayX01, startX01 } from './game';

const solo = (o: ConstructorParameters<typeof Script>[0] = {}) => new Script({ participants: players('A'), ...o });
const errorsOf = (s: Script) => s.replay().rejected.map((r) => r.error);

describe('pending visit (P1)', () => {
  test('darts sit in a pending visit until Submit', () => {
    const s = solo().darts('T20 S5');
    const st = s.state();
    expect(st.pending?.darts).toHaveLength(2);
    expect(st.remaining[0]).toBe(501);
    expect(hintsX01(st)).toMatchObject({ remaining: 436, dartsLeft: 1, canSubmit: true, locked: null });
  });

  test('Submit with fewer than 3 darts counts the rest as thrown misses', () => {
    const st = solo().darts('T20 /').state();
    const v = st.legs[0]?.visits[0];
    expect(v?.dartsThrown).toBe(3);
    expect(v?.darts.map((d) => d.auto)).toEqual([false, true, true]);
    expect(v?.points).toBe(60);
  });

  test('Submit with nothing entered is refused', () => {
    expect(errorsOf(solo().darts('/'))).toEqual(['nothingToSubmit']);
  });

  test('a fourth dart is refused', () => {
    expect(errorsOf(solo().darts('S1 S1 S1 S1'))).toEqual(['visitFull']);
  });

  test('a bust or checkout locks the visit until Submit', () => {
    const s = solo({ startScore: 101 }).darts('T20 S1 D20');
    expect(s.state().pending?.status).toBe('checkout');
    expect(hintsX01(s.state())).toMatchObject({ locked: 'checkout', dartsLeft: 0, checkout: null });
    expect(errorsOf(s.darts('S1'))).toEqual(['visitLocked']);
  });

  test('turns pass in setup order from the starter', () => {
    const st = new Script({ participants: players('A', 'B', 'C'), firstStarter: { kind: 'chosen', index: 1 } })
      .darts('S1 / S2 / S3 / S4 /')
      .state();
    expect(st.legs[0]?.visits.map((v) => v.thrower)).toEqual(['B', 'C', 'A', 'B']);
    expect(st.turn).toBe(2);
  });

  test('a bust on a non-finishing dart reaching zero', () => {
    const s = solo({ startScore: 101 }).darts('T20 T7 S20');
    expect(s.state().pending?.status).toBe('bust');
    expect(s.darts('/').state().remaining[0]).toBe(101);
  });
});

describe('undo (P10)', () => {
  test('after Submit, one undo takes the last dart back and re-opens the visit', () => {
    const s = solo().darts('T20 T20 T20 /');
    s.undo();
    const st = s.state();
    expect(st.legs[0]?.visits).toHaveLength(0);
    expect(st.pending?.darts.map((d) => d.points)).toEqual([60, 60]);
  });

  test('undo after a bust re-opens the visit', () => {
    const s = new Script({ participants: players('A'), startScore: 101 }).darts('T20 T20');
    expect(s.state().pending?.status).toBe('bust');
    expect(s.undo().state().pending).toMatchObject({ status: 'open', remaining: 41 });
  });

  test('undo of a keypad visit gives the turn back', () => {
    const s = new Script().visit(100).visit(60);
    expect(s.undo().state()).toMatchObject({ turn: 1, remaining: [401, 501] });
  });

  test('undo back past a finished match re-opens it', () => {
    const s = solo({ startScore: 101 }).darts('T20 S1 D20 /');
    expect(s.state().status).toBe('finished');
    expect(s.undo().state().status).toBe('playing');
  });
});

describe('keypad (P2, R1, R3)', () => {
  const at = (left: number) => {
    const s = solo();
    let rest = 501 - left;
    while (rest > 0) {
      const t = Math.min(180, rest);
      const h = keypadHint(s.state(), t);
      s.visit(t, h.askDartsAtDouble ? { dartsAtDouble: 0 } : {});
      rest -= t;
    }
    return s;
  };

  test('a total equal to a finishable score left asks "Game shot?"', () => {
    const s = at(40);
    expect(keypadHint(s.state(), 40)).toMatchObject({ askGameShot: true, outcome: 'checkout', dartsUsed: [1, 2, 3] });
    expect(errorsOf(at(40).visit(40))).toEqual(['needsGameShotAnswer']);
    expect(at(40).visit(40, { gameShot: true, darts: 1, dartsAtDouble: 1 }).state().status).toBe('finished');
    const no = at(40).visit(40, { gameShot: false, dartsAtDouble: 2 }).state();
    expect(no.remaining[0]).toBe(40);
    expect(no.legs[0]?.visits.at(-1)).toMatchObject({ bust: true, dartsThrown: 3, points: 0 });
  });

  test('a total equal to a score that cannot be finished is a bust with no question', () => {
    const s = new Script({ participants: players('A'), startScore: 180 });
    expect(keypadHint(s.state(), 180)).toMatchObject({ askGameShot: false, outcome: 'bust' });
    expect(s.visit(180).state().remaining[0]).toBe(180);
  });

  test('Straight out: no "Game shot?" question, just darts used', () => {
    const s = new Script({ participants: players('A'), finishRule: 'straight', startScore: 101 });
    expect(keypadHint(s.state(), 101)).toMatchObject({
      askGameShot: false,
      outcome: 'checkout',
      askDartsAtDouble: false,
    });
    expect(
      errorsOf(new Script({ participants: players('A'), finishRule: 'straight', startScore: 101 }).visit(101)),
    ).toEqual(['needsDartsUsed']);
    expect(s.visit(101, { darts: 2 }).state().status).toBe('finished');
  });

  test('typing more than is left, or leaving 1, is a bust that counts 3 darts', () => {
    expect(at(32).visit(60, { dartsAtDouble: 1 }).state().legs[0]?.visits.at(-1)).toMatchObject({
      bust: true,
      dartsThrown: 3,
    });
    expect(keypadHint(at(32).state(), 31).outcome).toBe('bust');
    expect(keypadHint(at(32).state(), 0).outcome).toBe('score');
  });

  test('darts used must be able to make the finish', () => {
    expect(errorsOf(at(100).visit(100, { gameShot: true, darts: 1, dartsAtDouble: 1 }))).toEqual([
      'impossibleDartsUsed',
    ]);
    expect(errorsOf(at(100).visit(60, { darts: 2 }))).toEqual(['impossibleDartsUsed']);
    expect(errorsOf(at(100).visit(100, { gameShot: true, dartsAtDouble: 1 }))).toEqual(['needsDartsUsed']);
  });

  test('darts at a double is asked only when it can matter (R1)', () => {
    expect(keypadHint(solo().state(), 100).askDartsAtDouble).toBe(false);
    expect(keypadHint(at(171).state(), 140).askDartsAtDouble).toBe(false); // started out of reach
    expect(keypadHint(at(100).state(), 20).askDartsAtDouble).toBe(false); // ends on 80
    expect(keypadHint(at(100).state(), 60).askDartsAtDouble).toBe(true); // ends on 40
    expect(keypadHint(at(60).state(), 60).askDartsAtDouble).toBe(true); // finish
    expect(keypadHint(at(60).state(), 59).askDartsAtDouble).toBe(true); // bust
    expect(errorsOf(at(100).visit(60))).toEqual(['needsDartsAtDouble']);
    expect(errorsOf(at(100).visit(60, { dartsAtDouble: 4 }))).toEqual(['invalidDartsAtDouble']);
    expect(errorsOf(at(100).visit(20, { dartsAtDouble: 1 }))).toEqual(['invalidDartsAtDouble']);
    expect(errorsOf(at(40).visit(40, { gameShot: true, darts: 1, dartsAtDouble: 0 }))).toEqual([
      'invalidDartsAtDouble',
    ]);
  });

  test('Master out reaches further (60)', () => {
    const s = new Script({ participants: players('A'), finishRule: 'master', startScore: 101 });
    expect(keypadHint(s.state(), 45).askDartsAtDouble).toBe(true); // ends on 56
  });

  test('impossible totals are refused, and a keypad visit cannot interrupt darts', () => {
    expect(keypadHint(solo().state(), 163)).toMatchObject({ valid: false, outcome: null });
    expect(errorsOf(solo().darts('S1').visit(60))).toEqual(['visitInProgress']);
  });

  test('Double in on the keypad: points mean the player has opened', () => {
    const s = new Script({ participants: players('A'), startRule: 'double' });
    expect(s.state().opened[0]).toBe(false);
    expect(s.visit(0).state().opened[0]).toBe(false);
    expect(s.visit(40).state()).toMatchObject({ opened: [true], remaining: [461] });
  });
});

describe('double in and master in', () => {
  test('darts before the opening dart score 0 but count', () => {
    const st = new Script({ participants: players('A'), startRule: 'double' }).darts('T20 S20 S1 /').state();
    expect(st.legs[0]?.visits[0]).toMatchObject({ points: 0, dartsThrown: 3 });
    expect(st.opened[0]).toBe(false);
  });

  test('the bull opens a Double in; a treble does not, but opens a Master in', () => {
    const dbl = new Script({ participants: players('A'), startRule: 'double' });
    expect(dbl.darts('BULL').state().pending?.darts[0]?.points).toBe(50);
    const tr = new Script({ participants: players('A'), startRule: 'double' }).darts('T20');
    expect(tr.state().pending?.darts[0]?.points).toBe(0);
    const master = new Script({ participants: players('A'), startRule: 'master' }).darts('S20 T20 /');
    expect(master.state().remaining[0]).toBe(441);
  });

  test('a bust undoes an opening in the same visit', () => {
    const st = new Script({ participants: players('A'), startRule: 'double', startScore: 101 })
      .darts('D20 T20')
      .darts('/')
      .state();
    expect(st.opened[0]).toBe(false);
    expect(st.remaining[0]).toBe(101);
  });
});

describe('starting the match', () => {
  test('random or bull-up waits for a starter event', () => {
    const s = new Script({ firstStarter: { kind: 'bullUp' } });
    expect(s.state().status).toBe('awaitingStarter');
    expect(hintsX01(s.state())).toBeNull();
    expect(errorsOf(new Script({ firstStarter: { kind: 'random' } }).darts('S1'))).toEqual(['awaitingStarter']);
    s.push({ kind: 'starter', participantId: 'B' });
    expect(s.state()).toMatchObject({ status: 'playing', firstStarter: 1, turn: 1 });
    expect(errorsOf(s.push({ kind: 'starter', participantId: 'A' }))).toEqual(['starterAlreadySet']);
  });

  test('a starter must be in the game', () => {
    const s = new Script({ firstStarter: { kind: 'random' } }).push({ kind: 'starter', participantId: 'Z' });
    expect(errorsOf(s)).toEqual(['unknownParticipant']);
  });

  test('a solo game needs no starter', () => {
    expect(new Script({ participants: players('A'), firstStarter: { kind: 'bullUp' } }).state().status).toBe('playing');
  });

  test('invalid settings are refused', () => {
    const start = (o: Parameters<typeof settings>[0]) =>
      startX01({ kind: 'start', seq: 1, settings: settings(o), participants: players('A', 'B') });
    expect(start({ startScore: 100 }).ok).toBe(false);
    expect(start({ startScore: 1002 }).ok).toBe(false);
    expect(start({ firstStarter: { kind: 'chosen', index: 2 } }).ok).toBe(false);
    expect(start({ startScore: 1001 }).ok).toBe(true);
    expect(() => replayX01([])).toThrow(/start/);
    expect(() =>
      replayX01([{ kind: 'start', seq: 1, settings: settings({ startScore: 5 }), participants: players('A') }]),
    ).toThrow(/Invalid/);
  });

  test('a second start event is refused', () => {
    const s = new Script();
    const st = s.state();
    expect(applyX01(st, { kind: 'start', seq: 9, settings: st.settings, participants: st.participants }).ok).toBe(
      false,
    );
  });
});

describe('throwers and teams', () => {
  test('an event naming the wrong thrower is refused', () => {
    const s = new Script().push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'B' });
    expect(errorsOf(s)).toEqual(['wrongThrower']);
    const ok = new Script().push({ kind: 'visit', total: 60, throwerPlayerId: 'A' });
    expect(errorsOf(ok)).toEqual([]);
  });

  test('2 v 3: each team keeps its own rotation across legs (P6)', () => {
    const finish = { gameShot: true, darts: 3, dartsAtDouble: 1 } as const;
    const s = new Script({
      participants: teams(['a1', 'a2'], ['b1', 'b2', 'b3']),
      format: { legs: { kind: 'bestOf', n: 3 } },
    })
      .visits(180, 0, 180, 0)
      .visit(141, finish)
      .visits(0, 0, 0, 0);
    const st = s.state();
    expect(st.legs[0]?.visits.map((v) => v.thrower)).toEqual(['a1', 'b1', 'a2', 'b2', 'a1']);
    expect(st.legs[1]?.visits.map((v) => v.thrower)).toEqual(['b3', 'a2', 'b1', 'a1']);
  });
});

describe('abandon and the end of the match', () => {
  test('an abandoned game takes no more input', () => {
    const s = new Script().darts('S1').push({ kind: 'abandon' });
    expect(s.state()).toMatchObject({ status: 'abandoned', pending: null });
    expect(errorsOf(s.darts('S1'))).toEqual(['gameOver']);
    expect(errorsOf(new Script().push({ kind: 'abandon' }).push({ kind: 'abandon' }))).toEqual(['gameOver']);
    expect(errorsOf(new Script().push({ kind: 'abandon' }).push({ kind: 'starter', participantId: 'A' }))).toEqual([
      'gameOver',
    ]);
  });

  test('a finished game takes no more input', () => {
    const s = solo({ startScore: 101 }).darts('T20 S1 D20 /');
    expect(errorsOf(s.darts('S1 /'))).toEqual(['gameOver', 'gameOver']);
    expect(errorsOf(solo({ startScore: 101 }).darts('T20 S1 D20 /').visit(60))).toEqual(['gameOver']);
  });
});

describe('hints', () => {
  const hints = (st: X01State) => {
    const h = hintsX01(st);
    if (!h) throw new Error('no hints');
    return h;
  };

  test('checkout route uses the darts left', () => {
    const s = solo({ startScore: 101 });
    expect(routeLabel(hints(s.state()).checkout ?? [])).toBe('T20 S9 D16'); // charts avoid the bull with 3 darts
    s.darts('S1');
    expect(routeLabel(hints(s.state()).checkout ?? [])).toBe('T20 D20');
    s.darts('S1 S1');
    expect(hints(s.state()).checkout).toBeNull();
  });

  test("the thrower's preferred double comes first", () => {
    const s = new Script({ participants: [{ id: 'A', members: [{ id: 'A', preferredDouble: 18 }] }], startScore: 101 });
    s.visit(65, { dartsAtDouble: 0 }); // 36 left
    expect(routeLabel(hints(s.state()).checkout ?? [])).toBe('D18');
    const t = new Script({ participants: [{ id: 'A', members: [{ id: 'A', preferredDouble: 12 }] }], startScore: 101 });
    t.visit(41); // 60 left: S20 D20 normally
    expect(routeLabel(hints(t.state()).checkout ?? [])).toBe('T12 D12');
  });

  test('no route before a Double-in player has opened', () => {
    expect(
      hints(new Script({ participants: players('A'), startRule: 'double', startScore: 101 }).state()).checkout,
    ).toBeNull();
  });
});

describe('matchShape', () => {
  const finish = { gameShot: true, darts: 3 as const, dartsAtDouble: 1 };
  test('is the same for the same result, and changes when a leg is won by someone else', () => {
    const a = new Script({ format: { legs: { kind: 'bestOf', n: 3 } } }).visits(180, 0, 180, 0).visit(141, finish);
    const b = new Script({ format: { legs: { kind: 'bestOf', n: 3 } } }).visits(100, 0, 100, 0, 100, 0, 101).visit(0);
    expect(matchShape(a.state())).toBe(matchShape(a.state()));
    expect(matchShape(a.state())).not.toBe(matchShape(b.state()));
    expect(JSON.parse(matchShape(a.state()))).toMatchObject({ legs: [[1, 0, 0]], winner: null, over: false });
  });
});
