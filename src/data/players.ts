import type { NumberSegment } from '../engine';
import type { DartDb, PlayerRecord } from './db';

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
    ...(input.preferredDouble === undefined ? {} : { preferredDouble: input.preferredDouble }),
  };
  await db.players.add(player);
  return player;
}

export async function updatePlayer(
  db: DartDb,
  id: string,
  changes: { name?: string; preferredDouble?: NumberSegment | 25 | null; archived?: boolean },
): Promise<void> {
  await db.transaction('rw', db.players, async () => {
    const p = await db.players.get(id);
    if (!p) throw new Error('No such player');
    const next: PlayerRecord = { ...p };
    if (changes.name !== undefined) {
      const name = cleanName(changes.name);
      if (!name) throw new Error('A player needs a name');
      next.name = name;
    }
    if (changes.preferredDouble === null) delete next.preferredDouble;
    else if (changes.preferredDouble !== undefined) next.preferredDouble = changes.preferredDouble;
    if (changes.archived !== undefined) next.archived = changes.archived;
    await db.players.put(next);
  });
}

/** Active players, by name. */
export async function listPlayers(db: DartDb, includeArchived = false): Promise<PlayerRecord[]> {
  const all = await db.players.orderBy('name').toArray();
  return includeArchived ? all : all.filter((p) => !p.archived);
}
