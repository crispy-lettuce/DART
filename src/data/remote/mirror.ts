import type { GameEvent, Participant } from '../../engine';
import type { DartDb, GameRecord } from '../db';
import { refreshRecord } from '../games';
import { type AnySettings, replayGame } from '../rules';
import { eventKey, markDirty } from '../sync/outbox';

/**
 * The local copy of a remote match. The server holds the match's events in order; each device
 * keeps the same events, with the same sequence numbers, in its own game, so the ordinary game
 * screens, history and stats work on it unchanged.
 */

/** Creates the local game for a remote match from its first events (the start event at least). */
export async function createMirror(
  db: DartDb,
  meta: {
    type: 'x01' | 'cricket';
    names: Record<string, string>;
    remote: { code: string; role: 'host' | 'guest' };
  },
  events: readonly GameEvent<AnySettings>[],
  now = Date.now(),
): Promise<GameRecord> {
  const start = events[0];
  if (start?.kind !== 'start' || start.seq !== 1) throw new Error('A remote match starts with its start event');
  const replay = replayGame(meta.type, [...events]);
  const base = {
    id: crypto.randomUUID(),
    type: meta.type,
    settings: start.settings,
    participants: start.participants as Participant[],
    names: meta.names,
    status: 'inProgress',
    startedAt: start.createdAt ?? now,
    updatedAt: now,
    summary: '',
    remote: meta.remote,
  } as GameRecord;
  const game = refreshRecord(base, replay.state, now);
  await db.transaction('rw', db.games, db.events, db.outbox, async () => {
    await db.games.add(game);
    for (const e of events) await db.events.add({ gameId: game.id, seq: e.seq, event: e });
    await markDirty(db, [
      { kind: 'game', key: game.id },
      ...events.map((e) => ({ kind: 'event' as const, key: eventKey(game.id, e.seq) })),
    ]);
  });
  return game;
}

/** The highest sequence number in a game's log (0 if it has none). */
export async function lastSeq(db: DartDb, gameId: string): Promise<number> {
  const last = await db.events.where('[gameId+seq]').between([gameId, -Infinity], [gameId, Infinity]).last();
  return last?.seq ?? 0;
}

/**
 * Adds events from the server, each at its own sequence number (any already here are skipped),
 * and brings the game's status and summary up to date. Returns how many were added. Events the
 * rules reject are kept, like any event, and ignored by the replay on both devices.
 */
export async function addEvents(
  db: DartDb,
  gameId: string,
  events: readonly GameEvent<AnySettings>[],
  now = Date.now(),
): Promise<number> {
  if (events.length === 0) return 0;
  return db.transaction('rw', db.games, db.events, db.outbox, async () => {
    const game = await db.games.get(gameId);
    if (!game) return 0;
    let added = 0;
    for (const e of events) {
      if (await db.events.get([gameId, e.seq])) continue;
      await db.events.add({ gameId, seq: e.seq, event: e });
      await markDirty(db, [{ kind: 'event', key: eventKey(gameId, e.seq) }]);
      added++;
    }
    if (added > 0) await refresh(db, game, now);
    return added;
  });
}

/**
 * Removes this device's events after `seq`: they were never accepted by the server because the
 * other device wrote first (rare: an undo at the same moment as a dart). The server's events then
 * take their place.
 */
export async function dropAfter(db: DartDb, gameId: string, seq: number, now = Date.now()): Promise<number> {
  return db.transaction('rw', db.games, db.events, db.outbox, async () => {
    const game = await db.games.get(gameId);
    if (!game) return 0;
    const n = await db.events.where('[gameId+seq]').between([gameId, seq], [gameId, Infinity], false, true).delete();
    if (n > 0) await refresh(db, game, now);
    return n;
  });
}

async function refresh(db: DartDb, game: GameRecord, now: number): Promise<void> {
  const rows = await db.events.where('[gameId+seq]').between([game.id, -Infinity], [game.id, Infinity]).toArray();
  const replay = replayGame(
    game.type,
    rows.map((r) => r.event),
  );
  await db.games.put(refreshRecord(game, replay.state, now));
  await markDirty(db, [{ kind: 'game', key: game.id }]);
}
