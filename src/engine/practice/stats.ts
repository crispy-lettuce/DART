import type { PracticePlayer, PracticeState } from './game';

export interface TargetStats {
  readonly aim: number;
  readonly darts: number;
  readonly hits: number;
}

export interface PracticeStats {
  readonly visits: number;
  readonly darts: number;
  readonly hits: number;
  /** Hits ÷ darts thrown, as a percentage. Null with no darts. */
  readonly hitRate: number | null;
  /** In the order the targets are played; only targets that were aimed at. */
  readonly perTarget: readonly TargetStats[];
  /** Race games: darts to finish, or null if not finished. */
  readonly finishedDarts: number | null;
  /** Bob's 27: the total. Null in the other games. */
  readonly score: number | null;
  /** Targets completed. */
  readonly completed: number;
  /** The target with the best record (most hits, then the highest hit rate); Bob's 27 counts the highest double. */
  readonly best: number | null;
}

export function practiceStats(state: PracticeState): readonly PracticeStats[] {
  return state.participants.map((_, i) => {
    const visits = state.visits.filter((v) => v.participant === i);
    const by = new Map<number, { darts: number; hits: number }>();
    let darts = 0;
    let hits = 0;
    for (const v of visits) {
      for (const d of v.darts) {
        darts += 1;
        if (d.hit) hits += 1;
        const t = by.get(d.aim) ?? { darts: 0, hits: 0 };
        t.darts += 1;
        if (d.hit) t.hits += 1;
        by.set(d.aim, t);
      }
    }
    const perTarget = state.sequence.flatMap((aim) => {
      const t = by.get(aim);
      return t ? [{ aim, darts: t.darts, hits: t.hits }] : [];
    });
    const pl = state.players[i] as PracticePlayer;
    const ranked = [...perTarget]
      .filter((t) => t.hits > 0)
      .sort((a, b) => b.hits - a.hits || b.hits / b.darts - a.hits / a.darts || b.aim - a.aim);
    return {
      visits: visits.length,
      darts,
      hits,
      hitRate: darts === 0 ? null : (hits / darts) * 100,
      perTarget,
      finishedDarts: pl.finishedDarts,
      score: state.kind === 'bobs27' ? pl.score : null,
      completed: pl.index,
      best: ranked[0]?.aim ?? null,
    };
  });
}
