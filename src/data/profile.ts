import type { ProfileGame } from '../engine';
import type { DartDb, GameRecord, PlayerRecord } from './db';
import { loadEvents } from './games';
import { replayGame } from './rules';

/** A finished match a player took part in: its record, and the match replayed for statistics. */
export interface ProfileEntry {
  readonly record: GameRecord;
  readonly game: ProfileGame;
}

export interface ProfileData {
  readonly player: PlayerRecord;
  /** Most recent first. */
  readonly entries: readonly ProfileEntry[];
}

/**
 * Everything a player's profile is worked out from: their finished matches (deleted,
 * unfinished and abandoned ones are left out), each replayed from its saved events.
 * `undefined` if there is no such player.
 */
export async function loadProfile(db: DartDb, playerId: string): Promise<ProfileData | undefined> {
  const player = await db.players.get(playerId);
  if (!player || player.deletedAt !== undefined) return undefined;
  const records = (await db.games.where('status').equals('finished').toArray())
    .filter((g) => g.deletedAt === undefined && g.participants.some((p) => p.members.some((m) => m.id === playerId)))
    .sort((a, b) => (b.endedAt ?? b.updatedAt) - (a.endedAt ?? a.updatedAt));
  const entries: ProfileEntry[] = [];
  for (const record of records) {
    try {
      const state = replayGame(record.type, await loadEvents(db, record.id)).state;
      entries.push({
        record,
        game: { id: record.id, state, names: record.names, endedAt: record.endedAt ?? record.updatedAt },
      });
    } catch {
      // a match whose log can't be replayed is left out rather than breaking the profile
    }
  }
  return { player, entries };
}
