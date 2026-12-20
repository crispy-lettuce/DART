import { type CheckoutState, checkoutStats } from './practice/checkout';
import type { PracticeState } from './practice/game';
import { type KillerState, killerStats } from './practice/killer';
import { type RandomCheckoutState, randomCheckoutStats } from './practice/randomcheckout';
import { type ScoreState, scoreStats } from './practice/score';
import { practiceStats } from './practice/stats';
import { type CricketState } from './cricket/game';
import { cricketStats } from './cricket/stats';
import type { X01State } from './x01/game';
import { x01Stats } from './x01/stats';
import { x01Timing } from './x01/timing';
import { botName, parseBotId } from './bot/spec';

/**
 * A player's profile: lifetime statistics worked out from the matches they played.
 * Everything is added up from raw totals (points, darts, marks, attempts), never by
 * averaging averages. Pure: no storage and no clock.
 */

export type ProfileState =
  X01State | CricketState | PracticeState | CheckoutState | ScoreState | RandomCheckoutState | KillerState;

/** One finished match, replayed to its final state. */
export interface ProfileGame {
  readonly id: string;
  readonly state: ProfileState;
  /** Display names by member id, as recorded with the match. */
  readonly names: Readonly<Record<string, string>>;
  readonly endedAt: number;
}

/** The kind of game, with Cricket and Tactics told apart. */
export type GameKey =
  | 'x01'
  | 'cricket'
  | 'tactics'
  | 'atc'
  | 'doubles'
  | 'bobs27'
  | 'singles'
  | 'shanghai'
  | 'halveit'
  | 'checkout121'
  | 'randomcheckout'
  | 'score'
  | 'killer';

export const GAME_LABELS: Readonly<Record<GameKey, string>> = Object.freeze({
  x01: 'X01',
  cricket: 'Cricket',
  tactics: 'Tactics',
  atc: 'Around the Clock',
  doubles: 'Doubles training',
  bobs27: "Bob's 27",
  singles: 'Singles training',
  shanghai: 'Shanghai',
  halveit: 'Halve It',
  checkout121: '121 Checkout',
  randomcheckout: 'Random Checkout',
  score: 'Score training',
  killer: 'Killer',
});

export const GAME_ORDER: readonly GameKey[] = Object.keys(GAME_LABELS) as GameKey[];

export function gameKey(state: ProfileState): GameKey {
  return state.kind === 'cricket' ? state.settings.variant : state.kind;
}

/** Guests are given ids that start with this; they have no profile. */
export const GUEST_PREFIX = 'guest-';

/** `time` is a value in seconds, shown as m:ss. */
export type StatFormat = 'int' | 'dec1' | 'dec2' | 'pct' | 'darts' | 'time';

export interface ProfileStat {
  readonly id: string;
  readonly label: string;
  /** Null when there is nothing to work it out from. */
  readonly value: number | null;
  readonly format: StatFormat;
}

export interface GameSection {
  readonly key: GameKey;
  readonly label: string;
  /** Matches or sessions finished. */
  readonly played: number;
  /** Wins, losses and draws, in matches with two or more players. */
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly stats: readonly ProfileStat[];
}

export interface HeadToHead {
  /** A saved player's id, or `bot:DartBot 7` for every DartBot of that level or setting. */
  readonly opponentId: string;
  readonly name: string;
  readonly played: number;
  readonly won: number;
  readonly lost: number;
  readonly drawn: number;
}

export interface Profile {
  readonly played: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  /** Wins ÷ (wins + losses + draws) × 100, over matches with two or more players. Null with none. */
  readonly winRate: number | null;
  readonly sections: readonly GameSection[];
  readonly headToHead: readonly HeadToHead[];
}

export type Period = 'all' | 'year' | 'month';

const DAY = 86_400_000;

/** The games that ended inside the period, counted back from `now` (30 days, or 365 days). */
export function inPeriod<T extends { readonly endedAt: number }>(
  games: readonly T[],
  period: Period,
  now: number,
): T[] {
  if (period === 'all') return [...games];
  const since = now - (period === 'month' ? 30 : 365) * DAY;
  return games.filter((g) => g.endedAt >= since);
}

type Result = 'won' | 'lost' | 'draw' | 'solo';

function participantIndex(state: ProfileState, playerId: string): number {
  return state.participants.findIndex((p) => p.members.some((m) => m.id === playerId));
}

function resultOf(state: ProfileState, index: number): Result {
  if (state.participants.length < 2) return 'solo';
  const w = state.score.winner;
  return w === null ? 'draw' : w === index ? 'won' : 'lost';
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const max = (xs: readonly number[]): number | null => (xs.length === 0 ? null : Math.max(...xs));
const min = (xs: readonly number[]): number | null => (xs.length === 0 ? null : Math.min(...xs));
const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : sum(xs) / xs.length);
const ratio = (a: number, b: number, scale = 1): number | null => (b > 0 ? (a / b) * scale : null);
const stat = (id: string, label: string, value: number | null, format: StatFormat): ProfileStat => ({
  id,
  label,
  value,
  format,
});

interface Mine<S extends ProfileState> {
  readonly game: ProfileGame;
  readonly state: S;
  readonly index: number;
  readonly id: string;
}

function x01Section(mine: readonly Mine<X01State>[]): ProfileStat[] {
  const stats = mine.map((m) => x01Stats(m.state).players[m.id]).filter((s) => s !== undefined);
  const legsWon = sum(stats.map((s) => s.legsWon ?? 0));
  const legDarts = sum(stats.map((s) => (s.dartsPerLeg ?? 0) * (s.legsWon ?? 0)));
  const attempts = sum(stats.map((s) => s.attempts));
  const visits = sum(stats.map((s) => s.visits));
  /** Visits made from more than 180 left: the ones the 60+/80+/100+ and weak figures are shares of. */
  const open = sum(stats.map((s) => s.openVisits));
  const straightOut = mine.every((m) => m.state.settings.finishRule === 'straight');
  // Leg times, in seconds. Only legs the person won on their own count towards "fastest"; every
  // finished leg of a match they played counts towards the average pace.
  const wonLegSeconds: number[] = [];
  const allLegSeconds: number[] = [];
  for (const m of mine) {
    const timing = x01Timing(m.state);
    const solo = m.state.participants[m.index]?.members.length === 1;
    for (const leg of timing?.legs ?? []) {
      if (leg.winner === null) continue;
      allLegSeconds.push(leg.playing / 1000);
      if (solo && leg.winner === m.index) wonLegSeconds.push(leg.playing / 1000);
    }
  }
  return [
    stat(
      'average',
      'Three-dart average',
      ratio(sum(stats.map((s) => s.points)), sum(stats.map((s) => s.darts)), 3),
      'dec2',
    ),
    stat(
      'first9',
      'First 9 average',
      ratio(sum(stats.map((s) => s.first9Points)), sum(stats.map((s) => s.first9Darts)), 3),
      'dec2',
    ),
    stat(
      'bestAverage',
      'Best match average',
      max(stats.flatMap((s) => (s.average === null ? [] : [s.average]))),
      'dec2',
    ),
    stat(
      'checkout',
      'Checkout %',
      straightOut ? null : ratio(sum(stats.map((s) => s.checkouts)), attempts, 100),
      'pct',
    ),
    stat(
      'highestCheckout',
      'Highest checkout',
      max(stats.flatMap((s) => (s.highestCheckout === null ? [] : [s.highestCheckout]))),
      'int',
    ),
    stat('ton', '100+ checkouts', sum(stats.map((s) => s.tonPlusCheckouts)), 'int'),
    stat(
      'highestScore',
      'Highest score',
      max(stats.flatMap((s) => (s.highestScore === null ? [] : [s.highestScore]))),
      'int',
    ),
    stat('oneEighties', '180s', sum(stats.map((s) => s.bands['180'])), 'int'),
    stat(
      'hundredPlus',
      '100+ visits',
      sum(stats.map((s) => s.bands['180'] + s.bands['160+'] + s.bands['140+'] + s.bands['120+'] + s.bands['100+'])),
      'int',
    ),
    // Measures of progress a player can actually move: counts that should fall, and the share of
    // ordinary visits that reach a score within reach (60, 80, 100) rather than only 180s.
    stat('busts', 'Busts', sum(stats.map((s) => s.busts)), 'int'),
    stat('bustRate', 'Bust rate (% of visits)', ratio(sum(stats.map((s) => s.busts)), visits, 100), 'pct'),
    stat('missedDoubles', 'Missed doubles', sum(stats.map((s) => s.missedDoubles)), 'int'),
    stat('misses', 'Misses (darts off the board)', sum(stats.map((s) => s.missedDarts)), 'int'),
    stat(
      'missedDarts',
      'Miss rate (% of darts off the board)',
      ratio(sum(stats.map((s) => s.missedDarts)), sum(stats.map((s) => s.dartsEntered)), 100),
      'pct',
    ),
    stat('sixtyRate', 'Scoring visits of 60+ (%)', ratio(sum(stats.map((s) => s.open60)), open, 100), 'pct'),
    stat('eightyRate', 'Scoring visits of 80+ (%)', ratio(sum(stats.map((s) => s.open80)), open, 100), 'pct'),
    stat('tonRate', 'Scoring visits of 100+ (%)', ratio(sum(stats.map((s) => s.open100)), open, 100), 'pct'),
    stat('weakRate', 'Weak visits, under 40 (%)', ratio(sum(stats.map((s) => s.weakVisits)), open, 100), 'pct'),
    stat('legsWon', 'Legs won', legsWon, 'int'),
    stat('dartsPerLeg', 'Darts per leg won', ratio(legDarts, legsWon), 'dec1'),
    stat('bestLeg', 'Best leg', min(stats.flatMap((s) => (s.bestLeg === null ? [] : [s.bestLeg]))), 'darts'),
    stat('fastestLeg', 'Fastest leg won', min(wonLegSeconds), 'time'),
    stat('avgLegTime', 'Average leg time', mean(allLegSeconds), 'time'),
  ];
}

function cricketSection(mine: readonly Mine<CricketState>[]): ProfileStat[] {
  const stats = mine.map((m) => cricketStats(m.state).players[m.id]).filter((s) => s !== undefined);
  const rounds = (n: 5 | 6 | 7 | 8 | 9) => sum(stats.map((s) => s.markRounds[n]));
  const visits = sum(stats.map((s) => s.visits));
  return [
    stat('mpr', 'Marks per round', ratio(sum(stats.map((s) => s.marks)), sum(stats.map((s) => s.darts)), 3), 'dec2'),
    stat('bestMpr', 'Best match MPR', max(stats.flatMap((s) => (s.mpr === null ? [] : [s.mpr]))), 'dec2'),
    stat('bestLeg', 'Best leg', min(stats.flatMap((s) => (s.bestLeg === null ? [] : [s.bestLeg]))), 'darts'),
    stat('fivePlus', 'Rounds of 5 or more marks', rounds(5) + rounds(6) + rounds(7) + rounds(8) + rounds(9), 'int'),
    stat('nine', '9-mark rounds', rounds(9), 'int'),
    stat(
      'threePlusRate',
      'Rounds of 3+ marks (%)',
      ratio(sum(stats.map((s) => s.threePlusRounds)), visits, 100),
      'pct',
    ),
    stat('blankRate', 'Blank rounds, no marks (%)', ratio(sum(stats.map((s) => s.blankRounds)), visits, 100), 'pct'),
  ];
}

function racePracticeSection(mine: readonly Mine<PracticeState>[], unit: string): ProfileStat[] {
  const stats = mine.map((m) => practiceStats(m.state)[m.index]).filter((s) => s !== undefined);
  const finished = stats.flatMap((s) => (s.finishedDarts === null ? [] : [s.finishedDarts]));
  return [
    stat('finished', 'Finished', finished.length, 'int'),
    stat('best', 'Fewest darts to finish', min(finished), 'darts'),
    stat('avg', 'Average darts to finish', mean(finished), 'dec1'),
    stat('hit', `Hit rate (${unit})`, ratio(sum(stats.map((s) => s.hits)), sum(stats.map((s) => s.darts)), 100), 'pct'),
  ];
}

function totalPracticeSection(mine: readonly Mine<PracticeState>[], withHitRate: boolean): ProfileStat[] {
  const stats = mine.map((m) => practiceStats(m.state)[m.index]).filter((s) => s !== undefined);
  const scores = stats.flatMap((s) => (s.score === null ? [] : [s.score]));
  const out: ProfileStat[] = [
    stat('best', 'Best score', max(scores), 'int'),
    stat('avg', 'Average score', mean(scores), 'dec1'),
  ];
  if (withHitRate) {
    out.push(stat('hit', 'Hit rate', ratio(sum(stats.map((s) => s.hits)), sum(stats.map((s) => s.darts)), 100), 'pct'));
  }
  return out;
}

function checkoutSection(mine: readonly Mine<CheckoutState>[]): ProfileStat[] {
  const stats = mine.map((m) => checkoutStats(m.state)[m.index]).filter((s) => s !== undefined);
  const wins = sum(stats.map((s) => s.successes));
  const dartsInFinishes = sum(stats.map((s) => (s.averageDarts ?? 0) * s.successes));
  return [
    stat(
      'highest',
      'Highest target finished',
      max(stats.flatMap((s) => (s.highest === null ? [] : [s.highest]))),
      'int',
    ),
    stat('rate', 'Success rate', ratio(wins, sum(stats.map((s) => s.attempts)), 100), 'pct'),
    stat('darts', 'Darts per finish', ratio(dartsInFinishes, wins), 'dec1'),
    stat('streak', 'Best streak', max(stats.map((s) => s.bestStreak)), 'int'),
    stat('attempts', 'Attempts', sum(stats.map((s) => s.attempts)), 'int'),
  ];
}

function randomSection(mine: readonly Mine<RandomCheckoutState>[]): ProfileStat[] {
  const stats = mine.map((m) => randomCheckoutStats(m.state)[m.index]).filter((s) => s !== undefined);
  const pointsGames = mine.flatMap((m, i) => (m.state.settings.mode === 'points' && stats[i] ? [stats[i].points] : []));
  const wins = sum(stats.map((s) => s.successes));
  const dartsInFinishes = sum(stats.map((s) => (s.averageDarts ?? 0) * s.successes));
  return [
    stat('best', 'Best points (points mode)', max(pointsGames), 'int'),
    stat('rate', 'Success rate', ratio(wins, sum(stats.map((s) => s.attempts)), 100), 'pct'),
    stat('darts', 'Darts per finish', ratio(dartsInFinishes, wins), 'dec1'),
    stat('attempts', 'Attempts', sum(stats.map((s) => s.attempts)), 'int'),
  ];
}

function scoreSection(mine: readonly Mine<ScoreState>[]): ProfileStat[] {
  const stats = mine.map((m) => scoreStats(m.state)[m.index]).filter((s) => s !== undefined);
  return [
    stat(
      'average',
      'Three-dart average',
      ratio(sum(stats.map((s) => s.total)), sum(stats.map((s) => s.visits))),
      'dec2',
    ),
    stat('best', 'Best visit', max(stats.flatMap((s) => (s.best === null ? [] : [s.best]))), 'int'),
    stat('hundredPlus', '100+ visits', sum(stats.map((s) => s.hundredPlus)), 'int'),
    stat('oneEighties', '180s', sum(stats.map((s) => s.oneEighties)), 'int'),
  ];
}

function killerSection(mine: readonly Mine<KillerState>[]): ProfileStat[] {
  const stats = mine.map((m) => killerStats(m.state)[m.index]).filter((s) => s !== undefined);
  const kills = sum(stats.map((s) => s.kills));
  return [
    stat('kills', 'Kills', kills, 'int'),
    stat('taken', 'Lives taken', sum(stats.map((s) => s.livesTaken)), 'int'),
    stat('perKill', 'Darts per kill', ratio(sum(stats.map((s) => s.darts)), kills), 'dec1'),
    stat('place', 'Average place', mean(stats.flatMap((s) => (s.place === null ? [] : [s.place]))), 'dec1'),
  ];
}

function shanghaiExtras(mine: readonly Mine<PracticeState>[]): ProfileStat[] {
  const shanghais = sum(mine.map((m) => m.state.visits.filter((v) => v.participant === m.index && v.finished).length));
  return [stat('shanghais', 'Shanghais', shanghais, 'int')];
}

function statsFor(key: GameKey, mine: readonly Mine<ProfileState>[]): ProfileStat[] {
  switch (key) {
    case 'x01':
      return x01Section(mine as Mine<X01State>[]);
    case 'cricket':
    case 'tactics':
      return cricketSection(mine as Mine<CricketState>[]);
    case 'atc':
      return racePracticeSection(mine as Mine<PracticeState>[], 'numbers');
    case 'doubles':
      return racePracticeSection(mine as Mine<PracticeState>[], 'doubles');
    case 'bobs27':
      return totalPracticeSection(mine as Mine<PracticeState>[], true);
    case 'singles':
      return totalPracticeSection(mine as Mine<PracticeState>[], true);
    case 'shanghai':
      return [
        ...totalPracticeSection(mine as Mine<PracticeState>[], false),
        ...shanghaiExtras(mine as Mine<PracticeState>[]),
      ];
    case 'halveit':
      return totalPracticeSection(mine as Mine<PracticeState>[], false);
    case 'checkout121':
      return checkoutSection(mine as Mine<CheckoutState>[]);
    case 'randomcheckout':
      return randomSection(mine as Mine<RandomCheckoutState>[]);
    case 'score':
      return scoreSection(mine as Mine<ScoreState>[]);
    case 'killer':
      return killerSection(mine as Mine<KillerState>[]);
  }
}

/** The profile of one player from their finished matches (already filtered to the period wanted). */
export function buildProfile(playerId: string, games: readonly ProfileGame[]): Profile {
  const mineAll: (Mine<ProfileState> & { key: GameKey; result: Result })[] = [];
  for (const game of games) {
    const index = participantIndex(game.state, playerId);
    if (index < 0 || game.state.status !== 'finished') continue;
    mineAll.push({
      game,
      state: game.state,
      index,
      id: playerId,
      key: gameKey(game.state),
      result: resultOf(game.state, index),
    });
  }

  const sections: GameSection[] = GAME_ORDER.flatMap((key) => {
    const mine = mineAll.filter((m) => m.key === key);
    if (mine.length === 0) return [];
    return [
      {
        key,
        label: GAME_LABELS[key],
        played: mine.length,
        wins: mine.filter((m) => m.result === 'won').length,
        losses: mine.filter((m) => m.result === 'lost').length,
        draws: mine.filter((m) => m.result === 'draw').length,
        stats: statsFor(key, mine),
      },
    ];
  });

  const wins = mineAll.filter((m) => m.result === 'won').length;
  const losses = mineAll.filter((m) => m.result === 'lost').length;
  const draws = mineAll.filter((m) => m.result === 'draw').length;

  const rivals = new Map<string, { name: string; played: number; won: number; lost: number; drawn: number }>();
  for (const m of mineAll) {
    if (m.result === 'solo') continue;
    const winner = m.state.score.winner;
    m.state.participants.forEach((p, i) => {
      const other = p.members[0];
      if (i === m.index || p.members.length !== 1 || other === undefined) return;
      // Guests have no record; DartBot does, one per level (or custom setting), named like "DartBot 7".
      const bot = parseBotId(other.id);
      if (other.id.startsWith(GUEST_PREFIX) && bot === null) return;
      const key = bot ? `bot:${botName(bot)}` : other.id;
      const name = bot ? botName(bot) : (m.game.names[other.id] ?? '?');
      const row = rivals.get(key) ?? { name, played: 0, won: 0, lost: 0, drawn: 0 };
      row.played += 1;
      row.name = name;
      if (m.result === 'draw') row.drawn += 1;
      else if (winner === m.index) row.won += 1;
      else if (winner === i) row.lost += 1;
      rivals.set(key, row);
    });
  }
  const headToHead = [...rivals.entries()]
    .map(([opponentId, r]) => ({ opponentId, ...r }))
    .sort((a, b) => b.played - a.played || a.name.localeCompare(b.name));

  const competitive = wins + losses + draws;
  return {
    played: mineAll.length,
    wins,
    losses,
    draws,
    winRate: ratio(wins, competitive, 100),
    sections,
    headToHead,
  };
}
