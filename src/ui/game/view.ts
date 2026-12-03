import { participantName } from '../../data/games';
import {
  type X01Hints,
  type X01State,
  type X01Stats,
  describeFormat,
  describeRules,
  hintsX01,
  nextThrower,
  routeLabel,
  x01Stats,
} from '../../engine';

export interface PlayerView {
  index: number;
  name: string;
  remaining: number;
  legs: number;
  sets: number | null;
  average: string;
  last: string;
  dartsThisLeg: number;
  checkout: string | null;
  active: boolean;
  /** In a team: who throws the team's next visit (now, if it is their turn). */
  thrower: string | null;
}

export interface BoardView {
  title: string;
  rules: string;
  legLabel: string;
  players: PlayerView[];
  active: PlayerView | null;
  hints: X01Hints | null;
  stats: readonly X01Stats[];
}

export const avg = (n: number | null): string => (n === null ? '–' : n.toFixed(2));

/** Everything the scoreboard shows, worked out from the replayed state. */
export function boardView(
  state: X01State,
  names: Record<string, string>,
  showCheckout: boolean,
  /** Off: the average is left off the player cards (an empty string). */
  showAverage = true,
): BoardView {
  const hints = hintsX01(state);
  const stats = x01Stats(state).participants;
  const leg = state.legs.at(-1);
  const withSets = 'sets' in state.settings.format;
  const players = state.participants.map((p, i): PlayerView => {
    const active = hints?.participant === i;
    const visits = state.legs.flatMap((l) => l.visits.filter((v) => v.participant === i));
    const legVisits = leg?.visits.filter((v) => v.participant === i) ?? [];
    const pendingDarts = active ? (state.pending?.darts.length ?? 0) : 0;
    const remaining = active && hints ? hints.remaining : (state.remaining[i] ?? 0);
    const route = active && hints?.checkout ? routeLabel(hints.checkout) : null;
    return {
      index: i,
      name: participantName(names, p),
      remaining,
      legs: state.score.legs[i] ?? 0,
      sets: withSets ? (state.score.sets[i] ?? 0) : null,
      average: showAverage ? avg(stats[i]?.average ?? null) : '',
      last: visits.length ? String(visits.at(-1)?.points ?? '') : '–',
      dartsThisLeg: legVisits.reduce((n, v) => n + v.dartsThrown, 0) + pendingDarts,
      checkout: showCheckout ? (route ?? (active && hints?.noCheckout ? 'No checkout' : null)) : null,
      active,
      thrower:
        p.members.length > 1
          ? (names[active && hints ? hints.thrower : nextThrower(p, state.rotation[i] ?? 0)] ?? null)
          : null,
    };
  });
  const s = state.score;
  return {
    title: `${state.settings.startScore} · ${describeFormat(state.settings.format)}`,
    rules: describeRules(state.settings),
    legLabel: withSets ? `Set ${s.setNo} · Leg ${s.legNo}` : `Leg ${s.legNo}`,
    players,
    active: players.find((p) => p.active) ?? null,
    hints,
    stats,
  };
}
