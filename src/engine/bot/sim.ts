import { type Dart, score } from '../core/dart';
import { type Rng } from '../core/rng';
import { type FinishRule, type StartRule, isBustLeave, isFinishingDart, isOpeningDart } from '../x01/rules';
import { chooseAim, isDoubleAim } from './aim';
import { throwDart } from './throw';

/** How a bot's darts land: `sigma` mm of scatter for most darts, `sigmaDouble` for darts at a double. */
export interface Scatter {
  readonly sigma: number;
  readonly sigmaDouble: number;
}

export interface LegRules {
  readonly startScore: number;
  readonly startRule: StartRule;
  readonly finishRule: FinishRule;
}

export const STANDARD_LEG: LegRules = { startScore: 501, startRule: 'straight', finishRule: 'double' };

/** The dart a bot throws at `aim`: scattered by its spread (a different one at a double). */
export function botThrow(aim: Dart, scatter: Scatter, rng: Rng): Dart {
  return throwDart(aim, isDoubleAim(aim) ? scatter.sigmaDouble : scatter.sigma, rng);
}

export interface LegResult {
  /** Darts thrown, counting a bust as three (as the app does). */
  readonly darts: number;
  /** Points scored in visits that did not bust. */
  readonly points: number;
  readonly finished: boolean;
  /** Visits ended by a bust. */
  readonly busts: number;
  /** Darts thrown with the score left a one-dart finish, and how many of them finished. */
  readonly attempts: number;
  readonly checkouts: number;
}

/**
 * One leg thrown by a bot alone, with the app's rules for opening, busting and finishing. Used to
 * calibrate the levels. A leg that has not finished after `maxVisits` visits is cut off.
 */
export function simulateLeg(
  scatter: Scatter,
  rng: Rng,
  rules: LegRules = STANDARD_LEG,
  maxVisits = 80,
  /** If given, every visit's darts are added to it, in order (for checking against the real rules engine). */
  trace?: Dart[][],
): LegResult {
  let left = rules.startScore;
  let opened = rules.startRule === 'straight';
  let darts = 0;
  let points = 0;
  let busts = 0;
  let attempts = 0;
  let checkouts = 0;
  for (let visit = 0; visit < maxVisits; visit++) {
    const startLeft = left;
    const startOpened = opened;
    let busted = false;
    let visitPoints = 0;
    let n = 0;
    const thrown: Dart[] = [];
    if (trace) trace.push(thrown);
    for (; n < 3; n++) {
      const aim = chooseAim({
        left,
        dartsLeft: 3 - n,
        opened,
        startRule: rules.startRule,
        finishRule: rules.finishRule,
      });
      const d = botThrow(aim, scatter, rng);
      thrown.push(d);
      const oneDart =
        opened &&
        rules.finishRule !== 'straight' &&
        (left === 50 ||
          (left >= 2 && left <= 40 && left % 2 === 0) ||
          (rules.finishRule === 'master' && left <= 60 && left % 3 === 0 && left >= 3));
      if (oneDart) attempts++;
      if (!opened) {
        if (!isOpeningDart(d, rules.startRule)) continue;
        opened = true;
      }
      const s = score(d);
      const after = left - s;
      if (after === 0 && isFinishingDart(d, rules.finishRule)) {
        if (oneDart) checkouts++;
        points += visitPoints + s;
        return { darts: darts + n + 1, points, finished: true, busts, attempts, checkouts };
      }
      if (after === 0 || isBustLeave(after, rules.finishRule)) {
        busted = true;
        break;
      }
      left = after;
      visitPoints += s;
    }
    darts += 3;
    if (busted) {
      left = startLeft;
      opened = startOpened;
      busts++;
    } else {
      points += visitPoints;
    }
  }
  return { darts, points, finished: false, busts, attempts, checkouts };
}
