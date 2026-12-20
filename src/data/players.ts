import type { NumberSegment } from '../engine';
import type { DartDb, PlayerRecord } from './db';
import { markDirty } from './sync/outbox';

export const MAX_NAME_LENGTH = 24;

export function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

export async function addPlayer(
  db: DartDb,
  input: { name: string; preferredDouble?: NumberSegment | 25 },
  now = Date.now(),
): Promise<PlayerRecord> {
  const name = cleanName(input.name);
  if (!name) throw new Error('A player needs a name');
  const player: PlayerRecord = {
    id: crypto.randomUUID(),
    name,
    archived: false,
    createdAt: now,
    updatedAt: now,
    ...(input.preferredDouble === undefined ? {} : { preferredDouble: input.preferredDouble }),
  };
  await db.transaction('rw', db.players, db.outbox, async () => {
    await db.players.add(player);
    await markDirty(db, [{ kind: 'player', key: player.id }]);
  });
  return player;
}

export async function updatePlayer(
  db: DartDb,
  id: string,
  changes: { name?: string; preferredDouble?: NumberSegment | 25 | null; archived?: boolean },
  now = Date.now(),
): Promise<void> {
  await db.transaction('rw', db.players, db.outbox, async () => {
    const p = await db.players.get(id);
    if (!p || p.deletedAt !== undefined) throw new Error('No such player');
    const next: PlayerRecord = { ...p, updatedAt: now };
    if (changes.name !== undefined) {
      const name = cleanName(changes.name);
      if (!name) throw new Error('A player needs a name');
      next.name = name;
    }
    if (changes.preferredDouble === null) delete next.preferredDouble;
    else if (changes.preferredDouble !== undefined) next.preferredDouble = changes.preferredDouble;
    if (changes.archived !== undefined) next.archived = changes.archived;
    await db.players.put(next);
    await markDirty(db, [{ kind: 'player', key: id }]);
  });
}

/**
 * Deletes an archived player. They are hidden everywhere and their statistics and records go;
 * their matches stay in History under the name they were played with. Only archived players can
 * be deleted (archive first), and not one linked to an online account (delete or leave that account
 * first). The record stays, with the date, so the deletion is backed up.
 */
export async function deletePlayer(db: DartDb, id: string, now = Date.now()): Promise<void> {
  await db.transaction('rw', db.players, db.outbox, async () => {
    const p = await db.players.get(id);
    if (!p || p.deletedAt !== undefined) throw new Error('No such player');
    if (!p.archived) throw new Error('Archive a player before deleting them');
    if (p.userId !== undefined) throw new Error('This player is linked to an account, so it can’t be deleted here');
    await db.players.put({ ...p, deletedAt: now, updatedAt: now });
    await markDirty(db, [{ kind: 'player', key: id }]);
  });
}

/** Active players, by name; deleted ones are never listed. */
export async function listPlayers(db: DartDb, includeArchived = false): Promise<PlayerRecord[]> {
  const all = (await db.players.orderBy('name').toArray()).filter((p) => p.deletedAt === undefined);
  return includeArchived ? all : all.filter((p) => !p.archived);
}
