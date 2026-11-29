import type { DartDb, OutboxRecord } from '../db';
import type { SyncKind } from './remote';

let listener: (() => void) | undefined;

/** The sync engine registers here to hear about local changes. */
export function onLocalChange(fn: (() => void) | undefined): void {
  listener = fn;
}

export const eventKey = (gameId: string, seq: number): string => `${gameId}:${seq}`;

/**
 * Notes that records changed and need backing up. Call inside the same transaction
 * as the change (it must include `db.outbox`), so the note and the change are saved together.
 */
export async function markDirty(db: DartDb, items: { kind: SyncKind; key: string }[]): Promise<void> {
  for (const { kind, key } of items) {
    const id = `${kind}:${key}`;
    const cur = await db.outbox.get(id);
    await db.outbox.put({ id, kind, key, rev: (cur?.rev ?? 0) + 1 });
  }
  listener?.();
}

/** Marks everything dirty, e.g. when backup is first turned on. */
export async function markAllDirty(db: DartDb): Promise<void> {
  await db.transaction('rw', db.players, db.games, db.events, db.outbox, async () => {
    const rows: OutboxRecord[] = [];
    for (const k of await db.players.toCollection().primaryKeys())
      rows.push({ id: `player:${k}`, kind: 'player', key: k, rev: 1 });
    for (const k of await db.games.toCollection().primaryKeys())
      rows.push({ id: `game:${k}`, kind: 'game', key: k, rev: 1 });
    for (const [g, s] of await db.events.toCollection().primaryKeys())
      rows.push({ id: `event:${eventKey(g, s)}`, kind: 'event', key: eventKey(g, s), rev: 1 });
    const existing = new Map((await db.outbox.toArray()).map((r) => [r.id, r.rev]));
    await db.outbox.bulkPut(rows.map((r) => ({ ...r, rev: (existing.get(r.id) ?? 0) + 1 })));
  });
  listener?.();
}
