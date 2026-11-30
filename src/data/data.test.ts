import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseDart } from '../engine';
import { createDb, type DartDb } from './db';
import {
  appendInput,
  createGame,
  latestUnfinished,
  listUnfinished,
  loadDraft,
  loadGame,
  recentFinished,
  saveDraft,
  type NewX01Game,
} from './games';
import { addPlayer, listPlayers, updatePlayer } from './players';
import { getSetting, getValue, setSetting, setValue } from './settings';

let db: DartDb;
let n = 0;
beforeEach(async () => {
  db = createDb(`test-${++n}`);
  await db.open();
});
afterEach(async () => {
  db.close();
  await db.delete();
});

const setup = (over: Partial<NewX01Game['settings']> = {}): NewX01Game => ({
  settings: {
    startScore: 101,
    startRule: 'straight',
    finishRule: 'double',
    format: { legs: { kind: 'bestOf', n: 1 } },
    firstStarter: { kind: 'chosen', index: 0 },
    ...over,
  },
  participants: [
    { id: 'a', members: [{ id: 'a' }] },
    { id: 'b', members: [{ id: 'b' }] },
  ],
  names: { a: 'Alex', b: 'Sam' },
});

describe('players', () => {
  test('add, edit, archive', async () => {
    const p = await addPlayer(db, { name: '  Alex   Smith ', preferredDouble: 16 });
    expect(p.name).toBe('Alex Smith');
    await addPlayer(db, { name: 'Bea' });
    await updatePlayer(db, p.id, { name: 'Alex', preferredDouble: null });
    expect(await db.players.get(p.id)).toMatchObject({ name: 'Alex' });
    expect((await db.players.get(p.id))?.preferredDouble).toBeUndefined();
    await updatePlayer(db, p.id, { archived: true, preferredDouble: 20 });
    expect((await listPlayers(db)).map((x) => x.name)).toEqual(['Bea']);
    expect((await listPlayers(db, true)).map((x) => x.name)).toEqual(['Alex', 'Bea']);
  });

  test('names are required', async () => {
    await expect(addPlayer(db, { name: '   ' })).rejects.toThrow();
    const p = await addPlayer(db, { name: 'A' });
    await expect(updatePlayer(db, p.id, { name: '' })).rejects.toThrow();
    await expect(updatePlayer(db, 'nope', { name: 'x' })).rejects.toThrow();
  });
});

describe('settings', () => {
  test('defaults and stored values', async () => {
    expect(await getSetting(db, 'autoSubmit')).toBe(false);
    await setSetting(db, 'autoSubmit', true);
    expect(await getSetting(db, 'autoSubmit')).toBe(true);
    expect(await getValue(db, 'x')).toBeUndefined();
    await setValue(db, 'x', { a: 1 });
    expect(await getValue(db, 'x')).toEqual({ a: 1 });
  });
});

describe('games', () => {
  test('a game is saved with its start event and replays', async () => {
    const g = await createGame(db, setup(), 1000);
    expect(g.summary).toBe('Alex 101 · Sam 101');
    const loaded = await loadGame(db, g.id);
    expect(loaded?.events).toHaveLength(1);
    expect(loaded?.replay.state.status).toBe('playing');
    expect(await loadGame(db, 'nope')).toBeUndefined();
    await expect(createGame(db, setup({ startScore: 5 }))).rejects.toThrow();
  });

  test('inputs are checked, saved, and change the game record', async () => {
    const g = await createGame(db, setup());
    const r1 = await appendInput(db, g.id, { kind: 'dart', dart: parseDart('T20') }, 2000);
    expect(r1.ok).toBe(true);
    const bad = await appendInput(db, g.id, { kind: 'visit', total: 60 });
    expect(bad).toEqual({ ok: false, error: 'visitInProgress' });
    expect((await loadGame(db, g.id))?.events).toHaveLength(2);
    await appendInput(db, g.id, { kind: 'submit' });
    expect((await db.games.get(g.id))?.summary).toBe('Alex 41 · Sam 101');
  });

  test('a finished game records its winner, and undo re-opens it', async () => {
    const g = await createGame(db, setup());
    for (const d of ['T20', 'S1', 'D20']) await appendInput(db, g.id, { kind: 'dart', dart: parseDart(d) });
    const done = await appendInput(db, g.id, { kind: 'submit' }, 5000);
    expect(done.ok && done.game).toMatchObject({ status: 'finished', winner: 'a', endedAt: 5000 });
    expect((await recentFinished(db)).map((x) => x.id)).toEqual([g.id]);
    expect(await latestUnfinished(db)).toBeUndefined();
    const undone = await appendInput(db, g.id, { kind: 'undo' });
    expect(undone.ok && undone.game.status).toBe('inProgress');
    expect(undone.ok && undone.game.winner).toBeUndefined();
    expect((await latestUnfinished(db))?.id).toBe(g.id);
  });

  test('undo with nothing to undo is refused', async () => {
    const g = await createGame(db, setup());
    expect(await appendInput(db, g.id, { kind: 'undo' })).toEqual({ ok: false, error: 'nothingToUndo' });
    expect(await appendInput(db, 'nope', { kind: 'submit' })).toEqual({ ok: false, error: 'notFound' });
  });

  test('abandon', async () => {
    const g = await createGame(db, setup());
    const r = await appendInput(db, g.id, { kind: 'abandon' });
    expect(r.ok && r.game.status).toBe('abandoned');
    expect(await appendInput(db, g.id, { kind: 'undo' })).toEqual({ ok: false, error: 'gameOver' });
  });

  test('half-typed keypad digits survive, and a saved visit clears them', async () => {
    const g = await createGame(db, setup());
    await saveDraft(db, g.id, '6');
    expect(await loadDraft(db, g.id)).toBe('6');
    await saveDraft(db, g.id, '');
    expect(await loadDraft(db, g.id)).toBe('');
    await saveDraft(db, g.id, '41');
    expect((await appendInput(db, g.id, { kind: 'visit', total: 41 })).ok).toBe(true);
    expect(await loadDraft(db, g.id)).toBe('');
  });

  test('every unfinished game is listed, newest first; abandoning removes it from the list', async () => {
    const a = await createGame(db, setup(), 1);
    const b = await createGame(db, setup(), 2);
    expect((await listUnfinished(db)).map((g) => g.id)).toEqual([b.id, a.id]);
    await appendInput(db, b.id, { kind: 'abandon' }, 3);
    expect((await listUnfinished(db)).map((g) => g.id)).toEqual([a.id]);
    expect((await db.games.get(b.id))?.status).toBe('abandoned');
  });

  test('the newest unfinished game is offered for resume', async () => {
    const a = await createGame(db, setup(), 1);
    const b = await createGame(db, setup(), 2);
    expect((await latestUnfinished(db))?.id).toBe(b.id);
    await appendInput(db, a.id, { kind: 'dart', dart: parseDart('S1') }, 3);
    expect((await latestUnfinished(db))?.id).toBe(a.id);
  });
});

describe('cricket games', () => {
  const cricket = (scoring: 'standard' | 'noscore' = 'standard') =>
    ({
      type: 'cricket',
      settings: {
        variant: 'cricket',
        scoring,
        format: { legs: { kind: 'bestOf', n: 1 } },
        firstStarter: { kind: 'chosen', index: 0 },
      },
      participants: setup().participants,
      names: setup().names,
    }) as const;
  const throwDarts = async (id: string, darts: string) => {
    for (const d of darts.split(' ')) await appendInput(db, id, { kind: 'dart', dart: parseDart(d) });
    return appendInput(db, id, { kind: 'submit' });
  };

  test('a Cricket match is saved, replayed by the Cricket rules, and summarised in points', async () => {
    const g = await createGame(db, cricket());
    expect(g).toMatchObject({ type: 'cricket', summary: 'Alex 0 pts · Sam 0 pts' });
    await throwDarts(g.id, 'T20 T20 M');
    const loaded = await loadGame(db, g.id);
    expect(loaded?.replay.state.kind).toBe('cricket');
    expect(loaded?.game.summary).toBe('Alex 60 pts · Sam 0 pts');
    // A visit total is an X01 thing: refused.
    expect(await appendInput(db, g.id, { kind: 'visit', total: 60 })).toEqual({ ok: false, error: 'notSupported' });
  });

  test('No score is summarised by numbers closed; the winner is recorded', async () => {
    const g = await createGame(db, cricket('noscore'));
    await throwDarts(g.id, 'T20 T19 T18');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 3/7 closed · Sam 0/7 closed');
    await throwDarts(g.id, 'M M M');
    await throwDarts(g.id, 'T17 T16 T15');
    await throwDarts(g.id, 'M M M');
    await throwDarts(g.id, 'BULL S25');
    expect(await db.games.get(g.id)).toMatchObject({ status: 'finished', winner: 'a' });
  });
});
