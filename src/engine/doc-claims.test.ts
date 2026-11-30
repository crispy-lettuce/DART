/**
 * Checks that statements in docs/RULES-VERIFICATION.md that no other test covers are true of the
 * engines. Each test carries the [DC…] id the document cites.
 */
import { describe, expect, test } from 'vitest';
import { parseDart } from './core/dart';
import type { GameEvent, Participant } from './core/events';
import { replayCricket } from './cricket/game';
import type { CricketSettings } from './cricket/rules';
import { cricketStats } from './cricket/stats';
import { type KillerSettings, killerStats, replayKiller } from './practice/killer';
import { replayPractice } from './practice/game';
import type { PracticeSettings, ShanghaiSettings } from './practice/rules';
import { Script, players, teams } from './test-utils';
import { x01Stats } from './x01/stats';

const first = { kind: 'chosen', index: 0 } as const;
const run = <S>(settings: S, who: Participant[], text: string): GameEvent<S>[] => {
  let seq = 1;
  const log: GameEvent<S>[] = [{ kind: 'start', seq, settings, participants: who }];
  for (const t of text.split(/\s+/).filter(Boolean)) {
    seq += 1;
    log.push((t === '/' ? { kind: 'submit', seq } : { kind: 'dart', seq, dart: parseDart(t) }));
  }
  return log;
};

describe('Shanghai (SH-2)', () => {
  const settings: ShanghaiSettings = { rounds: 7, shanghaiWins: true, firstStarter: first };
  const play = (text: string) =>
    replayPractice('shanghai', run<PracticeSettings>(settings, players('A', 'B'), text)).state;
  test('[DC1] a single, a double and a treble of the round number in one visit wins; two of the three does not', () => {
    expect(play('S1 D1 T1 /').score.winner).toBe(0);
    const s = play('S1 D1 M /');
    expect(s.status).toBe('playing');
    expect(s.score.winner).toBeNull();
  });
});

describe('Killer (KI-3, KI-5, KI-6, KI-7)', () => {
  const settings = (o: Partial<KillerSettings> = {}): KillerSettings => ({
    numbers: [20, 19, 18],
    lives: 5,
    hitsToKill: 1,
    ring: 'any',
    ownNumber: 'costsLife',
    loseStatus: true,
    firstStarter: first,
    ...o,
  });
  const replay = (o: Partial<KillerSettings>, text: string) =>
    replayKiller(run(settings(o), players('A', 'B', 'C'), text)).state;

  test('[DC2] a treble on your own number as a Killer takes 3 lives and removes Killer status once; a regaining hit costs nothing', () => {
    const s = replay({}, 'T20 T20');
    expect(s.players[0]).toMatchObject({ lives: 2, killer: false });
    const again = replay({}, 'T20 T20 /  M M M /  M M M / T20');
    expect(again.players[0]).toMatchObject({ lives: 2, killer: true }); // regained, surplus hits thrown away
  });

  test('[DC3] putting yourself out is not a kill; putting out another player is', () => {
    const self = replay({ lives: 3, loseStatus: false }, 'T20 T20');
    expect(self.players[0]?.out).toBe(true);
    expect(killerStats(self)[0]?.kills).toBe(0);
    // B becomes a Killer, then takes A's last lives.
    const other = replay({ lives: 3, loseStatus: false }, 'M M M /  T19 T20 /');
    expect(other.players[0]).toMatchObject({ lives: 0, out: true });
    expect(killerStats(other)[1]?.kills).toBe(1);
  });

  test('[DC4] losing a life before becoming a Killer leaves progress as it was', () => {
    const s = replay({ hitsToKill: 3, loseStatus: true }, 'S20 /  T19 S20 /');
    expect(s.players[0]).toMatchObject({ progress: 1, lives: 4, killer: false });
  });

  test('[DC5] darts per kill with no kills is empty, not zero', () => {
    expect(killerStats(replay({}, 'M M M /'))[0]?.dartsPerKill).toBeNull();
  });
});

describe('X01 statistics (A19, A20, X01-14)', () => {
  test('[DC6] with nothing to divide by, averages and rates are empty, not zero', () => {
    const st = x01Stats(new Script({ participants: players('A') }).state()).participants[0];
    expect(st?.average).toBeNull();
    expect(st?.checkoutRate).toBeNull();
    expect(st?.dartsPerLeg).toBeNull();
  });

  test('[DC7] in a team match a person has their own first 9 and no leg statistics; the team has both', () => {
    const g = new Script({ participants: teams(['a1', 'a2'], ['b1', 'b2']) });
    g.darts('T20 T20 T20 / S1 S1 S1 / T19 T19 T19 / S1 S1 S1 /');
    const st = x01Stats(g.state());
    expect(st.players.a1).toMatchObject({ first9Darts: 3, first9Points: 180, legsWon: null, bestLeg: null });
    expect(st.players.a2).toMatchObject({ first9Darts: 3, first9Points: 171, legsWon: null });
    expect(st.participants[0]).toMatchObject({ first9Darts: 6, first9Points: 351, legsWon: 0 });
  });

  test('[DC8] the darts-at-a-double answer is at least 1 after a checkout and at most the darts used', () => {
    const at40 = () => new Script({ participants: players('A'), startScore: 101 }).visit(61, { dartsAtDouble: 0 });
    const rejected = (o: Record<string, unknown>) =>
      at40()
        .visit(40, { gameShot: true, ...o })
        .replay()
        .rejected.map((r) => r.error);
    expect(rejected({ darts: 1, dartsAtDouble: 0 })).toEqual(['invalidDartsAtDouble']);
    expect(rejected({ darts: 1, dartsAtDouble: 2 })).toEqual(['invalidDartsAtDouble']);
    expect(rejected({ darts: 1, dartsAtDouble: 1 })).toEqual([]);
  });
});

describe('Cricket marks per round (CR-7)', () => {
  test('[DC9] hits on a number every player has closed count no marks', () => {
    const settings: CricketSettings = {
      variant: 'cricket',
      scoring: 'standard',
      format: { legs: { kind: 'bestOf', n: 1 } },
      firstStarter: first,
    };
    const state = replayCricket(run(settings, players('A', 'B'), 'T20 / T20 / T20 T20 T20 /')).state;
    expect(cricketStats(state).participants[0]).toMatchObject({ marks: 3, darts: 6 });
  });
});
