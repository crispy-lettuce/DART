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
  test('an account is created, a wrong password is refused, the right one signs in', async () => {
    const server = new FakeAccountServer();
    const { syncer } = device(server);
    const created = await syncer.createAccount('Robin@Example.com', PW);
    expect(created.needsPerson).toBe(true);
    expect(created.account.email).toBe('robin@example.com');
    expect(created.account.session).not.toBeNull();
    await expect(syncer.signIn('robin@example.com', 'wrong password')).rejects.toMatchObject({ kind: 'badLogin' });
    await expect(syncer.signIn('nobody@example.com', PW)).rejects.toMatchObject({ kind: 'badLogin' });
    const r = await syncer.signIn(' ROBIN@example.com ', PW);
    expect(r.account.userId).toBe(created.account.userId);
    expect(r.account.session).not.toBeNull();
  });

  test('an email can only be used for one account', async () => {
    const server = new FakeAccountServer();
    const { syncer } = device(server);
    await syncer.createAccount('robin@example.com', PW);
    await expect(syncer.createAccount('robin@example.com', 'another password')).rejects.toMatchObject({
      kind: 'exists',
    });
  });

  test('a bad email or a short password is refused by the server', async () => {
    const { syncer } = device(new FakeAccountServer());
    await expect(syncer.createAccount('nonsense', PW)).rejects.toMatchObject({ kind: 'invalidEmail' });
    await expect(syncer.createAccount('a@b.co', 'short')).rejects.toMatchObject({ kind: 'weakPassword' });
  });

  test('if the server wants the email confirmed first, the person is told and not signed in', async () => {
    const server = new FakeAccountServer();
    server.requireConfirmation = true;
    const { db, syncer } = device(server);
    await expect(syncer.createAccount('a@b.co', PW)).rejects.toMatchObject({ kind: 'confirmEmail' });
    expect(await db.accounts.count()).toBe(0);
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
    const { account } = await syncer.createAccount('robin@example.com', PW);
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
    const one = (await syncer.createAccount('one@example.com', PW)).account;
    await syncer.linkPerson(one.userId, { playerId: alex.id });
    const two = (await syncer.createAccount('two@example.com', PW)).account;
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
    const accA = (await syncer.createAccount('a@example.com', PW)).account;
    await syncer.linkPerson(accA.userId, { playerId: a.id });
    const accB = (await syncer.createAccount('b@example.com', PW)).account;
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
    const acc = (await one.syncer.createAccount('a@example.com', PW)).account;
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
    const acc = (await syncer.createAccount('a@example.com', PW)).account;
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
    const acc = (await d.syncer.createAccount('a@example.com', PW)).account;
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
    const acc = (await syncer.createAccount('a@example.com', PW)).account;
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
    const acc = (await syncer.createAccount('a@example.com', PW)).account;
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
