import 'fake-indexeddb/auto';
import { afterEach, describe, expect, test } from 'vitest';
import type { X01Settings, X01State } from '../../engine';
import { createDb, type DartDb } from '../db';
import { appendInput, loadEvents, loadGame } from '../games';
import { replayGame } from '../rules';
import { createRemoteApi, normaliseCode, type RemoteApi } from './client';
import { FakeRemoteServer } from './fake';
import { getLink, hostMatch, joinMatch, listLinks, rematchRemote, sayRemote, startHosted, syncRemote } from './session';
import { isVoid, vetEvent, voidEvent } from './vet';

let n = 0;
const dbs: DartDb[] = [];
afterEach(async () => {
  for (const d of dbs.splice(0)) {
    d.close();
    await d.delete();
  }
});

function phone(server: FakeRemoteServer): { db: DartDb; api: RemoteApi } {
  const db = createDb(`remote-${++n}`);
  dbs.push(db);
  return { db, api: createRemoteApi(server.fetch) };
}

const x01 = (first: X01Settings['firstStarter'] = { kind: 'chosen', index: 0 }): X01Settings => ({
  startScore: 501,
  startRule: 'straight',
  finishRule: 'double',
  format: { legs: { kind: 'bestOf', n: 1 } },
  firstStarter: first,
});
const ann = { id: 'p-ann', name: 'Ann' };
const bob = { id: 'p-bob', name: 'Bob' };

/** Host Ann and guest Bob, joined and started. */
async function started(settings = x01()) {
  const server = new FakeRemoteServer();
  const A = phone(server);
  const B = phone(server);
  const host = await hostMatch(A.db, A.api, ann, { type: 'x01', settings });
  await joinMatch(B.db, B.api, host.code, bob);
  const link = await startHosted(A.db, A.api, host.code);
  await syncRemote(A.db, A.api, host.code);
  await syncRemote(B.db, B.api, host.code);
  return { server, A, B, code: host.code, gameA: link.gameId! };
}

async function gameOf(db: DartDb, code: string) {
  const link = await getLink(db, code);
  return loadGame(db, link!.gameId!);
}

const state = async (db: DartDb, code: string) => (await gameOf(db, code))!.replay.state;
const left = async (db: DartDb, code: string) => ((await state(db, code)) as X01State).remaining;

describe('remote play: sessions', () => {
  test('[RM1] host creates, guest joins with the code, host starts; both phones hold the same game', async () => {
    const { A, B, code } = await started();
    expect(normaliseCode(code.toLowerCase())).toBe(code);
    const a = await gameOf(A.db, code);
    const b = await gameOf(B.db, code);
    expect(a!.game.remote).toEqual({ code, role: 'host' });
    expect(b!.game.remote).toEqual({ code, role: 'guest' });
    expect(b!.events).toEqual(a!.events);
    expect(b!.game.names).toEqual({ 'p-ann': 'Ann', 'p-bob': 'Bob' });
    expect((await listLinks(B.db)).map((l) => l.code)).toEqual([code]);
  });

  test('[RM2] visits flow both ways and both phones agree on the score', async () => {
    const { A, B, code } = await started();
    const ga = (await getLink(A.db, code))!.gameId!;
    const gb = (await getLink(B.db, code))!.gameId!;
    await appendInput(A.db, ga, { kind: 'visit', total: 60 });
    await syncRemote(A.db, A.api, code);
    const got = await syncRemote(B.db, B.api, code);
    expect(got.added).toBe(1);
    await appendInput(B.db, gb, { kind: 'visit', total: 45 });
    await syncRemote(B.db, B.api, code);
    await syncRemote(A.db, A.api, code);
    const sa = await state(A.db, code);
    const sb = await state(B.db, code);
    expect(sa).toEqual(sb);
    expect((sa as X01State).remaining).toEqual([441, 456]);
  });

  test('[RM3] darts thrown by the wrong phone count for nobody', async () => {
    const { A, B, code } = await started();
    const gb = (await getLink(B.db, code))!.gameId!;
    // Ann throws first; Bob's phone writes a visit anyway (a broken or tampered client).
    await B.db.events.add({ gameId: gb, seq: 2, event: { kind: 'visit', seq: 2, total: 180 } });
    await syncRemote(B.db, B.api, code);
    await syncRemote(A.db, A.api, code);
    const evA = await loadEvents(A.db, (await getLink(A.db, code))!.gameId!);
    expect(isVoid(evA[1]!)).toBe(true);
    expect(await left(A.db, code)).toEqual([501, 501]);
  });

  test('[RM4] a phone that wrote at the same moment as the other takes its event back', async () => {
    const { A, B, code } = await started();
    const ga = (await getLink(A.db, code))!.gameId!;
    const gb = (await getLink(B.db, code))!.gameId!;
    await appendInput(A.db, ga, { kind: 'visit', total: 26 });
    await B.db.events.add({ gameId: gb, seq: 2, event: { kind: 'abandon', seq: 2 } });
    await syncRemote(A.db, A.api, code);
    const r = await syncRemote(B.db, B.api, code);
    expect(r.rolledBack).toBe(1);
    expect(await loadEvents(B.db, gb)).toEqual(await loadEvents(A.db, ga));
  });

  test('[RM5] events written offline are sent when the phone is back', async () => {
    const { server, A, B, code } = await started();
    const ga = (await getLink(A.db, code))!.gameId!;
    server.online = false;
    await appendInput(A.db, ga, { kind: 'visit', total: 100 });
    await expect(syncRemote(A.db, A.api, code)).rejects.toThrow();
    server.online = true;
    await syncRemote(A.db, A.api, code);
    await syncRemote(B.db, B.api, code);
    expect(await left(B.db, code)).toEqual([401, 501]);
  });

  test('[RM6] a random first thrower is drawn once, on the host, and reaches the guest', async () => {
    const { A, B, code } = await started(x01({ kind: 'random' }));
    const a = await state(A.db, code);
    const b = await state(B.db, code);
    expect(a.status).toBe('playing');
    expect(b).toEqual(a);
  });

  test('[RM7] undo counts only for your own last visit', async () => {
    const { A, B, code } = await started();
    const ga = (await getLink(A.db, code))!.gameId!;
    const gb = (await getLink(B.db, code))!.gameId!;
    await appendInput(A.db, ga, { kind: 'visit', total: 60 });
    await syncRemote(A.db, A.api, code);
    await syncRemote(B.db, B.api, code);
    // Bob tries to undo Ann's visit: it is voided on both phones.
    await appendInput(B.db, gb, { kind: 'undo' });
    await syncRemote(B.db, B.api, code);
    await syncRemote(A.db, A.api, code);
    expect(await left(A.db, code)).toEqual([441, 501]);
    // Ann undoes her own: it counts.
    await appendInput(A.db, ga, { kind: 'undo' });
    await syncRemote(A.db, A.api, code);
    await syncRemote(B.db, B.api, code);
    expect(await left(B.db, code)).toEqual([501, 501]);
    expect(await state(A.db, code)).toEqual(await state(B.db, code));
  });

  test('[RM8] quick messages arrive once', async () => {
    const { A, B, code } = await started();
    await sayRemote(A.db, A.api, code, 'say', 'Good darts');
    const first = await syncRemote(B.db, B.api, code);
    expect(first.messages.map((m) => [m.author, m.text])).toEqual([['host', 'Good darts']]);
    expect((await syncRemote(B.db, B.api, code)).messages).toEqual([]);
  });

  test('[RM9] a rematch is a new game on both phones, the other player throwing first', async () => {
    const { A, B, code } = await started();
    const first = (await getLink(A.db, code))!.gameId!;
    const again = await rematchRemote(B.db, B.api, code);
    expect(again.round).toBe(2);
    // Ann asking too, a moment later, joins the round Bob opened rather than starting another.
    expect((await rematchRemote(A.db, A.api, code)).round).toBe(2);
    await syncRemote(B.db, B.api, code);
    await syncRemote(A.db, A.api, code);
    const a = await gameOf(A.db, code);
    const b = await gameOf(B.db, code);
    expect(a!.game.id).not.toBe(first);
    expect(a!.events).toEqual(b!.events);
    expect(a!.game.participants.map((p) => p.id)).toEqual(['p-bob', 'p-ann']);
  });

  test('[RM10] nobody can play against themselves, and a third phone is refused', async () => {
    const server = new FakeRemoteServer();
    const A = phone(server);
    const B = phone(server);
    const C = phone(server);
    const host = await hostMatch(A.db, A.api, ann, { type: 'x01', settings: x01() });
    await expect(joinMatch(B.db, B.api, host.code, ann)).rejects.toThrow(/yourself/);
    await expect(joinMatch(C.db, C.api, host.code, bob)).rejects.toThrow(/already joined/);
  });
});

describe('remote play: the phones check', () => {
  const players = { host: 'p-ann', guest: 'p-bob' };
  const start = {
    kind: 'start' as const,
    seq: 1,
    settings: x01(),
    participants: [
      { id: 'p-ann', members: [{ id: 'p-ann' }] },
      { id: 'p-bob', members: [{ id: 'p-bob' }] },
    ],
  };

  test('[RM11] a visit is credited to the phone that sent it, whatever it says', () => {
    const e = vetEvent('x01', [start], { kind: 'visit', seq: 2, total: 60, throwerPlayerId: 'p-bob' }, 'host', players);
    expect(e).toMatchObject({ kind: 'visit', throwerPlayerId: 'p-ann' });
  });

  test('[RM12] edits, a second start and a submit out of turn are voided', () => {
    const v = (e: Parameters<typeof vetEvent>[2], by: 'host' | 'guest' = 'guest') =>
      isVoid(vetEvent('x01', [start], e, by, players));
    expect(v({ kind: 'truncate', seq: 2, afterSeq: 1 })).toBe(true);
    expect(v({ ...start, seq: 2 })).toBe(true);
    expect(v({ kind: 'submit', seq: 2 })).toBe(true);
    expect(v({ kind: 'abandon', seq: 2 })).toBe(false);
    expect(replayGame('x01', [start, voidEvent(2)]).rejected).toEqual([]);
  });
});
