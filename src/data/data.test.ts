import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { type PracticeState, buildProfile, parseDart } from '../engine';
import { createDb, type DartDb } from './db';
import {
  appendInput,
  createGame,
  deleteGame,
  latestUnfinished,
  listUnfinished,
  loadDraft,
  loadGame,
  recentFinished,
  saveDraft,
  type NewX01Game,
} from './games';
import { addPlayer, deletePlayer, listPlayers, updatePlayer } from './players';
import { loadProfile } from './profile';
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

  test('[DEL1] only an archived player can be deleted; they are hidden everywhere and have no profile', async () => {
    const p = await addPlayer(db, { name: 'Alex' });
    await addPlayer(db, { name: 'Bea' });
    await expect(deletePlayer(db, p.id)).rejects.toThrow('Archive');
    await updatePlayer(db, p.id, { archived: true });
    await deletePlayer(db, p.id, 5000);
    expect((await listPlayers(db, true)).map((x) => x.name)).toEqual(['Bea']);
    expect(await loadProfile(db, p.id)).toBeUndefined();
    await expect(updatePlayer(db, p.id, { archived: false })).rejects.toThrow('No such player');
    await expect(deletePlayer(db, p.id)).rejects.toThrow('No such player');
    // The record stays with its date, and is queued for backup so the deletion reaches other devices.
    expect(await db.players.get(p.id)).toMatchObject({ deletedAt: 5000, updatedAt: 5000 });
    expect((await db.outbox.toArray()).some((o) => o.kind === 'player' && o.key === p.id)).toBe(true);
  });

  test('[DEL2] a player linked to an account cannot be deleted', async () => {
    const p = await addPlayer(db, { name: 'Alex' });
    await db.players.put({ ...p, archived: true, userId: 'user-1' });
    await expect(deletePlayer(db, p.id)).rejects.toThrow('linked to an account');
    expect((await db.players.get(p.id))?.deletedAt).toBeUndefined();
  });

  test('[DEL3] their matches stay, with the name they were played under', async () => {
    const a = await addPlayer(db, { name: 'Alex' });
    const b = await addPlayer(db, { name: 'Sam' });
    const g = await createGame(db, {
      ...setup(),
      participants: [
        { id: a.id, members: [{ id: a.id }] },
        { id: b.id, members: [{ id: b.id }] },
      ],
      names: { [a.id]: 'Alex', [b.id]: 'Sam' },
    });
    await updatePlayer(db, a.id, { archived: true });
    await deletePlayer(db, a.id);
    expect((await listUnfinished(db)).map((x) => x.id)).toEqual([g.id]);
    expect((await loadGame(db, g.id))?.game.names[a.id]).toBe('Alex');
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

describe('practice games', () => {
  const practice = (
    type: 'atc' | 'doubles' | 'bobs27' | 'singles' | 'shanghai' | 'halveit',
    settings: Record<string, unknown>,
  ) =>
    ({
      type,
      settings: { firstStarter: { kind: 'chosen', index: 0 }, ...settings },
      participants: setup().participants,
      names: setup().names,
    }) as unknown as Parameters<typeof createGame>[1];
  const throwDarts = async (id: string, darts: string) => {
    for (const d of darts.split(' ')) {
      if (d === '/') await appendInput(db, id, { kind: 'submit' });
      else await appendInput(db, id, { kind: 'dart', dart: parseDart(d) });
    }
  };

  test("Bob's 27 is saved, replayed by its own rules, and summarised by score", async () => {
    const g = await createGame(db, practice('bobs27', { endBelowZero: true }));
    expect(g).toMatchObject({ type: 'bobs27', summary: 'Alex 27 · Sam 27' });
    await throwDarts(g.id, 'D1 D1 M /');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 31 · Sam 27');
    expect((await loadGame(db, g.id))?.replay.state.kind).toBe('bobs27');
    expect(await appendInput(db, g.id, { kind: 'visit', total: 60 })).toEqual({ ok: false, error: 'notSupported' });
  });

  test('Around the Clock is summarised by progress; a finished race records its winner', async () => {
    const g = await createGame(db, practice('atc', { ring: 'any', hitsNeeded: 1, moveOn: true, bull: false }));
    expect(g.summary).toBe('Alex 0/20 · Sam 0/20');
    await throwDarts(g.id, 'T1 /');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 3/20 · Sam 0/20');
  });

  test('Doubles training in random order keeps its seed, so it replays the same', async () => {
    const g = await createGame(db, practice('doubles', { targets: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], order: 'random' }));
    const first = (await loadGame(db, g.id))!.replay.state as PracticeState;
    const second = (await loadGame(db, g.id))!.replay.state as PracticeState;
    expect(first.sequence).toEqual(second.sequence);
    expect([...first.sequence].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const start = (await db.events.get([g.id, 1]))?.event;
    expect(start).toMatchObject({ kind: 'start', seed: expect.any(Number) });
  });

  test('Singles training, Shanghai and Halve It are saved, summarised by total, and replayed', async () => {
    const singles = await createGame(db, practice('singles', { order: 'ascending', bull: true }));
    expect(singles).toMatchObject({ type: 'singles', summary: 'Alex 0 · Sam 0' });
    await throwDarts(singles.id, 'S1 D1 T1 /');
    expect((await db.games.get(singles.id))?.summary).toBe('Alex 6 · Sam 0');

    const shanghai = await createGame(db, practice('shanghai', { rounds: 7, shanghaiWins: true }));
    await throwDarts(shanghai.id, 'T1 S1 D1 /');
    expect(await db.games.get(shanghai.id)).toMatchObject({ status: 'finished', winner: 'a' });

    const halve = await createGame(db, practice('halveit', { targets: [20, 101, 25], start: 40 }));
    expect(halve.summary).toBe('Alex 40 · Sam 40');
    await throwDarts(halve.id, 'M M M /');
    expect((await db.games.get(halve.id))?.summary).toBe('Alex 20 · Sam 40');
  });

  test('a finished solo practice game and a draw are recorded', async () => {
    const solo = await createGame(db, {
      ...practice('doubles', { targets: [5], order: 'ascending' }),
      participants: [{ id: 'a', members: [{ id: 'a' }] }],
    });
    await throwDarts(solo.id, 'D5 /');
    expect(await db.games.get(solo.id)).toMatchObject({ status: 'finished', winner: 'a' });
    const draw = await createGame(db, practice('doubles', { targets: [5], order: 'ascending' }));
    await throwDarts(draw.id, 'D5 / D5 /');
    const done = await db.games.get(draw.id);
    expect(done?.status).toBe('finished');
    expect(done?.winner).toBeUndefined();
  });
});

describe('121 Checkout games', () => {
  const checkout = (o: Record<string, unknown> = {}) =>
    ({
      type: 'checkout121',
      settings: {
        start: 121,
        dartsPerAttempt: 9,
        safehouse: 6,
        increase: 1,
        attempts: 1,
        firstStarter: { kind: 'chosen', index: 0 },
        ...o,
      },
      participants: [{ id: 'a', members: [{ id: 'a' }] }],
      names: { a: 'Alex' },
    }) as unknown as Parameters<typeof createGame>[1];
  const throwDarts = async (id: string, darts: string) => {
    for (const d of darts.split(' ')) {
      if (d === '/') await appendInput(db, id, { kind: 'submit' });
      else await appendInput(db, id, { kind: 'dart', dart: parseDart(d) });
    }
  };

  test('is saved, replayed by its own rules, summarised by target, and records its winner', async () => {
    const g = await createGame(db, checkout());
    expect(g).toMatchObject({ type: 'checkout121', summary: 'Alex 121' });
    expect((await loadGame(db, g.id))?.replay.state.kind).toBe('checkout121');
    await throwDarts(g.id, 'T20 T11 D14 /');
    expect(await db.games.get(g.id)).toMatchObject({ status: 'finished', winner: 'a', summary: 'Alex 122' });
    expect(await appendInput(db, g.id, { kind: 'visit', total: 60 })).toMatchObject({ ok: false });
  });

  test('a failed attempt drops back; the game record follows the ladder', async () => {
    const g = await createGame(db, checkout({ attempts: 3, safehouse: null }));
    await throwDarts(g.id, 'T20 T11 D14 /');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 122');
    await throwDarts(g.id, 'M M M / M M M / M M M /');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 121');
    expect((await db.games.get(g.id))?.status).toBe('inProgress');
  });
});

describe('Score training games', () => {
  const score = (visits = 2) =>
    ({
      type: 'score',
      settings: { visits, target: 20, firstStarter: { kind: 'chosen', index: 0 } },
      participants: [{ id: 'a', members: [{ id: 'a' }] }],
      names: { a: 'Alex' },
    }) as unknown as Parameters<typeof createGame>[1];

  test('visit totals are saved, summarised by total, and finish the game', async () => {
    const g = await createGame(db, score());
    expect(g).toMatchObject({ type: 'score', summary: 'Alex 0' });
    await appendInput(db, g.id, { kind: 'visit', total: 60 });
    expect((await db.games.get(g.id))?.summary).toBe('Alex 60');
    expect(await appendInput(db, g.id, { kind: 'visit', total: 179 })).toEqual({ ok: false, error: 'impossibleTotal' });
    expect(await appendInput(db, g.id, { kind: 'dart', dart: parseDart('S1') })).toEqual({
      ok: false,
      error: 'notSupported',
    });
    await appendInput(db, g.id, { kind: 'visit', total: 100 });
    expect(await db.games.get(g.id)).toMatchObject({ status: 'finished', winner: 'a', summary: 'Alex 160' });
    // A half-typed total is kept as a draft, and clears when a visit is saved.
    const h = await createGame(db, score());
    await saveDraft(db, h.id, '10');
    expect(await loadDraft(db, h.id)).toBe('10');
    await appendInput(db, h.id, { kind: 'visit', total: 10 });
    expect(await loadDraft(db, h.id)).toBe('');
  });
});

describe('Random Checkout games and seeds', () => {
  const rc = () =>
    ({
      type: 'randomcheckout',
      settings: {
        brackets: [{ lo: 2, hi: 40, points: 1 }],
        order: 'easy',
        dartsPerAttempt: 3,
        mode: 'points',
        attempts: 1,
        firstStarter: { kind: 'chosen', index: 0 },
      },
      participants: [{ id: 'a', members: [{ id: 'a' }] }],
      names: { a: 'Alex' },
    }) as unknown as Parameters<typeof createGame>[1];

  test('is saved with a seed, replays the same finish, and is summarised by points', async () => {
    const g = await createGame(db, rc());
    expect(g).toMatchObject({ type: 'randomcheckout', summary: 'Alex 0 pts' });
    expect((await db.events.get([g.id, 1]))?.event).toMatchObject({ kind: 'start', seed: expect.any(Number) });
    const a = (await loadGame(db, g.id))!.replay.state;
    const b = (await loadGame(db, g.id))!.replay.state;
    expect(a.kind).toBe('randomcheckout');
    expect(a).toEqual(b);
  });

  test('games with a random order (Singles training) are saved with a seed too', async () => {
    const g = await createGame(db, {
      type: 'singles',
      settings: { order: 'random', bull: true, firstStarter: { kind: 'chosen', index: 0 } },
      participants: [{ id: 'a', members: [{ id: 'a' }] }],
      names: { a: 'Alex' },
    });
    expect((await db.events.get([g.id, 1]))?.event).toMatchObject({ kind: 'start', seed: expect.any(Number) });
  });
});

describe('Killer games', () => {
  const killer = (o: Record<string, unknown> = {}) =>
    ({
      type: 'killer',
      settings: {
        numbers: [20, 19],
        lives: 2,
        hitsToKill: 1,
        ring: 'doubles',
        ownNumber: 'costsLife',
        loseStatus: false,
        firstStarter: { kind: 'chosen', index: 0 },
        ...o,
      },
      participants: setup().participants,
      names: setup().names,
    }) as unknown as Parameters<typeof createGame>[1];
  const throwDarts = async (id: string, darts: string) => {
    for (const d of darts.split(' ')) {
      if (d === '/') await appendInput(db, id, { kind: 'submit' });
      else await appendInput(db, id, { kind: 'dart', dart: parseDart(d) });
    }
  };

  test('is saved, replayed by the Killer rules, summarised by lives, and records its winner', async () => {
    const g = await createGame(db, killer());
    expect(g).toMatchObject({ type: 'killer', summary: 'Alex 2 ♥ · Sam 2 ♥' });
    await throwDarts(g.id, 'D20 D19 M /');
    expect((await db.games.get(g.id))?.summary).toBe('Alex 2 ♥ · Sam 1 ♥');
    expect((await loadGame(db, g.id))?.replay.state.kind).toBe('killer');
    await throwDarts(g.id, 'M M M / D19 /');
    expect(await db.games.get(g.id)).toMatchObject({ status: 'finished', winner: 'a', summary: 'Alex 2 ♥ · Sam out' });
    expect(await appendInput(db, g.id, { kind: 'visit', total: 60 })).toMatchObject({ ok: false });
  });
});

describe('player profiles', () => {
  test('a profile is worked out from the finished, undeleted matches the player was in', async () => {
    const alex = await addPlayer(db, { name: 'Alex' });
    const sam = await addPlayer(db, { name: 'Sam' });
    const people = [alex, sam].map((p) => ({ id: p.id, members: [{ id: p.id }] }));
    const names = { [alex.id]: 'Alex', [sam.id]: 'Sam' };
    const settings = { targets: [5], order: 'ascending', firstStarter: { kind: 'chosen', index: 0 } };
    const play = async (text: string) => {
      const g = await createGame(db, { type: 'doubles', settings, participants: people, names } as never);
      for (const d of text.split(' ')) {
        if (d === '/') await appendInput(db, g.id, { kind: 'submit' });
        else await appendInput(db, g.id, { kind: 'dart', dart: parseDart(d) });
      }
      return g;
    };
    const won = await play('D5 / M M M /'); // Alex finishes first; Sam completes the round without
    const unfinished = await play('M M M /');
    const deleted = await play('D5 / M M M /');
    await deleteGame(db, deleted.id);
    expect(unfinished.status).toBe('inProgress');

    const data = (await loadProfile(db, alex.id))!;
    expect(data.player.name).toBe('Alex');
    expect(data.entries.map((e) => e.record.id)).toEqual([won.id]);
    const profile = buildProfile(
      alex.id,
      data.entries.map((e) => e.game),
    );
    expect(profile).toMatchObject({ played: 1, wins: 1, losses: 0, winRate: 100 });
    expect(profile.headToHead).toEqual([{ opponentId: sam.id, name: 'Sam', played: 1, won: 1, lost: 0, drawn: 0 }]);
    const samProfile = buildProfile(
      sam.id,
      (await loadProfile(db, sam.id))!.entries.map((e) => e.game),
    );
    expect(samProfile).toMatchObject({ played: 1, wins: 0, losses: 1 });
    expect(await loadProfile(db, 'nobody')).toBeUndefined();
  });
});

describe('comparing two players', () => {
  let clock = 10_000;
  async function playDoubles(a: { id: string; name: string }, b: { id: string; name: string }, aWins = true) {
    const people = [a, b].map((p) => ({ id: p.id, members: [{ id: p.id }] }));
    const names = { [a.id]: a.name, [b.id]: b.name };
    const settings = { targets: [5], order: 'ascending', firstStarter: { kind: 'chosen', index: 0 } };
    clock += 1000; // each game ends later than the last, so "most recent" is unambiguous
    const g = await createGame(db, { type: 'doubles', settings, participants: people, names } as never, clock);
    const text = aWins ? 'D5 / M M M /' : 'M M M / D5 /';
    for (const d of text.split(' ')) {
      if (d === '/') await appendInput(db, g.id, { kind: 'submit' }, clock);
      else await appendInput(db, g.id, { kind: 'dart', dart: parseDart(d) }, clock);
    }
    return g;
  }

  test('loads both players and every finished match either was in, once each', async () => {
    const { loadCompare } = await import('./compare');
    const alex = await addPlayer(db, { name: 'Alex' });
    const sam = await addPlayer(db, { name: 'Sam' });
    const jo = await addPlayer(db, { name: 'Jo' });
    const g1 = await playDoubles(alex, sam);
    const g2 = await playDoubles(alex, jo, false);
    const g3 = await playDoubles(sam, jo);
    const deleted = await playDoubles(alex, sam);
    await deleteGame(db, deleted.id);

    const data = (await loadCompare(db, alex.id, sam.id))!;
    expect([data.a.name, data.b.name]).toEqual(['Alex', 'Sam']);
    expect(data.games.map((g) => g.id).sort()).toEqual([g1.id, g2.id, g3.id].sort()); // each once, none deleted
    expect(await loadCompare(db, alex.id, 'nobody')).toBeUndefined();
  });

  test('the default opponent is whoever they last finished a match against, else the first other player', async () => {
    const { defaultOpponent } = await import('./compare');
    const alex = await addPlayer(db, { name: 'Alex' });
    const sam = await addPlayer(db, { name: 'Sam' });
    const jo = await addPlayer(db, { name: 'Jo' });
    expect(await defaultOpponent(db, alex.id)).toBe(jo.id); // nobody played yet: first by name
    await playDoubles(alex, sam);
    expect(await defaultOpponent(db, alex.id)).toBe(sam.id);
    await playDoubles(alex, jo);
    expect(await defaultOpponent(db, alex.id)).toBe(jo.id); // the most recent
    expect(await defaultOpponent(db, 'nobody')).toBe(alex.id);
    const solo = createDb(`test-solo-${n}`);
    const only = await addPlayer(solo, { name: 'Only' });
    expect(await defaultOpponent(solo, only.id)).toBeNull();
    solo.close();
    await solo.delete();
  });
});
