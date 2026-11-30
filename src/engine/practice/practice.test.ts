import { describe, expect, test } from 'vitest';
import fc from 'fast-check';
import { ALL_DARTS, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import { type PracticeState, currentAim, hintsPractice, replayPractice, startPractice } from './game';
import {
  ANY_DOUBLE,
  ANY_TREBLE,
  type AtcSettings,
  type BobsSettings,
  type DoublesSettings,
  type HalveItSettings,
  HALVE_IT_STANDARD,
  type PracticeSettings,
  type PracticeType,
  type ShanghaiSettings,
  type SinglesSettings,
  describePractice,
  sequenceFor,
} from './rules';
import { practiceStats } from './stats';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));
const FIRST = { kind: 'chosen', index: 0 } as const;

const atc = (o: Partial<AtcSettings> = {}): AtcSettings => ({
  ring: 'any',
  hitsNeeded: 1,
  moveOn: false,
  bull: true,
  firstStarter: FIRST,
  ...o,
});
const doubles = (o: Partial<DoublesSettings> = {}): DoublesSettings => ({
  targets: [1, 2, 3],
  order: 'ascending',
  firstStarter: FIRST,
  ...o,
});
const bobs = (o: Partial<BobsSettings> = {}): BobsSettings => ({ endBelowZero: true, firstStarter: FIRST, ...o });
const singles = (o: Partial<SinglesSettings> = {}): SinglesSettings => ({
  order: 'ascending',
  bull: true,
  firstStarter: FIRST,
  ...o,
});
const shanghai = (o: Partial<ShanghaiSettings> = {}): ShanghaiSettings => ({
  rounds: 7,
  shanghaiWins: true,
  firstStarter: FIRST,
  ...o,
});
const halve = (o: Partial<HalveItSettings> = {}): HalveItSettings => ({
  targets: HALVE_IT_STANDARD,
  start: 40,
  firstStarter: FIRST,
  ...o,
});

class P {
  log: GameEvent<PracticeSettings>[] = [];
  private seq = 0;
  constructor(
    readonly kind: PracticeType,
    settings: PracticeSettings,
    participants: Participant[] = players('A'),
    seed?: number,
  ) {
    this.push({ kind: 'start', settings, participants, ...(seed === undefined ? {} : { seed }) });
  }
  push(e: Record<string, unknown>): this {
    this.log.push({ ...e, seq: ++this.seq } as GameEvent<PracticeSettings>);
    return this;
  }
  /** "S1 D2 /" — darts, "/" to submit, "undo". */
  d(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      if (t === '/') this.push({ kind: 'submit' });
      else if (t === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }
  replay() {
    return replayPractice(this.kind, this.log);
  }
  state(): PracticeState {
    const r = this.replay();
    if (r.rejected.length) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
}

describe('Around the Clock', () => {
  test('hit 1 to 20 in order, then the bull; a dart at another number does nothing', () => {
    const g = new P('atc', atc()).d('S2 S1 S2');
    expect(g.state().players[0]).toMatchObject({ index: 2, darts: 3 }); // S2 missed, S1 hit, then S2 hit
    const s = new P('atc', atc()).d('S2 /').state();
    expect(s.players[0]).toMatchObject({ index: 0, darts: 3 }); // Submit counts the two unentered darts
    expect(currentAim(s, 0)).toBe(1);
  });

  test('the list has 20 numbers and the bull; the bull can be left out', () => {
    expect(sequenceFor('atc', atc())).toHaveLength(21);
    expect(sequenceFor('atc', atc({ bull: false }))).toHaveLength(20);
  });

  test('ring: singles, doubles and trebles', () => {
    expect(new P('atc', atc({ ring: 'doubles' })).d('S1 T1 D1').state().players[0]?.index).toBe(1);
    expect(new P('atc', atc({ ring: 'singles' })).d('D1 T1 S1').state().players[0]?.index).toBe(1);
    expect(new P('atc', atc({ ring: 'trebles' })).d('S1 D1 T1').state().players[0]?.index).toBe(1);
  });

  /** Hits 1 to 20 with the given ring, one visit per number. */
  const toBull = (settings: AtcSettings, hit: 'S' | 'D' | 'T') => {
    const g = new P('atc', settings);
    for (let n = 1; n <= 20; n++) g.d(`${hit}${n} /`);
    return g;
  };

  test('the bull: doubles-only needs the inner bull; trebles-only takes either; singles-only the outer', () => {
    const a = toBull(atc({ ring: 'doubles' }), 'D');
    expect(a.d('S25').state().players[0]?.done).toBe(false);
    expect(a.d('BULL').state().players[0]?.done).toBe(true);
    const b = toBull(atc({ ring: 'trebles' }), 'T');
    expect(b.d('S25').state().players[0]?.done).toBe(true);
    const c = toBull(atc({ ring: 'singles' }), 'S');
    expect(c.d('BULL').state().players[0]?.done).toBe(false);
    expect(c.d('S25').state().players[0]?.done).toBe(true);
  });

  test('hits needed per target: two hits before moving on', () => {
    const s = new P('atc', atc({ hitsNeeded: 2 })).d('S1 M S2').state();
    expect(s.players[0]).toMatchObject({ index: 0, marks: 1 }); // S2 is not the target
    const t = new P('atc', atc({ hitsNeeded: 2 })).d('S1 S1 S2').state();
    expect(t.players[0]).toMatchObject({ index: 1, marks: 1 });
  });

  test('moving on: a double moves 2 targets and a treble 3; extra marks carry over', () => {
    expect(new P('atc', atc({ moveOn: true })).d('D1').state().players[0]?.index).toBe(2);
    expect(new P('atc', atc({ moveOn: true })).d('T1').state().players[0]?.index).toBe(3);
    // Two hits needed: a treble is 3 marks, so one target and one mark towards the next.
    expect(new P('atc', atc({ moveOn: true, hitsNeeded: 2 })).d('T1').state().players[0]).toMatchObject({
      index: 1,
      marks: 1,
    });
  });

  test('[ATC] with multipliers on and the bull included, on 20 a D20 finishes the game', () => {
    const g = new P('atc', atc({ moveOn: true }));
    for (let n = 1; n <= 19; n++) g.d(`S${n} /`);
    expect(currentAim(g.state(), 0)).toBe(20);
    const s = g.d('D20').state();
    expect(s.players[0]).toMatchObject({ done: true, finishedDarts: 58 }); // 19 visits of 3 darts, then the D20
    expect(hintsPractice(s)).toMatchObject({ finished: true, dartsLeft: 0 }); // locked until Submit
  });

  test('the bull: outer bull is 1 mark, the bull 2', () => {
    const g = new P('atc', atc({ hitsNeeded: 2 }));
    for (let n = 1; n <= 20; n++) g.d(`S${n} S${n} /`);
    expect(currentAim(g.state(), 0)).toBe(25);
    // Not moving on: each hit is 1 mark, so a bull is 1 mark too.
    expect(g.d('BULL').state().players[0]?.marks).toBe(1);
    const m = new P('atc', atc({ hitsNeeded: 2, moveOn: true }));
    for (let n = 1; n <= 20; n++) m.d(`S${n} S${n} /`);
    expect(m.d('BULL').state().players[0]?.done).toBe(true); // the bull is 2 marks
  });

  test('a visit that finishes is locked until Submit; its darts count only the ones thrown', () => {
    const g = new P('atc', atc({ bull: false }));
    for (let n = 1; n <= 19; n++) g.d(`S${n} M M /`);
    g.d('S20');
    const r = g.replay();
    expect(hintsPractice(r.state)).toMatchObject({ finished: true, dartsLeft: 0, canSubmit: true });
    g.d('S1');
    expect(g.replay().rejected.map((x) => x.error)).toEqual(['visitLocked']);
    g.log.pop();
    const done = new P('atc', atc({ bull: false }));
    for (let n = 1; n <= 19; n++) done.d(`S${n} M M /`);
    expect(done.d('S20 /').state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
    expect(practiceStats(done.state())[0]).toMatchObject({ finishedDarts: 58, completed: 20 });
  });
});

describe('Race games: equal rounds, fewest darts wins, ties are drawn', () => {
  test('doubles: B finishes in round 1 and A completes round 1 only', () => {
    const g = new P('doubles', doubles({ targets: [1] }), players('A', 'B'));
    g.d('M M M /'); // A round 1
    g.d('D1 /'); // B round 1: finishes in 1 dart; the round is complete
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 1 } });
    expect(practiceStats(g.state()).map((s) => s.finishedDarts)).toEqual([null, 1]);
  });

  test('the first player finishing lets the others have their turn; fewer darts wins', () => {
    const g = new P('doubles', doubles({ targets: [1] }), players('A', 'B', 'C'));
    g.d('M D1 /'); // A finishes with their 2nd dart
    expect(g.state().status).toBe('playing');
    g.d('D1 /'); // B finishes with 1 dart
    g.d('M M M /'); // C misses
    const s = g.state();
    expect(s).toMatchObject({ status: 'finished', score: { winner: 1 } });
  });

  test('equal darts is a draw', () => {
    const g = new P('doubles', doubles({ targets: [1] }), players('A', 'B'));
    g.d('M D1 /'); // A: 2 darts
    g.d('M D1 /'); // B: 2 darts
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: null } });
  });

  test('solo: finishing ends the game with the player as winner', () => {
    const g = new P('doubles', doubles({ targets: [5] })).d('D5 /');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('the starter throws first, and rounds follow from them', () => {
    const g = new P('doubles', doubles({ firstStarter: { kind: 'random' } }), players('A', 'B', 'C'));
    expect(g.state().status).toBe('awaitingStarter');
    g.push({ kind: 'starter', participantId: 'B' }).d('M M M /');
    expect(g.state().order).toEqual([1, 2, 0]);
    expect(g.state().turn).toBe(2);
  });
});

describe('Doubles training', () => {
  test('after a hit, the rest of the visit goes at the next double', () => {
    const g = new P('doubles', doubles({ targets: [1, 2, 3] })).d('D1');
    expect(currentAim(g.state(), 0)).toBe(2);
    g.d('S2 D2');
    expect(currentAim(g.state(), 0)).toBe(3);
    expect(g.state().pending?.darts.map((d) => [d.aim, d.hit])).toEqual([
      [1, true],
      [2, false],
      [2, true],
    ]);
  });

  test('only the double counts: not the single, treble or outer bull; the bull is 50', () => {
    expect(new P('doubles', doubles({ targets: [20] })).d('S20 T20').state().players[0]?.index).toBe(0);
    expect(new P('doubles', doubles({ targets: [25] })).d('S25').state().players[0]?.index).toBe(0);
    expect(new P('doubles', doubles({ targets: [25] })).d('BULL').state().players[0]?.done).toBe(true);
  });

  test('a custom list is played in order; a random order is the same for the same seed', () => {
    expect(sequenceFor('doubles', doubles({ targets: [20, 3, 25, 7] }))).toEqual([3, 7, 20, 25]);
    const r = doubles({ targets: [1, 2, 3, 4, 5, 6, 7, 8], order: 'random' });
    expect(sequenceFor('doubles', r, 5)).toEqual(sequenceFor('doubles', r, 5));
    expect(sequenceFor('doubles', r, 5)).not.toEqual(sequenceFor('doubles', r, 6));
    expect([...sequenceFor('doubles', r, 5)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(new P('doubles', r, players('A'), 5).state().sequence).toEqual(sequenceFor('doubles', r, 5));
  });

  test('stats: darts and hit % per double', () => {
    const g = new P('doubles', doubles({ targets: [1, 2] })).d('M M D1 / M D2 /');
    const s = practiceStats(g.state())[0]!;
    expect(s).toMatchObject({ darts: 5, hits: 2, finishedDarts: 5 });
    expect(s.perTarget).toEqual([
      { aim: 1, darts: 3, hits: 1, points: 0 },
      { aim: 2, darts: 2, hits: 1, points: 0 },
    ]);
  });
});

describe("Bob's 27", () => {
  test('[B1] two hits on D1 add 2 each: 27 → 31', () => {
    const s = new P('bobs27', bobs()).d('D1 D1 S1 /').state();
    expect(s.players[0]?.score).toBe(31);
  });

  test('[B2] three misses on D2 take its value away once: −4', () => {
    const s = new P('bobs27', bobs()).d('D1 D1 D1 / M M M /').state();
    expect(s.players[0]?.score).toBe(27 + 6 - 4);
  });

  test('the visit has three darts at the same double; Submit counts unentered darts as misses', () => {
    const g = new P('bobs27', bobs()).d('D1 /');
    expect(g.state().players[0]).toMatchObject({ score: 29, darts: 3, index: 1 });
    expect(g.state().visits[0]).toMatchObject({ hits: 1, delta: 2 });
    const h = new P('bobs27', bobs()).d('M M M');
    h.d('M');
    expect(h.replay().rejected.map((r) => r.error)).toEqual(['visitFull']);
  });

  test('[B3] a perfect game totals 1,437', () => {
    const g = new P('bobs27', bobs());
    for (let n = 1; n <= 20; n++) g.d(`D${n} D${n} D${n} /`);
    g.d('BULL BULL BULL /');
    const s = g.state();
    expect(s.players[0]?.score).toBe(1437);
    expect(s).toMatchObject({ status: 'finished', score: { winner: 0 } });
  });

  test('falling below zero ends the game; with the rule off it carries on negative', () => {
    // 27: miss D1 (−2) 25, D2 (−4) 21, D3 −6 15, D4 −8 7, D5 −10 → −3: out.
    const g = new P('bobs27', bobs());
    for (let n = 1; n <= 5; n++) g.d('M M M /');
    expect(g.state()).toMatchObject({ status: 'finished' });
    expect(g.state().players[0]).toMatchObject({ score: -3, out: true, index: 5 });
    const on = new P('bobs27', bobs({ endBelowZero: false }));
    for (let n = 1; n <= 5; n++) on.d('M M M /');
    expect(on.state().status).toBe('playing');
    expect(on.state().players[0]).toMatchObject({ score: -3, out: false });
    expect(currentAim(on.state(), 0)).toBe(6);
  });

  test('players take turns at each double; anyone out is skipped; the highest total wins', () => {
    const g = new P('bobs27', bobs(), players('A', 'B'));
    g.d('M M M /'); // A: 25
    g.d('D1 D1 D1 /'); // B: 33
    expect(g.state()).toMatchObject({ turn: 0, round: 1 });
    expect(currentAim(g.state(), 0)).toBe(2);
    expect(currentAim(g.state(), 1)).toBe(2);
    // A keeps missing: 25, 21, 15, 7, then −3 on D5, which puts A out. B hits each double once.
    for (let n = 2; n <= 5; n++) g.d('M M M /').d(`D${n} /`);
    expect(g.state().players[0]).toMatchObject({ out: true, score: -3 });
    expect(g.state()).toMatchObject({ status: 'playing', turn: 1 }); // B carries on alone
    for (let n = 6; n <= 20; n++) g.d(`D${n} /`);
    g.d('BULL /');
    const s = g.state();
    expect(s.status).toBe('finished');
    expect(s.score.winner).toBe(1);
  });

  test('a tie on points is a draw', () => {
    const g = new P('bobs27', bobs({ endBelowZero: false }), players('A', 'B'));
    for (let i = 0; i < 21; i++) g.d('M M M /').d('M M M /');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: null } });
  });

  test('stats: final total, hit %, best double', () => {
    const g = new P('bobs27', bobs()).d('D1 D1 M / D2 D2 D2 /');
    const s = practiceStats(g.state())[0]!;
    expect(s).toMatchObject({ score: 27 + 4 + 12, darts: 6, hits: 5, best: 2 });
    expect(s.hitRate).toBeCloseTo((5 / 6) * 100);
  });

  test('describe', () => {
    expect(describePractice('bobs27', bobs())).toBe("Bob's 27");
    expect(describePractice('atc', atc({ ring: 'doubles', hitsNeeded: 2, moveOn: true }))).toBe(
      'Around the Clock · doubles · 2 hits · move on',
    );
    expect(describePractice('doubles', doubles({ order: 'random', targets: [1, 2] }))).toBe(
      'Doubles training · 2 doubles · random order',
    );
  });
});

describe('Singles training', () => {
  test('three darts at each number: a single scores 1, a double 2, a treble 3, whatever the number', () => {
    const g = new P('singles', singles()).d('S1 D1 T1 / T5 / ');
    // Visit 1 at 1: 1 + 2 + 3 = 6. Visit 2 at 2: a T5 is the wrong number.
    expect(g.state().players[0]?.score).toBe(6);
    const h = new P('singles', singles()).d('T1 T1 T1 / D2 D2 D2 /');
    expect(h.state().players[0]?.score).toBe(9 + 6);
  });

  test('[S1] the outer bull scores 1 and the bull 2', () => {
    const g = new P('singles', singles());
    for (let n = 1; n <= 20; n++) g.d('M M M /');
    expect(currentAim(g.state(), 0)).toBe(25);
    g.d('S25 BULL BULL /');
    expect(g.state().players[0]?.score).toBe(5);
    expect(g.state().status).toBe('finished');
  });

  test('a perfect game: trebles everywhere and three bulls', () => {
    const g = new P('singles', singles());
    for (let n = 1; n <= 20; n++) g.d(`T${n} T${n} T${n} /`);
    g.d('BULL BULL BULL /');
    expect(g.state().players[0]?.score).toBe(180 + 6);
  });

  test('order and bull', () => {
    expect(sequenceFor('singles', singles())).toHaveLength(21);
    expect(sequenceFor('singles', singles({ bull: false }))).toHaveLength(20);
    const r = singles({ order: 'random' });
    expect(sequenceFor('singles', r, 3)).toEqual(sequenceFor('singles', r, 3));
    expect(sequenceFor('singles', r, 3)).not.toEqual(sequenceFor('singles', r, 4));
    expect([...sequenceFor('singles', r, 3)].sort((a, b) => a - b)).toEqual(sequenceFor('singles', singles()));
    expect(describePractice('singles', r)).toBe('Singles training · random order');
    expect(describePractice('singles', singles({ bull: false }))).toBe('Singles training · no bull');
  });

  test('the highest total wins; equal totals draw; stats show points and hit % per number', () => {
    const g = new P('singles', singles({ bull: false }), players('A', 'B'));
    for (let n = 1; n <= 20; n++) g.d('D' + n + ' M M /').d('S' + n + ' M M /');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
    const s = practiceStats(g.state())[0]!;
    expect(s).toMatchObject({ score: 40, best: 20 });
    expect(s.perTarget[19]).toEqual({ aim: 20, darts: 3, hits: 1, points: 2 });
    const d = new P('singles', singles({ bull: false }), players('A', 'B'));
    for (let n = 1; n <= 20; n++) d.d(`S${n} M M /`).d(`S${n} M M /`);
    expect(d.state().score.winner).toBeNull();
  });
});

describe('Shanghai', () => {
  test("score only on the round's number, multiplied", () => {
    const g = new P('shanghai', shanghai({ shanghaiWins: false })).d('S1 M M / T2 D3 S2 /');
    expect(g.state().players[0]?.score).toBe(1 + 6 + 2);
  });

  test("[SH] T, S, D of the round's number in one visit is a Shanghai and wins outright", () => {
    const g = new P('shanghai', shanghai(), players('A', 'B'));
    g.d('M M M /'); // A round 1
    g.d('T1 S1 D1'); // B: a Shanghai in round 1
    expect(g.state().pending).toMatchObject({ finished: true });
    g.d('S1');
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['visitLocked']);
    g.log.pop();
    g.d('/');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 1 } });
    expect(g.state().players[1]?.score).toBe(6);
  });

  test('with the instant win off, a Shanghai is just its points', () => {
    const g = new P('shanghai', shanghai({ shanghaiWins: false })).d('T1 S1 D1');
    expect(g.state().pending?.finished).toBe(false);
    g.d('/');
    expect(g.state()).toMatchObject({ status: 'playing' });
    expect(g.state().players[0]?.score).toBe(6);
  });

  test('7 or 20 rounds; the highest total after the last round wins, equal is a draw', () => {
    expect(sequenceFor('shanghai', shanghai())).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(sequenceFor('shanghai', shanghai({ rounds: 20 }))).toHaveLength(20);
    const g = new P('shanghai', shanghai({ shanghaiWins: false }), players('A', 'B'));
    for (let n = 1; n <= 7; n++) g.d(`T${n} /`).d(`T${n} /`);
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: null } });
    const h = new P('shanghai', shanghai({ shanghaiWins: false }), players('A', 'B'));
    for (let n = 1; n <= 7; n++) h.d(`T${n} /`).d('M /');
    expect(h.state().score.winner).toBe(0);
    expect(describePractice('shanghai', shanghai())).toBe('Shanghai · 7 rounds');
    expect(describePractice('shanghai', shanghai({ rounds: 20, shanghaiWins: false }))).toBe(
      'Shanghai · 20 rounds · no instant win',
    );
  });
});

describe('Halve It', () => {
  test('the standard list and the start total', () => {
    expect(sequenceFor('halveit', halve())).toEqual([20, 16, ANY_DOUBLE, 17, 18, ANY_TREBLE, 19, 15, 25]);
    expect(new P('halveit', halve()).state().players[0]?.score).toBe(40);
    expect(new P('halveit', halve({ start: 0 })).state().players[0]?.score).toBe(0);
  });

  test('a number scores the darts that hit it; the rest score nothing', () => {
    const g = new P('halveit', halve()).d('T20 S20 S19 /');
    expect(g.state().players[0]?.score).toBe(40 + 60 + 20);
  });

  test('[HI] missing with all three darts halves the total, rounding down: 37 → 18', () => {
    const g = new P('halveit', halve({ start: 37 })).d('M M M /');
    expect(g.state().players[0]?.score).toBe(18);
    const h = new P('halveit', halve({ start: 0 })).d('S1 S2 S3 /');
    expect(h.state().players[0]?.score).toBe(0); // 0 halved is 0
    // Darts at the wrong number count as a miss too.
    expect(new P('halveit', halve({ start: 40 })).d('S19 S18 S17 /').state().players[0]?.score).toBe(20);
  });

  test('any double and any treble score the value hit; the bull counts as a double', () => {
    const g = new P('halveit', halve({ targets: [ANY_DOUBLE, ANY_TREBLE], start: 0 }));
    g.d('D16 S5 BULL /'); // 32 + 50: the single scores nothing
    expect(g.state().players[0]?.score).toBe(82);
    g.d('T19 S20 T20 /'); // 57 + 60
    expect(g.state().players[0]?.score).toBe(82 + 117);
  });

  test('in the bull round, 25 and 50 both count', () => {
    const g = new P('halveit', halve({ targets: [25], start: 0 })).d('S25 BULL M /');
    expect(g.state().players[0]?.score).toBe(75);
    expect(g.state().status).toBe('finished');
  });

  test('custom lists, validation and descriptions', () => {
    const t = halve({ targets: [ANY_TREBLE, 5, 25] });
    expect(sequenceFor('halveit', t)).toEqual([ANY_TREBLE, 5, 25]);
    const ok = (s: HalveItSettings) =>
      startPractice('halveit', { kind: 'start', seq: 1, settings: s, participants: players('A') }).ok;
    expect(ok(t)).toBe(true);
    expect(ok(halve({ targets: [] }))).toBe(false);
    expect(ok(halve({ targets: [21] }))).toBe(false);
    expect(ok(halve({ targets: Array.from({ length: 31 }, () => 20) }))).toBe(false);
    expect(ok(halve({ start: -1 }))).toBe(false);
    expect(describePractice('halveit', halve())).toBe('Halve It · standard list');
    expect(describePractice('halveit', t)).toBe('Halve It · 3 targets');
    expect(describePractice('halveit', halve({ start: 0 }))).toBe('Halve It · standard list · start 0');
  });

  test('the game ends after the last target; the highest total wins; stats count points', () => {
    const g = new P('halveit', halve({ targets: [20, 19], start: 0 }), players('A', 'B'));
    g.d('T20 M M /').d('S20 M M /').d('T19 /').d('M M M /');
    expect(g.state()).toMatchObject({ status: 'finished', score: { winner: 0 } });
    const s = practiceStats(g.state());
    expect(s[0]).toMatchObject({ score: 60 + 57, best: 20 });
    expect(s[1]).toMatchObject({ score: 10 }); // 20, then a miss halves it
  });
});

describe('Practice starts', () => {
  test('are validated', () => {
    const one = players('A');
    const bad = (k: PracticeType, s: PracticeSettings, p = one) =>
      startPractice(k, { kind: 'start', seq: 1, settings: s, participants: p }).ok;
    expect(bad('doubles', doubles({ targets: [] }))).toBe(false);
    expect(bad('doubles', doubles({ targets: [21] }))).toBe(false);
    expect(bad('doubles', doubles({ targets: [1, 1] }))).toBe(false);
    expect(bad('atc', atc({ hitsNeeded: 4 as 3 }))).toBe(false);
    expect(bad('bobs27', bobs({ firstStarter: { kind: 'chosen', index: 3 } }))).toBe(false);
    // Teams are not allowed in practice games.
    expect(bad('bobs27', bobs(), [{ id: 't', members: [{ id: 'a' }, { id: 'b' }] }])).toBe(false);
    expect(bad('bobs27', bobs(), players('A', 'B', 'C', 'D', 'E', 'F'))).toBe(false);
    expect(bad('bobs27', bobs())).toBe(true);
  });

  test('unsupported and illegal inputs are refused', () => {
    const g = new P('bobs27', bobs(), players('A', 'B'));
    g.push({ kind: 'visit', total: 60 })
      .push({ kind: 'submit' })
      .d('D1')
      .push({ kind: 'dart', dart: parseDart('S1'), throwerPlayerId: 'B' });
    expect(g.replay().rejected.map((r) => r.error)).toEqual(['notSupported', 'nothingToSubmit', 'wrongThrower']);
    const a = new P('bobs27', bobs()).push({ kind: 'abandon' });
    expect(a.state().status).toBe('abandoned');
    a.d('D1');
    expect(a.replay().rejected.map((r) => r.error)).toEqual(['gameOver']);
    const w = new P('bobs27', bobs({ firstStarter: { kind: 'random' } }), players('A', 'B')).d('D1');
    expect(w.replay().rejected.map((r) => r.error)).toEqual(['awaitingStarter']);
    w.push({ kind: 'starter', participantId: 'Z' }).push({ kind: 'starter', participantId: 'A' }).push({
      kind: 'starter',
      participantId: 'B',
    });
    expect(w.replay().rejected.map((r) => r.error)).toEqual([
      'awaitingStarter',
      'unknownParticipant',
      'starterAlreadySet',
    ]);
  });

  test('undo takes back a dart and re-opens a submitted visit', () => {
    const g = new P('bobs27', bobs()).d('D1 D1 /');
    expect(g.state().players[0]?.score).toBe(31);
    g.d('undo');
    expect(g.state().pending?.darts).toHaveLength(1);
    expect(g.state().players[0]?.score).toBe(27);
  });
});

describe('Practice properties', () => {
  const game = fc.record({
    kind: fc.constantFrom(
      'atc' as const,
      'doubles' as const,
      'bobs27' as const,
      'singles' as const,
      'shanghai' as const,
      'halveit' as const,
    ),
    count: fc.integer({ min: 1, max: 3 }),
    actions: fc.array(fc.oneof(fc.integer({ min: 0, max: ALL_DARTS.length - 1 }), fc.constant(-1), fc.constant(-2)), {
      maxLength: 200,
    }),
  });
  const settingsFor = (k: PracticeType): PracticeSettings =>
    k === 'atc'
      ? atc({ moveOn: true })
      : k === 'doubles'
        ? doubles({ targets: [1, 5, 20, 25] })
        : k === 'singles'
          ? singles({ order: 'random' })
          : k === 'shanghai'
            ? shanghai()
            : k === 'halveit'
              ? halve({ start: 37 })
              : bobs();

  test('replay is deterministic; undo restores; indexes stay in range; the game ends only when it should', () => {
    fc.assert(
      fc.property(game, (g) => {
        const c = new P(g.kind, settingsFor(g.kind), players(...['A', 'B', 'C'].slice(0, g.count)));
        for (const a of g.actions) {
          const before = c.replay();
          if (a === -1) c.push({ kind: 'submit' });
          else if (a === -2) c.push({ kind: 'undo' });
          else c.push({ kind: 'dart', dart: ALL_DARTS[a]! });
          const after = c.replay();
          if (after.rejected.length > before.rejected.length) c.log.pop();
        }
        const r = c.replay();
        expect(c.replay()).toEqual(r);
        for (const pl of r.state.players) {
          expect(pl.index >= 0 && pl.index <= r.state.sequence.length).toBe(true);
          expect(pl.done || pl.index < r.state.sequence.length).toBe(true);
          expect(pl.darts >= 0).toBe(true);
        }
        if (r.state.status === 'finished') {
          const rounds = ['bobs27', 'singles', 'halveit'].includes(g.kind);
          if (rounds) expect(r.state.players.every((p) => p.done)).toBe(true);
          else if (g.kind === 'shanghai') {
            // Everyone finished the rounds, or somebody had a Shanghai.
            expect(r.state.players.every((p) => p.done) || r.state.visits.some((v) => v.finished)).toBe(true);
          } else expect(r.state.players.some((p) => p.done)).toBe(true);
        }
        for (const pl of r.state.players) {
          expect(Number.isInteger(pl.score) && pl.score >= (g.kind === 'bobs27' ? -400 : 0)).toBe(true);
        }
      }),
      { numRuns: 150 },
    );
  });
});
