import { describe, expect, test } from 'vitest';
import { lensPosition } from './BoardPad';

describe('magnifier position', () => {
  test('sits above the finger, centred, even over the score area', () => {
    expect(lensPosition({ cx: 200, cy: 600, vw: 412 })).toEqual({ left: 134, top: 428 });
    // Near the top of the board on a phone there is still room above (over the score).
    expect(lensPosition({ cx: 200, cy: 420, vw: 412 })).toEqual({ left: 134, top: 248 });
  });

  test('stays on screen at the sides', () => {
    expect(lensPosition({ cx: 10, cy: 600, vw: 412 }).left).toBe(4);
    expect(lensPosition({ cx: 405, cy: 600, vw: 412 }).left).toBe(412 - 132 - 4);
  });

  test('with no room above, it goes beside the finger, never below', () => {
    const p = lensPosition({ cx: 200, cy: 100, vw: 1180 });
    expect(p).toEqual({ left: 248, top: 34 });
    expect(p.top + 132).toBeLessThanOrEqual(100 + 132 / 2); // not under the fingertip's lower side
    // Near the right edge it goes to the left of the finger instead.
    expect(lensPosition({ cx: 1150, cy: 100, vw: 1180 }).left).toBe(1150 - 48 - 132);
  });
});
