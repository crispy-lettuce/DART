import type { ProfileGame } from '../engine';
import type { DartDb, PlayerRecord } from './db';
import { loadProfile } from './profile';

export interface CompareData {
  readonly a: PlayerRecord;
  readonly b: PlayerRecord;
  /** Finished matches either of them played, each once, most recent first. */
  readonly games: readonly ProfileGame[];
}

/** The two players and every finished match either was in (each replayed once). `undefined` if either is missing. */
export async function loadCompare(db: DartDb, aId: string, bId: string): Promise<CompareData | undefined> {
  const [pa, pb] = await Promise.all([loadProfile(db, aId), loadProfile(db, bId)]);
  if (!pa || !pb) return undefined;
  const seen = new Map<string, ProfileGame>();
  for (const e of [...pa.entries, ...pb.entries]) seen.set(e.game.id, e.game);
  const games = [...seen.values()].sort((x, y) => y.endedAt - x.endedAt);
  return { a: pa.player, b: pb.player, games };
}

/**
 * Who to compare someone with by default: the saved player they most recently finished a match
 * against, else the first other saved player. `null` if there is nobody else.
 */
export async function defaultOpponent(db: DartDb, playerId: string): Promise<string | null> {
  const recent = (await db.games.where('status').equals('finished').toArray())
    .filter((g) => g.deletedAt === undefined && g.participants.some((p) => p.members.some((m) => m.id === playerId)))
    .sort((x, y) => (y.endedAt ?? y.updatedAt) - (x.endedAt ?? x.updatedAt));
  const saved = new Set(
    (await db.players.toArray()).filter((p) => !p.archived && p.deletedAt === undefined).map((p) => p.id),
  );
  for (const g of recent) {
    for (const p of g.participants) {
      const other = p.members.find((m) => m.id !== playerId && saved.has(m.id));
      if (other && !p.members.some((m) => m.id === playerId)) return other.id;
    }
  }
  const first = (await db.players.orderBy('name').toArray()).find(
    (p) => p.id !== playerId && !p.archived && p.deletedAt === undefined,
  );
  return first?.id ?? null;
}
