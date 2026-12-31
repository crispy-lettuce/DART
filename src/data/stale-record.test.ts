import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildBackup, buildCsv, csvFileName, deleteAllData, importBackup } from './backup';
import { type DartDb, createDb } from './db';
import { appendInput, createGame, loadGame, renameGame } from './games';
import { endOfDay } from './periods';
import { addPlayer } from './players';

const dbs: DartDb[] = [];
let n = 0;
const fresh = () => {
  const db = createDb(`stale-${++n}`);
  dbs.push(db);
  return db;
};
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

const start = async (db: DartDb, now?: number) => {
  const p = await addPlayer(db, { name: 'Ann' });
  return createGame(
    db,
    {
      settings: {
        startScore: 101,
        startRule: 'straight',
        finishRule: 'double',
        format: { legs: { kind: 'bestOf', n: 1 } },
        firstStarter: { kind: 'chosen', index: 0 },
      },
      participants: [{ id: p.id, members: [{ id: p.id }] }],
      names: { [p.id]: 'Ann' },
    },
    now,
  );
};
const win = { kind: 'visit', total: 101, darts: 3, dartsAtDouble: 1, gameShot: true } as const;

describe('a stale record from another device', () => {
  test('renaming an out-of-date copy doesn’t put a finished match back in progress', async () => {
    const phone = fresh();
    const tablet = fresh();
    const t = Date.now();
    const g = await start(phone, t);
    await importBackup(tablet, await buildBackup(phone, 'test'));
    expect((await appendInput(phone, g.id, win, t + 1000)).ok).toBe(true);
    await renameGame(tablet, g.id, 'Friday', t + 2000); // the tablet hasn't heard it finished
    await importBackup(phone, await buildBackup(tablet, 'test'));
    const here = (await loadGame(phone, g.id))!.game;
    expect(here).toMatchObject({ title: 'Friday', status: 'finished', endedAt: t + 1000 });
    // And the tablet catches up from the events alone, though its own record is newer.
    const events = (await buildBackup(phone, 'test')).events;
    await importBackup(tablet, { ...(await buildBackup(tablet, 'test')), events });
    expect((await loadGame(tablet, g.id))!.game).toMatchObject({ title: 'Friday', status: 'finished' });
  });
});

describe('delete all data', () => {
  test('people signed in are signed out, so signing in again brings everything back', async () => {
    const db = fresh();
    await start(db);
    await db.accounts.put({
      userId: 'u',
      email: 'ann@example.com',
      playerId: 'gone',
      session: null,
      cursor: 9,
      lastSync: null,
      addedAt: 1,
    });
    await db.members.put({ userId: 'u', player: null, email: null, cursor: 9 });
    await db.acctPushed.put({ id: 'u|game:x', ts: 1, seq: 1 });
    await deleteAllData(db);
    expect([await db.accounts.count(), await db.members.count(), await db.acctPushed.count()]).toEqual([0, 0, 0]);
  });
});

describe('dates in exported files', () => {
  test('are in local time, not UTC', async () => {
    vi.stubEnv('TZ', 'Europe/London');
    const at = Date.UTC(2026, 5, 30, 23, 30); // 00:30 on 1 July in the UK
    expect(csvFileName(at)).toBe('dart-visits-2026-07-01.csv');
    const db = fresh();
    const g = await start(db, at);
    await appendInput(db, g.id, win, at + 1000);
    expect((await buildCsv(db)).split('\r\n')[1]).toMatch(/^2026-07-01 00:30,/);
  });

  test('a day ends at midnight, also when the clocks change', () => {
    vi.stubEnv('TZ', 'Europe/London');
    const hours = (y: number, m: number, d: number) => {
      const from = new Date(y, m, d).getTime();
      return (endOfDay(from) - from) / 3_600_000;
    };
    expect([hours(2026, 9, 24), hours(2026, 9, 25), hours(2026, 2, 29)]).toEqual([24, 25, 23]);
  });
});
