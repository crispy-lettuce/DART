/**
 * Keeps docs/RULES-VERIFICATION.md honest: every test it cites by [ID] must exist, and the
 * worked examples marked [V1] to [V4] are checked here.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseDart } from '../../src/engine/core/dart';
import type { GameEvent } from '../../src/engine/core/events';
import { type CricketSettings, cricketStats, replayCricket } from '../../src/engine';
import { Script, players } from '../../src/engine/test-utils';
import { x01Stats } from '../../src/engine/x01/stats';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.test.ts') ? [p] : [];
  });

describe('docs/RULES-VERIFICATION.md', () => {
  test('every test it cites by [ID] exists', () => {
    const doc = readFileSync('docs/RULES-VERIFICATION.md', 'utf8');
    const cited = new Set([...doc.matchAll(/`\[([A-Z]+\d*|121)\]`/g)].map((m) => m[1] as string));
    expect(cited.size).toBeGreaterThan(20);
    const titles = files('src').flatMap((f) => [
      ...readFileSync(f, 'utf8').matchAll(/test\(\s*['"`]\[([A-Za-z0-9]+)\]/g),
    ]);
    const known = new Set(
      [
        ...titles,
        ...files('tests/unit').flatMap((f) => [
          ...readFileSync(f, 'utf8').matchAll(/test\(\s*['"`]\[([A-Za-z0-9]+)\]/g),
        ]),
      ].map((m) => m[1]),
    );
    const missing = [...cited].filter((id) => !known.has(id));
    expect(missing).toEqual([]);
  });

  test('[V1] two visits of 100 and 60 in six darts: average 80.00', () => {
    const s = new Script({ participants: players('A'), startScore: 301 }).darts('T20 S20 S20 / T20 M M /').state();
    const st = x01Stats(s).participants[0]!;
    expect(st).toMatchObject({ points: 160, darts: 6 });
    expect(st.average?.toFixed(2)).toBe('80.00');
  });

  test('[V2] a bust scores 0 but its darts count: 180, 100, then a bust on the first dart → 280 points in 7 darts, average 120.00', () => {
    const s = new Script({ participants: players('A'), startScore: 301 })
      .darts('T20 T20 T20 / T20 S20 S20 / T20 /')
      .state();
    const st = x01Stats(s).participants[0]!;
    expect(s.remaining[0]).toBe(21);
    expect(st).toMatchObject({ points: 280, darts: 7 });
    expect(st.average?.toFixed(2)).toBe('120.00');
  });

  test('[V3] first 9 average uses only the first nine darts of the leg: 478 in 9 darts is 159.33; the whole leg is 119.75', () => {
    const s = new Script({ participants: players('A') })
      .darts('T20 T20 T20 / T20 T20 T20 / T20 T19 S1 / S1 M M /')
      .state();
    const st = x01Stats(s).participants[0]!;
    expect(st.first9Average?.toFixed(2)).toBe('159.33');
    expect(st.average?.toFixed(2)).toBe('119.75');
  });

  test('[V4] Cricket marks per round counts extra marks that scored nothing: T20 T20 T19 is 9 marks in 3 darts, MPR 9.00', () => {
    const log: GameEvent<CricketSettings>[] = [
      {
        kind: 'start',
        seq: 1,
        settings: {
          variant: 'cricket',
          scoring: 'noscore',
          format: { legs: { kind: 'bestOf', n: 1 } },
          firstStarter: { kind: 'chosen', index: 0 },
        },
        participants: players('A', 'B'),
      },
      ...['T20', 'T20', 'T19'].map((d, i) => ({ kind: 'dart' as const, seq: 2 + i, dart: parseDart(d) })),
      { kind: 'submit', seq: 5 },
    ];
    const r = replayCricket(log);
    expect(r.rejected).toEqual([]);
    const a = cricketStats(r.state).participants[0]!;
    expect(a).toMatchObject({ marks: 9, darts: 3 });
    expect(a.mpr).toBe(9);
  });
});
