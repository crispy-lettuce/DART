import {
  type CricketState,
  type MatchFormat,
  type MatchScore,
  type X01State,
  type X01Visit,
  describeFormat,
  label,
  topVisits,
} from '../../engine';

/** What the leg splash (Shutter) shows. */
export interface LegSplash {
  kicker: string;
  title: 'LEG WON' | 'SET WON';
  name: string;
  detail: string;
  score: string;
}

/** One column of the match splash (Leg by leg): a leg, or a set in a match played in sets. */
export interface MatchColumn {
  label: string;
  name: string;
  /** Won by the match winner: drawn in red. */
  mine: boolean;
  detailLabel: string;
  detail: string;
  /** The match score after it: "2–1". */
  running: string;
}

export interface MatchSplash {
  kicker: string;
  columns: MatchColumn[];
  headline: string;
}

interface AnyLeg {
  readonly setNo: number;
  readonly legNo: number;
  readonly winner: number | null;
}

interface AnyMatch {
  readonly settings: { readonly format: MatchFormat };
  readonly legs: readonly AnyLeg[];
  readonly score: MatchScore;
}

const withSets = (f: MatchFormat) => 'sets' in f;

function scoreLine(m: AnyMatch, names: readonly string[]): string {
  if (withSets(m.settings.format)) return `Sets: ${names.map((n, i) => `${n} ${m.score.sets[i] ?? 0}`).join(' · ')}`;
  return names.map((n, i) => `${n} ${m.score.legs[i] ?? 0}`).join(' · ');
}

function legSplash(m: AnyMatch, names: readonly string[], legIndex: number, game: string, detail: string): LegSplash {
  const leg = m.legs[legIndex];
  const current = m.legs.at(-1);
  const sets = withSets(m.settings.format);
  const setWon = sets && current !== leg && current?.setNo !== leg?.setNo;
  return {
    kicker: `${sets ? `Set ${leg?.setNo ?? 1} · ` : ''}Leg ${leg?.legNo ?? 1} · ${game} · ${describeFormat(m.settings.format)}`,
    title: setWon ? 'SET WON' : 'LEG WON',
    name: names[leg?.winner ?? -1] ?? '',
    detail,
    score: scoreLine(m, names),
  };
}

export function x01LegSplash(state: X01State, names: readonly string[], legIndex: number): LegSplash {
  const leg = state.legs[legIndex];
  const finish = leg?.visits.at(-1);
  const darts = leg ? leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0) : 0;
  const route = finish?.darts.filter((d) => !d.auto).map((d) => label(d.dart)) ?? [];
  const detail = [`Checked out ${finish?.startScore ?? ''} in ${darts} darts`, ...route].join(' · ');
  return legSplash(state, names, legIndex, String(state.settings.startScore), detail);
}

/** The nine-darter splash: the winner's three visits, each as its darts or (typed) its total. */
export interface NineSplash {
  kicker: string;
  name: string;
  score: string;
  visits: (readonly string[] | number)[];
}

export function x01NineSplash(state: X01State, names: readonly string[], legIndex: number): NineSplash {
  const base = x01LegSplash(state, names, legIndex);
  const leg = state.legs[legIndex];
  const visits = (leg?.visits ?? [])
    .filter((v) => v.participant === leg?.winner)
    .map((v) => {
      const darts = v.darts.filter((d) => !d.auto);
      return darts.length === 3 ? darts.map((d) => label(d.dart)) : v.points;
    });
  return { kicker: base.kicker, name: base.name, score: base.score, visits };
}

export function cricketLegSplash(state: CricketState, names: readonly string[], legIndex: number): LegSplash {
  const leg = state.legs[legIndex];
  const darts = leg ? leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0) : 0;
  return legSplash(state, names, legIndex, 'Cricket', `Closed out in ${darts} darts`);
}

function tally(counts: number[], winner: number | null, n: number): number[] {
  const next = Array.from({ length: n }, (_, i) => counts[i] ?? 0);
  if (winner !== null) next[winner] = (next[winner] ?? 0) + 1;
  return next;
}

/** A score with the leader first: "3–1". */
const dashed = (counts: readonly number[], first: number) =>
  [counts[first] ?? 0, ...counts.filter((_, i) => i !== first)].join('–');

function matchSplash(
  m: AnyMatch,
  names: readonly string[],
  game: string,
  legDetail: (legIndex: number) => { label: string; value: string },
): MatchSplash {
  const n = names.length;
  const w = m.score.winner ?? 0;
  const columns: MatchColumn[] = [];
  let counts: number[] = [];
  if (withSets(m.settings.format)) {
    const setNos = [...new Set(m.legs.map((l) => l.setNo))];
    for (const setNo of setNos) {
      const legs = m.legs.filter((l) => l.setNo === setNo && l.winner !== null);
      const last = legs.at(-1);
      if (!last || last.winner === null) continue;
      const inSet = legs.reduce<number[]>((c, l) => tally(c, l.winner, n), []);
      counts = tally(counts, last.winner, n);
      columns.push({
        label: `Set ${setNo}`,
        name: names[last.winner] ?? '',
        mine: last.winner === w,
        detailLabel: 'Legs',
        detail: dashed(inSet, last.winner),
        running: dashed(counts, w),
      });
    }
  } else {
    m.legs.forEach((leg, i) => {
      if (leg.winner === null) return;
      counts = tally(counts, leg.winner, n);
      const d = legDetail(i);
      columns.push({
        label: `Leg ${leg.legNo}`,
        name: names[leg.winner] ?? '',
        mine: leg.winner === w,
        detailLabel: d.label,
        detail: d.value,
        running: dashed(counts, w),
      });
    });
  }
  return {
    kicker: `Match over · ${game} · ${describeFormat(m.settings.format)}`,
    columns,
    headline: n > 1 ? `${names[w] ?? ''} wins ${dashed(counts, w)}` : `${names[w] ?? ''} wins the match`,
  };
}

export function x01MatchSplash(state: X01State, names: readonly string[]): MatchSplash {
  return matchSplash(state, names, String(state.settings.startScore), (i) => ({
    label: 'Checkout',
    value: String(state.legs[i]?.visits.at(-1)?.startScore ?? ''),
  }));
}

export function cricketMatchSplash(state: CricketState, names: readonly string[]): MatchSplash {
  return matchSplash(state, names, 'Cricket', (i) => {
    const leg = state.legs[i];
    const darts = leg
      ? leg.visits.filter((v) => v.participant === leg.winner).reduce((n, v) => n + v.dartsThrown, 0)
      : 0;
    return { label: 'Darts', value: String(darts) };
  });
}

/** The visit just entered, its thrower's name and which of their visits in the match it is. */
export function lastVisit(state: X01State, names: readonly string[]) {
  const all = state.legs.flatMap((l) => l.visits);
  const visit = all.at(-1) as X01Visit;
  return {
    visit,
    name: names[visit.participant] ?? '',
    number: all.filter((v) => v.participant === visit.participant).length,
    /** Who throws next, when somebody else does. */
    next: state.status === 'playing' && names.length > 1 ? (names[state.turn] ?? null) : null,
  };
}

/** The leaderboard for a new match high: the best four visits, the new one first. */
export function matchHigh(state: X01State, names: readonly string[]) {
  const latest = lastVisit(state, names);
  const top = topVisits(state, 4).map((t) => ({
    points: t.visit.points,
    name: names[t.visit.participant] ?? '',
    visit: t.number,
    latest: t.visit === latest.visit,
  }));
  const previous = top.find((t) => !t.latest);
  const beats = previous
    ? previous.name === latest.name
      ? `Beats ${latest.name}'s own ${previous.points}`
      : `${latest.name} beats ${previous.name}'s ${previous.points}`
    : '';
  return { points: latest.visit.points, name: latest.name, top, beats };
}
