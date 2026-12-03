import type { GameEvent, Participant } from '../../engine';
import type { DartDb, GameRecord } from '../db';
import { appendInput, createGame, loadEvents } from '../games';
import type { AnySettings } from '../rules';
import { getValue, setValue } from '../settings';
import { eventKey, markDirty } from '../sync/outbox';
import { RemoteError } from '../sync/remote';
import {
  type RemoteApi,
  type RemoteGameSetup,
  type RemoteMessage,
  type RemotePerson,
  type RemoteRole,
  type RemoteStatus,
  newRemoteKey,
} from './client';
import { addEvents, createMirror, dropAfter, lastSeq } from './mirror';
import { type RemotePlayers, validStart, vetEvent } from './vet';

/**
 * This device's side of a remote match (docs/REMOTE.md). The link to the match (its code, this
 * device's secret key and how far it has synced) is kept on the device; the match itself is an
 * ordinary local game with `remote` set, whose events are copied both ways with the server.
 */

export interface RemoteLink {
  readonly code: string;
  readonly role: RemoteRole;
  /** This device's secret for the match. Only its hash is on the server. */
  readonly key: string;
  readonly me: RemotePerson;
  readonly them: RemotePerson | null;
  readonly game: RemoteGameSetup;
  /** Each rematch is a new round, with its own local game. */
  readonly round: number;
  readonly gameId: string | null;
  /** The highest sequence number both this device and the server have. */
  readonly acked: number;
  /** The id of the last message read. */
  readonly msgSince: number;
  readonly status: RemoteStatus;
  readonly createdAt: number;
}

const LINKS = 'remote:links';
const linkKey = (code: string) => `remote:${code}`;

export async function getLink(db: DartDb, code: string): Promise<RemoteLink | undefined> {
  return getValue<RemoteLink>(db, linkKey(code));
}

async function saveLink(db: DartDb, link: RemoteLink): Promise<RemoteLink> {
  await setValue(db, linkKey(link.code), link);
  const codes = (await getValue<string[]>(db, LINKS)) ?? [];
  if (!codes.includes(link.code)) await setValue(db, LINKS, [link.code, ...codes]);
  return link;
}

/** Remote matches this device is in, newest first. */
export async function listLinks(db: DartDb): Promise<RemoteLink[]> {
  const codes = (await getValue<string[]>(db, LINKS)) ?? [];
  const links = await Promise.all(codes.map((c) => getLink(db, c)));
  return links.filter((l): l is RemoteLink => l !== undefined);
}

/** Forgets a match on this device (its games stay in History). */
export async function forgetLink(db: DartDb, code: string): Promise<void> {
  const codes = (await getValue<string[]>(db, LINKS)) ?? [];
  await setValue(
    db,
    LINKS,
    codes.filter((c) => c !== code),
  );
  await db.settings.delete(linkKey(code));
}

/** Starts a remote match: the server gives it a code for the other player to join with. */
export async function hostMatch(
  db: DartDb,
  api: RemoteApi,
  me: RemotePerson,
  game: RemoteGameSetup,
  now = Date.now(),
): Promise<RemoteLink> {
  const key = newRemoteKey();
  const code = await api.create(key, me, game);
  return saveLink(db, {
    code,
    role: 'host',
    key,
    me,
    them: null,
    game,
    round: 1,
    gameId: null,
    acked: 0,
    msgSince: 0,
    status: 'waiting',
    createdAt: now,
  });
}

/** Joins a match with its code. The match starts when the host starts it. */
export async function joinMatch(
  db: DartDb,
  api: RemoteApi,
  code: string,
  me: RemotePerson,
  now = Date.now(),
): Promise<RemoteLink> {
  const existing = await getLink(db, code);
  if (existing) return existing;
  const key = newRemoteKey();
  const j = await api.join(code, key, me);
  if (j.host.id === me.id) throw new RemoteError('You can’t play against yourself: pick another player.', false);
  return saveLink(db, {
    code: j.code,
    role: 'guest',
    key,
    me,
    them: j.host,
    game: j.game,
    round: j.round,
    gameId: null,
    acked: 0,
    msgSince: 0,
    status: j.status,
    createdAt: now,
  });
}

const players = (link: RemoteLink): RemotePlayers | null =>
  link.them
    ? link.role === 'host'
      ? { host: link.me.id, guest: link.them.id }
      : { host: link.them.id, guest: link.me.id }
    : null;

function namesOf(link: RemoteLink): Record<string, string> {
  return { [link.me.id]: link.me.name, ...(link.them ? { [link.them.id]: link.them.name } : {}) };
}

/** A starter draw for a "random" first thrower: either player, fairly. */
function draw(): number {
  const a = new Uint8Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 0) & 1;
}

/**
 * Creates this round's local game and its start event (and the starter, when it is drawn at
 * random), to be sent to the server by the next sync. `order` is the throwing order.
 */
async function openRound(
  db: DartDb,
  link: RemoteLink,
  order: readonly RemotePerson[],
  now: number,
): Promise<GameRecord> {
  const participants: Participant[] = order.map((p) => ({ id: p.id, members: [{ id: p.id }] }));
  const settings = link.game.settings as AnySettings;
  const game = await createGame(
    db,
    { type: link.game.type, settings, participants, names: namesOf(link) } as Parameters<typeof createGame>[1],
    now,
  );
  await db.games.update(game.id, { remote: { code: link.code, role: link.role } });
  const first = (settings as { firstStarter?: { kind: string } }).firstStarter;
  if (first?.kind === 'random' || first?.kind === 'bullUp') {
    const who = participants[draw()];
    if (who) await appendInput(db, game.id, { kind: 'starter', participantId: who.id }, now);
  }
  return { ...game, remote: { code: link.code, role: link.role } };
}

/** The host starts the match once the other player has joined. */
export async function startHosted(db: DartDb, api: RemoteApi, code: string, now = Date.now()): Promise<RemoteLink> {
  let link = await getLink(db, code);
  if (!link || link.role !== 'host') throw new Error('Only the host can start a remote match');
  if (link.gameId) return link;
  const pull = await api.pull(code, link.key, link.round, 0, link.msgSince);
  if (!pull.guest) throw new RemoteError('Nobody has joined yet.', false);
  if (pull.guest.id === link.me.id) throw new RemoteError('You can’t play against yourself.', false);
  link = { ...link, them: pull.guest };
  await api.start(code, link.key);
  const game = await openRound(db, link, [link.me, pull.guest], now);
  return saveLink(db, { ...link, gameId: game.id, status: 'playing' });
}

export interface SyncResult {
  readonly link: RemoteLink;
  readonly status: RemoteStatus;
  /** Events added from the other device. */
  readonly added: number;
  /** Local events the server refused because the other device wrote first; they were taken back. */
  readonly rolledBack: number;
  readonly messages: readonly RemoteMessage[];
  /** Seconds since the other device was last heard from. */
  readonly otherSeenAgo: number | null;
}

/**
 * One round trip: sends this device's new events, then fetches the other device's. Safe to run
 * as often as you like; a failed request changes nothing and the next sync carries on.
 */
export async function syncRemote(db: DartDb, api: RemoteApi, code: string, now = Date.now()): Promise<SyncResult> {
  let link = await getLink(db, code);
  if (!link) throw new Error(`No remote match ${code} on this device`);
  let rolledBack = 0;

  // 1. Send what this device added since the last sync, in order.
  const gameId = link.gameId;
  if (gameId) {
    const from = link.acked;
    const all = await loadEvents(db, gameId);
    const who = players(link);
    for (const [i, own] of all.entries()) {
      if (own.seq <= from) continue;
      // Stored and sent exactly as the other phone will store it (vet.ts), so both copies match.
      const e: GameEvent<AnySettings> = who ? vetEvent(link.game.type, all.slice(0, i), own, link.role, who) : own;
      if (e !== own) {
        await db.events.put({ gameId, seq: e.seq, event: e });
        await markDirty(db, [{ kind: 'event', key: eventKey(gameId, e.seq) }]);
        all[i] = e;
      }
      const r = await api.append(code, link.key, link.round, e.seq, e);
      if (!r.ok) {
        // A rematch has begun: this round is over and its last events stay on this device only.
        if (r.round !== link.round) break;
        // The other device got there first. Take back ours; the server's events replace them.
        rolledBack = await dropAfter(db, gameId, link.acked, now);
        break;
      }
      link = { ...link, acked: e.seq };
    }
  }

  // 2. Fetch everything after what both sides have.
  const pull = await api.pull(code, link.key, link.round, link.acked, link.msgSince);
  link = { ...link, status: pull.status, them: (link.role === 'host' ? pull.guest : pull.host) ?? link.them };
  if (pull.round > link.round) {
    // A rematch started on the other device: a new round, with a new local game.
    link = { ...link, round: pull.round, gameId: null, acked: 0 };
    return syncAgain(db, api, link, rolledBack, now);
  }
  const added = await take(db, link, pull.events, now);
  link = added.link;
  const msgSince = pull.messages.reduce((m, x) => Math.max(m, x.id), link.msgSince);
  link = await saveLink(db, { ...link, msgSince });
  return {
    link,
    status: pull.status,
    added: added.count,
    rolledBack,
    messages: pull.messages,
    otherSeenAgo: pull.otherSeenAgo,
  };
}

async function syncAgain(
  db: DartDb,
  api: RemoteApi,
  link: RemoteLink,
  rolledBack: number,
  now: number,
): Promise<SyncResult> {
  await saveLink(db, link);
  const r = await syncRemote(db, api, link.code, now);
  return { ...r, rolledBack: r.rolledBack + rolledBack };
}

/** Stores the server's events after `link.acked`, checked by the rules (vet.ts). */
async function take(
  db: DartDb,
  link: RemoteLink,
  events: readonly { seq: number; author: RemoteRole; event: unknown }[],
  now: number,
): Promise<{ link: RemoteLink; count: number }> {
  const who = players(link);
  if (!who || events.length === 0) return { link, count: 0 };
  let gameId = link.gameId;
  let count = 0;
  let acked = link.acked;
  let log: GameEvent<AnySettings>[] = gameId ? await loadEvents(db, gameId) : [];
  for (const row of [...events].sort((a, b) => a.seq - b.seq)) {
    if (row.seq !== acked + 1) break; // a gap: wait for the next sync
    const raw = { ...(row.event as GameEvent<AnySettings>), seq: row.seq };
    if (!gameId) {
      if (row.seq !== 1 || !validStart(raw, who)) break;
      const game = await createMirror(
        db,
        { type: link.game.type, names: namesOf(link), remote: { code: link.code, role: link.role } },
        [raw],
        now,
      );
      gameId = game.id;
      log = [raw];
      acked = 1;
      count++;
      continue;
    }
    const have = log.find((e) => e.seq === row.seq);
    if (have) {
      // Ours, already here (sent, and acked by the server, before a lost reply).
      acked = row.seq;
      continue;
    }
    const e = vetEvent(link.game.type, log, raw, row.author, who);
    await addEvents(db, gameId, [e], now);
    log.push(e);
    acked = row.seq;
    count++;
  }
  return { link: { ...link, gameId, acked }, count };
}

/** Sends a quick message, or an undo request or answer. */
export async function sayRemote(
  db: DartDb,
  api: RemoteApi,
  code: string,
  kind: RemoteMessage['kind'],
  text: string,
): Promise<void> {
  const link = await getLink(db, code);
  if (!link) throw new Error(`No remote match ${code} on this device`);
  await api.say(code, link.key, kind, text.slice(0, 60));
}

/**
 * Asks for a rematch. The first device to ask opens the new round (the other player throws first
 * this time); the other device picks it up on its next sync.
 */
export async function rematchRemote(db: DartDb, api: RemoteApi, code: string, now = Date.now()): Promise<RemoteLink> {
  let link = await getLink(db, code);
  const them = link?.them;
  if (!link || !them) throw new Error(`No remote match ${code} on this device`);
  const r = await api.rematch(code, link.key, link.round);
  if (r.round === link.round) return link;
  link = { ...link, round: r.round, gameId: null, acked: 0 };
  if (r.started) {
    // The player who threw second last time goes first now.
    const last = await lastOrder(db, link);
    const order = last ? [last[1], last[0]] : [them, link.me];
    const game = await openRound(db, link, order, now);
    link = { ...link, gameId: game.id };
  }
  return saveLink(db, link);
}

/** The throwing order of the newest local game of this match, as two people. */
async function lastOrder(db: DartDb, link: RemoteLink): Promise<[RemotePerson, RemotePerson] | null> {
  const them = link.them;
  const games = (await db.games.toArray())
    .filter((g) => g.remote?.code === link.code)
    .sort((a, b) => b.startedAt - a.startedAt);
  const g = games[0];
  if (!them || !g) return null;
  const person = (id: string | undefined) => (id === link.me.id ? link.me : them);
  return [person(g.participants[0]?.id), person(g.participants[1]?.id)];
}

/** Ends the match on the server for both devices. */
export async function closeRemote(db: DartDb, api: RemoteApi, code: string): Promise<void> {
  const link = await getLink(db, code);
  if (!link) return;
  await api.close(code, link.key);
  await saveLink(db, { ...link, status: 'closed' });
}

/** The local events this device hasn't sent yet (for the "Sending…" hint). */
export async function unsent(db: DartDb, link: RemoteLink): Promise<number> {
  if (!link.gameId) return 0;
  return (await lastSeq(db, link.gameId)) - link.acked;
}
