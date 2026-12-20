import type { X01Leg, X01State, X01Visit } from './game';

export const SCORE_BANDS = ['180', '160+', '140+', '120+', '100+', '80+', '60+', '40+'] as const;
export type ScoreBand = (typeof SCORE_BANDS)[number];

/** The non-overlapping band for a visit score: 180 exactly, 160–179, … 40–59. */
export function scoreBand(points: number): ScoreBand | null {
  if (points === 180) return '180';
  if (points >= 160) return '160+';
  if (points >= 140) return '140+';
  if (points >= 120) return '120+';
  if (points >= 100) return '100+';
  if (points >= 80) return '80+';
  if (points >= 60) return '60+';
  if (points >= 40) return '40+';
  return null;
}

export interface X01Stats {
  readonly visits: number;
  readonly points: number;
  readonly darts: number;
  /** Points ÷ darts × 3. A bust scores 0 but its darts count. Null with no darts. */
  readonly average: number | null;
  /** First nine darts of each leg (fewer if the leg ended sooner). */
  readonly first9Average: number | null;
  /** The points and darts behind the first 9 average, so averages can be combined across matches. */
  readonly first9Points: number;
  readonly first9Darts: number;
  readonly checkouts: number;
  /** Darts thrown at a finishing target. */
  readonly attempts: number;
  /** Checkouts ÷ attempts × 100. Null for Straight out or with no attempts. */
  readonly checkoutRate: number | null;
  readonly highestScore: number | null;
  /** The score left at the start of the best finishing visit. */
  readonly highestCheckout: number | null;
  readonly tonPlusCheckouts: number;
  readonly bands: Readonly<Record<ScoreBand, number>>;
  /** Visits that went bust. */
  readonly busts: number;
  /** Darts thrown at a finishing double (or treble) that did not finish the leg. */
  readonly missedDoubles: number;
  /** Darts entered one by one (not keypad totals, not misses Submit added). */
  readonly dartsEntered: number;
  /** Of those, the darts that missed the board or scored nothing (a miss, not a dart in a ring that didn't count yet). */
  readonly missedDarts: number;
  /**
   * Visits made from more than 180 left, where a score is all that matters (no finishing
   * or bust to think about). The next four count within them.
   */
  readonly openVisits: number;
  readonly open60: number;
  readonly open80: number;
  readonly open100: number;
  /** Under 40, a bust or a miss included. */
  readonly weakVisits: number;
  /**
   * Leg results. For a member of a team of two or more these are null: legs are won
   * by the team, so leg stats are kept for the team only.
   */
  readonly legsWon: number | null;
  readonly setsWon: number | null;
  /** Average darts in legs won. */
  readonly dartsPerLeg: number | null;
  readonly bestLeg: number | null;
  readonly worstLeg: number | null;
}

export interface X01MatchStats {
  /** By participant index (a team's stats use all its members' darts). */
  readonly participants: readonly X01Stats[];
  /** By player id: that person's own darts (P7). */
  readonly players: Readonly<Record<string, X01Stats>>;
}

const threeDart = (points: number, darts: number): number | null => (darts > 0 ? (points / darts) * 3 : null);

/** Points and darts in the first nine darts of these visits (one leg). */
function firstNine(visits: readonly X01Visit[]): { points: number; darts: number } {
  let points = 0;
  let darts = 0;
  for (const v of visits) {
    const room = 9 - darts;
    if (room <= 0) break;
    if (v.entry === 'darts') {
      for (const d of v.darts.slice(0, room)) points += v.bust ? 0 : d.points;
      darts += Math.min(room, v.dartsThrown);
    } else if (v.dartsThrown <= room) {
      points += v.points;
      darts += v.dartsThrown;
    } else {
      // A keypad visit straddling dart nine (only after a short per-dart visit): count it pro rata.
      points += (v.points * room) / v.dartsThrown;
      darts += room;
    }
  }
  return { points, darts };
}

function summarise(
  legs: readonly X01Leg[],
  pick: (v: X01Visit) => boolean,
  legInfo: { participant: number; setsWon: number | null } | null,
  straightOut: boolean,
): X01Stats {
  const bands = Object.fromEntries(SCORE_BANDS.map((b) => [b, 0])) as Record<ScoreBand, number>;
  let visits = 0;
  let points = 0;
  let darts = 0;
  let checkouts = 0;
  let attempts = 0;
  let highestScore: number | null = null;
  let highestCheckout: number | null = null;
  let tonPlusCheckouts = 0;
  let busts = 0;
  let missedDoubles = 0;
  let dartsEntered = 0;
  let missedDarts = 0;
  let openVisits = 0;
  let open60 = 0;
  let open80 = 0;
  let open100 = 0;
  let weakVisits = 0;
  let f9Points = 0;
  let f9Darts = 0;
  const wonLegDarts: number[] = [];

  for (const leg of legs) {
    const mine = leg.visits.filter(pick);
    const f9 = firstNine(mine);
    f9Points += f9.points;
    f9Darts += f9.darts;
    let legDarts = 0;
    for (const v of mine) {
      visits++;
      points += v.points;
      darts += v.dartsThrown;
      legDarts += v.dartsThrown;
      attempts += v.attempts;
      highestScore = Math.max(highestScore ?? 0, v.points);
      const band = v.bust ? null : scoreBand(v.points);
      if (band) bands[band]++;
      if (v.bust) busts++;
      missedDoubles += Math.max(0, v.attempts - (v.checkout ? 1 : 0));
      if (v.entry === 'darts') {
        for (const d of v.darts) {
          if (d.auto) continue;
          dartsEntered++;
          if (d.dart.multiplier === 0) missedDarts++;
        }
      }
      if (v.startScore > 180) {
        openVisits++;
        if (v.points >= 60) open60++;
        if (v.points >= 80) open80++;
        if (v.points >= 100) open100++;
        if (v.points < 40) weakVisits++;
      }
      if (v.checkout) {
        checkouts++;
        highestCheckout = Math.max(highestCheckout ?? 0, v.startScore);
        if (v.startScore >= 100) tonPlusCheckouts++;
      }
    }
    if (legInfo && leg.winner === legInfo.participant) wonLegDarts.push(legDarts);
  }

  return {
    visits,
    points,
    darts,
    average: threeDart(points, darts),
    first9Average: threeDart(f9Points, f9Darts),
    first9Points: f9Points,
    first9Darts: f9Darts,
    checkouts,
    attempts,
    checkoutRate: straightOut || attempts === 0 ? null : (checkouts / attempts) * 100,
    highestScore,
    highestCheckout,
    tonPlusCheckouts,
    bands,
    busts,
    missedDoubles,
    dartsEntered,
    missedDarts,
    openVisits,
    open60,
    open80,
    open100,
    weakVisits,
    legsWon: legInfo ? wonLegDarts.length : null,
    setsWon: legInfo ? legInfo.setsWon : null,
    dartsPerLeg: legInfo && wonLegDarts.length > 0 ? wonLegDarts.reduce((a, b) => a + b, 0) / wonLegDarts.length : null,
    bestLeg: legInfo && wonLegDarts.length > 0 ? Math.min(...wonLegDarts) : null,
    worstLeg: legInfo && wonLegDarts.length > 0 ? Math.max(...wonLegDarts) : null,
  };
}

/** Match stats from a replayed game, for every participant and every person. */
export function x01Stats(state: X01State): X01MatchStats {
  const straightOut = state.settings.finishRule === 'straight';
  const withSets = 'sets' in state.settings.format;
  const participants = state.participants.map((_, i) =>
    summarise(
      state.legs,
      (v) => v.participant === i,
      { participant: i, setsWon: withSets ? (state.score.sets[i] ?? 0) : null },
      straightOut,
    ),
  );
  const players: Record<string, X01Stats> = {};
  state.participants.forEach((p, i) => {
    for (const m of p.members) {
      players[m.id] =
        p.members.length === 1
          ? (participants[i] as X01Stats)
          : summarise(state.legs, (v) => v.thrower === m.id, null, straightOut);
    }
  });
  return { participants, players };
}
