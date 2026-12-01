import { type Dart, MISS, label } from './core/dart';
import type { ProfileState } from './profile';

/**
 * Where a player's darts landed, over any kind of game: the darts that were entered on the
 * board keep a position in millimetres from the centre (x to the right, y up). Darts entered
 * with the grid or keypad, and the misses added by Submit for darts not entered, have none.
 */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly dart: Dart;
}

interface Thrown {
  readonly dart: Dart;
  readonly auto: boolean;
}

function fromDarts(out: Spot[], darts: readonly Thrown[]): void {
  for (const d of darts) {
    if (!d.auto && d.dart.x !== undefined && d.dart.y !== undefined)
      out.push({ x: d.dart.x, y: d.dart.y, dart: d.dart });
  }
}

/** The positioned darts `playerId` threw in a finished match (a team's other members' darts are not theirs). */
export function dartSpots(state: ProfileState, playerId: string): Spot[] {
  const out: Spot[] = [];
  switch (state.kind) {
    case 'x01':
    case 'cricket':
      for (const leg of state.legs) for (const v of leg.visits) if (v.thrower === playerId) fromDarts(out, v.darts);
      break;
    case 'checkout121':
    case 'randomcheckout':
      for (const a of state.attempts) if (a.thrower === playerId) for (const v of a.visits) fromDarts(out, v.darts);
      break;
    case 'score':
      break;
    default:
      for (const v of state.visits) if (v.thrower === playerId) fromDarts(out, v.darts);
  }
  return out;
}

/** One cell of the density picture: its centre in mm and how busy it is, from 0 (empty) to 1 (the busiest). */
export interface HeatCell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/**
 * A smoothed density of the spots on a square grid: each dart adds to every cell within
 * `radius` mm of it, less the further away, so a cluster glows and a stray dart stays faint.
 * Only cells with something in them are returned, scaled so the busiest is 1.
 */
export function heatCells(spots: readonly Spot[], cell = 6, radius = 10): HeatCell[] {
  const sums = new Map<string, { x: number; y: number; w: number }>();
  const reach = Math.ceil(radius / cell);
  for (const s of spots) {
    const cx = Math.floor(s.x / cell);
    const cy = Math.floor(s.y / cell);
    for (let i = cx - reach; i <= cx + reach; i++) {
      for (let j = cy - reach; j <= cy + reach; j++) {
        const x = (i + 0.5) * cell;
        const y = (j + 0.5) * cell;
        const dist = Math.hypot(x - s.x, y - s.y);
        if (dist >= radius) continue;
        const key = `${i},${j}`;
        const cur = sums.get(key) ?? { x, y, w: 0 };
        cur.w += 1 - dist / radius;
        sums.set(key, cur);
      }
    }
  }
  const cells = [...sums.values()];
  const top = Math.max(0, ...cells.map((c) => c.w));
  return top === 0 ? [] : cells.map((c) => ({ x: c.x, y: c.y, w: c.w / top }));
}

export interface SpotSummary {
  readonly count: number;
  /** Darts that missed the board or scored nothing. */
  readonly misses: number;
  /** The most-hit segments, e.g. T20, most first (misses not included). */
  readonly top: readonly { readonly label: string; readonly count: number }[];
}

/** How many darts, how many missed, and what was hit most. */
export function summariseSpots(spots: readonly Spot[], topN = 5): SpotSummary {
  const counts = new Map<string, number>();
  let misses = 0;
  for (const s of spots) {
    if (s.dart.multiplier === 0 || s.dart.segment === MISS.segment) misses += 1;
    else counts.set(label(s.dart), (counts.get(label(s.dart)) ?? 0) + 1);
  }
  const top = [...counts.entries()]
    .map(([l, count]) => ({ label: l, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, topN);
  return { count: spots.length, misses, top };
}
