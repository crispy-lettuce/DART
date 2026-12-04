import { type Dart, BULL, MISS, type NumberSegment, double, single, treble } from '../core/dart';
import { type Rng } from '../core/rng';
import { type CricketState, closedByAll, hintsCricket } from '../cricket/game';
import { type PracticeState, hintsPractice } from '../practice/game';
import { type RandomCheckoutState, hintsRandomCheckout } from '../practice/randomcheckout';
import { chooseAim } from './aim';
import { botScatter } from './levels';
import { botThrow } from './sim';
import type { BotSpec } from './spec';
import type { BotMove } from './x01';

const BULLSEYE: Dart = { segment: BULL, multiplier: 2 };
const OUTER: Dart = { segment: BULL, multiplier: 1 };

/** A number's treble (or the bull for 25): where a player aims to put the most marks on it. */
function heaviest(n: number): Dart {
  return n === BULL ? BULLSEYE : treble(n as NumberSegment);
}

const dart = (aim: Dart, spec: BotSpec, rng: Rng): BotMove => ({
  kind: 'dart',
  dart: botThrow(aim, botScatter(spec), rng),
});

/**
 * Where a bot aims in Cricket or Tactics (R10): it closes the highest number it hasn't closed, the
 * bull last; but when it is behind on points (ahead, in Cut-throat), it scores on the highest number
 * it has closed that an opponent still has open.
 */
export function cricketAim(state: CricketState, me: number): Dart {
  const mine = state.marks[me] ?? [];
  const points = state.points[me] ?? 0;
  const others = state.points.filter((_, i) => i !== me);
  const scoring = state.settings.scoring;
  const behind =
    others.length > 0 &&
    ((scoring === 'standard' && points < Math.max(...others)) ||
      (scoring === 'cutthroat' && points > Math.min(...others)));
  const value = (n: number) => (n === BULL ? 25 : n);
  const byValue = (a: number, b: number) => value(b) - value(a);
  const live = state.targets.map((n, t) => ({ n, t })).filter(({ t }) => !closedByAll(state, t));
  const scorable = live.filter(({ t }) => (mine[t] ?? 0) >= 3).map(({ n }) => n);
  const open = live.filter(({ t }) => (mine[t] ?? 0) < 3).map(({ n }) => n);
  if (scoring !== 'noscore' && (behind || open.length === 0) && scorable.length > 0) {
    return heaviest([...scorable].sort(byValue)[0] as number);
  }
  // Close the highest number first; the bull is left until last.
  const numbers = open.filter((n) => n !== BULL).sort(byValue);
  if (numbers.length > 0) return heaviest(numbers[0] as number);
  if (open.includes(BULL)) return BULLSEYE;
  return treble(20);
}

/** The next thing a bot does in a Cricket or Tactics match whose turn it is. */
export function botMoveCricket(state: CricketState, spec: BotSpec, rng: Rng): BotMove | null {
  const hints = hintsCricket(state);
  if (!hints) return null;
  if (hints.dartsLeft === 0) return { kind: 'submit' };
  return dart(cricketAim(state, hints.participant), spec, rng);
}

/** Where a bot aims in a practice game it can play, for the target it is on. */
export function practiceAim(
  state: PracticeState,
  target: number,
  visit: readonly { dart: Dart; hit: boolean }[],
): Dart {
  switch (state.kind) {
    case 'atc': {
      const ring = state.settings.ring;
      if (target === BULL) return ring === 'singles' ? OUTER : BULLSEYE;
      const n = target as NumberSegment;
      if (ring === 'doubles') return double(n);
      if (ring === 'trebles' || (ring === 'any' && state.settings.moveOn)) return treble(n);
      return single(n);
    }
    case 'bobs27':
    case 'doubles':
      return target === BULL ? BULLSEYE : double(target as NumberSegment);
    case 'shanghai': {
      // Go for the treble; with a single and a double (or two of the three) already in, go for what is missing.
      const n = target as NumberSegment;
      const got = new Set(visit.filter((d) => d.hit).map((d) => d.dart.multiplier));
      if (got.size === 2) return [single(n), double(n), treble(n)].find((d) => !got.has(d.multiplier)) ?? treble(n);
      return treble(n);
    }
    default:
      return target === BULL ? BULLSEYE : treble(target as NumberSegment);
  }
}

/** The practice games DartBot plays (docs/SPEC.md → DartBot). */
export const BOT_PRACTICE_GAMES = ['atc', 'bobs27', 'shanghai'] as const;

/** The next thing a bot does in Around the Clock, Bob's 27 or Shanghai when it is its turn. */
export function botMovePractice(state: PracticeState, spec: BotSpec, rng: Rng): BotMove | null {
  const hints = hintsPractice(state);
  if (!hints) return null;
  if (hints.dartsLeft === 0) return { kind: 'submit' };
  if (hints.aim === null) return dart(MISS, spec, rng);
  return dart(practiceAim(state, hints.aim, hints.darts), spec, rng);
}

/** The next thing a bot does in Random Checkout: the X01 strategy on the finish it was dealt. */
export function botMoveRandomCheckout(state: RandomCheckoutState, spec: BotSpec, rng: Rng): BotMove | null {
  const hints = hintsRandomCheckout(state);
  if (!hints) return null;
  if (hints.dartsLeft === 0) return { kind: 'submit' };
  const aim = chooseAim({
    left: hints.remaining,
    dartsLeft: Math.min(hints.dartsLeft, hints.attemptDartsLeft),
    opened: true,
    startRule: 'straight',
    finishRule: 'double',
  });
  return dart(aim, spec, rng);
}
