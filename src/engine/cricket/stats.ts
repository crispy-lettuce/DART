import type { CricketLeg, CricketState, CricketVisit } from './game';

export interface CricketStats {
  readonly visits: number;
  readonly darts: number;
  /** All marks on targets in play, extra marks included. */
  readonly marks: number;
  /** Marks per round of three darts: marks ÷ darts × 3. Null with no darts. */
  readonly mpr: number | null;
  /** Visits by how many marks they scored, 5 to 9. */
  readonly markRounds: Readonly<Record<5 | 6 | 7 | 8 | 9, number>>;
  /** Visits that scored no marks at all. */
  readonly blankRounds: number;
  /** Visits of three or more marks (a good round for most players). */
  readonly threePlusRounds: number;
  readonly legsWon: number | null;
  readonly setsWon: number | null;
  /** Fewest darts in a won leg. */
  readonly bestLeg: number | null;
}

function summarise(
  legs: readonly CricketLeg[],
  pick: (v: CricketVisit) => boolean,
  legInfo: { participant: number; setsWon: number | null } | null,
): CricketStats {
  const markRounds = { 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };
  let visits = 0;
  let darts = 0;
  let marks = 0;
  let blankRounds = 0;
  let threePlusRounds = 0;
  const won: number[] = [];
  for (const leg of legs) {
    let legDarts = 0;
    for (const v of leg.visits.filter(pick)) {
      visits++;
      darts += v.dartsThrown;
      legDarts += v.dartsThrown;
      marks += v.marks;
      if (v.marks === 0) blankRounds++;
      if (v.marks >= 3) threePlusRounds++;
      if (v.marks >= 5 && v.marks <= 9) markRounds[v.marks as 5 | 6 | 7 | 8 | 9]++;
    }
    if (legInfo && leg.winner === legInfo.participant) won.push(legDarts);
  }
  return {
    visits,
    darts,
    marks,
    mpr: darts > 0 ? (marks / darts) * 3 : null,
    markRounds,
    blankRounds,
    threePlusRounds,
    legsWon: legInfo ? won.length : null,
    setsWon: legInfo ? legInfo.setsWon : null,
    bestLeg: legInfo && won.length > 0 ? Math.min(...won) : null,
  };
}

/** Stats for every participant (a team uses all its darts) and every person (their own darts). */
export function cricketStats(state: CricketState): {
  participants: readonly CricketStats[];
  players: Readonly<Record<string, CricketStats>>;
} {
  const withSets = 'sets' in state.settings.format;
  const participants = state.participants.map((_, i) =>
    summarise(state.legs, (v) => v.participant === i, {
      participant: i,
      setsWon: withSets ? (state.score.sets[i] ?? 0) : null,
    }),
  );
  const players: Record<string, CricketStats> = {};
  state.participants.forEach((p, i) => {
    for (const m of p.members) {
      players[m.id] =
        p.members.length === 1
          ? (participants[i] as CricketStats)
          : summarise(state.legs, (v) => v.thrower === m.id, null);
    }
  });
  return { participants, players };
}
