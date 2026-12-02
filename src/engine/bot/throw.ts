import { type Dart } from '../core/dart';
import { aimPoint, dartFromPoint } from '../core/board';
import type { Rng } from '../core/rng';

/** A standard normal number (Box-Muller) from the generator. */
export function gaussian(rng: Rng): number {
  const u = 1 - rng.next(); // (0, 1], so the logarithm is finite
  const v = rng.next();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * One dart thrown at `target` by a player whose darts land with a spread of `sigma` mm (the
 * standard deviation in each direction): the point is the middle of the target plus random scatter,
 * and the dart is whatever is on the board there. The position is kept on the dart.
 */
export function throwDart(target: Dart, sigma: number, rng: Rng): Dart {
  const at = aimPoint(target);
  return dartFromPoint(at.x + gaussian(rng) * sigma, at.y + gaussian(rng) * sigma);
}
