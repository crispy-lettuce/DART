import { describe, expect, test } from 'vitest';
import { createRng } from './rng';

describe('seeded random numbers', () => {
  test('the same seed gives the same sequence', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
    expect(a.state()).toBe(b.state());
  });

  test('values stay in range and are spread out', () => {
    const r = createRng(7);
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      counts[r.int(6)]! += 1;
    }
    for (const c of counts) expect(c).toBeGreaterThan(800);
  });

  test('a saved state resumes the sequence', () => {
    const r = createRng(1);
    r.next();
    const resumed = createRng(r.state());
    expect(resumed.next()).toBe(r.next());
  });

  test('different seeds differ', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next());
  });
});
