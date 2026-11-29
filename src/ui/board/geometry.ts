import { type Dart, RADIUS, SEGMENT_DEGREES, SEGMENT_ORDER } from '../../engine';

/** Everything is drawn in millimetres from the board centre. y points down in the drawing, up in the engine. */
export const VIEW = 205; // half-width of the drawing, so the numbers outside the double ring fit

/** A point at radius r (mm) and clockwise angle a (degrees from the top), in drawing coordinates. */
export function polar(r: number, a: number): { x: number; y: number } {
  const rad = (a * Math.PI) / 180;
  return { x: r * Math.sin(rad), y: -r * Math.cos(rad) };
}

const f = (n: number): string => n.toFixed(2);

/** The area between two radii and two angles, as an SVG path. */
export function sector(r1: number, r2: number, a1: number, a2: number): string {
  const p = (r: number, a: number) => `${f(polar(r, a).x)} ${f(polar(r, a).y)}`;
  return `M ${p(r2, a1)} A ${r2} ${r2} 0 0 1 ${p(r2, a2)} L ${p(r1, a2)} A ${r1} ${r1} 0 0 0 ${p(r1, a1)} Z`;
}

export const RINGS = [
  { name: 'single-inner', from: RADIUS.outerBull, to: RADIUS.trebleInner },
  { name: 'treble', from: RADIUS.trebleInner, to: RADIUS.trebleOuter },
  { name: 'single-outer', from: RADIUS.trebleOuter, to: RADIUS.doubleInner },
  { name: 'double', from: RADIUS.doubleInner, to: RADIUS.doubleOuter },
] as const;

/** Where a wedge starts and ends (degrees clockwise from the top). */
export function wedge(i: number): [number, number] {
  return [i * SEGMENT_DEGREES - SEGMENT_DEGREES / 2, i * SEGMENT_DEGREES + SEGMENT_DEGREES / 2];
}

/** The outline of the area a dart would have to land in (for the checkout hint). Empty for a miss. */
export function targetOutline(d: Dart): string[] {
  if (d.multiplier === 0) return [];
  if (d.segment === 25) {
    const c = (r: number) => `M ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 Z`;
    return d.multiplier === 2 ? [c(RADIUS.bull)] : [`${c(RADIUS.outerBull)} ${c(RADIUS.bull)}`];
  }
  const i = SEGMENT_ORDER.indexOf(d.segment as never);
  if (i < 0) return [];
  const [a1, a2] = wedge(i);
  if (d.multiplier === 3) return [sector(RADIUS.trebleInner, RADIUS.trebleOuter, a1, a2)];
  if (d.multiplier === 2) return [sector(RADIUS.doubleInner, RADIUS.doubleOuter, a1, a2)];
  return [sector(RADIUS.outerBull, RADIUS.trebleInner, a1, a2), sector(RADIUS.trebleOuter, RADIUS.doubleInner, a1, a2)];
}
