import { type Dart, type NumberSegment, BULL, MISS } from './dart';

/**
 * Board geometry in millimetres, measured from the centre (the spec's DartBot sizes).
 * Coordinates: x to the right, y up. Angles: degrees clockwise from straight up.
 */
export const RADIUS = Object.freeze({
  bull: 6.35,
  outerBull: 15.9,
  trebleInner: 99,
  trebleOuter: 107,
  doubleInner: 162,
  doubleOuter: 170,
});

/** Numbers clockwise from the top. */
export const SEGMENT_ORDER: readonly NumberSegment[] = Object.freeze([
  20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5,
]);

export const SEGMENT_DEGREES = 18;

/** Clockwise angle from straight up, in [0, 360). */
export function angleOf(x: number, y: number): number {
  const deg = (Math.atan2(x, y) * 180) / Math.PI;
  return deg < 0 ? deg + 360 : deg;
}

/** The number whose wedge contains this angle. A point exactly on a wire goes to the next wedge clockwise. */
export function segmentAtAngle(angle: number): NumberSegment {
  const a = ((angle % 360) + 360) % 360;
  const index = Math.floor((a + SEGMENT_DEGREES / 2) / SEGMENT_DEGREES) % 20;
  return SEGMENT_ORDER[index] as NumberSegment;
}

/**
 * Which dart a point on the board is. A point exactly on a ring wire counts as the
 * area inside that wire (e.g. a radius of exactly 170 is still a double).
 */
export function dartFromPoint(x: number, y: number): Dart {
  const r = Math.hypot(x, y);
  const at = { x, y };
  if (r <= RADIUS.bull) return { segment: BULL, multiplier: 2, ...at };
  if (r <= RADIUS.outerBull) return { segment: BULL, multiplier: 1, ...at };
  if (r > RADIUS.doubleOuter) return { ...MISS, ...at };
  const segment = segmentAtAngle(angleOf(x, y));
  if (r <= RADIUS.trebleInner) return { segment, multiplier: 1, ...at };
  if (r <= RADIUS.trebleOuter) return { segment, multiplier: 3, ...at };
  if (r <= RADIUS.doubleInner) return { segment, multiplier: 1, ...at };
  return { segment, multiplier: 2, ...at };
}

/** Centre angle (clockwise from up) of a number's wedge. */
export function segmentAngle(n: NumberSegment): number {
  return SEGMENT_ORDER.indexOf(n) * SEGMENT_DEGREES;
}

/**
 * The middle of a target's area: where a player (or DartBot) aims for that dart.
 * Singles aim at the larger outer single area. A miss aims well off the board.
 */
export function aimPoint(d: Dart): { x: number; y: number } {
  if (d.multiplier === 0) return { x: 0, y: RADIUS.doubleOuter + 30 };
  if (d.segment === BULL) {
    return d.multiplier === 2 ? { x: 0, y: 0 } : { x: 0, y: (RADIUS.bull + RADIUS.outerBull) / 2 };
  }
  const r =
    d.multiplier === 3
      ? (RADIUS.trebleInner + RADIUS.trebleOuter) / 2
      : d.multiplier === 2
        ? (RADIUS.doubleInner + RADIUS.doubleOuter) / 2
        : (RADIUS.trebleOuter + RADIUS.doubleInner) / 2;
  const rad = (segmentAngle(d.segment as NumberSegment) * Math.PI) / 180;
  return { x: r * Math.sin(rad), y: r * Math.cos(rad) };
}
