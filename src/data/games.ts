import {
  RULES_VERSION,
  type CheckoutSettings,
  type CricketSettings,
  type GameEvent,
  type KillerSettings,
  type Participant,
  type PracticeSettings,
  type PracticeType,
  type RandomCheckoutSettings,
  type ScoreSettings,
  type X01Settings,
  resolve,
} from '../engine';
import type { DartDb, GameRecord, GameStatus } from './db';
import { listFinished, listMatches, listUnfinished, playedHere, recordsOf } from './matches';
import {
  type AnyReplay,
  type AnySettings,
  type AnyState,
  type GameType,
  type RuleError,
  applyGame,
  replayGame,
  startGame,
  summaryLine,
} from './rules';
import { eventKey, markDirty } from './sync/outbox';

interface NewGameBase {
  participants: Participant[];
  /** Display names by member id. */
  names: Record<string, string>;
  /** For a remote match: its code and this device's side of it. */
  remote?: GameRecord['remote'];
}

/** A new X01 match (the default, so `type` can be left out). */
export interface NewX01Game extends NewGameBase {
  type?: 'x01';
  settings: X01Settings;
}

export interface NewCricketGame extends NewGameBase {
  type: 'cricket';
  settings: CricketSettings;
}

/** A new practice session. `type` says which game, and the settings follow it. */
export interface NewPracticeGame extends NewGameBase {
  type: PracticeType;
  settings: PracticeSettings;
}

export interface NewCheckoutGame extends NewGameBase {
  type: 'checkout121';
  settings: CheckoutSettings;
}

export interface NewScoreGame extends NewGameBase {
  type: 'score';
  settings: ScoreSettings;
}

export interface NewRandomCheckoutGame extends NewGameBase {
  type: 'randomcheckout';
  settings: RandomCheckoutSettings;
}

export interface NewKillerGame extends NewGameBase {
  type: 'killer';
  settings: KillerSettings;
}

export type NewGame =
  | NewX01Game
  | NewCricketGame
  | NewPracticeGame
  | NewCheckoutGame
  | NewScoreGame
  | NewRandomCheckoutGame
  | NewKillerGame;

/** An input the player makes; the session adds seq and createdAt. */
export type GameInput =
  | { kind: 'starter'; participantId: string }
  | { kind: 'dart'; dart: Extract<GameEvent, { kind: 'dart' }>['dart'] }
  | { kind: 'visit'; total: number; darts?: 1 | 2 | 3; dartsAtDouble?: number; gameShot?: boolean }
  | { kind: 'submit' }
  | { kind: 'undo' }
  | { kind: 'abandon' };

/** `notPlayedHere`: the record belongs to another phone in a remote match. */
export type AppendError = RuleError | 'nothingToUndo' | 'notFound' | 'notPlayedHere';

export type AppendResult =
  | { ok: true; game: GameRecord; events: GameEvent<AnySettings>[]; replay: AnyReplay }
  | { ok: false; error: AppendError };

function randomSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] ?? 1;
}

export function participantName(names: Record<string, string>, p: Participant): string {
  return p.members.map((m) => names[m.id] ?? '?').join(' & ');
}

function summarise(names: Record<string, string>, state: AnyState): string {
  return summaryLine(
    state.participants.map((p) => participantName(names, p)),
    state,
  );
}

function statusOf(state: AnyState): GameStatus {
  if (state.status === 'finished') return 'finished';
  if (state.status === 'abandoned') return 'abandoned';
  return 'inProgress';
}

/** The game record as it should be after the log changed: status, winner, summary. */
export function refreshRecord(game: GameRecord, state: AnyState, now: number): GameRecord {
  const status = statusOf(state);
  const winnerIndex = state.score.winner;
  const winner = winnerIndex === null ? undefined : state.participants[winnerIndex]?.id;
  const updated: GameRecord = { ...game, status, updatedAt: now, summary: summarise(game.names, state) };
  if (status === 'inProgress') {
    delete updated.endedAt;
    delete updated.winner;
  } else {
    // An edit to a finished match keeps its original end time.
    if (game.status !== status || game.endedAt === undefined) updated.endedAt = now;
    if (winner !== undefined) updated.winner = winner;
    else delete updated.winner;
  }
  return updated;
}

/** Creates a game and its start event in one transaction. Throws if the setup is invalid. */
export async function createGame(db: DartDb, input: NewGame, now = Date.now()): Promise<GameRecord> {
  const id = crypto.randomUUID();
  const type: GameType = input.type ?? 'x01';
  const start: GameEvent<AnySettings> = {
    kind: 'start',
    seq: 1,
    createdAt: now,
    settings: input.settings,
    participants: input.participants,
    rules: RULES_VERSION,
    // Random orders and dealt finishes are worked out from this, so a game replays the same every time.
    ...(type === 'doubles' || type === 'singles' || type === 'randomcheckout' ? { seed: randomSeed() } : {}),
  };
  const started = startGame(type, start);
  if (!started.ok) throw new Error(started.error.join('; '));
  const game = {
    id,
    type,
    settings: input.settings,
    participants: input.participants,
    names: input.names,
    status: 'inProgress',
    startedAt: now,
    updatedAt: now,
    summary: summarise(input.names, started.value),
    ...(input.remote ? { remote: input.remote } : {}),
  } as GameRecord;
  await db.transaction('rw', db.games, db.events, db.outbox, async () => {
    await db.games.add(game);
    await db.events.add({ gameId: id, seq: 1, event: start });
    await markDirty(db, [
      { kind: 'game', key: id },
      { kind: 'event', key: eventKey(id, 1) },
    ]);
  });
  return game;
}

export async function loadEvents(db: DartDb, gameId: string): Promise<GameEvent<AnySettings>[]> {
  const rows = await db.events.where('[gameId+seq]').between([gameId, -Infinity], [gameId, Infinity]).toArray();
  return rows.map((r) => r.event);
}

export async function loadGame(
  db: DartDb,
  gameId: string,
): Promise<{ game: GameRecord; events: GameEvent<AnySettings>[]; replay: AnyReplay } | undefined> {
  const game = await db.games.get(gameId);
  if (!game) return undefined;
  const events = await loadEvents(db, gameId);
  return { game, events, replay: replayGame(game.type, events) };
}

/**
 * Checks an input against the rules, then saves it, then returns the new state.
 * Save first: the event and the game's status are written in one transaction before
 * anything is shown, so a crash or a closed app loses nothing.
 */
export async function appendInput(
  db: DartDb,
  gameId: string,
  input: GameInput,
  now = Date.now(),
): Promise<AppendResult> {
  return db.transaction(
    'rw',
    [db.games, db.events, db.drafts, db.outbox, db.settings],
    async (): Promise<AppendResult> => {
      const game = await db.games.get(gameId);
      if (!game) return { ok: false, error: 'notFound' };
      if (!(await playedHere(db, game))) return { ok: false, error: 'notPlayedHere' };
      const events = await loadEvents(db, gameId);
      const before = replayGame(game.type, events);
      const seq = (events.at(-1)?.seq ?? 0) + 1;
      const event = { ...input, seq, createdAt: now } as GameEvent<AnySettings>;

      if (event.kind === 'undo') {
        if (before.state.status === 'abandoned') return { ok: false, error: 'gameOver' };
        const effective = resolve(events);
        if (!effective.some((e) => e.kind === 'dart' || e.kind === 'visit'))
          return { ok: false, error: 'nothingToUndo' };
      } else if (event.kind === 'start' || event.kind === 'correction' || event.kind === 'truncate') {
        return { ok: false, error: 'gameOver' };
      } else {
        const r = applyGame(before.state, event);
        if (!r.ok) return { ok: false, error: r.error };
      }

      await db.events.add({ gameId, seq, event });
      const all = [...events, event];
      const replay = replayGame(game.type, all);
      const updated = refreshRecord(game, replay.state, now);
      await db.games.put(updated);
      await markDirty(db, [
        { kind: 'game', key: gameId },
        { kind: 'event', key: eventKey(gameId, seq) },
      ]);
      if (event.kind === 'visit' || event.kind === 'undo') await db.drafts.delete(gameId);
      return { ok: true, game: updated, events: all, replay };
    },
  );
}

/** The most recent unfinished game, for "Resume game" on Home. */
export async function latestUnfinished(db: DartDb): Promise<GameRecord | undefined> {
  return (await listUnfinished(db))[0];
}

export { listElsewhere, listUnfinished } from './matches';

export async function recentFinished(db: DartDb, limit = 5): Promise<GameRecord[]> {
  return (await listFinished(db)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0)).slice(0, limit);
}

/** Every match that isn't deleted, newest first: in progress, finished and abandoned. */
export async function listHistory(db: DartDb): Promise<GameRecord[]> {
  return (await listMatches(db)).sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * Changes a match's record. If the other phone's record of the same remote match is here too it
 * gets the same change, unless that phone may still be playing: what is here could be out of
 * date, and saving it would overwrite the live one.
 */
async function changeRecord(db: DartDb, gameId: string, change: (g: GameRecord) => GameRecord): Promise<void> {
  await db.transaction('rw', db.games, db.outbox, async () => {
    const g = await db.games.get(gameId);
    if (!g) throw new Error('No such match');
    const records = (await recordsOf(db, g)).filter((r) => r.id === gameId || r.status !== 'inProgress');
    await db.games.bulkPut(records.map(change));
    await markDirty(
      db,
      records.map((r) => ({ kind: 'game' as const, key: r.id })),
    );
  });
}

/** Gives a match a name (empty clears it). */
export function renameGame(db: DartDb, gameId: string, title: string, now = Date.now()): Promise<void> {
  const t = title.trim().replace(/\s+/g, ' ').slice(0, 60);
  return changeRecord(db, gameId, (g) => {
    const next = { ...g, updatedAt: now };
    if (t) next.title = t;
    else delete next.title;
    return next;
  });
}

/**
 * Deletes a match. It is hidden everywhere; the record stays (with the date it was deleted)
 * so the deletion reaches other devices through backup.
 */
export function deleteGame(db: DartDb, gameId: string, now = Date.now()): Promise<void> {
  return changeRecord(db, gameId, (g) => ({ ...g, deletedAt: now, updatedAt: now }));
}

export async function saveDraft(db: DartDb, gameId: string, digits: string, now = Date.now()): Promise<void> {
  if (digits === '') await db.drafts.delete(gameId);
  else await db.drafts.put({ gameId, digits, updatedAt: now });
}

export async function loadDraft(db: DartDb, gameId: string): Promise<string> {
  return (await db.drafts.get(gameId))?.digits ?? '';
}
