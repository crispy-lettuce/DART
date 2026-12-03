import { describe, expect, test } from 'vitest';
import { type Dart, parseDart } from '../core/dart';
import type { GameEvent, Participant } from '../core/events';
import { createRng } from '../core/rng';
import { replayCricket } from '../cricket/game';
import type { CricketScoring, CricketSettings } from '../cricket/rules';
import { replayPractice } from '../practice/game';
import { DEFAULT_BRACKETS, type RandomCheckoutSettings, replayRandomCheckout } from '../practice/randomcheckout';
import type { AtcSettings, PracticeSettings, PracticeType } from '../practice/rules';
import { measureCricket } from './calibrate';
import { botMoveCricket, botMovePractice, botMoveRandomCheckout, cricketAim, practiceAim } from './games';
import { LEVELS } from './levels';

const players = (...ids: string[]): Participant[] => ids.map((id) => ({ id, members: [{ id }] }));
const first = { kind: 'chosen', index: 0 } as const;
const label = (d: Dart) =>
  d.segment === 25 ? (d.multiplier === 2 ? 'BULL' : '25') : `${'_SDT'[d.multiplier]}${d.segment}`;

function log<S>(settings: S, who: Participant[], text: string): GameEvent<S>[] {
  let seq = 1;
  const out = [{ kind: 'start', seq, settings, participants: who, rules: 2 }] as unknown as GameEvent<S>[];
  for (const t of text.split(/\s+/).filter(Boolean)) {
    seq += 1;
    out.push(t === '/' ? { kind: 'submit', seq } : { kind: 'dart', seq, dart: parseDart(t) });
  }
  return out;
}

const cricket = (text: string, scoring: CricketScoring = 'standard') =>
  replayCricket(
    log<CricketSettings>(
      { variant: 'cricket', scoring, format: { legs: { kind: 'bestOf', n: 1 } }, firstStarter: first },
      players('A', 'B'),
      text,
    ),
  ).state;

describe('DartBot in Cricket (R10)', () => {
  test('[DBG1] it closes the highest number first and leaves the bull until last', () => {
    expect(label(cricketAim(cricket(''), 0))).toBe('T20');
    expect(label(cricketAim(cricket('T20'), 0))).toBe('T19');
    const allButBull = cricket('T20 T19 T18 / M M M / T17 T16 T15 / M M M /');
    expect(label(cricketAim(allButBull, 0))).toBe('BULL');
  });

  test('[DBG2] behind on points, it scores on a number it has closed that an opponent has open', () => {
    // B closes 20 and scores 60 on it; A has closed 19 but not 20, so A scores on 19 to catch up.
    const s = cricket('T19 M M / T20 T20 M /');
    expect(s.points).toEqual([0, 60]);
    expect(label(cricketAim(s, 0))).toBe('T19');
    // Not behind: it closes instead.
    expect(label(cricketAim(cricket('T19 M M /'), 1))).toBe('T20');
  });

  test('[DBG3] in Cut-throat "behind" means more points; with No score it never scores', () => {
    const cut = cricket('T20 T20 M / M M M /', 'cutthroat'); // A gave B 60
    expect(cut.points).toEqual([0, 60]);
    expect(label(cricketAim(cut, 0))).toBe('T19'); // A is ahead (fewer points): carry on closing
    expect(label(cricketAim(cut, 1))).toBe('T20'); // B is behind but has closed nothing to score on, so B closes 20
    const none = cricket('T20 M M / M M M /', 'noscore');
    expect(label(cricketAim(none, 0))).toBe('T19');
  });

  test('[DBG4] it submits when its visit is over and does nothing when the game is not on', () => {
    const rng = createRng(1);
    const spec = { kind: 'level', level: 10 } as const;
    expect(botMoveCricket(cricket('M M M'), spec, rng)).toEqual({ kind: 'submit' });
    expect(botMoveCricket(cricket('M'), spec, rng)?.kind).toBe('dart');
  });

  test('[DBG5] marks per round rise with the level and match the table', () => {
    for (const level of [1, 10, 20]) {
      const row = LEVELS[level - 1];
      const mpr = measureCricket({ kind: 'level', level }, 200, 77);
      expect(Math.abs(mpr - (row?.mpr ?? 0)), `level ${level}: ${mpr.toFixed(2)}`).toBeLessThan(0.35);
    }
    for (let i = 1; i < LEVELS.length; i++) expect((LEVELS[i]?.mpr ?? 0) > (LEVELS[i - 1]?.mpr ?? 0)).toBe(true);
  }, 60000);
});

const practice = (kind: PracticeType, settings: PracticeSettings, text: string) =>
  replayPractice(kind, log(settings, players('A', 'B'), text)).state;
const atc = (o: Partial<AtcSettings> = {}): AtcSettings => ({
  ring: 'any',
  hitsNeeded: 1,
  moveOn: false,
  bull: true,
  firstStarter: first,
  ...o,
});

describe('DartBot in practice games', () => {
  test('[DBG6] Around the Clock: the ring that counts, and the right bull', () => {
    const at = (o: Partial<AtcSettings>) => label(practiceAim(practice('atc', atc(o), ''), 1, []));
    expect(at({})).toBe('S1');
    expect(at({ moveOn: true })).toBe('T1');
    expect(at({ ring: 'doubles' })).toBe('D1');
    expect(at({ ring: 'trebles' })).toBe('T1');
    expect(at({ ring: 'singles' })).toBe('S1');
    expect(label(practiceAim(practice('atc', atc({ ring: 'singles' }), ''), 25, []))).toBe('25');
    expect(label(practiceAim(practice('atc', atc(), ''), 25, []))).toBe('BULL');
  });

  test("[DBG7] Bob's 27 aims at the double; Shanghai at the treble, then the ring it still needs", () => {
    const bobs = practice('bobs27', { endBelowZero: true, firstStarter: first }, '');
    expect(label(practiceAim(bobs, 7, []))).toBe('D7');
    expect(label(practiceAim(bobs, 25, []))).toBe('BULL');
    const sh = practice('shanghai', { rounds: 7, shanghaiWins: true, firstStarter: first }, '');
    expect(label(practiceAim(sh, 3, []))).toBe('T3');
    const got = (t: string, hit = true) => ({ dart: parseDart(t), hit });
    expect(label(practiceAim(sh, 3, [got('T3'), got('S3')]))).toBe('D3');
    expect(label(practiceAim(sh, 3, [got('D3'), got('S3')]))).toBe('T3');
  });

  test('[DBG8] a practice turn ends with Submit after three darts', () => {
    const rng = createRng(2);
    const spec = { kind: 'level', level: 15 } as const;
    const s = practice('bobs27', { endBelowZero: true, firstStarter: first }, 'M M M');
    expect(botMovePractice(s, spec, rng)).toEqual({ kind: 'submit' });
    expect(botMovePractice(practice('atc', atc(), ''), spec, rng)?.kind).toBe('dart');
  });

  test('[DBG9] Random Checkout: it aims at the finish it was dealt, then submits', () => {
    const settings: RandomCheckoutSettings = {
      brackets: DEFAULT_BRACKETS,
      order: 'easy',
      dartsPerAttempt: 3,
      mode: 'points',
      attempts: 3,
      firstStarter: first,
    };
    const rng = createRng(3);
    const spec = { kind: 'level', level: 20 } as const;
    const fresh = replayRandomCheckout(log(settings, players('A'), '')).state;
    const move = botMoveRandomCheckout(fresh, spec, rng);
    expect(move?.kind).toBe('dart');
    const full = replayRandomCheckout(log(settings, players('A'), 'M M M')).state;
    expect(botMoveRandomCheckout(full, spec, rng)).toEqual({ kind: 'submit' });
  });
});
