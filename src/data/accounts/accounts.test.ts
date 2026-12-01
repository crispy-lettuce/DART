import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import { type DartDb, createDb } from '../db';
import { createGame, type NewX01Game } from '../games';
import { addPlayer, listPlayers } from '../players';
import { createAuthClient, looksLikeEmail, normaliseEmail } from './auth';
import { FakeAccountServer } from './fake-server';
import { createAccountRemote } from './remote';
import { type AccountSyncer, createAccountSyncer } from './sync';

let n = 0;
const dbs: DartDb[] = [];
const clock = 1_000_000;
const PW = 'correct horse';
function device(server: FakeAccountServer): { db: DartDb; syncer: AccountSyncer } {
  const db = createDb(`acct-${++n}`);
  dbs.push(db);
  const now = () => clock;
  return {
    db,
    syncer: createAccountSyncer(db, createAuthClient(server.fetch, now), createAccountRemote(server.fetch), now),
  };
}
/** Adds the account on the server (as the owner does in the dashboard), then signs in to it. */
function join(server: FakeAccountServer, syncer: AccountSyncer, email: string) {
  server.addUser(email, PW);
  return syncer.signIn(email, PW);
}
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

const setup = (a: string, b?: string): NewX01Game => ({
  settings: {
    startScore: 101,
    startRule: 'straight',
    finishRule: 'double',
    format: { legs: { kind: 'bestOf', n: 1 } },
    firstStarter: { kind: 'chosen', index: 0 },
  },
  participants: b
    ? [
        { id: a, members: [{ id: a }] },
        { id: b, members: [{ id: b }] },
      ]
    : [{ id: a, members: [{ id: a }] }],
  names: b ? { [a]: 'A', [b]: 'B' } : { [a]: 'A' },
});

describe('email helpers', () => {
  test('emails are tidied and checked', () => {
    expect(normaliseEmail('  Robin@Example.COM ')).toBe('robin@example.com');
    expect(looksLikeEmail('robin@example.com')).toBe(true);
    expect(looksLikeEmail('robin@')).toBe(false);
    expect(looksLikeEmail('robin example.com')).toBe(false);
  });
});

describe('signing in', () => {
  test('a wrong password or unknown email is refused, the right one signs in', async () => {
    const server = new FakeAccountServer();
    const { syncer } = device(server);
    const id = server.addUser('robin@example.com', PW);
    await expect(syncer.signIn('robin@example.com', 'wrong password')).rejects.toMatchObject({ kind: 'badLogin' });
    await expect(syncer.signIn('nobody@example.com', PW)).rejects.toMatchObject({ kind: 'badLogin' });
    const r = await syncer.signIn(' Robin@Example.com ', PW);
    expect(r.account.userId).toBe(id);
    expect(r.account.email).toBe('robin@example.com');
    expect(r.account.session).not.toBeNull();
    expect(r.needsPerson).toBe(true);
  });

  test('the app has no way to create an account', async () => {
    const server = new FakeAccountServer();
    const { syncer } = device(server);
    expect('createAccount' in syncer).toBe(false);
    await expect(syncer.signIn('new@example.com', PW)).rejects.toMatchObject({ kind: 'badLogin' });
    expect(server.userIdFor('new@example.com')).toBeUndefined();
  });

  test('offline is reported as offline', async () => {
    const server = new FakeAccountServer();
    server.online = false;
    const { syncer } = device(server);
    await expect(syncer.signIn('a@b.co', PW)).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('who a person is', () => {
  test('a name makes a new player linked to the account', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const { account } = await join(server, syncer, 'robin@example.com');
    await syncer.linkPerson(account.userId, { name: '  Robin ' });
    const players = await listPlayers(db);
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ name: 'Robin', userId: account.userId });
    expect((await db.accounts.get(account.userId))?.playerId).toBe(players[0]?.id);
    // The player reached the account.
    expect([...(server.items.get(account.userId)?.keys() ?? [])]).toEqual([`player:${players[0]?.id}`]);
  });

  test('an existing player can be claimed, but only by one account', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const alex = await addPlayer(db, { name: 'Alex' });
    const one = (await join(server, syncer, 'one@example.com')).account;
    await syncer.linkPerson(one.userId, { playerId: alex.id });
    const two = (await join(server, syncer, 'two@example.com')).account;
    await expect(syncer.linkPerson(two.userId, { playerId: alex.id })).rejects.toThrow(/already/);
    await expect(syncer.linkPerson(two.userId, { name: '   ' })).rejects.toThrow();
  });
});

describe('matches reach each participant, and a second device', () => {
  test('each person gets their own copy of a match; guests are not in any account', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const a = await addPlayer(db, { name: 'Alex' });
    const b = await addPlayer(db, { name: 'Sam' });
    const g = await addPlayer(db, { name: 'Guest' });
    const accA = (await join(server, syncer, 'a@example.com')).account;
    await syncer.linkPerson(accA.userId, { playerId: a.id });
    const accB = (await join(server, syncer, 'b@example.com')).account;
    await syncer.linkPerson(accB.userId, { playerId: b.id });

    const gameAB = await createGame(db, setup(a.id, b.id));
    const gameAG = await createGame(db, setup(a.id, g.id));
    await syncer.syncAll();

    const keysA = [...(server.items.get(accA.userId)?.keys() ?? [])];
    const keysB = [...(server.items.get(accB.userId)?.keys() ?? [])];
    expect(keysA).toContain(`game:${gameAB.id}`);
    expect(keysA).toContain(`game:${gameAG.id}`);
    expect(keysB).toContain(`game:${gameAB.id}`);
    expect(keysB).not.toContain(`game:${gameAG.id}`);
    expect(keysA).not.toContain(`player:${b.id}`);
  });

  test('a new device signing in receives the person and their matches', async () => {
    const server = new FakeAccountServer();
    const one = device(server);
    const a = await addPlayer(one.db, { name: 'Alex' });
    const acc = (await join(server, one.syncer, 'a@example.com')).account;
    await one.syncer.linkPerson(acc.userId, { playerId: a.id });
    const game = await createGame(one.db, setup(a.id));
    await one.syncer.syncAll();

    const two = device(server);
    const r = await two.syncer.signIn('a@example.com', PW);
    expect(r.needsPerson).toBe(false);
    expect(r.account.playerId).toBe(a.id);
    expect((await listPlayers(two.db)).map((p) => p.name)).toEqual(['Alex']);
    expect(await two.db.games.get(game.id)).toBeTruthy();
  });

  test('nothing is sent twice', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const a = await addPlayer(db, { name: 'Alex' });
    const acc = (await join(server, syncer, 'a@example.com')).account;
    await syncer.linkPerson(acc.userId, { playerId: a.id });
    await createGame(db, setup(a.id));
    await syncer.syncAll();
    server.calls.length = 0;
    await syncer.syncAll();
    expect(server.calls.filter((c) => c === 'acct_push')).toEqual([]);
  });
});

describe('tokens and failures', () => {
  async function signedIn() {
    const server = new FakeAccountServer();
    const d = device(server);
    const acc = (await join(server, d.syncer, 'a@example.com')).account;
    return { server, ...d, acc };
  }

  test('a token the server turns down is renewed and the call retried', async () => {
    const { server, db, syncer, acc } = await signedIn();
    await syncer.linkPerson(acc.userId, { name: 'Alex' });
    server.expireAccessTokens();
    await addPlayer(db, { name: 'Other' });
    const p = (await db.players.toArray()).find((x) => x.userId === acc.userId);
    expect(p).toBeTruthy();
    await db.players.update(p?.id as string, { updatedAt: clock + 5 });
    await syncer.syncAccount(acc.userId);
    expect(syncer.getStatus(acc.userId).phase).toBe('idle');
    expect(server.calls).toContain('token');
  });

  test('a revoked sign-in leaves the person signed out, keeping their data', async () => {
    const { server, db, syncer, acc } = await signedIn();
    await syncer.linkPerson(acc.userId, { name: 'Alex' });
    server.revokeSessions();
    await syncer.syncAccount(acc.userId);
    expect(syncer.getStatus(acc.userId).phase).toBe('signedOut');
    expect((await db.accounts.get(acc.userId))?.session).toBeNull();
    expect(await db.players.count()).toBe(1);
  });

  test('offline is reported, then recovers', async () => {
    const { server, syncer, acc } = await signedIn();
    server.online = false;
    await syncer.syncAccount(acc.userId);
    expect(syncer.getStatus(acc.userId).phase).toBe('offline');
    expect(syncer.needsRetry()).toBe(true);
    server.online = true;
    await syncer.syncAccount(acc.userId);
    expect(syncer.getStatus(acc.userId).phase).toBe('idle');
    expect(syncer.needsRetry()).toBe(false);
  });
});

describe('signing out and deleting', () => {
  test('signing out stops syncing but keeps everything', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const acc = (await join(server, syncer, 'a@example.com')).account;
    await syncer.linkPerson(acc.userId, { name: 'Alex' });
    await syncer.signOut(acc.userId);
    expect((await db.accounts.get(acc.userId))?.session).toBeNull();
    expect(await db.players.count()).toBe(1);
    server.calls.length = 0;
    await syncer.syncAccount(acc.userId);
    expect(server.calls).toEqual([]);
    // Signing in again picks up where it left off.
    const again = await syncer.signIn('a@example.com', PW);
    expect(again.needsPerson).toBe(false);
  });

  test('deleting removes the online account and unlinks the player, which stays on the device', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const acc = (await join(server, syncer, 'a@example.com')).account;
    await syncer.linkPerson(acc.userId, { name: 'Alex' });
    await syncer.deleteAccount(acc.userId);
    expect(server.items.has(acc.userId)).toBe(false);
    expect(server.userIdFor('a@example.com')).toBeUndefined();
    expect(await db.accounts.count()).toBe(0);
    const players = await db.players.toArray();
    expect(players).toHaveLength(1);
    expect(players[0]?.userId).toBeUndefined();
  });
});

describe('members: everyone with an account can be picked on any device', () => {
  const gameKeys = (server: FakeAccountServer, userId: string) =>
    [...(server.items.get(userId)?.keys() ?? [])].filter((k) => k.startsWith('game:'));

  test('nothing is fetched until someone is signed in here', async () => {
    const server = new FakeAccountServer();
    server.addUser('a@example.com', PW);
    const { db, syncer } = device(server);
    await syncer.refreshMembers();
    expect(server.calls).toEqual([]);
    expect(await db.members.count()).toBe(0);
  });

  test('the list has every member; one with no player yet shows by email only', async () => {
    const server = new FakeAccountServer();
    const { db, syncer } = device(server);
    const acc = (await join(server, syncer, 'a@example.com')).account;
    await syncer.linkPerson(acc.userId, { name: 'Alex' });
    const sam = server.addUser('sam@example.com', PW);
    await syncer.refreshMembers();
    const members = await db.members.toArray();
    expect(members).toHaveLength(2);
    expect(members.find((m) => m.userId === acc.userId)).toMatchObject({ player: { name: 'Alex' }, email: null });
    expect(members.find((m) => m.userId === sam)).toMatchObject({ player: null, email: 'sam@example.com' });
  });

  test('a member set up elsewhere is picked here, and the match reaches their account', async () => {
    const server = new FakeAccountServer();
    // Sam set up their player on their own phone.
    const phone = device(server);
    const samAcc = (await join(server, phone.syncer, 'sam@example.com')).account;
    await phone.syncer.linkPerson(samAcc.userId, { name: 'Sam' });

    // On the tablet only Alex is signed in.
    const tablet = device(server);
    const alexAcc = (await join(server, tablet.syncer, 'alex@example.com')).account;
    await tablet.syncer.linkPerson(alexAcc.userId, { name: 'Alex' });
    await tablet.syncer.refreshMembers();
    const sam = await tablet.syncer.addMember(samAcc.userId);
    const samId = (await phone.db.accounts.get(samAcc.userId))?.playerId;
    expect(sam).toMatchObject({ name: 'Sam', userId: samAcc.userId, id: samId });
    expect(await tablet.syncer.addMember(samAcc.userId)).toMatchObject({ id: sam.id }); // no duplicate

    const alexId = (await tablet.db.accounts.get(alexAcc.userId))?.playerId as string;
    const game = await createGame(tablet.db, setup(alexId, sam.id));
    await tablet.syncer.syncAll();
    expect(gameKeys(server, alexAcc.userId)).toContain(`game:${game.id}`);
    expect(gameKeys(server, samAcc.userId)).toContain(`game:${game.id}`);
    expect([...(server.items.get(samAcc.userId)?.keys() ?? [])].some((k) => k.startsWith('event:'))).toBe(true);

    // Sam's phone gets the match.
    await phone.syncer.syncAll();
    expect(await phone.db.games.get(game.id)).toBeTruthy();
  });

  test('a member never set up is named here; when they sign in later they are already that player', async () => {
    const server = new FakeAccountServer();
    const tablet = device(server);
    const alexAcc = (await join(server, tablet.syncer, 'alex@example.com')).account;
    await tablet.syncer.linkPerson(alexAcc.userId, { name: 'Alex' });
    const chris = server.addUser('chris@example.com', PW);
    await tablet.syncer.refreshMembers();
    await expect(tablet.syncer.addMember(chris)).rejects.toThrow();
    const p = await tablet.syncer.addMember(chris, { name: 'Chris' });
    expect(p).toMatchObject({ name: 'Chris', userId: chris });

    const alexId = (await tablet.db.accounts.get(alexAcc.userId))?.playerId as string;
    const game = await createGame(tablet.db, setup(alexId, p.id));
    await tablet.syncer.syncAll();
    expect(server.playerOf(chris)).toMatchObject({ id: p.id, name: 'Chris' });
    expect(gameKeys(server, chris)).toContain(`game:${game.id}`);

    const phone = device(server);
    const r = await phone.syncer.signIn('chris@example.com', PW);
    expect(r.needsPerson).toBe(false);
    expect(r.account.playerId).toBe(p.id);
    expect(await phone.db.games.get(game.id)).toBeTruthy();
  });

  test('a member can be an existing player here; their past matches go to their account', async () => {
    const server = new FakeAccountServer();
    const tablet = device(server);
    const old = await addPlayer(tablet.db, { name: 'Chris' });
    const past = await createGame(tablet.db, setup(old.id));
    await join(server, tablet.syncer, 'alex@example.com');
    const chris = server.addUser('chris@example.com', PW);
    await tablet.syncer.refreshMembers();
    const p = await tablet.syncer.addMember(chris, { playerId: old.id });
    expect(p).toMatchObject({ id: old.id, userId: chris });
    await tablet.syncer.syncAll();
    expect(gameKeys(server, chris)).toContain(`game:${past.id}`);
  });

  test("another member's player can't be replaced", async () => {
    const server = new FakeAccountServer();
    const phone = device(server);
    const sam = (await join(server, phone.syncer, 'sam@example.com')).account;
    await phone.syncer.linkPerson(sam.userId, { name: 'Sam' });
    const tablet = device(server);
    const alex = (await join(server, tablet.syncer, 'alex@example.com')).account;
    const token = (await tablet.db.accounts.get(alex.userId))?.session?.accessToken ?? '';
    const r = server.handle(
      '/rest/v1/rpc/acct_push_for',
      { authorization: `Bearer ${token}` },
      {
        p_owner: sam.userId,
        p_items: [{ kind: 'player', key: 'other', data: { id: 'other', name: 'X', userId: sam.userId }, ts: 1 }],
      },
    );
    expect(r.status).toBe(403);
    expect(server.playerOf(sam.userId)).toMatchObject({ name: 'Sam' });
  });

  test("a deleted member's player stays here, unlinked", async () => {
    const server = new FakeAccountServer();
    const phone = device(server);
    const sam = (await join(server, phone.syncer, 'sam@example.com')).account;
    await phone.syncer.linkPerson(sam.userId, { name: 'Sam' });
    const tablet = device(server);
    await join(server, tablet.syncer, 'alex@example.com');
    await tablet.syncer.refreshMembers();
    const p = await tablet.syncer.addMember(sam.userId);
    await phone.syncer.deleteAccount(sam.userId);
    await tablet.syncer.refreshMembers();
    expect((await tablet.db.players.get(p.id))?.userId).toBeUndefined();
    expect(await tablet.db.members.get(sam.userId)).toBeUndefined();
  });

  test("every member's full history reaches a device where someone else is signed in", async () => {
    const server = new FakeAccountServer();
    // Sam plays a match on their own phone against a guest-like local player.
    const phone = device(server);
    const samAcc = (await join(server, phone.syncer, 'sam@example.com')).account;
    await phone.syncer.linkPerson(samAcc.userId, { name: 'Sam' });
    const samId = (await phone.db.accounts.get(samAcc.userId))?.playerId as string;
    const onPhone = await createGame(phone.db, setup(samId));
    await phone.syncer.syncAll();

    // The tablet, with only Alex signed in, gets Sam's player and that match, without picking Sam.
    const tablet = device(server);
    await join(server, tablet.syncer, 'alex@example.com');
    await tablet.syncer.syncAll();
    expect(await tablet.db.players.get(samId)).toMatchObject({ name: 'Sam', userId: samAcc.userId });
    expect(await tablet.db.games.get(onPhone.id)).toBeTruthy();
    expect(await tablet.db.events.where('gameId').equals(onPhone.id).count()).toBeGreaterThan(0);

    // Nothing is read twice, and nothing read is sent back.
    server.calls.length = 0;
    await tablet.syncer.syncAll();
    expect(server.calls.filter((c) => c === 'acct_push_for')).toEqual([]);
    const cursor = (await tablet.db.members.get(samAcc.userId))?.cursor ?? 0;
    expect(cursor).toBeGreaterThan(0);
    const applied: number[] = [];
    const realPull = server.handle.bind(server);
    server.handle = (path, headers, body) => {
      const r = realPull(path, headers, body);
      if (path.endsWith('acct_pull_for')) applied.push((r.body as { items: unknown[] }).items.length);
      return r;
    };
    await tablet.syncer.syncAll();
    expect(applied.length).toBeGreaterThan(0);
    expect(applied.every((n) => n === 0)).toBe(true); // read from where it left off: nothing new
    server.handle = realPull;

    // A later match on Sam's phone arrives too.
    const later = await createGame(phone.db, setup(samId));
    await phone.syncer.syncAll();
    await tablet.syncer.syncAll();
    expect(await tablet.db.games.get(later.id)).toBeTruthy();
  });

  test('a member signed in here is read by their own sync, not as a member', async () => {
    const server = new FakeAccountServer();
    const { syncer } = device(server);
    await join(server, syncer, 'alex@example.com');
    server.calls.length = 0;
    await syncer.syncAll();
    expect(server.calls).not.toContain('acct_pull_for');
  });
});
