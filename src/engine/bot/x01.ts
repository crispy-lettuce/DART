import { type Dart } from '../core/dart';
import { type Rng } from '../core/rng';
import { type X01State, hintsX01 } from '../x01/game';
import { chooseAim } from './aim';
import { botScatter } from './levels';
import { botThrow } from './sim';
import { type BotSpec } from './spec';

/** What a bot does next in an X01 match whose turn it is. */
export type BotMove = { readonly kind: 'dart'; readonly dart: Dart } | { readonly kind: 'submit' };

/**
 * The next thing a bot does in the visit in progress: throw the next dart, or Submit once the visit
 * is over (three darts, a bust, or a finish). The dart is thrown with the bot's own scatter, so the
 * move is only as repeatable as the generator passed in.
 */
export function botMoveX01(state: X01State, spec: BotSpec, rng: Rng): BotMove | null {
  const hints = hintsX01(state);
  if (!hints) return null;
  if (hints.dartsLeft === 0) return { kind: 'submit' };
  const opened = state.pending ? state.pending.opened : (state.opened[state.turn] ?? false);
  const aim = chooseAim({
    left: hints.remaining,
    dartsLeft: hints.dartsLeft,
    opened,
    startRule: state.settings.startRule,
    finishRule: state.settings.finishRule,
  });
  return { kind: 'dart', dart: botThrow(aim, botScatter(spec), rng) };
}
