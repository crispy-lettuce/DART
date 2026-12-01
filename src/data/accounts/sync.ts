import type { AccountRecord, DartDb, PlayerRecord, PushedRecord } from '../db';
import { addPlayer, cleanName } from '../players';
import { applyPulled } from '../sync/engine';
import { eventKey, markDirty, onLocalChange } from '../sync/outbox';
import { type PulledItem, RemoteError, type SyncItem } from '../sync/remote';
import { type AuthClient, AuthError, type Session, normaliseEmail } from './auth';
import type { AccountRemote } from './remote';

export type AccountPhase = 'idle' | 'syncing' | 'offline' | 'error' | 'signedOut';

export interface AccountStatus {
  phase: AccountPhase;
  error: string | null;
}

/** Who a new sign-in is: an existing player on this device, or a new one with this name. */
export type PersonChoice = { playerId: string } | { name: string };

export interface AccountSyncer {
  getStatus(userId: string): AccountStatus;
  /** True if any account last failed or was offline. */
  needsRetry(): boolean;
  subscribe(fn: () => void): () => void;
  /** Signs a person in, and fetches what their account already holds. */
  signIn(email: string, password: string): Promise<{ account: AccountRecord; needsPerson: boolean }>;
  /** Says which local player is this person. */
  linkPerson(userId: string, choice: PersonChoice): Promise<void>;
  /** Fetches everyone with an account (needs someone signed in on this device). */
  refreshMembers(): Promise<void>;
  /**
   * Brings a member onto this device as a player, so they can be picked for a match and their
   * matches reach their account. A member who has never been set up needs `choice`: an
   * unlinked player already here, or a new name.
   */
  addMember(userId: string, choice?: PersonChoice): Promise<PlayerRecord>;
  /** Stops syncing for this person on this device. Their data stays here and in their account. */
  signOut(userId: string): Promise<void>;
  /** Deletes the account and everything stored under it. The player and matches stay on this device. */
  deleteAccount(userId: string): Promise<void>;
  syncAccount(userId: string): Promise<void>;
  syncAll(): Promise<void>;
}

const IDLE: AccountStatus = { phase: 'idle', error: null };
const BATCH = 200;
/** A token is renewed when it has less than this left. */
const RENEW_MARGIN_MS = 60_000;

interface Pending {
  item: SyncItem;
  mark: { id: string; ts?: number; seq?: number };
}

const pid = (userId: string, kind: 'player' | 'game', key: string) => `${userId}|${kind}:${key}`;

export function createAccountSyncer(
  db: DartDb,
  auth: AuthClient,
  remote: AccountRemote,
  now: () => number = Date.now,
): AccountSyncer {
  const statuses = new Map<string, AccountStatus>();
  const subs = new Set<() => void>();
  const setStatus = (userId: string, s: AccountStatus) => {
    statuses.set(userId, s);
    for (const f of [...subs]) f();
  };

  /** A working access token for the account, renewed if it is about to run out. */
  async function token(userId: string, force = false): Promise<string> {
    const acct = await db.accounts.get(userId);
    if (!acct?.session) throw new AuthError('Signed out', 'expired');
    const s = acct.session;
    if (!force && s.expiresAt - now() > RENEW_MARGIN_MS) return s.accessToken;
    let fresh: Session;
    try {
      fresh = await auth.refresh(s.refreshToken);
    } catch (e) {
      if (e instanceof AuthError && e.kind === 'expired') await db.accounts.update(userId, { session: null });
      throw e;
    }
    await db.accounts.update(userId, {
      session: { accessToken: fresh.accessToken, refreshToken: fresh.refreshToken, expiresAt: fresh.expiresAt },
    });
    return fresh.accessToken;
  }

  /** Runs a call with the account's token; if the server turns the token down, renews it and tries once more. */
  async function withToken<T>(userId: string, fn: (t: string) => Promise<T>): Promise<T> {
    try {
      return await fn(await token(userId));
    } catch (e) {
      if (e instanceof RemoteError && (e.status === 401 || e.status === 403)) return fn(await token(userId, true));
      throw e;
    }
  }

  async function putMarks(marks: Pending['mark'][]): Promise<void> {
    const merged = new Map<string, { ts: number; seq: number }>();
    for (const m of marks) {
      const cur = merged.get(m.id) ?? { ts: 0, seq: 0 };
      merged.set(m.id, { ts: Math.max(cur.ts, m.ts ?? 0), seq: Math.max(cur.seq, m.seq ?? 0) });
    }
    await db.transaction('rw', db.acctPushed, async () => {
      for (const [id, v] of merged) {
        const cur = await db.acctPushed.get(id);
        const next: PushedRecord = { id, ts: Math.max(cur?.ts ?? 0, v.ts), seq: Math.max(cur?.seq ?? 0, v.seq) };
        await db.acctPushed.put(next);
      }
    });
  }

  /** What an account is missing: its player, and their matches and the events after what was sent. */
  async function pendingFor(userId: string, playerId: string | null, withPlayer = true): Promise<Pending[]> {
    if (!playerId) return [];
    const out: Pending[] = [];
    const player = await db.players.get(playerId);
    if (player && withPlayer) {
      const ts = player.updatedAt ?? player.createdAt;
      const id = pid(userId, 'player', playerId);
      const m = await db.acctPushed.get(id);
      if (!m || ts > m.ts) out.push({ item: { kind: 'player', key: playerId, data: player, ts }, mark: { id, ts } });
    }
    const games = (await db.games.toArray()).filter((g) =>
      g.participants.some((p) => p.members.some((member) => member.id === playerId)),
    );
    for (const g of games) {
      const id = pid(userId, 'game', g.id);
      const m = await db.acctPushed.get(id);
      if (!m || g.updatedAt > m.ts) {
        out.push({ item: { kind: 'game', key: g.id, data: g, ts: g.updatedAt }, mark: { id, ts: g.updatedAt } });
      }
      const events = await db.events
        .where('[gameId+seq]')
        .between([g.id, m?.seq ?? 0], [g.id, Infinity], false, true)
        .toArray();
      for (const e of events) {
        out.push({
          item: {
            kind: 'event',
            key: eventKey(g.id, e.seq),
            data: { gameId: g.id, seq: e.seq, event: e.event },
            ts: e.event.createdAt ?? 0,
          },
          mark: { id, seq: e.seq },
        });
      }
    }
    return out;
  }

  async function pushAll(acct: AccountRecord): Promise<void> {
    const pending = await pendingFor(acct.userId, acct.playerId);
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      await withToken(acct.userId, (t) =>
        remote.push(
          t,
          batch.map((p) => p.item),
        ),
      );
      await putMarks(batch.map((p) => p.mark));
    }
  }

  /** Someone signed in here, whose token can be used for member-wide calls. */
  async function anySignedIn(): Promise<string | null> {
    return (await db.accounts.orderBy('addedAt').toArray()).find((a) => a.session)?.userId ?? null;
  }

  /**
   * Sends matches to the accounts of members who played here but aren't signed in here,
   * using the token of someone who is. Their account checks the player is theirs.
   */
  async function pushForMembers(): Promise<void> {
    const via = await anySignedIn();
    if (!via) return;
    const signedInHere = new Set((await db.accounts.toArray()).filter((a) => a.session).map((a) => a.userId));
    const members = new Map((await db.members.toArray()).map((m) => [m.userId, m]));
    const players = (await db.players.toArray()).filter(
      (p) => p.userId !== undefined && !signedInHere.has(p.userId) && members.has(p.userId),
    );
    for (const p of players) {
      const owner = p.userId as string;
      const theirs = members.get(owner)?.player;
      // If their account already has a different player, don't offer this one; matches still go.
      const pending = await pendingFor(owner, p.id, !theirs || theirs.id === p.id);
      for (let i = 0; i < pending.length; i += BATCH) {
        const batch = pending.slice(i, i + BATCH);
        await withToken(via, (t) =>
          remote.pushFor(
            t,
            owner,
            batch.map((x) => x.item),
          ),
        );
        await putMarks(batch.map((x) => x.mark));
      }
    }
  }

  async function refreshMembers(): Promise<void> {
    const via = await anySignedIn();
    if (!via) return;
    const list = await withToken(via, (t) => remote.members(t));
    const ids = new Set(list.map((m) => m.userId));
    await db.transaction('rw', db.members, db.players, db.accounts, db.outbox, async () => {
      const cursors = new Map((await db.members.toArray()).map((m) => [m.userId, m.cursor]));
      await db.members.clear();
      await db.members.bulkPut(
        list.map((m) => {
          const cursor = cursors.get(m.userId);
          return cursor === undefined ? m : { ...m, cursor };
        }),
      );
      // A member whose account has been deleted: their player stays here, no longer linked.
      const here = new Set((await db.accounts.toArray()).map((a) => a.userId));
      for (const p of await db.players.toArray()) {
        if (p.userId === undefined || ids.has(p.userId) || here.has(p.userId)) continue;
        const unlinked: PlayerRecord = { ...p, updatedAt: now() };
        delete unlinked.userId;
        await db.players.put(unlinked);
        await markDirty(db, [{ kind: 'player', key: p.id }]);
      }
    });
  }

  /**
   * Reads the accounts of members not signed in here, so their player, matches and stats are
   * all on this device (every member can read every account).
   */
  async function pullMembers(): Promise<void> {
    const via = await anySignedIn();
    if (!via) return;
    const signedInHere = new Set((await db.accounts.toArray()).filter((a) => a.session).map((a) => a.userId));
    for (const m of await db.members.toArray()) {
      if (signedInHere.has(m.userId)) continue; // their own sync reads it
      let since = m.cursor ?? 0;
      for (;;) {
        const r = await withToken(via, (t) => remote.pullFor(t, m.userId, since, 500));
        await applyPulled(db, r.items, true);
        await markReceived(m.userId, r.items);
        since = r.maxSeq;
        await db.members.update(m.userId, { cursor: since });
        if (!r.more) break;
      }
    }
  }

  let membersFailed = false;
  async function syncMembers(): Promise<void> {
    try {
      await refreshMembers();
      await pullMembers();
      await pushForMembers();
      membersFailed = false;
    } catch {
      membersFailed = true; // tried again with the next sync
      for (const f of [...subs]) f();
    }
  }

  /** Notes that what was just received is already in the account, so it isn't sent back. */
  async function markReceived(userId: string, items: readonly PulledItem[]): Promise<void> {
    const marks: Pending['mark'][] = [];
    for (const it of items) {
      if (it.kind === 'player') marks.push({ id: pid(userId, 'player', it.key), ts: it.ts });
      else if (it.kind === 'game') marks.push({ id: pid(userId, 'game', it.key), ts: it.ts });
      else {
        const d = it.data as { gameId?: unknown; seq?: unknown };
        if (typeof d.gameId === 'string' && typeof d.seq === 'number') {
          marks.push({ id: pid(userId, 'game', d.gameId), seq: d.seq });
        }
      }
    }
    await putMarks(marks);
  }

  async function pullAll(userId: string): Promise<void> {
    let since = (await db.accounts.get(userId))?.cursor ?? 0;
    for (;;) {
      const r = await withToken(userId, (t) => remote.pull(t, since, 500));
      await applyPulled(db, r.items, true);
      await markReceived(userId, r.items);
      since = r.maxSeq;
      await db.accounts.update(userId, { cursor: since });
      if (!r.more) break;
    }
  }

  /** The local player that carries this account's id, if one has arrived (from the account itself). */
  async function adoptPlayer(userId: string): Promise<void> {
    const acct = await db.accounts.get(userId);
    if (!acct || acct.playerId) return;
    const mine = (await db.players.toArray()).find((p) => p.userId === userId);
    if (mine) await db.accounts.update(userId, { playerId: mine.id });
  }

  async function runOnce(userId: string): Promise<void> {
    const acct = await db.accounts.get(userId);
    if (!acct) return;
    if (!acct.session) return setStatus(userId, { phase: 'signedOut', error: null });
    setStatus(userId, { phase: 'syncing', error: null });
    try {
      await pullAll(userId);
      await adoptPlayer(userId);
      const fresh = await db.accounts.get(userId);
      if (fresh) await pushAll(fresh);
      await db.accounts.update(userId, { lastSync: now() });
      setStatus(userId, { phase: 'idle', error: null });
    } catch (e) {
      if (e instanceof AuthError && e.kind === 'expired') {
        setStatus(userId, { phase: 'signedOut', error: null });
      } else if ((e instanceof RemoteError && e.offline) || (e instanceof AuthError && e.kind === 'offline')) {
        setStatus(userId, { phase: 'offline', error: null });
      } else {
        setStatus(userId, { phase: 'error', error: e instanceof Error ? e.message : String(e) });
      }
      throw e;
    }
  }

  const running = new Map<string, Promise<void>>();
  const again = new Set<string>();
  function syncAccount(userId: string): Promise<void> {
    const cur = running.get(userId);
    if (cur) {
      again.add(userId);
      return cur;
    }
    const p = (async () => {
      try {
        do {
          again.delete(userId);
          await runOnce(userId);
        } while (again.has(userId));
      } catch {
        // runOnce has already put the problem in the status
      } finally {
        running.delete(userId);
      }
    })();
    running.set(userId, p);
    return p;
  }

  async function linkPlayer(userId: string, playerId: string): Promise<void> {
    const taken = (await db.accounts.toArray()).find((a) => a.playerId === playerId && a.userId !== userId);
    if (taken) throw new Error('That player is already someone else on this device');
    await db.transaction('rw', db.players, db.accounts, db.outbox, async () => {
      const p = await db.players.get(playerId);
      if (!p) throw new Error('No such player');
      if (p.userId !== undefined && p.userId !== userId)
        throw new Error('That player is already linked to another account');
      await db.players.put({ ...p, userId, updatedAt: now() });
      await db.accounts.update(userId, { playerId });
      await markDirty(db, [{ kind: 'player', key: playerId }]);
    });
  }

  /** Remembers a new session on this device and fetches what the account already holds. */
  async function startSession(
    email: string,
    session: Session,
  ): Promise<{ account: AccountRecord; needsPerson: boolean }> {
    const existing = await db.accounts.get(session.userId);
    const mine = (await db.players.toArray()).find((p) => p.userId === session.userId);
    const record: AccountRecord = {
      userId: session.userId,
      email: session.email || normaliseEmail(email),
      playerId: existing?.playerId ?? mine?.id ?? null,
      session: {
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
      },
      cursor: existing?.cursor ?? 0,
      lastSync: existing?.lastSync ?? null,
      addedAt: existing?.addedAt ?? now(),
    };
    await db.accounts.put(record);
    // On a new device this brings the person and their matches.
    await syncAccount(session.userId);
    const account = (await db.accounts.get(session.userId)) ?? record;
    return { account, needsPerson: account.playerId === null };
  }

  return {
    getStatus: (userId) => statuses.get(userId) ?? IDLE,
    needsRetry: () => membersFailed || [...statuses.values()].some((s) => s.phase === 'offline' || s.phase === 'error'),
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    signIn: async (email, password) => startSession(email, await auth.signInWithPassword(email, password)),
    async linkPerson(userId, choice) {
      const acct = await db.accounts.get(userId);
      if (!acct) throw new Error('That person is not signed in');
      if ('playerId' in choice) {
        await linkPlayer(userId, choice.playerId);
      } else {
        const name = cleanName(choice.name);
        if (!name) throw new Error('Please give a name');
        const p: PlayerRecord = await addPlayer(db, { name });
        await linkPlayer(userId, p.id);
      }
      await syncAccount(userId);
    },
    async signOut(userId) {
      const acct = await db.accounts.get(userId);
      if (!acct) return;
      if (acct.session) await auth.signOut(acct.session.accessToken);
      await db.accounts.update(userId, { session: null });
      setStatus(userId, { phase: 'signedOut', error: null });
    },
    async deleteAccount(userId) {
      const acct = await db.accounts.get(userId);
      if (!acct) return;
      await withToken(userId, (t) => remote.deleteAccount(t));
      await db.transaction('rw', db.accounts, db.acctPushed, db.players, db.outbox, db.members, async () => {
        await db.accounts.delete(userId);
        await db.members.delete(userId);
        const marks = (await db.acctPushed.toCollection().primaryKeys()).filter((k) => k.startsWith(`${userId}|`));
        await db.acctPushed.bulkDelete(marks);
        if (acct.playerId) {
          const p = await db.players.get(acct.playerId);
          if (p) {
            const unlinked: PlayerRecord = { ...p, updatedAt: now() };
            delete unlinked.userId;
            await db.players.put(unlinked);
            await markDirty(db, [{ kind: 'player', key: p.id }]);
          }
        }
      });
      statuses.delete(userId);
      for (const f of [...subs]) f();
    },
    syncAccount,
    async syncAll() {
      const accounts = await db.accounts.toArray();
      await Promise.all(accounts.filter((a) => a.session).map((a) => syncAccount(a.userId)));
      await syncMembers();
    },
    refreshMembers,
    async addMember(userId, choice) {
      const existing = (await db.players.toArray()).find((p) => p.userId === userId);
      if (existing) return existing;
      const member = await db.members.get(userId);
      if (!member) throw new Error('That person is not a member');
      if (member.player) {
        const p = member.player;
        await applyPulled(db, [{ kind: 'player', key: p.id, data: p, ts: p.updatedAt ?? p.createdAt, seq: 0 }], true);
        await putMarks([{ id: pid(userId, 'player', p.id), ts: p.updatedAt ?? p.createdAt }]);
        const here = await db.players.get(p.id);
        if (here?.userId === userId) return here;
        throw new Error('Could not add that person');
      }
      if (!choice) throw new Error('Say who this is first');
      let playerId: string;
      if ('playerId' in choice) {
        const p = await db.players.get(choice.playerId);
        if (!p) throw new Error('No such player');
        if (p.userId !== undefined) throw new Error('That player is already linked to an account');
        if ((await db.accounts.toArray()).some((a) => a.playerId === p.id))
          throw new Error('That player is already someone else on this device');
        playerId = p.id;
      } else {
        const name = cleanName(choice.name);
        if (!name) throw new Error('Please give a name');
        playerId = (await addPlayer(db, { name })).id;
      }
      let linked: PlayerRecord | undefined;
      await db.transaction('rw', db.players, db.outbox, async () => {
        const p = await db.players.get(playerId);
        if (!p) throw new Error('No such player');
        linked = { ...p, userId, updatedAt: now() };
        await db.players.put(linked);
        await markDirty(db, [{ kind: 'player', key: playerId }]);
      });
      return linked as PlayerRecord;
    },
  };
}

/**
 * Starts the triggers for account sync: a local change (after a short pause), coming back
 * online, the app coming to the front, a periodic check, and a retry after a failure.
 * Returns a function that stops them.
 */
export function startAccountSync(syncer: AccountSyncer): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncer.syncAll(), ms);
  };
  const stopListening = onLocalChange(() => soon(1500));
  const onVisible = () => {
    if (document.visibilityState === 'visible') soon(500);
  };
  const onOnline = () => soon(500);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  const interval = setInterval(
    () => {
      if (document.visibilityState === 'visible') void syncer.syncAll();
    },
    5 * 60 * 1000,
  );
  const unsub = syncer.subscribe(() => {
    // Try again in a while if anyone is offline or failing.
    if (syncer.needsRetry()) soon(30_000);
  });
  soon(1000);
  return () => {
    clearTimeout(timer);
    clearInterval(interval);
    stopListening();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    unsub();
  };
}
