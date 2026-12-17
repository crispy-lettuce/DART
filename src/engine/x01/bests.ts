import type { X01State } from './game';

/**
 * Nine-darters and personal bests for the leg splash (docs/CELEBRATIONS.md). A personal best
 * has to beat a figure the player already had: from their finished matches, or an earlier leg
 * of this one. Teams are left out: a team's leg isn't one player's.
 */

/** A 501 leg won in nine darts, Double or Master out (as on the Records screen). */
export function isNineDarter(state: X01State, legIndex: number): boolean {
  if (state.settings.startScore !== 501 || state.settings.finishRule === 'straight') return false;
  const leg = state.legs[legIndex];
  return leg !== undefined && leg.winner !== null && legDarts(state, legIndex) === 9;
}

/** Darts the winner of a leg threw in it. */
export function legDarts(state: X01State, legIndex: number): number {
  const leg = state.legs[legIndex];
  if (!leg || leg.winner === null) return 0;
  return leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0);
}

/** One player's best figures so far. */
export interface X01History {
  readonly checkout: number | null;
  /** Fewest darts in a leg won, by start score. */
  readonly legDarts: ReadonlyMap<number, number>;
}

export const EMPTY_HISTORY: X01History = { checkout: null, legDarts: new Map() };

/** The participant that is this player alone, or -1. */
function soloIndex(state: X01State, playerId: string): number {
  return state.participants.findIndex((p) => p.members.length === 1 && p.members[0]?.id === playerId);
}

/** Adds the legs this player won in `state`, before `upTo` (all of them by default). */
function addLegs(h: X01History, state: X01State, playerId: string, upTo = state.legs.length): X01History {
  const me = soloIndex(state, playerId);
  if (me < 0) return h;
  let checkout = h.checkout;
  const darts = new Map(h.legDarts);
  const start = state.settings.startScore;
  state.legs.slice(0, upTo).forEach((leg, i) => {
    if (leg.winner !== me) return;
    const out = leg.visits.at(-1)?.startScore ?? 0;
    if (checkout === null || out > checkout) checkout = out;
    const n = legDarts(state, i);
    const best = darts.get(start);
    if (best === undefined || n < best) darts.set(start, n);
  });
  return { checkout, legDarts: darts };
}

/** A player's best figures over their finished X01 matches. */
export function x01History(playerId: string, games: readonly X01State[]): X01History {
  return games.filter((g) => g.status === 'finished').reduce((h, g) => addLegs(h, g, playerId), EMPTY_HISTORY);
}

export interface LegBest {
  readonly label: string;
  readonly value: string;
  readonly was: string;
}

/** The personal bests the winner of a leg set in it, given what they had before the match. */
export function legBests(state: X01State, legIndex: number, playerId: string, before: X01History): LegBest[] {
  const leg = state.legs[legIndex];
  const me = soloIndex(state, playerId);
  if (!leg || leg.winner === null || leg.winner !== me) return [];
  const h = addLegs(before, state, playerId, legIndex);
  const out: LegBest[] = [];
  const checkout = leg.visits.at(-1)?.startScore ?? 0;
  if (h.checkout !== null && checkout > h.checkout) {
    out.push({ label: 'Highest checkout', value: String(checkout), was: `was ${h.checkout}` });
  }
  const start = state.settings.startScore;
  const darts = legDarts(state, legIndex);
  const best = h.legDarts.get(start);
  if (best !== undefined && darts < best) {
    out.push({ label: `Best ${start} leg`, value: `${darts} darts`, was: `was ${best}` });
  }
  return out;
}
