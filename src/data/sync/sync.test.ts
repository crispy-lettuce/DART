import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseDart } from '../../engine';
import { createDb, type DartDb } from '../db';
import { appendInput, createGame, loadEvents, type NewX01Game } from '../games';
import { addPlayer, listPlayers, updatePlayer } from '../players';
import { getValue } from '../settings';
import { applyPulled, createSyncer, type Syncer } from './engine';
import { FakeRemote } from './fake-remote';
import { deriveKey, formatCode, generateCode, normaliseCode } from './vault';

let n = 0;
const dbs: DartDb[] = [];
function device(remote: FakeRemote): { db: DartDb; syncer: Syncer } {
  const db = createDb(`sync-${++n}`);
  dbs.push(db);
  return { db, syncer: createSyncer(db, remote, () => 1_000) };
}
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

const setup = (): NewX01Game => ({
  settings: {
    startScore: 101,
    startRule: 'straight',
    finishRule: 'double',
    format: { legs: { kind: 'bestOf', n: 1 } },
    firstStarter: { kind: 'chosen', index: 0 },
  },
  participants: [{ id: 'a', members: [{ id: 'a' }] }],
  names: { a: 'Alex' },
});

describe('recovery code', () => {
  test('is 32 letters and digits, random, and survives formatting', () => {
    const c = generateCode();
    expect(c).toMatch(/^[a-z2-7]{32}$/);
    expect(generateCode()).not.toBe(c);
    expect(formatCode(c)).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
    expect(normaliseCode(formatCode(c))).toBe(c);
    expect(normaliseCode(` ${formatCode(c).toLowerCase()} `)).toBe(c);
  });

  test('bad input is refused', () => {
    expect(normaliseCode('')).toBeNull();
    expect(normaliseCode('abcd')).toBeNull();
    expect(normaliseCode('1'.repeat(32))).toBeNull(); // 1, 0, 8, 9 are not in the alphabet
  });

  test('the server key is a stable hash that differs per code', async () => {
    const a = await deriveKey('a'.repeat(32));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await deriveKey('a'.repeat(32))).toBe(a);
    expect(await deriveKey('b'.repeat(32))).not.toBe(a);
    expect(a).not.toContain('a'.repeat(32));
  });
});

describe('backing up', () => {
  let remote: FakeRemote;
  beforeEach(() => {
    remote = new FakeRemote();
  });

  test('nothing is sent until backup is turned on', async () => {
    const { db, syncer } = device(remote);
    await syncer.init();
    await addPlayer(db, { name: 'Alex' });
    await syncer.syncNow();
    expect(remote.calls).toEqual([]);
    expect(syncer.getStatus()).toMatchObject({ enabled: false, phase: 'off' });
  });

  test('turning it on uploads what is already on the device', async () => {
    const { db, syncer } = device(remote);
    const p = await addPlayer(db, { name: 'Alex' });
    const g = await createGame(db, setup());
    await appendInput(db, g.id, { kind: 'dart', dart: parseDart('T20') });
    await syncer.enable(generateCode());
    const items = [...remote.vaults.values()][0]!;
    expect([...items.keys()].sort()).toEqual(
      [`player:${p.id}`, `game:${g.id}`, `event:${g.id}:1`, `event:${g.id}:2`].sort(),
    );
    expect(syncer.getStatus()).toMatchObject({ enabled: true, phase: 'idle', pending: 0, lastSync: 1_000 });
  });

  test('later changes are queued, then sent; the queue empties', async () => {
    const { db, syncer } = device(remote);
    await syncer.enable(generateCode());
    const g = await createGame(db, setup());
    await appendInput(db, g.id, { kind: 'dart', dart: parseDart('T20') });
    expect(await db.outbox.count()).toBe(3); // game + 2 events
    await syncer.syncNow();
    expect(await db.outbox.count()).toBe(0);
    expect([...remote.vaults.values()][0]!.size).toBe(3);
  });

  test('the recovery code is stored on the device, not sent to the server', async () => {
    const { syncer, db } = device(remote);
    await addPlayer(db, { name: 'Alex' });
    const code = generateCode();
    await syncer.enable(code);
    expect(await syncer.getCode()).toBe(code);
    expect([...remote.vaults.keys()][0]).toBe(await deriveKey(code));
    expect(JSON.stringify([...remote.vaults.values()][0])).not.toContain(code);
    void db;
  });

  test('a change made while uploading is not lost', async () => {
    const { db, syncer } = device(remote);
    const p = await addPlayer(db, { name: 'Alex' }, 100);
    await syncer.enable(generateCode());
    // Slow the next push; change the player in the meantime.
    const realPush = remote.push.bind(remote);
    remote.push = async (...a) => {
      await updatePlayer(db, p.id, { name: 'Alexander' }, 200);
      return realPush(...a);
    };
    await updatePlayer(db, p.id, { name: 'Al' }, 150);
    await syncer.syncNow();
    expect(await db.outbox.count()).toBe(1); // still waiting: it changed during the upload
    remote.push = realPush;
    await syncer.syncNow();
    expect(await db.outbox.count()).toBe(0);
    const stored = [...remote.vaults.values()][0]!.get(`player:${p.id}`)!;
    expect((stored.data as { name: string }).name).toBe('Alexander');
  });
});

describe('two devices, one backup', () => {
  test('a new device restores everything and carries on a match', async () => {
    const remote = new FakeRemote();
    const phone = device(remote);
    const code = generateCode();
    const p = await addPlayer(phone.db, { name: 'Alex', preferredDouble: 16 });
    const g = await createGame(phone.db, setup());
    await appendInput(phone.db, g.id, { kind: 'dart', dart: parseDart('T20') });
    await phone.syncer.enable(code);

    const tablet = device(remote);
    const r = await tablet.syncer.restore(formatCode(code));
    expect(r).toEqual({ found: true, players: 1, games: 1 });
    expect((await listPlayers(tablet.db))[0]).toMatchObject({ id: p.id, name: 'Alex', preferredDouble: 16 });
    expect((await loadEvents(tablet.db, g.id)).map((e) => e.kind)).toEqual(['start', 'dart']);

    // Carry on from the tablet, and the phone sees it.
    await appendInput(tablet.db, g.id, { kind: 'dart', dart: parseDart('T19') });
    await appendInput(tablet.db, g.id, { kind: 'submit' });
    await tablet.syncer.syncNow();
    await phone.syncer.syncNow();
    expect((await loadEvents(phone.db, g.id)).map((e) => e.kind)).toEqual(['start', 'dart', 'dart', 'submit']);
    expect((await phone.db.games.get(g.id))?.summary).toBe((await tablet.db.games.get(g.id))?.summary);
  });

  test('a wrong code finds nothing and changes nothing', async () => {
    const remote = new FakeRemote();
    const a = device(remote);
    await a.syncer.enable(generateCode());
    const b = device(remote);
    await addPlayer(b.db, { name: 'Local' });
    expect(await b.syncer.restore(generateCode())).toEqual({ found: false, players: 0, games: 0 });
    expect(b.syncer.getStatus().enabled).toBe(false);
    expect(await getValue(b.db, 'sync.code')).toBeUndefined();
    await expect(b.syncer.restore('nonsense')).rejects.toThrow(/recovery code/);
  });

  test('matches played separately on each device merge', async () => {
    const remote = new FakeRemote();
    const code = generateCode();
    const a = device(remote);
    const b = device(remote);
    await a.syncer.enable(code);
    await b.syncer.enable(code);
    const ga = await createGame(a.db, setup());
    const gb = await createGame(b.db, setup());
    await a.syncer.syncNow();
    await b.syncer.syncNow();
    await a.syncer.syncNow();
    expect((await a.db.games.toArray()).map((g) => g.id).sort()).toEqual([ga.id, gb.id].sort());
    expect((await b.db.games.toArray()).map((g) => g.id).sort()).toEqual([ga.id, gb.id].sort());
  });

  test('the newer change to a player wins on both devices', async () => {
    const remote = new FakeRemote();
    const code = generateCode();
    const a = device(remote);
    const p = await addPlayer(a.db, { name: 'Alex' }, 100);
    await a.syncer.enable(code);
    const b = device(remote);
    await b.syncer.restore(code);
    await updatePlayer(b.db, p.id, { name: 'Alexander' }, 300);
    await updatePlayer(a.db, p.id, { name: 'Al' }, 200);
    await b.syncer.syncNow();
    await a.syncer.syncNow();
    await b.syncer.syncNow();
    expect((await a.db.players.get(p.id))?.name).toBe('Alexander');
    expect((await b.db.players.get(p.id))?.name).toBe('Alexander');
  });

  test('two different events at the same place are a conflict: both devices keep their own, and it is counted', async () => {
    const remote = new FakeRemote();
    const code = generateCode();
    const a = device(remote);
    const g = await createGame(a.db, setup());
    await a.syncer.enable(code);
    const b = device(remote);
    await b.syncer.restore(code);
    await appendInput(a.db, g.id, { kind: 'dart', dart: parseDart('T20') }, 5);
    await appendInput(b.db, g.id, { kind: 'dart', dart: parseDart('S1') }, 6);
    await a.syncer.syncNow();
    await b.syncer.syncNow();
    await a.syncer.syncNow();
    const first = (await loadEvents(a.db, g.id)).at(-1);
    const second = (await loadEvents(b.db, g.id)).at(-1);
    expect(first).toMatchObject({ dart: { segment: 20 } });
    expect(second).toMatchObject({ dart: { segment: 1 } }); // never overwritten
    expect(b.syncer.getStatus().conflicts).toBeGreaterThan(0);
  });
});

describe('failures', () => {
  test('offline: changes wait, the status says so, and they go when it is back', async () => {
    const remote = new FakeRemote();
    const { db, syncer } = device(remote);
    await syncer.enable(generateCode());
    remote.online = false;
    await addPlayer(db, { name: 'Alex' });
    await syncer.syncNow();
    expect(syncer.getStatus()).toMatchObject({ phase: 'offline', pending: 1, error: null });
    remote.online = true;
    await syncer.syncNow();
    expect(syncer.getStatus()).toMatchObject({ phase: 'idle', pending: 0 });
  });

  test('a server error is shown, and nothing is lost', async () => {
    const remote = new FakeRemote();
    const { db, syncer } = device(remote);
    await syncer.enable(generateCode());
    remote.failWith = 'vault is full';
    await addPlayer(db, { name: 'Alex' });
    await syncer.syncNow();
    expect(syncer.getStatus()).toMatchObject({ phase: 'error', pending: 1 });
    expect(syncer.getStatus().error).toContain('vault is full');
    remote.failWith = null;
    await syncer.syncNow();
    expect(syncer.getStatus()).toMatchObject({ phase: 'idle', pending: 0, error: null });
  });

  test('many records are sent in batches and pulled in pages', async () => {
    const remote = new FakeRemote();
    const a = device(remote);
    const g = await createGame(a.db, setup());
    for (let i = 0; i < 260; i++) await appendInput(a.db, g.id, { kind: 'visit', total: 0 });
    const code = generateCode();
    await a.syncer.enable(code);
    expect([...remote.vaults.values()][0]!.size).toBe(1 + 1 + 260);
    const b = device(remote);
    await b.syncer.restore(code);
    expect(await b.db.events.count()).toBe(261);
  });

  test('turning backup off keeps the data; with delete it also removes the server copy', async () => {
    const remote = new FakeRemote();
    const { db, syncer } = device(remote);
    await addPlayer(db, { name: 'Alex' });
    await syncer.enable(generateCode());
    remote.failWith = 'nope';
    await expect(syncer.disable(true)).rejects.toThrow();
    expect(syncer.getStatus().enabled).toBe(true); // still on if the delete failed
    remote.failWith = null;
    await syncer.disable(true);
    expect(remote.vaults.size).toBe(0);
    expect(syncer.getStatus()).toMatchObject({ enabled: false, phase: 'off' });
    expect(await db.players.count()).toBe(1);
    expect(await getValue(db, 'sync.code')).toBeUndefined();
  });

  test('turning off without delete leaves the server copy', async () => {
    const remote = new FakeRemote();
    const { syncer, db } = device(remote);
    await addPlayer(db, { name: 'Alex' });
    await syncer.enable(generateCode());
    await syncer.disable(false);
    expect(remote.vaults.size).toBe(1);
  });
});

describe('applying pulled records safely', () => {
  test('malformed records from the server are ignored', async () => {
    const { db } = device(new FakeRemote());
    const bad = [
      { kind: 'player', key: 'p', data: { id: 5 }, ts: 1, seq: 1 },
      { kind: 'game', key: 'g', data: { id: 'g' }, ts: 1, seq: 2 },
      { kind: 'event', key: 'e', data: { gameId: 1 }, ts: 1, seq: 3 },
      { kind: 'event', key: 'e', data: 'text', ts: 1, seq: 4 },
    ] as const;
    expect(await applyPulled(db, bad)).toEqual({ players: 0, games: 0, events: 0, conflicts: 0 });
    expect(await db.players.count()).toBe(0);
  });

  test('an older record never overwrites a newer local one', async () => {
    const { db } = device(new FakeRemote());
    const p = await addPlayer(db, { name: 'New' }, 500);
    const old = { ...p, name: 'Old', updatedAt: 100 };
    expect((await applyPulled(db, [{ kind: 'player', key: p.id, data: old, ts: 100, seq: 1 }])).players).toBe(0);
    expect((await db.players.get(p.id))?.name).toBe('New');
  });
});
