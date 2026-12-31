import type { DartDb, GameRecord } from './db';
import { getValue } from './settings';

/**
 * One match, one entry. Each phone in a remote match keeps its own record of it, under its own
 * id, and account sync then brings the other phone's record here too (docs/REMOTE.md, "Two
 * records"). Everything that lists or counts matches reads them through this file, so a remote
 * match is counted once. Records are never merged or removed: sync and backup carry them all.
 */

/** Where this device keeps its link to a remote match. */
export const linkKey = (code: string) => `remote:${code}`;

/** The same for every record of one match. Rematches share a code, but not a start time. */
const matchKey = (g: GameRecord): string => (g.remote ? `remote|${g.remote.code}|${g.startedAt}` : g.id);

/**
 * Whether this device plays this record of a match: always, unless it is a remote match that was
 * recorded by another phone. Playing on in another phone's record would sync into its live match.
 */
export async function playedHere(db: DartDb, g: GameRecord): Promise<boolean> {
  if (!g.remote) return true;
  const link = await getValue<{ role: string }>(db, linkKey(g.remote.code));
  return link?.role === g.remote.role;
}

/** The record to show for a match: this device's own, else a finished one, else the one with more events. */
async function choose(db: DartDb, records: readonly GameRecord[]): Promise<GameRecord | undefined> {
  const ranked = await Promise.all(
    records.map(async (g) => ({
      g,
      own: await playedHere(db, g),
      events: await db.events.where('gameId').equals(g.id).count(),
    })),
  );
  ranked.sort(
    (a, b) =>
      Number(b.own) - Number(a.own) ||
      Number(b.g.status === 'finished') - Number(a.g.status === 'finished') ||
      b.events - a.events ||
      (a.g.id < b.g.id ? -1 : 1),
  );
  const best = ranked[0];
  if (!best) return undefined;
  // Deleting any record deletes the match, so one that arrives later can't bring it back. The
  // exception: a match still being played here stays until it is over.
  const live = best.own && best.g.status === 'inProgress' && best.g.deletedAt === undefined;
  return live || records.every((g) => g.deletedAt === undefined) ? best.g : undefined;
}

/** Every match that isn't deleted, once each, in no particular order. */
export async function listMatches(db: DartDb): Promise<GameRecord[]> {
  const groups = new Map<string, GameRecord[]>();
  for (const g of await db.games.toArray()) {
    const key = matchKey(g);
    const group = groups.get(key);
    if (group) group.push(g);
    else groups.set(key, [g]);
  }
  const out: GameRecord[] = [];
  for (const records of groups.values()) {
    const only = records.length === 1 ? records[0] : undefined;
    const g = only ? (only.deletedAt === undefined ? only : undefined) : await choose(db, records);
    if (g) out.push(g);
  }
  return out;
}

export async function listFinished(db: DartDb): Promise<GameRecord[]> {
  return (await listMatches(db)).filter((g) => g.status === 'finished');
}

export async function countFinished(db: DartDb): Promise<number> {
  return (await listFinished(db)).length;
}

/** Every record of the same match as `g`, `g` included. */
export async function recordsOf(db: DartDb, g: GameRecord): Promise<GameRecord[]> {
  if (!g.remote) return [g];
  const key = matchKey(g);
  return (await db.games.toArray()).filter((x) => matchKey(x) === key);
}

async function inProgress(db: DartDb, here: boolean): Promise<GameRecord[]> {
  const games = (await listMatches(db)).filter((g) => g.status === 'inProgress');
  const mine = await Promise.all(games.map((g) => playedHere(db, g)));
  return games.filter((_, i) => mine[i] === here).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Every unfinished match that can be played on here, most recently played first. */
export const listUnfinished = (db: DartDb): Promise<GameRecord[]> => inProgress(db, true);

/** Unfinished remote matches that other phones are playing: they can be looked at, not played. */
export const listElsewhere = (db: DartDb): Promise<GameRecord[]> => inProgress(db, false);
