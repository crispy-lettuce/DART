import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { parseDarts, type X01State, type X01Visit } from '../engine';
import { createDb, type DartDb } from './db';
import { commitEdit, previewEdit } from './edit';
import { x01Log } from './rules';
import {
  appendInput,
  createGame,
  deleteGame,
  listHistory,
  listUnfinished,
  loadEvents,
  loadGame,
  recentFinished,
  renameGame,
  type NewX01Game,
} from './games';

let db: DartDb;
let n = 0;
beforeEach(async () => {
  db = createDb(`edit-${++n}`);
  await db.open();
});
afterEach(async () => {
  db.close();
  await db.delete();
});

const setup = (): NewX01Game => ({
  settings: {
    startScore: 301,
    startRule: 'straight',
    finishRule: 'double',
    format: { legs: { kind: 'firstTo', n: 1 } },
    firstStarter: { kind: 'chosen', index: 0 },
  },
  participants: [
    { id: 'a', members: [{ id: 'a' }] },
    { id: 'b', members: [{ id: 'b' }] },
  ],
  names: { a: 'Alex', b: 'Sam' },
});

async function darts(gameId: string, text: string) {
  for (const d of parseDarts(text)) await appendInput(db, gameId, { kind: 'dart', dart: d });
  await appendInput(db, gameId, { kind: 'submit' });
}

/** Alex 121, Sam 100 by keypad, then Alex busts (T20 T20 T20 with 180 left). */
async function playedGame() {
  const g = await createGame(db, setup());
  await darts(g.id, 'T20 T20 S1'); // Alex scores 121, leaving 180
  await appendInput(db, g.id, { kind: 'visit', total: 100 }); // Sam 201
  await darts(g.id, 'T20 T20 T20'); // 180 with 180 left: a bust
  return g;
}

const visitsOf = async (id: string): Promise<X01Visit[]> => {
  const state = (await loadGame(db, id))!.replay.state;
  return state.kind === 'x01' ? state.legs.flatMap((l) => l.visits) : [];
};

describe('editing a visit', () => {
  test('a per-dart visit can be corrected; later scores recalculate; nothing is removed', async () => {
    const g = await playedGame();
    const before = await visitsOf(g.id);
    expect(before.map((v) => v.points)).toEqual([121, 100, 0]);
    const events = await loadEvents(db, g.id);
    const r = await commitEdit(db, g.id, before[0] as X01Visit, { darts: parseDarts('T20 S5 S1') }, false);
    expect(r).toMatchObject({ ok: true, truncated: false });
    const after = await visitsOf(g.id);
    // Alex now has 235 left, so the later T20 T20 T20 is no longer a bust.
    expect(after.map((v) => v.points)).toEqual([66, 100, 180]);
    expect(after[0]?.darts.map((d) => d.dart.segment * d.dart.multiplier)).toEqual([60, 5, 1]);
    // The log only grew (append-only), and the visit is still Alex's.
    expect((await loadEvents(db, g.id)).length).toBe(events.length + 1);
    expect(after[0]?.thrower).toBe('a');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 55 · Sam 201');
  });

  test('an edit can be edited again', async () => {
    const g = await playedGame();
    let v = (await visitsOf(g.id))[0] as X01Visit;
    await commitEdit(db, g.id, v, { darts: parseDarts('S20 S20 S1') }, false);
    v = (await visitsOf(g.id))[0] as X01Visit;
    await commitEdit(db, g.id, v, { darts: parseDarts('T20 T20 S1') }, false);
    expect((await visitsOf(g.id)).map((x) => x.points)).toEqual([121, 100, 0]);
  });

  test('a keypad visit can be corrected by its total', async () => {
    const g = await playedGame();
    const v = (await visitsOf(g.id))[1] as X01Visit;
    const r = await commitEdit(db, g.id, v, { total: 60 }, false);
    expect(r.ok).toBe(true);
    expect((await visitsOf(g.id)).map((x) => x.points)).toEqual([121, 60, 0]);
  });

  test('an impossible edit is refused with the reason, and nothing is saved', async () => {
    const g = await playedGame();
    const v = (await visitsOf(g.id))[1] as X01Visit;
    const before = (await loadEvents(db, g.id)).length;
    expect(await commitEdit(db, g.id, v, { total: 179 }, false)).toEqual({ ok: false, error: 'impossibleTotal' });
    expect((await loadEvents(db, g.id)).length).toBe(before);
    expect(previewEdit(x01Log(await loadEvents(db, g.id)), { ...v, seqs: [999] }, { total: 10 })).toEqual({
      ok: false,
      error: 'notStarted',
    });
  });

  test('an edit that changes the result needs confirming; then everything after is voided', async () => {
    const g = await createGame(db, setup());
    await darts(g.id, 'T20 T20 T20'); // Alex 121
    await appendInput(db, g.id, { kind: 'visit', total: 100 }); // Sam 201
    await darts(g.id, 'T20 S1 D20'); // Alex: 121 - 81 = 40? no: 60+1+40 = 101 → 20 left
    await appendInput(db, g.id, { kind: 'visit', total: 60 }); // Sam 141
    // Alex checks out 20 with D10.
    await darts(g.id, 'D10');
    const done = await loadGame(db, g.id);
    const eventsBefore = done!.events.length;
    expect(done?.game.status).toBe('finished');
    expect(done?.game.winner).toBe('a');

    // Edit Alex's first visit so Alex has more left: the checkout later no longer works.
    const first = (done!.replay.state as X01State).legs[0]!.visits[0] as X01Visit;
    const preview = previewEdit(x01Log(done!.events), first, { darts: parseDarts('S1 S1 S1') });
    expect(preview).toMatchObject({ ok: true, changesOutcome: true });
    expect(await commitEdit(db, g.id, first, { darts: parseDarts('S1 S1 S1') }, false)).toEqual({
      ok: false,
      error: 'needsConfirm',
    });
    expect((await db.games.get(g.id))?.status).toBe('finished'); // nothing changed yet

    const r = await commitEdit(db, g.id, first, { darts: parseDarts('S1 S1 S1') }, true);
    expect(r).toMatchObject({ ok: true, truncated: true });
    const after = await loadGame(db, g.id);
    expect(after?.replay.rejected).toEqual([]);
    expect(after?.game).toMatchObject({ status: 'inProgress', summary: 'Alex 298 · Sam 301' });
    const vs = (after!.replay.state as X01State).legs[0]!.visits;
    expect(vs).toHaveLength(1); // only the edited visit remains; the rest is voided
    expect(vs[0]?.points).toBe(3);
    // Still append-only: the voided events are in the log.
    expect((await loadEvents(db, g.id)).length).toBe(eventsBefore + 2); // the correction and the truncate
    expect(after!.game.winner).toBeUndefined();
    expect(after!.game.endedAt).toBeUndefined();
  });

  test('editing a finished match keeps its end time', async () => {
    const g = await createGame(db, setup());
    await appendInput(db, g.id, { kind: 'visit', total: 180 });
    await appendInput(db, g.id, { kind: 'visit', total: 100 });
    await appendInput(db, g.id, { kind: 'visit', total: 121, gameShot: true, darts: 3, dartsAtDouble: 1 }, 5000);
    expect((await db.games.get(g.id))?.endedAt).toBe(5000);
    const v = (await visitsOf(g.id))[1] as X01Visit; // Sam's visit
    await commitEdit(db, g.id, v, { total: 90 }, false, 9000);
    expect((await db.games.get(g.id))?.endedAt).toBe(5000);
    expect((await db.games.get(g.id))?.updatedAt).toBe(9000);
  });

  test('edits are queued for backup', async () => {
    const g = await playedGame();
    await db.outbox.clear();
    const v = (await visitsOf(g.id))[1] as X01Visit;
    await commitEdit(db, g.id, v, { total: 60 }, false);
    const seq = (await loadEvents(db, g.id)).at(-1)!.seq;
    expect((await db.outbox.toArray()).map((o) => o.id).sort()).toEqual(
      [`event:${g.id}:${seq}`, `game:${g.id}`].sort(),
    );
  });
});

describe('history list, rename and delete', () => {
  test('newest first, including unfinished and abandoned; deleting hides a match everywhere', async () => {
    const a = await createGame(db, setup(), 1);
    const b = await createGame(db, setup(), 2);
    const c = await createGame(db, setup(), 3);
    await appendInput(db, c.id, { kind: 'abandon' });
    expect((await listHistory(db)).map((g) => g.id)).toEqual([c.id, b.id, a.id]);
    await renameGame(db, b.id, '  Friday   league ');
    expect((await db.games.get(b.id))?.title).toBe('Friday league');
    await renameGame(db, b.id, '  ');
    expect((await db.games.get(b.id))?.title).toBeUndefined();
    await deleteGame(db, a.id, 50);
    expect((await listHistory(db)).map((g) => g.id)).toEqual([c.id, b.id]);
    expect((await listUnfinished(db)).map((g) => g.id)).toEqual([b.id]);
    expect(await recentFinished(db)).toEqual([]);
    expect((await db.games.get(a.id))?.deletedAt).toBe(50); // kept, so the deletion can be backed up
    expect((await db.outbox.toArray()).some((o) => o.id === `game:${a.id}`)).toBe(true);
    await expect(renameGame(db, 'nope', 'x')).rejects.toThrow('No such match');
  });
});
