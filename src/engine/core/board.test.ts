import { describe, expect, test } from 'vitest';
import { RADIUS, SEGMENT_ORDER, aimPoint, angleOf, dartFromPoint, segmentAngle, segmentAtAngle } from './board';
import { ALL_DARTS, label, sameTarget } from './dart';

/** Point at a radius (mm) and a clockwise angle from the top (degrees). */
const at = (r: number, deg: number) => {
  const rad = (deg * Math.PI) / 180;
  return { x: r * Math.sin(rad), y: r * Math.cos(rad) };
};
const hit = (r: number, deg: number) => {
  const p = at(r, deg);
  return label(dartFromPoint(p.x, p.y));
};
const EPS = 1e-6;

describe('board geometry', () => {
  test('rings, either side of every wire', () => {
    expect(hit(0, 0)).toBe('BULL');
    expect(hit(RADIUS.bull, 0)).toBe('BULL');
    expect(hit(RADIUS.bull + EPS, 0)).toBe('25');
    expect(hit(RADIUS.outerBull, 0)).toBe('25');
    expect(hit(RADIUS.outerBull + EPS, 0)).toBe('S20');
    expect(hit(RADIUS.trebleInner, 0)).toBe('S20');
    expect(hit(RADIUS.trebleInner + EPS, 0)).toBe('T20');
    expect(hit(RADIUS.trebleOuter, 0)).toBe('T20');
    expect(hit(RADIUS.trebleOuter + EPS, 0)).toBe('S20');
    expect(hit(RADIUS.doubleInner, 0)).toBe('S20');
    expect(hit(RADIUS.doubleInner + EPS, 0)).toBe('D20');
    expect(hit(RADIUS.doubleOuter, 0)).toBe('D20');
    expect(hit(RADIUS.doubleOuter + EPS, 0)).toBe('M');
  });

  test('segments either side of every wedge wire, clockwise from 20 at the top', () => {
    for (let i = 0; i < 20; i++) {
      const wire = i * 18 + 9;
      const before = SEGMENT_ORDER[i];
      const after = SEGMENT_ORDER[(i + 1) % 20];
      expect(hit(130, wire - 0.01)).toBe(`S${before}`);
      expect(hit(130, wire + 0.01)).toBe(`S${after}`);
      expect(hit(130, wire)).toBe(`S${after}`); // on the wire: next wedge clockwise
    }
  });

  test('a full turn in 1° steps lands in the right wedge at every ring', () => {
    for (let deg = 0; deg < 360; deg++) {
      const n = SEGMENT_ORDER[Math.floor(((deg + 9) % 360) / 18)];
      expect(hit(50, deg)).toBe(`S${n}`);
      expect(hit(103, deg)).toBe(`T${n}`);
      expect(hit(166, deg)).toBe(`D${n}`);
    }
  });

  test('angles', () => {
    expect(angleOf(0, 1)).toBe(0);
    expect(angleOf(1, 0)).toBe(90);
    expect(angleOf(0, -1)).toBe(180);
    expect(angleOf(-1, 0)).toBe(270);
    expect(segmentAtAngle(-5)).toBe(20);
    expect(segmentAtAngle(725)).toBe(20);
    expect(segmentAngle(6)).toBe(90);
    expect(segmentAngle(3)).toBe(180);
  });

  test('the dart keeps where it landed', () => {
    expect(dartFromPoint(3, -4)).toMatchObject({ x: 3, y: -4 });
  });

  test('every aim point is inside its own target', () => {
    for (const d of ALL_DARTS) {
      const p = aimPoint(d);
      expect(sameTarget(dartFromPoint(p.x, p.y), d)).toBe(true);
    }
  });
});
