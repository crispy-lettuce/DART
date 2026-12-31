import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import type { X01Settings } from '../engine';
import { createAuthClient } from './accounts/auth';
import { FakeAccountServer } from './accounts/fake-server';
import { createAccountRemote } from './accounts/remote';
import { createAccountSyncer } from './accounts/sync';
import { buildCsv } from './backup';
import { loadCompare } from './compare';
import { type DartDb, createDb } from './db';
import { appendInput, deleteGame, listHistory, listUnfinished, recentFinished, renameGame } from './games';
import { countFinished, listElsewhere } from './matches';
import { addPlayer } from './players';
import { loadProfile } from './profile';
import { createRemoteApi } from './remote/client';
import { FakeRemoteServer } from './remote/fake';
import { getLink, hostMatch, joinMatch, rematchRemote, startHosted, syncRemote } from './remote/session';

/**
 * A remote match between two people with accounts: each phone has its own record of it, and
 * account sync brings the other phone's record too. It must still count, and list, as one match.
 */

const PW = 'correct horse';
const dbs: DartDb[] = [];
let n = 0;
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

const settings: X01Settings = {
  startScore: 101,
  startRule: 'straight',
  finishRule: 'double',
  format: { legs: { kind: 'bestOf', n: 1 } },
  firstStarter: { kind: 'chosen', index: 0 },
};

async function setUp() {
  const accounts = new FakeAccountServer();
  const remote = new FakeRemoteServer();
  const device = () => {
    const db = createDb(`copies-${++n}`);
    dbs.push(db);
    const syncer = createAccountSyncer(db, createAuthClient(accounts.fetch), createAccountRemote(accounts.fetch));
    return { db, syncer, api: createRemoteApi(remote.fetch) };
  };
  const A = device();
  const B = device();
  const join = async (d: typeof A, email: string, name: string) => {
    accounts.addUser(email, PW);
    const p = await addPlayer(d.db, { name });
    const r = await d.syncer.signIn(email, PW);
    await d.syncer.linkPerson(r.account.userId, { playerId: p.id });
    return { id: p.id, name };
  };
  const ann = await join(A, 'ann@example.com', 'Ann');
  const bob = await join(B, 'bob@example.com', 'Bob');
  const { code } = await hostMatch(A.db, A.api, ann, { type: 'x01', settings });
  await joinMatch(B.db, B.api, code, bob);
  await startHosted(A.db, A.api, code);
  const play = async () => {
    await syncRemote(A.db, A.api, code);
    await syncRemote(B.db, B.api, code);
    await syncRemote(A.db, A.api, code);
  };
  await play();
  const accountSync = async () => {
    for (let i = 0; i < 2; i++) {
      await A.syncer.syncAll();
      await B.syncer.syncAll();
    }
  };
  const gameId = async (d: typeof A) => (await getLink(d.db, code))!.gameId!;
  const finish = async (d: typeof A) => {
    const r = await appendInput(d.db, await gameId(d), {
      kind: 'visit',
      total: 101,
      darts: 3,
      dartsAtDouble: 1,
      gameShot: true,
    });
    expect(r.ok).toBe(true);
    await play();
  };
  return { A, B, ann, bob, code, play, accountSync, gameId, finish, device };
}

describe('two records of one remote match', () => {
  test('[RC1] a finished match counts once everywhere', async () => {
    const { A, B, ann, bob, accountSync, finish, gameId } = await setUp();
    await finish(A);
    await accountSync();
    for (const d of [A, B]) {
      expect(await d.db.games.count()).toBe(2); // both records are really there
      expect((await loadProfile(d.db, ann.id))!.entries).toHaveLength(1);
      expect((await loadCompare(d.db, ann.id, bob.id))!.games).toHaveLength(1);
      expect((await listHistory(d.db)).map((g) => g.id)).toEqual([await gameId(d)]);
      expect(await recentFinished(d.db)).toHaveLength(1);
      expect(await countFinished(d.db)).toBe(1);
      expect((await buildCsv(d.db)).trim().split('\r\n')).toHaveLength(2); // header and one visit
    }
  });

  test('[RC2] a rematch with the same code is a match of its own', async () => {
    const { A, B, ann, code, play, accountSync, finish } = await setUp();
    await finish(A);
    await new Promise((r) => setTimeout(r, 5));
    await rematchRemote(A.db, A.api, code);
    await play();
    await finish(B); // Bob throws first this time
    await accountSync();
    expect(await A.db.games.count()).toBe(4);
    expect((await loadProfile(A.db, ann.id))!.entries).toHaveLength(2);
    expect(await listHistory(B.db)).toHaveLength(2);
  });

  test('[RC3] in progress, only this phone’s own record can be played or abandoned', async () => {
    const { A, B, accountSync, gameId, finish } = await setUp();
    await accountSync();
    const own = await gameId(A);
    const theirs = await gameId(B);
    expect(await A.db.games.get(theirs)).toBeDefined();
    expect((await listUnfinished(A.db)).map((g) => g.id)).toEqual([own]);
    expect(await listElsewhere(A.db)).toEqual([]);
    expect(await appendInput(A.db, theirs, { kind: 'abandon' })).toEqual({ ok: false, error: 'notPlayedHere' });
    await accountSync();
    expect((await B.db.games.get(theirs))!.status).toBe('inProgress');
    await finish(A);
    expect((await B.db.games.get(theirs))!.status).toBe('finished');
  });

  test('[RC4] a device that isn’t playing the match shows it once, to view only', async () => {
    const { A, B, accountSync, gameId, device, finish, ann } = await setUp();
    await accountSync();
    const tablet = device();
    await tablet.syncer.signIn('ann@example.com', PW);
    await tablet.syncer.syncAll();
    expect(await listUnfinished(tablet.db)).toEqual([]);
    expect(await listElsewhere(tablet.db)).toHaveLength(1);
    for (const d of [A, B]) {
      const r = await appendInput(tablet.db, await gameId(d), { kind: 'abandon' });
      expect(r).toEqual({ ok: false, error: 'notPlayedHere' });
    }
    await finish(A);
    await accountSync();
    await tablet.syncer.syncAll();
    expect(await listElsewhere(tablet.db)).toEqual([]);
    expect((await loadProfile(tablet.db, ann.id))!.entries).toHaveLength(1);
  });

  test('[RC5] renaming and deleting reach both records', async () => {
    const { A, B, ann, accountSync, finish, gameId } = await setUp();
    await finish(A);
    await accountSync();
    await renameGame(A.db, await gameId(A), 'Final');
    expect((await A.db.games.toArray()).map((g) => g.title)).toEqual(['Final', 'Final']);
    await deleteGame(A.db, await gameId(A));
    expect(await listHistory(A.db)).toEqual([]);
    expect((await loadProfile(A.db, ann.id))!.entries).toEqual([]);
    await accountSync();
    expect(await listHistory(B.db)).toEqual([]);
  });

  test('[RC6] a match deleted before the other record arrives stays deleted', async () => {
    const { A, ann, accountSync, finish, gameId } = await setUp();
    await finish(A);
    await deleteGame(A.db, await gameId(A));
    await accountSync();
    expect(await A.db.games.count()).toBe(2);
    expect(await listHistory(A.db)).toEqual([]);
    expect((await loadProfile(A.db, ann.id))!.entries).toEqual([]);
  });

  test('[RC7] deleting on one phone doesn’t take a match away from someone still playing it', async () => {
    const { A, B, accountSync, gameId } = await setUp();
    await accountSync();
    await deleteGame(A.db, await gameId(A));
    await accountSync();
    expect((await listUnfinished(B.db)).map((g) => g.id)).toEqual([await gameId(B)]);
  });
});
