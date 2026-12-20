import { isLowerBetter } from './compare';
import type { FinishRule } from './x01/rules';
import {
  type GameKey,
  type HeadToHead,
  type ProfileGame,
  type ProfileStat,
  type StatFormat,
  GAME_ORDER,
  buildProfile,
  gameKey,
} from './profile';

/**
 * The stats dashboard: for one player and one kind of game, how each statistic moved from
 * match to match, how the chosen period compares with the one before it, and personal
 * records. Pure: the clock is passed in. Everything is worked out with `buildProfile`, so a
 * figure here is the figure on the player's profile.
 */

/** Matches that ended from `from` (included) to `to` (not included), in ms since 1970. */
export interface Window {
  readonly from: number;
  readonly to: number;
}

export const ALL_TIME: Window = { from: 0, to: Number.POSITIVE_INFINITY };

const within = (w: Window, at: number): boolean => at >= w.from && at < w.to;

export interface DashFilters {
  readonly game: GameKey;
  /** X01 only: a start score, or null for any. */
  readonly startScore: number | null;
  /** X01 only: a finish rule, or null for any. */
  readonly finishRule: FinishRule | null;
}

function passes(game: ProfileGame, f: DashFilters): boolean {
  if (gameKey(game.state) !== f.game) return false;
  if (game.state.kind !== 'x01') return true;
  return (
    (f.startScore === null || game.state.settings.startScore === f.startScore) &&
    (f.finishRule === null || game.state.settings.finishRule === f.finishRule)
  );
}

export interface DashPoint {
  readonly gameId: string;
  /** When the match ended. */
  readonly at: number;
  readonly value: number;
}

export interface DashRow {
  readonly id: string;
  readonly label: string;
  readonly format: StatFormat;
  readonly lowerIsBetter: boolean;
  /** For the period (null if nothing to work it out from). */
  readonly value: number | null;
  /** For the period before, null if there isn't one or it has nothing. */
  readonly previous: number | null;
  /** One point per match in the period, oldest first. */
  readonly points: readonly DashPoint[];
}

export interface DashRecord {
  readonly played: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
}

export interface Dashboard {
  /** The kinds of game this player has finished at all, in the usual order. */
  readonly available: readonly GameKey[];
  /** X01 start scores played (any period), smallest first. */
  readonly startScores: readonly number[];
  readonly record: DashRecord;
  readonly rows: readonly DashRow[];
  readonly headToHead: readonly HeadToHead[];
}

/** Rows that repeat another (the best of one match is that match's own figure): left out of the trend rows. */
const NOT_A_TREND = new Set(['bestAverage', 'bestMpr']);

const byTime = (a: ProfileGame, b: ProfileGame) => a.endedAt - b.endedAt;
const none: DashRecord = { played: 0, wins: 0, losses: 0, draws: 0 };

/** The dashboard for one player over matches already loaded, for one game type, period and previous period. */
export function dashboard(
  playerId: string,
  games: readonly ProfileGame[],
  filters: DashFilters,
  win: Window,
  prev: Window | null,
): Dashboard {
  const mine = games.filter((g) => g.state.status === 'finished' && buildProfile(playerId, [g]).played > 0);
  const available = GAME_ORDER.filter((k) => mine.some((g) => gameKey(g.state) === k));
  const startScores = [
    ...new Set(mine.flatMap((g) => (g.state.kind === 'x01' ? [g.state.settings.startScore] : []))),
  ].sort((a, b) => a - b);

  const ofKind = mine.filter((g) => passes(g, filters)).sort(byTime);
  const now = ofKind.filter((g) => within(win, g.endedAt));
  const before = prev ? ofKind.filter((g) => within(prev, g.endedAt)) : [];

  const section = (gs: readonly ProfileGame[]) =>
    buildProfile(playerId, gs).sections.find((s) => s.key === filters.game);
  const current = section(now);
  const earlier = before.length > 0 ? section(before) : undefined;
  const valueOf = (stats: readonly ProfileStat[] | undefined, id: string): number | null =>
    stats?.find((s) => s.id === id)?.value ?? null;

  const perMatch = now.map((g) => ({ g, stats: section([g])?.stats ?? [] }));
  const rows: DashRow[] = (current?.stats ?? [])
    .filter((s) => !NOT_A_TREND.has(s.id))
    .map((s) => ({
      id: s.id,
      label: s.label,
      format: s.format,
      lowerIsBetter: isLowerBetter(filters.game, s.id),
      value: s.value,
      previous: valueOf(earlier?.stats, s.id),
      points: perMatch.flatMap(({ g, stats }) => {
        const v = valueOf(stats, s.id);
        return v === null ? [] : [{ gameId: g.id, at: g.endedAt, value: v }];
      }),
    }));

  // Head to head covers every kind of game in the period, not only the one chosen.
  const inWindow = mine.filter((g) => within(win, g.endedAt));
  return {
    available,
    startScores,
    record: current
      ? { played: current.played, wins: current.wins, losses: current.losses, draws: current.draws }
      : none,
    rows,
    headToHead: buildProfile(playerId, inWindow).headToHead,
  };
}

// ---- Records ---------------------------------------------------------------------

export interface PersonalRecord {
  readonly game: GameKey;
  readonly label: string;
  readonly value: number;
  readonly format: StatFormat;
  /** Is a smaller figure the better one (fewest darts)? */
  readonly lowerIsBetter: boolean;
  /** The match it was set in. */
  readonly gameId: string;
  readonly at: number;
}

interface RecordSpec {
  readonly id: string;
  readonly label: string;
  readonly lower?: boolean;
}

/** The statistic each personal record comes from, per kind of game. */
const RECORDS: Readonly<Partial<Record<GameKey, readonly RecordSpec[]>>> = {
  x01: [
    { id: 'average', label: 'Highest match average' },
    { id: 'bestLeg', label: 'Best leg', lower: true },
    { id: 'fastestLeg', label: 'Fastest leg won', lower: true },
    { id: 'highestCheckout', label: 'Highest checkout' },
    { id: 'highestScore', label: 'Highest score' },
    { id: 'oneEighties', label: 'Most 180s in a match' },
  ],
  cricket: [
    { id: 'mpr', label: 'Best marks per round' },
    { id: 'bestLeg', label: 'Best leg', lower: true },
    { id: 'nine', label: 'Most 9-mark rounds in a match' },
  ],
  tactics: [
    { id: 'mpr', label: 'Best marks per round' },
    { id: 'bestLeg', label: 'Best leg', lower: true },
    { id: 'nine', label: 'Most 9-mark rounds in a match' },
  ],
  atc: [{ id: 'best', label: 'Fewest darts to finish', lower: true }],
  doubles: [{ id: 'best', label: 'Fewest darts to finish', lower: true }],
  bobs27: [{ id: 'best', label: 'Best score' }],
  singles: [{ id: 'best', label: 'Best score' }],
  shanghai: [{ id: 'best', label: 'Best score' }],
  halveit: [{ id: 'best', label: 'Best score' }],
  checkout121: [
    { id: 'highest', label: 'Highest target finished' },
    { id: 'streak', label: 'Best streak' },
  ],
  randomcheckout: [{ id: 'best', label: 'Best points' }],
  score: [
    { id: 'best', label: 'Best visit' },
    { id: 'oneEighties', label: 'Most 180s in a session' },
  ],
  killer: [{ id: 'kills', label: 'Most kills in a game' }],
};

/**
 * A player's personal bests over all their finished matches: the best figure for each
 * statistic above with the match and date it was set, the earliest if it was equalled. A
 * 9-darter (a 501 leg won in nine darts) is listed if there is one. Nothing is listed for a
 * statistic the player has no figure for.
 */
export function personalRecords(playerId: string, games: readonly ProfileGame[]): PersonalRecord[] {
  const mine = games.filter((g) => g.state.status === 'finished').sort(byTime);
  const out: PersonalRecord[] = [];
  for (const key of GAME_ORDER) {
    const specs = RECORDS[key] ?? [];
    const ofKey = mine
      .filter((g) => gameKey(g.state) === key)
      .map((g) => ({ g, section: buildProfile(playerId, [g]).sections[0] }))
      .filter((x) => x.section !== undefined);
    for (const spec of specs) {
      let best: PersonalRecord | null = null;
      for (const { g, section } of ofKey) {
        const stat = section?.stats.find((s) => s.id === spec.id);
        if (!stat || stat.value === null) continue;
        const better = best === null || (spec.lower ? stat.value < best.value : stat.value > best.value);
        if (better) {
          best = {
            game: key,
            label: spec.label,
            value: stat.value,
            format: stat.format,
            lowerIsBetter: spec.lower === true,
            gameId: g.id,
            at: g.endedAt,
          };
        }
      }
      if (best) out.push(best);
    }
    if (key === 'x01') {
      const nine = ofKey.find(
        ({ g, section }) =>
          g.state.kind === 'x01' &&
          g.state.settings.startScore === 501 &&
          g.state.settings.finishRule !== 'straight' &&
          section?.stats.find((s) => s.id === 'bestLeg')?.value === 9,
      );
      if (nine) {
        out.push({
          game: 'x01',
          label: '9-darter',
          value: 9,
          format: 'darts',
          lowerIsBetter: true,
          gameId: nine.g.id,
          at: nine.g.endedAt,
        });
      }
    }
  }
  return out;
}

/** One record line for several players: each one's best (null if they have none) and who holds it. */
export interface RecordLine {
  readonly game: GameKey;
  readonly label: string;
  /** In the order the players were given. */
  readonly cells: readonly (PersonalRecord | null)[];
  /** Index of the player with the best figure; null if only one has a figure or they are level. */
  readonly best: number | null;
}

/**
 * Personal records for several players side by side, in the usual order. A line appears if any
 * of them has that record. The first player is the one the page is about; `best` marks who
 * holds each record so it can be said in words, not only by colour.
 */
export function recordLines(players: readonly { id: string; games: readonly ProfileGame[] }[]): RecordLine[] {
  const perPlayer = players.map((p) => personalRecords(p.id, p.games));
  const lines: RecordLine[] = [];
  for (const key of GAME_ORDER) {
    const labels: string[] = [];
    for (const recs of perPlayer) {
      for (const r of recs) if (r.game === key && !labels.includes(r.label)) labels.push(r.label);
    }
    // Keep the order the records are defined in (the 9-darter last), not the order players had them.
    const order = [...(RECORDS[key] ?? []).map((s) => s.label), '9-darter'];
    labels.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    for (const label of labels) {
      const cells = perPlayer.map((recs) => recs.find((r) => r.game === key && r.label === label) ?? null);
      const have = cells.flatMap((c, i) => (c ? [{ c, i }] : []));
      let best: number | null = null;
      if (have.length > 1) {
        const lower = have[0]?.c.lowerIsBetter === true;
        const top = have.reduce((a, b) => ((lower ? b.c.value < a.c.value : b.c.value > a.c.value) ? b : a));
        const tied = have.filter((h) => h.c.value === top.c.value).length > 1;
        best = tied ? null : top.i;
      }
      lines.push({ game: key, label, cells, best });
    }
  }
  return lines;
}
