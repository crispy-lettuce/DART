/**
 * Re-makes the bot level table. Run `npm run calibrate:bot` (it takes a couple of minutes): it finds
 * the scatter for each level and each custom average, measures 10,000 legs per level, prints the
 * new table to paste into levels.ts, and fails if any level is more than 2 from its target.
 * Skipped in the normal test run.
 */
import { describe, expect, test } from 'vitest';
import { measureBot, measureCricket, solveSigma } from './calibrate';
import { BOT_MAX_AVERAGE, BOT_MIN_AVERAGE } from './spec';

const on = import.meta.env.VITE_CALIBRATE === '1';

describe.skipIf(!on)('calibrate DartBot', () => {
  test('levels and custom averages', () => {
    const rows: string[] = [];
    let worst = 0;
    for (let level = 1; level <= 20; level++) {
      const target = 20 + ((level - 1) * 90) / 19;
      const sigma = Math.round(solveSigma(target, 3000) * 100) / 100;
      const m = measureBot({ sigma, sigmaDouble: sigma }, 10000);
      const mpr = measureCricket({ kind: 'level', level }, 1000);
      worst = Math.max(worst, Math.abs(m.average - target));
      rows.push(
        `  { level: ${level}, target: ${target.toFixed(2)}, sigma: ${sigma}, average: ${m.average.toFixed(2)}, checkoutPct: ${m.checkoutPct.toFixed(1)}, mpr: ${mpr.toFixed(2)} },`,
      );
    }
    const anchors: string[] = [];
    for (let a = BOT_MIN_AVERAGE; a <= BOT_MAX_AVERAGE; a += 5) {
      anchors.push(`  [${a}, ${Math.round(solveSigma(a, 3000) * 100) / 100}],`);
    }
    console.log(
      `\nLEVELS\n${rows.join('\n')}\n\nAVERAGE_SCATTER\n${anchors.join('\n')}\n\nworst miss: ${worst.toFixed(2)}\n`,
    );
    expect(worst).toBeLessThan(2);
  }, 900000);
});
