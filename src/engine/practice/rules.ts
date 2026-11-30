import { type Dart, BULL } from '../core/dart';
import { createRng } from '../core/rng';
import type { FirstStarter } from '../x01/rules';

/** The practice games that share one session engine. */
export type PracticeType = 'atc' | 'doubles' | 'bobs27';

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

export type PracticeSettings = AtcSettings | DoublesSettings | BobsSettings;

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
  const d = s as DoublesSettings;
  const sorted = [...d.targets].sort((a, b) => a - b);
  if (d.order === 'ascending') return sorted;
  const rng = createRng(seed);
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [sorted[i], sorted[j]] = [sorted[j] as number, sorted[i] as number];
  }
  return sorted;
}

/** Does this dart hit the target? ATC depends on the ring; doubles games need the double (the bull is 50). */
export function isHit(kind: PracticeType, s: PracticeSettings, aim: number, d: Dart): boolean {
  if (d.multiplier === 0 || d.segment !== aim) return false;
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

export function describePractice(kind: PracticeType, s: PracticeSettings): string {
  if (kind === 'bobs27') return "Bob's 27";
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
};
