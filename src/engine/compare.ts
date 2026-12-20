import {
  type GameKey,
  type GameSection,
  type ProfileGame,
  type ProfileStat,
  type StatFormat,
  GAME_LABELS,
  GAME_ORDER,
  buildProfile,
} from './profile';

/** Which scope the two players are compared over. */
export type CompareScope = 'all' | 'between';

/** Statistics where a smaller number is the better one (fewer darts, a better place). */
const LOWER_IS_BETTER = new Set([
  'x01:dartsPerLeg',
  'x01:bestLeg',
  'x01:fastestLeg',
  'x01:busts',
  'x01:bustRate',
  'x01:missedDoubles',
  'x01:misses',
  'x01:missedDarts',
  'x01:weakRate',
  'cricket:blankRate',
  'tactics:blankRate',
  'cricket:bestLeg',
  'tactics:bestLeg',
  'atc:best',
  'atc:avg',
  'doubles:best',
  'doubles:avg',
  'checkout121:darts',
  'randomcheckout:darts',
  'killer:perKill',
  'killer:place',
]);

/** Is a smaller figure the better one for this statistic of this game? */
export const isLowerBetter = (key: GameKey, id: string): boolean => LOWER_IS_BETTER.has(`${key}:${id}`);

/** Counts that say how much was played, not how well: shown, but neither side is highlighted. */
const NEUTRAL = new Set([
  'x01:avgLegTime',
  'atc:finished',
  'doubles:finished',
  'checkout121:attempts',
  'randomcheckout:attempts',
]);

export interface CompareRow {
  readonly id: string;
  readonly label: string;
  readonly format: StatFormat;
  readonly a: number | null;
  readonly b: number | null;
  /** Who has the better figure; null if level, one side has none, or the figure isn't a measure of skill. */
  readonly better: 'a' | 'b' | null;
}

export interface SideTotals {
  readonly played: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly winRate: number | null;
}

export interface CompareSection {
  readonly key: GameKey;
  readonly label: string;
  readonly a: Pick<GameSection, 'played' | 'wins' | 'losses' | 'draws'>;
  readonly b: Pick<GameSection, 'played' | 'wins' | 'losses' | 'draws'>;
  readonly rows: readonly CompareRow[];
}

/** Matches in which one of them beat, lost to, or drew with the other. */
export interface DirectRecord {
  readonly played: number;
  readonly aWon: number;
  readonly bWon: number;
  readonly drawn: number;
}

export interface Comparison {
  readonly a: SideTotals;
  readonly b: SideTotals;
  /** Their results against each other, over every game given (not narrowed by the scope). */
  readonly direct: DirectRecord;
  readonly sections: readonly CompareSection[];
}

const zero = { played: 0, wins: 0, losses: 0, draws: 0 } as const;

function pick(key: GameKey, id: string, a: number | null, b: number | null): CompareRow['better'] {
  if (a === null || b === null || a === b || NEUTRAL.has(`${key}:${id}`)) return null;
  const lower = LOWER_IS_BETTER.has(`${key}:${id}`);
  // `a` is better if it is smaller where smaller is better, or larger where larger is better.
  return a < b === lower ? 'a' : 'b';
}

/** True if both players are in the game and on opposing sides. */
function opposed(game: ProfileGame, a: string, b: string): boolean {
  const side = (id: string) => game.state.participants.findIndex((p) => p.members.some((m) => m.id === id));
  const ia = side(a);
  const ib = side(b);
  return ia >= 0 && ib >= 0 && ia !== ib;
}

/**
 * Two players side by side, from finished matches (already narrowed to the period wanted).
 * With scope `between`, only matches they played against each other are counted for either.
 */
export function compare(a: string, b: string, games: readonly ProfileGame[], scope: CompareScope): Comparison {
  const counted = scope === 'between' ? games.filter((g) => opposed(g, a, b)) : games;
  const pa = buildProfile(a, counted);
  const pb = buildProfile(b, counted);
  const h = buildProfile(a, games).headToHead.find((x) => x.opponentId === b);

  const sections: CompareSection[] = GAME_ORDER.flatMap((key) => {
    const sa = pa.sections.find((s) => s.key === key);
    const sb = pb.sections.find((s) => s.key === key);
    if (!sa && !sb) return [];
    const stats = (sa ?? sb)?.stats ?? [];
    const valueOf = (s: GameSection | undefined, id: string): number | null =>
      s?.stats.find((x: ProfileStat) => x.id === id)?.value ?? null;
    return [
      {
        key,
        label: GAME_LABELS[key],
        a: sa ?? zero,
        b: sb ?? zero,
        rows: stats.map((st) => {
          const va = valueOf(sa, st.id);
          const vb = valueOf(sb, st.id);
          return { id: st.id, label: st.label, format: st.format, a: va, b: vb, better: pick(key, st.id, va, vb) };
        }),
      },
    ];
  });

  const totals = (p: ReturnType<typeof buildProfile>): SideTotals => ({
    played: p.played,
    wins: p.wins,
    losses: p.losses,
    draws: p.draws,
    winRate: p.winRate,
  });
  return {
    a: totals(pa),
    b: totals(pb),
    direct: { played: h?.played ?? 0, aWon: h?.won ?? 0, bWon: h?.lost ?? 0, drawn: h?.drawn ?? 0 },
    sections,
  };
}
