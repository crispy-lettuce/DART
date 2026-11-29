import { describe, expect, test } from 'vitest';
import { parseDart } from './dart';
import type { GameEvent } from './events';
import { resolve } from './resolve';

let seq = 0;
const start: GameEvent = { kind: 'start', seq: 0, settings: {}, participants: [] };
const dart = (t: string, thrower?: string): GameEvent => ({
  kind: 'dart',
  seq: ++seq,
  dart: parseDart(t),
  ...(thrower ? { throwerPlayerId: thrower } : {}),
});
const submit = (): GameEvent => ({ kind: 'submit', seq: ++seq });
const undo = (): GameEvent => ({ kind: 'undo', seq: ++seq });
const labels = (log: GameEvent[]) =>
  resolve(log).map((e) => (e.kind === 'dart' ? `${e.dart.segment}x${e.dart.multiplier}` : e.kind));

describe('resolve()', () => {
  test('undo removes the latest dart', () => {
    seq = 0;
    expect(labels([start, dart('T20'), dart('S5'), undo()])).toEqual(['start', '20x3']);
  });

  test('undo after Submit re-opens the visit without its last dart (P10)', () => {
    seq = 0;
    expect(labels([start, dart('T20'), dart('S5'), dart('S1'), submit(), undo()])).toEqual(['start', '20x3', '5x1']);
  });

  test('repeated undo walks back one dart at a time, and stops at the start', () => {
    seq = 0;
    const log = [start, dart('T20'), submit(), dart('S5'), undo(), undo(), undo(), undo()];
    expect(labels(log)).toEqual(['start']);
  });

  test('undo also removes a keypad visit', () => {
    seq = 0;
    const log: GameEvent[] = [start, { kind: 'visit', seq: ++seq, total: 60 }, undo()];
    expect(labels(log)).toEqual(['start']);
  });

  test('undo can be undone only by entering the dart again (it is not a toggle)', () => {
    seq = 0;
    expect(labels([start, dart('T20'), undo(), dart('T20')])).toEqual(['start', '20x3']);
  });

  test('a correction replaces darts in place and keeps the thrower', () => {
    seq = 0;
    const a = dart('S20', 'A');
    const b = dart('S5', 'A');
    const c = dart('S1', 'A');
    const s = submit();
    const later = dart('T20', 'B');
    const fix: GameEvent = {
      kind: 'correction',
      seq: ++seq,
      targets: [a.seq, b.seq, c.seq],
      replacement: { darts: [parseDart('T20'), parseDart('T20')] },
    };
    const out = resolve([start, a, b, c, s, later, fix]);
    expect(out.map((e) => e.kind)).toEqual(['start', 'dart', 'dart', 'submit', 'dart']);
    const first = out[1];
    expect(first).toMatchObject({ kind: 'dart', seq: fix.seq, part: 0, throwerPlayerId: 'A' });
    expect(out[2]).toMatchObject({ seq: fix.seq, part: 1 });
    expect(out[4]).toMatchObject({ throwerPlayerId: 'B' });
  });

  test('a correction can turn darts into a keypad visit, and be corrected again by its own seq', () => {
    seq = 0;
    const a = dart('S20');
    const fix1: GameEvent = { kind: 'correction', seq: ++seq, targets: [a.seq], replacement: { total: 45 } };
    const fix2: GameEvent = { kind: 'correction', seq: ++seq, targets: [fix1.seq], replacement: { total: 60 } };
    const out = resolve([start, a, fix1, fix2]);
    expect(out).toHaveLength(2);
    expect(out[1]).toMatchObject({ kind: 'visit', total: 60, seq: fix2.seq });
  });

  test('a correction with unknown targets does nothing', () => {
    seq = 0;
    const a = dart('S20');
    const fix: GameEvent = { kind: 'correction', seq: ++seq, targets: [999], replacement: { total: 1 } };
    expect(resolve([start, a, fix])).toEqual([start, a]);
  });

  test('truncate voids everything after an event, and undo works on what is left', () => {
    seq = 0;
    const a = dart('S20');
    const log = [start, a, submit(), dart('S1'), dart('S2')];
    const t: GameEvent = { kind: 'truncate', seq: ++seq, afterSeq: a.seq };
    expect(labels([...log, t])).toEqual(['start', '20x1']);
    expect(labels([...log, t, undo()])).toEqual(['start']);
    const missing: GameEvent = { kind: 'truncate', seq: ++seq, afterSeq: 12345 };
    expect(resolve([start, a, missing])).toEqual([start, a]);
  });

  test('the log itself is never changed', () => {
    seq = 0;
    const log = [start, dart('S20'), undo()];
    const copy = JSON.stringify(log);
    resolve(log);
    expect(JSON.stringify(log)).toBe(copy);
  });

  test('sequence numbers must increase', () => {
    seq = 0;
    const a = dart('S1');
    expect(() => resolve([start, a, { ...a }])).toThrow(/seq/);
  });
});
