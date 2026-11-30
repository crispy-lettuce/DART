import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import { parseDarts, type X01Visit } from '../engine';
import {
  BACKUP_VERSION,
  backupFileName,
  buildBackup,
  buildCsv,
  deleteAllData,
  importBackup,
  parseBackup,
} from './backup';
import { createDb, type DartDb } from './db';
import { appendInput, createGame, deleteGame, loadGame, renameGame, type NewX01Game } from './games';
import { addPlayer, updatePlayer } from './players';

let n = 0;
const dbs: DartDb[] = [];
const fresh = () => {
  const db = createDb(`backup-${++n}`);
  dbs.push(db);
  return db;
};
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
  participants: [
    { id: 'a', members: [{ id: 'a' }] },
    { id: 'b', members: [{ id: 'b' }] },
  ],
  names: { a: 'Alex', b: 'Sam' },
});

async function sample(db: DartDb) {
  await addPlayer(db, { name: 'Alex', preferredDouble: 16 });
  const g = await createGame(db, setup());
  for (const d of parseDarts('T20 S5 S1')) await appendInput(db, g.id, { kind: 'dart', dart: d });
  await appendInput(db, g.id, { kind: 'submit' });
  await appendInput(db, g.id, { kind: 'visit', total: 60, dartsAtDouble: 0 });
  return g;
}

describe('backup file', () => {
  test('export, then import on another device, gives the same players and matches', async () => {
    const a = fresh();
    const g = await sample(a);
    const text = JSON.stringify(await buildBackup(a, 'test', 0));
    const parsed = parseBackup(text);
    expect(parsed).toMatchObject({ ok: true, matches: 1, players: 1 });
    if (!parsed.ok) return;
    expect(parsed.backup.version).toBe(BACKUP_VERSION);

    const b = fresh();
    const r = await importBackup(b, parsed.backup);
    expect(r).toMatchObject({ players: 1, games: 1, events: 6, conflicts: 0 });
    const there = await loadGame(b, g.id);
    expect(there?.game.summary).toBe((await loadGame(a, g.id))?.game.summary);
    expect(there?.replay.state.legs[0]?.visits.map((v) => (v as X01Visit).points)).toEqual([66, 60]);
    // Imported records are queued for the online backup too.
    expect(await b.outbox.count()).toBe(8);
  });

  test('importing twice changes nothing, and newer local changes are kept', async () => {
    const a = fresh();
    await sample(a);
    const backup = await buildBackup(a, 'test');
    const b = fresh();
    await importBackup(b, backup);
    expect(await importBackup(b, backup)).toEqual({ players: 0, games: 0, events: 0, conflicts: 0 });
    const p = (await b.players.toArray())[0]!;
    await updatePlayer(b, p.id, { name: 'Alexander' }, Date.now() + 10_000);
    await importBackup(b, backup);
    expect((await b.players.get(p.id))?.name).toBe('Alexander');
  });

  test('bad files are refused with a reason', () => {
    expect(parseBackup('not json')).toEqual({ ok: false, error: expect.stringContaining("isn't JSON") });
    expect(parseBackup('{"format":"other"}')).toEqual({ ok: false, error: "That file isn't a DART backup." });
    expect(
      parseBackup(JSON.stringify({ format: 'dart-backup', version: 99, players: [], games: [], events: [] })),
    ).toEqual({
      ok: false,
      error: expect.stringContaining('newer version'),
    });
    expect(parseBackup(JSON.stringify({ format: 'dart-backup', version: 1, players: [] }))).toEqual({
      ok: false,
      error: 'That backup file is incomplete.',
    });
    expect(backupFileName(Date.UTC(2026, 10, 29))).toBe('dart-backup-2026-11-29.json');
  });

  test('deleted matches travel as deleted, and are not counted', async () => {
    const a = fresh();
    const g = await sample(a);
    await deleteGame(a, g.id);
    const parsed = parseBackup(JSON.stringify(await buildBackup(a, 'test')));
    expect(parsed).toMatchObject({ ok: true, matches: 0 });
  });
});

describe('CSV', () => {
  test('one row per visit, with names, darts and scores; awkward names are quoted', async () => {
    const db = fresh();
    const g = await sample(db);
    await renameGame(db, g.id, 'Friday, "league"');
    const csv = await buildCsv(db);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toContain('Date,Match,Start score');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('"Friday, ""league"""');
    expect(lines[1]).toContain(',Alex,Alex,darts,T20 S5 S1,3,66,,,35');
    expect(lines[2]).toContain(',Sam,Sam,keypad,,3,60,,,41');
  });

  test('deleted matches are left out', async () => {
    const db = fresh();
    const g = await sample(db);
    await deleteGame(db, g.id);
    expect((await buildCsv(db)).trim().split('\r\n')).toHaveLength(1);
  });
});

describe('delete all data', () => {
  test('removes players, matches, events and drafts, and keeps settings', async () => {
    const db = fresh();
    await sample(db);
    await db.settings.put({ key: 'theme', value: 'night' });
    await deleteAllData(db);
    expect(await db.players.count()).toBe(0);
    expect(await db.games.count()).toBe(0);
    expect(await db.events.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
    expect((await db.settings.get('theme'))?.value).toBe('night');
  });
});
