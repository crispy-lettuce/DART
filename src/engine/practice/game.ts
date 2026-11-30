import { type Dart, MISS, isValidDart } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import { nextThrower, validateParticipants } from '../core/match';
import { resolve } from '../core/resolve';
import type { Result } from '../x01/game';
import {
  type AtcSettings,
  type BobsSettings,
  type DoublesSettings,
  type HalveItSettings,
  type PracticeSettings,
  type PracticeType,
  type ShanghaiSettings,
  type SinglesSettings,
  isHit,
  isRoundsGame,
  isShanghai,
  marksFor,
  sequenceFor,
  startTotal,
  validatePracticeSettings,
  visitDelta,
} from './rules';

// ---- State ---------------------------------------------------------------------

export interface PracticeDart {
  readonly dart: Dart;
  /** The target it was thrown at. */
  readonly aim: number;
  readonly hit: boolean;
  /** Targets passed because of this dart (Around the Clock and Doubles training). */
  readonly advance: number;
  /** A miss added by Submit for a dart that wasn't entered. */
  readonly auto: boolean;
}

export interface PracticeVisit {
  readonly participant: number;
  readonly thrower: string;
  /** 0-based round. */
  readonly round: number;
  readonly darts: readonly PracticeDart[];
  readonly dartsThrown: number;
  readonly hits: number;
  /** Bob's 27: what the visit added to (or took from) the total. */
  readonly delta: number;
  /** The visit completed the game for this player. */
  readonly finished: boolean;
  readonly seqs: readonly number[];
}

export interface PracticePending {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly PracticeDart[];
  /** The player completed the list during this visit: it is locked until Submit (or Undo). */
  readonly finished: boolean;
  readonly seqs: readonly number[];
}

export interface PracticePlayer {
  /** How far through the targets: 0 to the length of the list (all done). */
  readonly index: number;
  /** Marks carried towards the current target (Around the Clock with several hits needed). */
  readonly marks: number;
  readonly darts: number;
  /** The running total in the games that add to one (Bob's 27 starts on 27, Halve It on its start); 0 in the races. */
  readonly score: number;
  /** Completed every target, or (Bob's 27) ended below zero. */
  readonly done: boolean;
  readonly out: boolean;
  /** Race games: darts thrown when the last target was hit. */
  readonly finishedDarts: number | null;
}

export type PracticeStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

interface Base<K extends PracticeType, S extends PracticeSettings> {
  readonly kind: K;
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: S;
  readonly participants: readonly Participant[];
  readonly sequence: readonly number[];
  readonly status: PracticeStatus;
  readonly firstStarter: number | null;
  /** Participant indexes in throwing order, from the starter. */
  readonly order: readonly number[];
  /** Position in `order` of whoever is throwing. */
  readonly pos: number;
  /** The participant throwing. */
  readonly turn: number;
  readonly round: number;
  readonly players: readonly PracticePlayer[];
  readonly visits: readonly PracticeVisit[];
  readonly pending: PracticePending | null;
  /** Visits thrown so far by each participant (for team-free rotation of members). */
  readonly rotation: readonly number[];
  /** `winner` is null while playing, and on a draw. */
  readonly score: { readonly winner: number | null };
}

export type AtcState = Base<'atc', AtcSettings>;
export type DoublesState = Base<'doubles', DoublesSettings>;
export type BobsState = Base<'bobs27', BobsSettings>;
export type SinglesState = Base<'singles', SinglesSettings>;
export type ShanghaiState = Base<'shanghai', ShanghaiSettings>;
export type HalveItState = Base<'halveit', HalveItSettings>;
export type PracticeState = AtcState | DoublesState | BobsState | SinglesState | ShanghaiState | HalveItState;

export type PracticeError =
  | 'gameOver'
  | 'awaitingStarter'
  | 'starterAlreadySet'
  | 'unknownParticipant'
  | 'invalidDart'
  | 'visitLocked'
  | 'visitFull'
  | 'wrongThrower'
  | 'nothingToSubmit'
  | 'notSupported';

const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

const isRace = (s: PracticeState): boolean => !isRoundsGame(s.kind);

// ---- Start -----------------------------------------------------------------------

export function startPractice(kind: PracticeType, e: StartEvent<PracticeSettings>): Result<PracticeState, string[]> {
  const errors = [
    ...validateParticipants(e.participants),
    ...validatePracticeSettings(kind, e.settings, e.participants.length),
  ];
  if (e.participants.some((p) => p.members.length !== 1)) errors.push('Practice games are for individual players');
  if (errors.length > 0) return fail(errors);
  const n = e.participants.length;
  const base = {
    kind,
    rules: e.rules ?? 1,
    settings: e.settings,
    participants: e.participants,
    sequence: sequenceFor(kind, e.settings, e.seed ?? 0),
    status: 'awaitingStarter',
    firstStarter: null,
    order: e.participants.map((_, i) => i),
    pos: 0,
    turn: 0,
    round: 0,
    players: e.participants.map((): PracticePlayer => ({
      index: 0,
      marks: 0,
      darts: 0,
      score: startTotal(kind, e.settings),
      done: false,
      out: false,
      finishedDarts: null,
    })),
    visits: [],
    pending: null,
    rotation: e.participants.map(() => 0),
    score: { winner: null },
  } as PracticeState;
  const first = e.settings.firstStarter;
  if (first.kind === 'chosen') return ok(beginGame(base, first.index));
  if (n === 1) return ok(beginGame(base, 0));
  return ok(base);
}

function beginGame(state: PracticeState, first: number): PracticeState {
  const n = state.participants.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  return { ...state, status: 'playing', firstStarter: first, order, pos: 0, turn: first };
}

// ---- Apply -------------------------------------------------------------------------

export function currentPracticeThrower(state: PracticeState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

/** The target the participant is aiming at, or null once they are done. */
export function currentAim(state: PracticeState, participant: number): number | null {
  const pl = state.players[participant];
  if (!pl || pl.done) return null;
  return state.sequence[pl.index] ?? null;
}

function checkPlaying(state: PracticeState): PracticeError | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

export function applyPractice(
  state: PracticeState,
  e: ResolvedEvent<PracticeSettings>,
): Result<PracticeState, PracticeError> {
  switch (e.kind) {
    case 'start':
      return fail('gameOver');
    case 'starter': {
      if (state.status !== 'awaitingStarter')
        return fail(state.status === 'playing' ? 'starterAlreadySet' : 'gameOver');
      const i = state.participants.findIndex((p) => p.id === e.participantId);
      if (i < 0) return fail('unknownParticipant');
      return ok(beginGame(state, i));
    }
    case 'abandon':
      if (state.status === 'finished' || state.status === 'abandoned') return fail('gameOver');
      return ok({ ...state, status: 'abandoned', pending: null });
    case 'visit':
      return fail('notSupported');
    case 'dart':
      return applyDart(state, e);
    case 'submit':
      return applySubmit(state);
  }
}

/** The effect of one dart on a player's progress, and the dart's record. */
function throwDart(
  state: PracticeState,
  participant: number,
  dart: Dart,
): { player: PracticePlayer; record: PracticeDart } {
  const pl = state.players[participant] as PracticePlayer;
  const aim = state.sequence[pl.index] as number;
  const hit = isHit(state.kind, state.settings, aim, dart);
  let player: PracticePlayer = { ...pl, darts: pl.darts + 1 };
  let advance = 0;
  if (hit && isRace(state)) {
    const needed = state.kind === 'atc' ? state.settings.hitsNeeded : 1;
    const marks = pl.marks + (state.kind === 'atc' ? marksFor(state.settings, dart) : 1);
    advance = Math.floor(marks / needed);
    const last = state.sequence.length - 1;
    // From rules 2, with the bull as the last target, a dart on any other number can carry you
    // as far as the bull but not past it: finishing takes a hit on the bull itself.
    const mustHitBull = state.rules >= 2 && state.sequence[last] === 25 && aim !== 25;
    const index = Math.min(mustHitBull ? last : state.sequence.length, pl.index + advance);
    const done = index >= state.sequence.length;
    const landedOnBull = mustHitBull && pl.index + advance >= last;
    player = {
      ...player,
      index,
      marks: done || landedOnBull ? 0 : marks % needed,
      done,
      finishedDarts: done ? player.darts : null,
    };
  }
  return { player, record: { dart, aim, hit, advance, auto: false } };
}

function applyDart(state: PracticeState, e: DartEvent): Result<PracticeState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentPracticeThrower(state))
    return fail('wrongThrower');
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const p: PracticePending = state.pending ?? {
    participant: state.turn,
    thrower: currentPracticeThrower(state),
    darts: [],
    finished: false,
    seqs: [],
  };
  if (p.finished) return fail('visitLocked');
  if (p.darts.length >= 3) return fail('visitFull');
  const { player, record } = throwDart(state, p.participant, e.dart);
  const players = state.players.map((x, i) => (i === p.participant ? player : x));
  const records = [...p.darts, record];
  // A race ends the visit when the list is done; a Shanghai (a single, double and treble) wins outright.
  const finished =
    (isRace(state) && player.done) || (state.kind === 'shanghai' && state.settings.shanghaiWins && isShanghai(records));
  return ok({
    ...state,
    players,
    pending: { ...p, darts: records, finished, seqs: [...p.seqs, e.seq] },
  });
}

function applySubmit(state: PracticeState): Result<PracticeState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const darts = [...p.darts];
  let pl = state.players[p.participant] as PracticePlayer;
  if (!p.finished) {
    // Darts not entered were misses. They were thrown, so they count as darts.
    const aim = state.sequence[pl.index] as number;
    while (darts.length < 3) {
      darts.push({ dart: MISS, aim, hit: false, advance: 0, auto: true });
      pl = { ...pl, darts: pl.darts + 1 };
    }
  }
  const hits = darts.filter((d) => d.hit).length;
  let delta = 0;
  if (isRoundsGame(state.kind)) {
    const aim = state.sequence[pl.index] as number;
    delta = visitDelta(state.kind, aim, darts, pl.score);
    const score = pl.score + delta;
    const index = pl.index + 1;
    // Bob's 27 ends a game that goes below zero (the standard rule).
    const out = state.kind === 'bobs27' && state.settings.endBelowZero && score < 0;
    pl = { ...pl, score, index, done: out || index >= state.sequence.length, out };
  }
  const visit: PracticeVisit = {
    participant: p.participant,
    thrower: p.thrower,
    round: state.round,
    darts,
    dartsThrown: darts.length,
    hits,
    delta,
    finished: p.finished,
    seqs: [...p.seqs],
  };
  const players = state.players.map((x, i) => (i === p.participant ? pl : x));
  const rotation = state.rotation.map((n, j) => (j === p.participant ? n + 1 : n));
  const next = { ...state, players, rotation, visits: [...state.visits, visit], pending: null } as PracticeState;
  // A Shanghai ends the game on the spot, with that player the winner.
  if (state.kind === 'shanghai' && p.finished) return ok(finish(next, p.participant));
  return ok(advanceTurn(next));
}

/** Passes the turn; ends the game when the round is complete and somebody has finished (race), or everyone is done. */
function advanceTurn(state: PracticeState): PracticeState {
  const n = state.order.length;
  if (isRace(state)) {
    const pos = state.pos + 1;
    if (pos >= n) {
      // The round is complete. If anyone finished, fewest darts wins; equal darts is a draw.
      const finishers = state.players.flatMap((pl, i) =>
        pl.finishedDarts === null ? [] : [{ i, d: pl.finishedDarts }],
      );
      if (finishers.length > 0) return finish(state, bestOf(finishers.map((f) => ({ i: f.i, v: -f.d }))));
      return { ...state, pos: 0, turn: state.order[0] as number, round: state.round + 1 };
    }
    return { ...state, pos, turn: state.order[pos] as number };
  }
  // Games that add to a total: skip anyone who is done. Everyone done ends the game.
  for (let k = 1; k <= n; k++) {
    const pos = (state.pos + k) % n;
    const who = state.order[pos] as number;
    if (!(state.players[who] as PracticePlayer).done) {
      const wrapped = state.pos + k >= n;
      return { ...state, pos, turn: who, round: wrapped ? state.round + 1 : state.round };
    }
  }
  if (state.rules >= 2 && state.players.some((pl) => pl.out)) {
    // Bob's 27: a player who survived every target outranks one who went below zero; among those
    // who went out, the one who got furthest does, then the higher total (rules 2).
    const rank = (pl: PracticePlayer): number[] => (pl.out ? [0, pl.index, pl.score] : [1, 0, pl.score]);
    const cmp = (a: number[], b: number[]) => a.reduce((d, x, k) => d || x - (b[k] as number), 0);
    const all = state.players.map((pl, i) => ({ i, r: rank(pl) }));
    const top = all.reduce((best, x) => (cmp(x.r, best.r) > 0 ? x : best));
    const tied = all.filter((x) => cmp(x.r, top.r) === 0);
    return finish(state, tied.length === 1 ? top.i : null);
  }
  return finish(state, bestOf(state.players.map((pl, i) => ({ i, v: pl.score }))));
}

/** The index with the highest value, or null when two or more share it. */
function bestOf(xs: { i: number; v: number }[]): number | null {
  const top = Math.max(...xs.map((x) => x.v));
  const best = xs.filter((x) => x.v === top);
  return best.length === 1 ? (best[0] as { i: number }).i : null;
}

function finish(state: PracticeState, winner: number | null): PracticeState {
  return { ...state, status: 'finished', pending: null, score: { winner } };
}

// ---- Replay ------------------------------------------------------------------------

export interface PracticeReplay {
  readonly state: PracticeState;
  readonly rejected: readonly { readonly seq: number; readonly error: PracticeError }[];
}

export function replayPractice(kind: PracticeType, log: readonly GameEvent<PracticeSettings>[]): PracticeReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A practice log must begin with a start event');
  const started = startPractice(kind, first);
  if (!started.ok) throw new Error(`Invalid practice start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: PracticeError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyPractice(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ----------------------------------------------------------------

export interface PracticeHints {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly PracticeDart[];
  readonly dartsLeft: number;
  /** The player has completed the list: confirm with Submit or Undo. */
  readonly finished: boolean;
  readonly full: boolean;
  readonly canSubmit: boolean;
  /** The target the next dart is at. */
  readonly aim: number | null;
  /** Games that add to a total: what the visit would add or take so far, counting the darts not yet entered as misses. */
  readonly provisional: number | null;
}

export function hintsPractice(state: PracticeState): PracticeHints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const darts = p?.darts ?? [];
  const finished = p?.finished ?? false;
  const aim = currentAim(state, state.turn);
  let provisional: number | null = null;
  if (isRoundsGame(state.kind) && darts.length > 0) {
    const pl = state.players[state.turn] as PracticePlayer;
    const target = state.sequence[pl.index] as number;
    provisional = visitDelta(state.kind, target, darts, pl.score);
  }
  return {
    participant: state.turn,
    thrower: p?.thrower ?? currentPracticeThrower(state),
    darts,
    dartsLeft: finished ? 0 : 3 - darts.length,
    finished,
    full: !finished && darts.length >= 3,
    canSubmit: darts.length > 0,
    aim,
    provisional,
  };
}
