import { type Dart, BULL, score as dartScore } from '../core/dart';
import { createRng } from '../core/rng';
import type { FirstStarter } from '../x01/rules';

/** The practice games that share one session engine. */
export type PracticeType = 'atc' | 'doubles' | 'bobs27' | 'singles' | 'shanghai' | 'halveit';

/** Practice games played a target at a time, three darts each, adding to a total. */
export const isRoundsGame = (kind: PracticeType): boolean =>
  kind === 'bobs27' || kind === 'singles' || kind === 'shanghai' || kind === 'halveit';

export type AtcRing = 'any' | 'singles' | 'doubles' | 'trebles';

export interface AtcSettings {
  /** Which ring counts as a hit. */
  readonly ring: AtcRing;
  /** Marks a target needs (1 to 3) before you move on. */
  readonly hitsNeeded: 1 | 2 | 3;
  /** A double counts as 2 marks and a treble as 3 (the outer bull 1, the bull 2). Extra marks carry on to the next targets. */
  readonly moveOn: boolean;
  readonly bull: boolean;
  readonly firstStarter: FirstStarter;
}

export interface DoublesSettings {
  /** The doubles to work through: 1 to 20, and 25 for the bull. */
  readonly targets: readonly number[];
  readonly order: 'ascending' | 'random';
  readonly firstStarter: FirstStarter;
}

export interface BobsSettings {
  /** The standard rule: a total below zero ends your game. Off: play on in the red. */
  readonly endBelowZero: boolean;
  readonly firstStarter: FirstStarter;
}

export interface SinglesSettings {
  readonly order: 'ascending' | 'random';
  readonly bull: boolean;
  readonly firstStarter: FirstStarter;
}

export interface ShanghaiSettings {
  /** Rounds 1 to 7, or 1 to 20. */
  readonly rounds: 7 | 20;
  /** A single, a double and a treble of the round's number in one visit wins outright. */
  readonly shanghaiWins: boolean;
  readonly firstStarter: FirstStarter;
}

/** Halve It targets: the numbers 1 to 20, the bull (25), "any double" and "any treble". */
export const ANY_DOUBLE = 101;
export const ANY_TREBLE = 102;

export interface HalveItSettings {
  /** The targets, one round each, in order. */
  readonly targets: readonly number[];
  /** The total everyone starts on. */
  readonly start: number;
  readonly firstStarter: FirstStarter;
}

export const HALVE_IT_STANDARD: readonly number[] = Object.freeze([
  20,
  16,
  ANY_DOUBLE,
  17,
  18,
  ANY_TREBLE,
  19,
  15,
  BULL,
]);
export const HALVE_IT_MAX_TARGETS = 30;

export type PracticeSettings =
  AtcSettings | DoublesSettings | BobsSettings | SinglesSettings | ShanghaiSettings | HalveItSettings;

export const BOBS_START = 27;
export const ALL_DOUBLES: readonly number[] = Object.freeze([...Array.from({ length: 20 }, (_, i) => i + 1), BULL]);

const validTarget = (n: number): boolean => Number.isInteger(n) && ((n >= 1 && n <= 20) || n === BULL);

export function validatePracticeSettings(kind: PracticeType, s: PracticeSettings, participantCount: number): string[] {
  const errors: string[] = [];
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  if (kind === 'atc') {
    const a = s as AtcSettings;
    if (!['any', 'singles', 'doubles', 'trebles'].includes(a.ring)) errors.push('Unknown ring');
    if (![1, 2, 3].includes(a.hitsNeeded)) errors.push('Hits needed must be 1, 2 or 3');
  } else if (kind === 'singles') {
    if ((s as SinglesSettings).order !== 'ascending' && (s as SinglesSettings).order !== 'random')
      errors.push('Unknown order');
  } else if (kind === 'shanghai') {
    if (![7, 20].includes((s as ShanghaiSettings).rounds)) errors.push('Rounds is 7 or 20');
  } else if (kind === 'halveit') {
    const h = s as HalveItSettings;
    if (h.targets.length === 0) errors.push('Choose at least one target');
    if (h.targets.length > HALVE_IT_MAX_TARGETS) errors.push(`At most ${HALVE_IT_MAX_TARGETS} targets`);
    if (!h.targets.every((t) => validTarget(t) || t === ANY_DOUBLE || t === ANY_TREBLE)) errors.push('Unknown target');
    if (!Number.isInteger(h.start) || h.start < 0 || h.start > 999) errors.push('The start total is 0 to 999');
  } else if (kind === 'doubles') {
    const d = s as DoublesSettings;
    if (d.targets.length === 0) errors.push('Choose at least one double');
    if (!d.targets.every(validTarget)) errors.push('Doubles are 1 to 20, and the bull');
    if (new Set(d.targets).size !== d.targets.length) errors.push('Each double only once');
    if (d.order !== 'ascending' && d.order !== 'random') errors.push('Unknown order');
  }
  return errors;
}

/** The targets of a game, in the order they are played. `seed` shuffles Doubles training's random order. */
export function sequenceFor(kind: PracticeType, s: PracticeSettings, seed = 0): readonly number[] {
  if (kind === 'atc') {
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
    return (s as AtcSettings).bull ? [...nums, BULL] : nums;
  }
  if (kind === 'bobs27') return ALL_DOUBLES;
  if (kind === 'shanghai') return Array.from({ length: (s as ShanghaiSettings).rounds }, (_, i) => i + 1);
  if (kind === 'halveit') return (s as HalveItSettings).targets;
  if (kind === 'singles') {
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
    const all = (s as SinglesSettings).bull ? [...nums, BULL] : nums;
    return (s as SinglesSettings).order === 'ascending' ? all : shuffle(all, seed);
  }
  const d = s as DoublesSettings;
  const sorted = [...d.targets].sort((a, b) => a - b);
  return d.order === 'ascending' ? sorted : shuffle(sorted, seed);
}

/** A seeded shuffle: the same seed gives the same order. */
function shuffle(items: readonly number[], seed: number): number[] {
  const out = [...items];
  const rng = createRng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/** Does this dart hit the target? ATC depends on the ring; doubles games need the double (the bull is 50). */
export function isHit(kind: PracticeType, s: PracticeSettings, aim: number, d: Dart): boolean {
  if (d.multiplier === 0) return false;
  if (kind === 'halveit' && (aim === ANY_DOUBLE || aim === ANY_TREBLE)) {
    return d.multiplier === (aim === ANY_DOUBLE ? 2 : 3) && d.segment !== 0;
  }
  if (d.segment !== aim) return false;
  if (kind === 'singles' || kind === 'shanghai' || kind === 'halveit') return true;
  if (kind !== 'atc') return d.multiplier === 2;
  const ring = (s as AtcSettings).ring;
  if (aim === BULL) {
    if (ring === 'singles') return d.multiplier === 1;
    if (ring === 'doubles') return d.multiplier === 2;
    return true; // any, or trebles (there is no treble bull: either bull counts)
  }
  if (ring === 'any') return true;
  return d.multiplier === (ring === 'singles' ? 1 : ring === 'doubles' ? 2 : 3);
}

/** Marks a hit is worth in Around the Clock. */
export function marksFor(s: AtcSettings, d: Dart): number {
  return s.moveOn ? d.multiplier : 1;
}

/** Points a double is worth in Bob's 27: twice its number, and 50 for the bull. */
export const doubleValue = (aim: number): number => (aim === BULL ? 50 : aim * 2);

/** What a hit dart is worth in the games that add to a total (not Bob's 27, which is worth its double). */
export function hitPoints(kind: PracticeType, aim: number, d: Dart): number {
  if (kind === 'bobs27') return doubleValue(aim);
  if (kind === 'singles') return d.multiplier;
  if (kind === 'shanghai') return d.segment * d.multiplier;
  return dartScore(d);
}

/** What a visit adds to the total (negative when it takes away): the darts as thrown, in a game of this kind. */
export function visitDelta(
  kind: PracticeType,
  aim: number,
  darts: readonly { readonly dart: Dart; readonly hit: boolean }[],
  total: number,
): number {
  const hits = darts.filter((d) => d.hit);
  if (kind === 'bobs27') return hits.length > 0 ? hits.length * doubleValue(aim) : -doubleValue(aim);
  const gained = hits.reduce((n, d) => n + hitPoints(kind, aim, d.dart), 0);
  if (kind === 'halveit' && hits.length === 0) return Math.floor(total / 2) - total;
  return gained;
}

/** A single, a double and a treble of the round's number: a Shanghai. */
export function isShanghai(darts: readonly { readonly dart: Dart; readonly hit: boolean }[]): boolean {
  const seen = new Set(darts.filter((d) => d.hit).map((d) => d.dart.multiplier));
  return seen.has(1) && seen.has(2) && seen.has(3);
}

/** The total a game starts on: 27 in Bob's 27, the chosen start in Halve It, otherwise nothing. */
export function startTotal(kind: PracticeType, s: PracticeSettings): number {
  if (kind === 'bobs27') return BOBS_START;
  return kind === 'halveit' ? (s as HalveItSettings).start : 0;
}

export function describePractice(kind: PracticeType, s: PracticeSettings): string {
  if (kind === 'bobs27') return "Bob's 27";
  if (kind === 'singles') {
    const g = s as SinglesSettings;
    return `Singles training${g.order === 'random' ? ' · random order' : ''}${g.bull ? '' : ' · no bull'}`;
  }
  if (kind === 'shanghai') {
    const g = s as ShanghaiSettings;
    return `Shanghai · ${g.rounds} rounds${g.shanghaiWins ? '' : ' · no instant win'}`;
  }
  if (kind === 'halveit') {
    const g = s as HalveItSettings;
    const std = g.targets.length === HALVE_IT_STANDARD.length && g.targets.every((t, i) => t === HALVE_IT_STANDARD[i]);
    return `Halve It · ${std ? 'standard list' : `${g.targets.length} targets`}${g.start === 40 ? '' : ` · start ${g.start}`}`;
  }
  if (kind === 'doubles') {
    const d = s as DoublesSettings;
    const all = d.targets.length >= ALL_DOUBLES.length - 1;
    return `Doubles training · ${all ? 'all doubles' : `${d.targets.length} double${d.targets.length === 1 ? '' : 's'}`}${d.order === 'random' ? ' · random order' : ''}`;
  }
  const a = s as AtcSettings;
  const ring = { any: 'any ring', singles: 'singles', doubles: 'doubles', trebles: 'trebles' }[a.ring];
  return `Around the Clock · ${ring}${a.hitsNeeded > 1 ? ` · ${a.hitsNeeded} hits` : ''}${a.moveOn ? ' · move on' : ''}`;
}

export const PRACTICE_NAMES: Record<PracticeType, string> = {
  atc: 'Around the Clock',
  doubles: 'Doubles training',
  bobs27: "Bob's 27",
  singles: 'Singles training',
  shanghai: 'Shanghai',
  halveit: 'Halve It',
};
