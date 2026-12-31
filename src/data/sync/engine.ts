import type { DartDb, GameRecord, OutboxRecord, PlayerRecord } from '../db';
import { loadEvents, refreshRecord } from '../games';
import { replayGame } from '../rules';
import { getValue, setValue } from '../settings';
import { eventKey, markAllDirty, markDirty, onLocalChange } from './outbox';
import { type PulledItem, type Remote, RemoteError, type SyncItem } from './remote';
import { deriveKey, normaliseCode } from './vault';

export type SyncPhase = 'off' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  enabled: boolean;
  phase: SyncPhase;
  /** When the last full sync finished (ms since 1970). */
  lastSync: number | null;
  /** Records changed on this device and not yet backed up. */
  pending: number;
  /** Events where another device had written something different at the same place. */
  conflicts: number;
  error: string | null;
}

const OFF: SyncStatus = { enabled: false, phase: 'off', lastSync: null, pending: 0, conflicts: 0, error: null };

const BATCH = 200;
const K_CODE = 'sync.code';
const K_CURSOR = 'sync.cursor';
const K_LAST = 'sync.last';
const K_CONFLICTS = 'sync.conflicts';

/** What an apply of pulled records changed on this device. */
export interface ApplyResult {
  players: number;
  games: number;
  events: number;
  conflicts: number;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Merges records pulled from the backup into this device, never overwriting newer
 * local data: players and games are last-writer-wins, and events (which never change)
 * are only added. An event that differs from the local one at the same place is
 * counted as a conflict and the local one is kept.
 */
export async function applyPulled(
  db: DartDb,
  items: readonly PulledItem[],
  /** Queue what was applied for the online backup too (used when importing a file). */
  markForBackup = false,
): Promise<ApplyResult> {
  const out: ApplyResult = { players: 0, games: 0, events: 0, conflicts: 0 };
  const applied: { kind: 'player' | 'game' | 'event'; key: string }[] = [];
  const touched = new Set<string>();
  await db.transaction('rw', db.players, db.games, db.events, db.outbox, async () => {
    for (const it of items) {
      if (!isObj(it.data)) continue;
      if (it.kind === 'player') {
        const p = it.data as unknown as PlayerRecord;
        if (typeof p.id !== 'string' || typeof p.name !== 'string') continue;
        const cur = await db.players.get(p.id);
        if (!cur || (cur.updatedAt ?? cur.createdAt) < it.ts) {
          await db.players.put(p);
          out.players++;
          applied.push({ kind: 'player', key: p.id });
        }
      } else if (it.kind === 'game') {
        const g = it.data as unknown as GameRecord;
        if (typeof g.id !== 'string' || !isObj(g.settings)) continue;
        const cur = await db.games.get(g.id);
        if (!cur || cur.updatedAt < it.ts) {
          await db.games.put(g);
          out.games++;
          touched.add(g.id);
          applied.push({ kind: 'game', key: g.id });
        }
      } else {
        const { gameId, seq, event } = it.data as { gameId?: unknown; seq?: unknown; event?: unknown };
        if (typeof gameId !== 'string' || typeof seq !== 'number' || !isObj(event)) continue;
        const cur = await db.events.get([gameId, seq]);
        if (!cur) {
          await db.events.add({ gameId, seq, event: event as never });
          out.events++;
          touched.add(gameId);
          applied.push({ kind: 'event', key: eventKey(gameId, seq) });
        } else if (JSON.stringify(cur.event) !== JSON.stringify(event)) {
          out.conflicts++;
        }
      }
    }
    for (const id of touched) await catchUp(db, id);
    if (markForBackup && applied.length > 0) await markDirty(db, applied);
  });
  return out;
}

/**
 * A record says "in progress" but its events say the match is over: the record came from a device
 * that changed it (a rename, say) before hearing the end. The events are right, so the record
 * follows them. Its `updatedAt` stays: every device works this out for itself.
 */
async function catchUp(db: DartDb, gameId: string): Promise<void> {
  const g = await db.games.get(gameId);
  if (g?.status !== 'inProgress') return;
  const events = await loadEvents(db, gameId);
  // Some may still be on their way; wait until none is missing.
  if (events.length === 0 || events.at(-1)?.seq !== events.length) return;
  try {
    const { state } = replayGame(g.type, events);
    if (state.status !== 'finished' && state.status !== 'abandoned') return;
    const ended = events.at(-1)?.createdAt ?? g.updatedAt;
    await db.games.put({ ...refreshRecord(g, state, ended), updatedAt: g.updatedAt });
  } catch {
    // a log that can't be replayed is left as it is
  }
}

async function buildItems(db: DartDb, rows: readonly OutboxRecord[]): Promise<SyncItem[]> {
  const items: SyncItem[] = [];
  for (const r of rows) {
    if (r.kind === 'player') {
      const p = await db.players.get(r.key);
      if (p) items.push({ kind: 'player', key: r.key, data: p, ts: p.updatedAt ?? p.createdAt });
    } else if (r.kind === 'game') {
      const g = await db.games.get(r.key);
      if (g) items.push({ kind: 'game', key: r.key, data: g, ts: g.updatedAt });
    } else {
      const i = r.key.lastIndexOf(':');
      const gameId = r.key.slice(0, i);
      const seq = Number(r.key.slice(i + 1));
      const e = await db.events.get([gameId, seq]);
      if (e)
        items.push({ kind: 'event', key: r.key, data: { gameId, seq, event: e.event }, ts: e.event.createdAt ?? 0 });
    }
  }
  return items;
}

/** Removes uploaded rows from the outbox, unless they changed again while uploading. */
async function clearOutbox(db: DartDb, rows: readonly OutboxRecord[]): Promise<void> {
  await db.transaction('rw', db.outbox, async () => {
    for (const r of rows) {
      const cur = await db.outbox.get(r.id);
      if (cur && cur.rev === r.rev) await db.outbox.delete(r.id);
    }
  });
}

export interface Syncer {
  getStatus(): SyncStatus;
  subscribe(fn: () => void): () => void;
  /** Loads the saved state; call once at start. */
  init(): Promise<void>;
  /** Backs up and pulls now (or soon, if a sync is already running). Never throws. */
  syncNow(): Promise<void>;
  /** Turns backup on with a recovery code; uploads everything on this device. */
  enable(code: string): Promise<void>;
  /** Looks for a backup with this code; if found, turns backup on with it and merges. */
  restore(input: string): Promise<{ found: boolean; players: number; games: number }>;
  /** Turns backup off. With `deleteCloud`, also deletes the copy on the server (throws if that fails). */
  disable(deleteCloud: boolean): Promise<void>;
  getCode(): Promise<string | undefined>;
}

export function createSyncer(db: DartDb, remote: Remote, now: () => number = Date.now): Syncer {
  let status: SyncStatus = OFF;
  const subs = new Set<() => void>();
  const set = (p: Partial<SyncStatus>) => {
    status = { ...status, ...p };
    for (const f of [...subs]) f();
  };
  const refreshPending = async () => set({ pending: await db.outbox.count() });

  async function runOnce(): Promise<void> {
    const code = await getValue<string>(db, K_CODE);
    if (!code) return set({ ...OFF });
    const key = await deriveKey(code);
    set({ enabled: true, phase: 'syncing', error: null });
    let conflicts = (await getValue<number>(db, K_CONFLICTS)) ?? 0;
    try {
      // Each record is sent at most once per run. One that changes again meanwhile stays
      // in the outbox and goes in the next run (the change itself triggers one).
      const sentThisRun = new Set<string>();
      for (;;) {
        const rows = (await db.outbox.toArray()).filter((r) => !sentThisRun.has(r.id)).slice(0, BATCH);
        if (rows.length === 0) break;
        for (const r of rows) sentThisRun.add(r.id);
        const items = await buildItems(db, rows);
        if (items.length > 0) {
          const r = await remote.push(key, items);
          conflicts += r.conflicts.length;
        }
        await clearOutbox(db, rows);
        await refreshPending();
      }
      let since = (await getValue<number>(db, K_CURSOR)) ?? 0;
      for (;;) {
        const r = await remote.pull(key, since, 500);
        const applied = await applyPulled(db, r.items);
        conflicts += applied.conflicts;
        since = r.maxSeq;
        await setValue(db, K_CURSOR, since);
        if (!r.more) break;
      }
      const t = now();
      await setValue(db, K_LAST, t);
      await setValue(db, K_CONFLICTS, conflicts);
      set({ phase: 'idle', lastSync: t, conflicts, error: null });
    } catch (e) {
      const offline = e instanceof RemoteError && e.offline;
      set({
        phase: offline ? 'offline' : 'error',
        error: offline ? null : e instanceof Error ? e.message : String(e),
      });
      throw e;
    } finally {
      await refreshPending();
    }
  }

  let running: Promise<void> | null = null;
  let again = false;
  const syncNow = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          again = false;
          await runOnce();
        } while (again);
      } catch {
        // runOnce has already put the problem in the status
      } finally {
        running = null;
      }
    })();
    return running;
  };

  async function enable(code: string): Promise<void> {
    await setValue(db, K_CODE, code);
    await setValue(db, K_CURSOR, 0);
    await setValue(db, K_CONFLICTS, 0);
    await markAllDirty(db);
    set({ enabled: true, phase: 'idle', lastSync: null, conflicts: 0, error: null });
    await refreshPending();
    await syncNow();
  }

  return {
    getStatus: () => status,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    async init() {
      const code = await getValue<string>(db, K_CODE);
      set(
        code
          ? {
              enabled: true,
              phase: 'idle',
              lastSync: (await getValue<number>(db, K_LAST)) ?? null,
              conflicts: (await getValue<number>(db, K_CONFLICTS)) ?? 0,
            }
          : { ...OFF },
      );
      await refreshPending();
    },
    syncNow,
    enable,
    async restore(input) {
      const code = normaliseCode(input);
      if (!code) throw new Error("That doesn't look like a recovery code. It has 32 letters and digits.");
      const found = (await remote.pull(await deriveKey(code), 0, 1)).exists;
      if (!found) return { found: false, players: 0, games: 0 };
      await enable(code);
      if (status.phase === 'error') throw new Error(status.error ?? 'Restore did not finish');
      return { found: true, players: await db.players.count(), games: await db.games.count() };
    },
    async disable(deleteCloud) {
      const code = await getValue<string>(db, K_CODE);
      if (code && deleteCloud) await remote.remove(await deriveKey(code));
      await db.settings.bulkDelete([K_CODE, K_CURSOR, K_LAST, K_CONFLICTS]);
      await db.outbox.clear();
      set({ ...OFF });
    },
    getCode: () => getValue<string>(db, K_CODE),
  };
}

/**
 * Starts the triggers: a local change (after a short pause), coming back online,
 * the app coming to the front, a periodic check, and a retry after a failure.
 * Returns a function that stops them.
 */
export function startSync(syncer: Syncer): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncer.syncNow(), ms);
  };
  const onChange = () => {
    if (syncer.getStatus().enabled) soon(1500);
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible' && syncer.getStatus().enabled) soon(500);
  };
  const onOnline = () => soon(500);
  const stopListening = onLocalChange(onChange);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  const interval = setInterval(
    () => {
      const s = syncer.getStatus();
      if (s.enabled && document.visibilityState === 'visible') void syncer.syncNow();
    },
    5 * 60 * 1000,
  );
  const unsub = syncer.subscribe(() => {
    const s = syncer.getStatus();
    if (s.phase === 'offline' || s.phase === 'error') soon(30_000);
  });
  void syncer.init().then(() => soon(1000));
  return () => {
    clearTimeout(timer);
    clearInterval(interval);
    stopListening();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    unsub();
  };
}
