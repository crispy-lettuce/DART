import { describe, expect, test } from 'vitest';
import { parseDart } from './core/dart';
import type { GameEvent, Participant } from './core/events';
import { type CheckoutSettings, replayCheckout } from './practice/checkout';
import { replayCricket } from './cricket/game';
import type { CricketSettings } from './cricket/rules';
import { replayPractice } from './practice/game';
import type { KillerSettings } from './practice/killer';
import { replayKiller } from './practice/killer';
import type { PracticeSettings, PracticeType } from './practice/rules';
import { type RandomCheckoutSettings, replayRandomCheckout, DEFAULT_BRACKETS } from './practice/randomcheckout';
import { type ScoreSettings, replayScore } from './practice/score';
import { Script, players } from './test-utils';
import { bestCheckout, routeLabel } from './x01/checkout';
import { x01Stats } from './x01/stats';
import { type ProfileGame, type ProfileState, buildProfile, gameKey, inPeriod } from './profile';

const names = { A: 'Alex', B: 'Sam', C: 'Jo', 'guest-1': 'Visitor' };
const FIRST = { kind: 'chosen', index: 0 } as const;

const game = (id: string, state: ProfileState, endedAt = 1000): ProfileGame => ({ id, state, names, endedAt });

/** A log of "dart" and "submit" inputs. */
function log<S>(settings: S, participants: Participant[], text: string, seed?: number): GameEvent<S>[] {
  const events: Record<string, unknown>[] = [
    { kind: 'start', seq: 1, settings, participants, ...(seed === undefined ? {} : { seed }) },
  ];
  let seq = 1;
  for (const t of text.split(/\s+/).filter(Boolean)) {
    seq += 1;
    if (t === '/') events.push({ kind: 'submit', seq });
    else if (t === 'undo') events.push({ kind: 'undo', seq });
    else events.push({ kind: 'dart', seq, dart: parseDart(t) });
  }
  return events as unknown as GameEvent<S>[];
}

const practice = (kind: PracticeType, s: PracticeSettings, who: Participant[], text: string) =>
  replayPractice(kind, log(s, who, text)).state;

/** A 101 leg between A and B, won by `winner` with T20 T11 D4 (101 in 3 darts) after the other misses. */
function x01Leg(winner: 'A' | 'B') {
  const s = new Script({ participants: players('A', 'B'), startScore: 101 });
  if (winner === 'A') s.darts('T20 T11 D4 /');
  else s.darts('M M M / T20 T11 D4 /');
  return s.state();
}

describe('profile: X01', () => {
  const games = [game('g1', x01Leg('A'), 1000), game('g2', x01Leg('B'), 2000)];

  test('[PR1] matches, wins, losses and win rate', () => {
    const p = buildProfile('A', games);
    expect(p).toMatchObject({ played: 2, wins: 1, losses: 1, draws: 0, winRate: 50 });
    expect(p.sections.map((s) => [s.key, s.played, s.wins, s.losses])).toEqual([['x01', 2, 1, 1]]);
  });

  test('[PR2] statistics are added up from raw totals, not averaged', () => {
    const a = buildProfile('A', games).sections[0]!;
    const by = Object.fromEntries(a.stats.map((s) => [s.id, s.value]));
    // A scored 101 in game 1 (3 darts) and 0 in game 2 (3 darts): 101 ÷ 6 × 3.
    expect(by.average).toBeCloseTo(50.5);
    expect(by.first9).toBeCloseTo(50.5);
    expect(by.bestAverage).toBeCloseTo(101);
    expect(by.checkout).toBe(100); // 1 checkout from 1 dart at a double
    expect(by.highestCheckout).toBe(101);
    expect(by.highestScore).toBe(101);
    expect(by.legsWon).toBe(1);
    expect(by.dartsPerLeg).toBe(3);
    expect(by.bestLeg).toBe(3);
    expect(by.hundredPlus).toBe(1);
    expect(by.ton).toBe(1);
    const sam = Object.fromEntries(buildProfile('B', games).sections[0]!.stats.map((s) => [s.id, s.value]));
    expect(sam.average).toBeCloseTo(101); // B threw only in game 2
    // The same sums as x01Stats gives for each match.
    const total = games.reduce((n, g) => n + (x01Stats(g.state as never).players.A?.points ?? 0), 0);
    expect(total).toBe(101);
  });

  test('[PR3] head-to-head counts each saved opponent and leaves out guests', () => {
    const p = buildProfile('A', games);
    expect(p.headToHead).toEqual([{ opponentId: 'B', name: 'Sam', played: 2, won: 1, lost: 1, drawn: 0 }]);
    const vsGuest = new Script({ participants: players('A', 'guest-1'), startScore: 101 })
      .darts('T20 T11 D4 /')
      .state();
    expect(buildProfile('A', [game('g3', vsGuest)]).headToHead).toEqual([]);
    expect(buildProfile('A', [game('g3', vsGuest)])).toMatchObject({ played: 1, wins: 1 });
  });

  test('[PR3b] head-to-head has a row for each DartBot level, whichever bot of that level it was', () => {
    const vsBot = (id: string, win: boolean) =>
      game(
        id,
        new Script({ participants: players('A', `guest-bot-L07-${id}`), startScore: 101 })
          .darts(win ? 'T20 T11 D4 /' : 'M M M / T20 T11 D4 /')
          .state(),
      );
    const p = buildProfile('A', [vsBot('x', true), vsBot('y', false), vsBot('z', true)]);
    expect(p.headToHead).toEqual([
      { opponentId: 'bot:DartBot 7', name: 'DartBot 7', played: 3, won: 2, lost: 1, drawn: 0 },
    ]);
  });

  test('[PR4] a player not in the game, and an unfinished game, are left out', () => {
    expect(buildProfile('C', games)).toMatchObject({ played: 0, winRate: null, sections: [], headToHead: [] });
    const unfinished = new Script({ participants: players('A', 'B'), startScore: 101 }).darts('T20 M M /').state();
    expect(buildProfile('A', [game('g4', unfinished)]).played).toBe(0);
  });

  test('[PR5] the period keeps the games that ended inside it', () => {
    const day = 86_400_000;
    const now = 400 * day;
    const all = [
      { id: 'a', endedAt: now - 5 * day },
      { id: 'b', endedAt: now - 40 * day },
      { id: 'c', endedAt: now - 399 * day },
    ];
    expect(inPeriod(all, 'all', now)).toHaveLength(3);
    expect(inPeriod(all, 'year', now).map((g) => g.id)).toEqual(['a', 'b']);
    expect(inPeriod(all, 'month', now).map((g) => g.id)).toEqual(['a']);
  });
});

describe('profile: Cricket and Tactics are told apart', () => {
  const cricket = (variant: 'cricket' | 'tactics', who: Participant[], text: string) => {
    const s: CricketSettings = {
      variant,
      scoring: 'noscore',
      format: { legs: { kind: 'bestOf', n: 1 } },
      firstStarter: FIRST,
    };
    return replayCricket(log(s, who, text)).state;
  };

  test('marks per round, mark rounds and best leg', () => {
    // A closes 20 to 15 in two visits, then the bull with BULL and S25 (8 darts, 21 marks); B misses.
    const state = cricket('cricket', players('A', 'B'), 'T20 T19 T18 / M M M / T17 T16 T15 / M M M / BULL S25 /');
    expect(state.status).toBe('finished');
    const p = buildProfile('A', [game('c1', state)]);
    expect(p.sections.map((s) => s.key)).toEqual(['cricket']);
    const by = Object.fromEntries(p.sections[0]!.stats.map((s) => [s.id, s.value]));
    expect(by.mpr).toBeCloseTo((21 / 8) * 3); // 7.875
    expect(by.bestMpr).toBeCloseTo(7.875);
    expect(by.bestLeg).toBe(8);
    expect(by.fivePlus).toBe(2);
    expect(by.nine).toBe(2);
    expect(buildProfile('B', [game('c1', state)]).sections[0]).toMatchObject({ wins: 0, losses: 1 });
  });

  test("[PR5] rounds of 3+ marks and blank rounds are shares of the player's visits", () => {
    const state = cricket('cricket', players('A', 'B'), 'T20 T19 T18 / M M M / T17 T16 T15 / M M M / BULL S25 /');
    const by = (id: string) =>
      Object.fromEntries(buildProfile(id, [game('c1', state)]).sections[0]!.stats.map((s) => [s.id, s.value]));
    expect(by('A')).toMatchObject({ threePlusRate: 100, blankRate: 0 });
    expect(by('B')).toMatchObject({ threePlusRate: 0, blankRate: 100 });
  });

  test('Tactics is a section of its own', () => {
    const solo = cricket('tactics', players('A'), 'T20 T19 T18 / T17 T16 T15 / T14 T13 T12 / T11 T10 BULL / S25 /');
    expect(solo.status).toBe('finished');
    const p = buildProfile('A', [game('t1', solo)]);
    expect(p.sections.map((s) => [s.key, s.label, s.played])).toEqual([['tactics', 'Tactics', 1]]);
    expect(p).toMatchObject({ played: 1, wins: 0, losses: 0, winRate: null }); // a solo session has no win or loss
  });
});

describe('profile: practice games', () => {
  const solo = players('A');
  const by = (p: ReturnType<typeof buildProfile>, i = 0) =>
    Object.fromEntries(p.sections[i]!.stats.map((s) => [s.id, s.value]));

  test("Bob's 27: best and average score, hit rate", () => {
    let text = '';
    for (let n = 1; n <= 20; n++) text += `D${n} D${n} D${n} / `;
    text += 'BULL BULL BULL /';
    const state = practice('bobs27', { endBelowZero: true, firstStarter: FIRST }, solo, text);
    const miss = practice(
      'bobs27',
      { endBelowZero: true, firstStarter: FIRST },
      solo,
      'D1 D1 M / M M M / M M M / M M M / M M M / M M M /',
    );
    expect(state.status).toBe('finished');
    const p = buildProfile('A', [game('b1', state), game('b2', miss)]);
    expect(p.sections[0]).toMatchObject({ key: 'bobs27', played: 2 });
    expect(by(p).best).toBe(1437);
    expect(by(p).avg).toBe((1437 + miss.players[0]!.score) / 2);
    // 63 hits in 63 darts, then 2 hits in 18 darts (the second game goes out below zero after six visits).
    expect(by(p).hit).toBeCloseTo((65 / 81) * 100);
  });

  test('Doubles training and Around the Clock: darts to finish and hit rate', () => {
    const d = practice('doubles', { targets: [5, 6], order: 'ascending', firstStarter: FIRST }, solo, 'M D5 D6 /');
    const a = practice(
      'atc',
      { ring: 'any', hitsNeeded: 1, moveOn: true, bull: false, firstStarter: FIRST },
      solo,
      `${Array.from({ length: 19 }, (_, i) => `S${i + 1} /`).join(' ')} D20 /`,
    );
    const p = buildProfile('A', [game('d1', d), game('a1', a)]);
    expect(p.sections.map((s) => s.key)).toEqual(['atc', 'doubles']);
    expect(by(p, 1)).toMatchObject({ finished: 1, best: 3, avg: 3 });
    expect(by(p, 1).hit).toBeCloseTo((2 / 3) * 100);
    expect(by(p, 0)).toMatchObject({ finished: 1, best: 58 });
  });

  test('Singles training, Shanghai and Halve It', () => {
    const singles = practice(
      'singles',
      { order: 'ascending', bull: false, firstStarter: FIRST },
      solo,
      Array.from({ length: 20 }, (_, i) => `T${i + 1} T${i + 1} T${i + 1} /`).join(' '),
    );
    const shanghai = practice('shanghai', { rounds: 7, shanghaiWins: true, firstStarter: FIRST }, solo, 'T1 S1 D1 /');
    const halve = practice('halveit', { targets: [20], start: 0, firstStarter: FIRST }, solo, 'T20 S20 M /');
    const p = buildProfile('A', [game('s1', singles), game('h1', halve), game('x1', shanghai)]);
    expect(p.sections.map((s) => s.key)).toEqual(['singles', 'shanghai', 'halveit']);
    expect(by(p, 0)).toMatchObject({ best: 180, avg: 180, hit: 100 });
    expect(by(p, 1)).toMatchObject({ best: 6, shanghais: 1 });
    expect(by(p, 2)).toMatchObject({ best: 80, avg: 80 });
  });

  test('[PR6] a draw is a draw, and a game against a guest still counts for the player', () => {
    const s = { targets: [5], order: 'ascending', firstStarter: FIRST } as const;
    const draw = practice('doubles', s, players('A', 'B'), 'M D5 / M D5 /');
    const p = buildProfile('A', [game('dr', draw)]);
    expect(p).toMatchObject({ played: 1, wins: 0, losses: 0, draws: 1, winRate: 0 });
    expect(p.headToHead).toEqual([{ opponentId: 'B', name: 'Sam', played: 1, won: 0, lost: 0, drawn: 1 }]);
    const guest = practice('doubles', s, players('A', 'guest-1'), 'D5 / M M M /');
    expect(buildProfile('A', [game('gg', guest)])).toMatchObject({ wins: 1, headToHead: [] });
  });
});

describe('profile: the other games', () => {
  const solo = players('A');

  test('121 Checkout', () => {
    const s: CheckoutSettings = {
      start: 121,
      dartsPerAttempt: 9,
      safehouse: 3,
      increase: 1,
      attempts: 2,
      firstStarter: FIRST,
    };
    const state = replayCheckout(log(s, solo, 'T20 T11 D14 / M M M / M M M / M M M /')).state;
    expect(state.status).toBe('finished');
    const p = buildProfile('A', [game('k1', state)]);
    expect(p.sections[0]).toMatchObject({ key: 'checkout121' });
    expect(Object.fromEntries(p.sections[0]!.stats.map((x) => [x.id, x.value]))).toEqual({
      highest: 121,
      rate: 50,
      darts: 3,
      streak: 1,
      attempts: 2,
    });
  });

  test('Random Checkout: points mode', () => {
    const s: RandomCheckoutSettings = {
      brackets: [DEFAULT_BRACKETS[0]!],
      order: 'easy',
      dartsPerAttempt: 3,
      mode: 'points',
      attempts: 1,
      firstStarter: FIRST,
    };
    const start = replayRandomCheckout(log(s, solo, '', 7)).state;
    const route = routeLabel(bestCheckout(start.current.target, 3, 'double')!);
    const state = replayRandomCheckout(log(s, solo, `${route} /`, 7)).state;
    expect(state.status).toBe('finished');
    const p = buildProfile('A', [game('r1', state)]);
    const by = Object.fromEntries(p.sections[0]!.stats.map((x) => [x.id, x.value]));
    expect(by).toMatchObject({ best: 1, rate: 100, attempts: 1 });
    expect(by.darts).toBeGreaterThan(0);
  });

  test('Score training', () => {
    const s: ScoreSettings = { visits: 3, target: 20, firstStarter: FIRST };
    const events: GameEvent<ScoreSettings>[] = [
      { kind: 'start', seq: 1, settings: s, participants: solo },
      { kind: 'visit', seq: 2, total: 60 },
      { kind: 'visit', seq: 3, total: 100 },
      { kind: 'visit', seq: 4, total: 180 },
    ];
    const state = replayScore(events).state;
    const p = buildProfile('A', [game('sc', state)]);
    expect(Object.fromEntries(p.sections[0]!.stats.map((x) => [x.id, x.value]))).toEqual({
      average: 340 / 3,
      best: 180,
      hundredPlus: 2,
      oneEighties: 1,
    });
  });

  test('Killer', () => {
    const s: KillerSettings = {
      numbers: [20, 19],
      lives: 1,
      hitsToKill: 1,
      ring: 'doubles',
      ownNumber: 'costsLife',
      loseStatus: false,
      firstStarter: FIRST,
    };
    const state = replayKiller(log(s, players('A', 'B'), 'D20 D19 /')).state;
    expect(state.status).toBe('finished');
    const a = buildProfile('A', [game('ki', state)]);
    expect(a.sections[0]).toMatchObject({ key: 'killer', wins: 1 });
    expect(Object.fromEntries(a.sections[0]!.stats.map((x) => [x.id, x.value]))).toEqual({
      kills: 1,
      taken: 1,
      perKill: 2,
      place: 1,
    });
    expect(buildProfile('B', [game('ki', state)]).sections[0]).toMatchObject({ losses: 1 });
  });

  test('game keys', () => {
    expect(
      gameKey(
        replayCricket(
          log(
            {
              variant: 'tactics',
              scoring: 'standard',
              format: { legs: { kind: 'bestOf', n: 1 } },
              firstStarter: FIRST,
            },
            solo,
            '',
          ),
        ).state,
      ),
    ).toBe('tactics');
  });
});

describe('profile: X01 progress measures', () => {
  test('[PR6] busts, missed doubles, misses and the reachable-score shares reach the profile', () => {
    const state = new Script({ participants: players('A'), startScore: 501 })
      .visit(180)
      .visit(30)
      .visit(100)
      .visit(60)
      .visit(99, { dartsAtDouble: 0 })
      .visit(0, { dartsAtDouble: 2 })
      .visit(31, { dartsAtDouble: 1 })
      .visit(32, { darts: 1, dartsAtDouble: 1, gameShot: true })
      .state();
    const by = Object.fromEntries(buildProfile('A', [game('x', state)]).sections[0]!.stats.map((s) => [s.id, s.value]));
    expect(by).toMatchObject({
      busts: 1,
      bustRate: 12.5, // 1 of 8 visits
      missedDoubles: 3,
      sixtyRate: 75, // 3 of the 4 visits made from more than 180 left
      eightyRate: 50,
      tonRate: 50,
      weakRate: 25,
      misses: 0,
      missedDarts: null, // every visit was a keypad total, so no darts were entered one by one
    });
  });

  test('[PR7] misses are darts off the board, as a count and a share of the darts entered one by one', () => {
    const state = new Script({ participants: players('A'), startScore: 501 }).darts('T20 M M / S20 S20 M /').state();
    const by = Object.fromEntries(buildProfile('A', [game('x', state)]).sections[0]!.stats.map((s) => [s.id, s.value]));
    expect(by.misses).toBe(3);
    expect(by.missedDarts).toBe(50); // 3 of 6 darts
  });
});
