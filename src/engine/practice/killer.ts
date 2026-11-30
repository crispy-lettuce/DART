import { type Dart, MISS, isValidDart } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import { nextThrower, validateParticipants } from '../core/match';
import { resolve } from '../core/resolve';
import type { Result } from '../x01/game';
import type { FirstStarter } from '../x01/rules';
import type { PracticeError } from './game';

/**
 * Killer: each player owns a number. Hit your own number to become a Killer, then hit the
 * other players' numbers to take their lives. The last player with lives left wins.
 */

export interface KillerSettings {
  /** Each player's number (1 to 20, all different), in the players' order. Chosen, thrown or drawn at setup. */
  readonly numbers: readonly number[];
  readonly lives: number;
  /** Hits on your own number to become a Killer. */
  readonly hitsToKill: 1 | 2 | 3;
  /** Doubles only (a double is 1 hit), or any ring (single 1, double 2, treble 3). */
  readonly ring: 'doubles' | 'any';
  /** What hitting your own number does once you are a Killer: costs lives, or nothing. */
  readonly ownNumber: 'costsLife' | 'nothing';
  /** Losing a life takes away Killer status; one qualifying hit on your own number gets it back. */
  readonly loseStatus: boolean;
  readonly firstStarter: FirstStarter;
}

export const KILLER_MAX_LIVES = 9;

export function validateKillerSettings(s: KillerSettings, participantCount: number): string[] {
  const errors: string[] = [];
  if (participantCount < 2) errors.push('Killer needs 2 to 5 players');
  if (s.numbers.length !== participantCount) errors.push('Every player needs a number');
  if (!s.numbers.every((n) => Number.isInteger(n) && n >= 1 && n <= 20)) errors.push('Numbers are 1 to 20');
  if (new Set(s.numbers).size !== s.numbers.length) errors.push('Every number is different');
  if (!Number.isInteger(s.lives) || s.lives < 1 || s.lives > KILLER_MAX_LIVES)
    errors.push(`Lives are 1 to ${KILLER_MAX_LIVES}`);
  if (![1, 2, 3].includes(s.hitsToKill)) errors.push('Hits to become a Killer is 1, 2 or 3');
  if (s.ring !== 'doubles' && s.ring !== 'any') errors.push('Unknown ring');
  if (s.ownNumber !== 'costsLife' && s.ownNumber !== 'nothing') errors.push('Unknown own-number rule');
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

export function describeKiller(s: KillerSettings): string {
  const parts = ['Killer', `${s.lives} lives`];
  if (s.hitsToKill > 1) parts.push(`${s.hitsToKill} hits`);
  if (s.ring === 'any') parts.push('any ring');
  return parts.join(' · ');
}

/** What a dart did. */
export type KillerEffect =
  /** Nothing: a miss, a number nobody owns, a ring that doesn't count, or a player already out. */
  | 'none'
  /** A hit on your own number, short of becoming a Killer. */
  | 'progress'
  | 'becameKiller'
  /** Status won back with one hit on your own number, after losing it. */
  | 'regained'
  /** A hit on your own number that was not needed, and cost nothing. */
  | 'wasted'
  /** A Killer hit an opponent's number and took lives. */
  | 'attack'
  /** A Killer hit their own number and lost lives. */
  | 'self'
  /** A hit on an opponent's number before being a Killer: nothing. */
  | 'notKiller';

export interface KillerDart {
  readonly dart: Dart;
  readonly effect: KillerEffect;
  /** The participant whose number was hit, if any. */
  readonly target: number | null;
  /** Lives taken from `target` (for 'self', from the thrower). */
  readonly livesLost: number;
  /** The dart put `target` out. */
  readonly eliminated: boolean;
  readonly auto: boolean;
}

export interface KillerVisit {
  readonly participant: number;
  readonly thrower: string;
  readonly round: number;
  readonly darts: readonly KillerDart[];
  readonly dartsThrown: number;
  readonly seqs: readonly number[];
}

export interface KillerPending {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly KillerDart[];
  /** The visit is over: the thrower is out, or one player is left. Locked until Submit (or Undo). */
  readonly finished: boolean;
  readonly seqs: readonly number[];
}

export interface KillerPlayer {
  readonly number: number;
  readonly lives: number;
  /** Hits on your own number towards becoming a Killer. */
  readonly progress: number;
  readonly killer: boolean;
  /** Has been a Killer: one hit on your own number gets the status back. */
  readonly earned: boolean;
  readonly out: boolean;
  /** Place when put out: the number of players still in, before. The winner is 1. */
  readonly place: number | null;
  readonly kills: number;
  readonly livesTaken: number;
  readonly darts: number;
}

export type KillerStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface KillerState {
  readonly kind: 'killer';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: KillerSettings;
  readonly participants: readonly Participant[];
  readonly status: KillerStatus;
  readonly firstStarter: number | null;
  readonly order: readonly number[];
  readonly pos: number;
  readonly turn: number;
  readonly round: number;
  readonly players: readonly KillerPlayer[];
  readonly visits: readonly KillerVisit[];
  readonly pending: KillerPending | null;
  readonly rotation: readonly number[];
  readonly score: { readonly winner: number | null };
}

const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

export const alive = (state: Pick<KillerState, 'players'>): number[] =>
  state.players.flatMap((p, i) => (p.out ? [] : [i]));

// ---- Start -----------------------------------------------------------------------

export function startKiller(e: StartEvent<KillerSettings>): Result<KillerState, string[]> {
  const errors = [
    ...validateParticipants(e.participants),
    ...validateKillerSettings(e.settings, e.participants.length),
  ];
  if (e.participants.some((p) => p.members.length !== 1)) errors.push('Killer is for individual players');
  if (errors.length > 0) return fail(errors);
  const s = e.settings;
  const base: KillerState = {
    kind: 'killer',
    rules: e.rules ?? 1,
    settings: s,
    participants: e.participants,
    status: 'awaitingStarter',
    firstStarter: null,
    order: e.participants.map((_, i) => i),
    pos: 0,
    turn: 0,
    round: 0,
    players: s.numbers.map((number) => ({
      number,
      lives: s.lives,
      progress: 0,
      killer: false,
      earned: false,
      out: false,
      place: null,
      kills: 0,
      livesTaken: 0,
      darts: 0,
    })),
    visits: [],
    pending: null,
    rotation: e.participants.map(() => 0),
    score: { winner: null },
  };
  if (s.firstStarter.kind === 'chosen') return ok(begin(base, s.firstStarter.index));
  return ok(base);
}

function begin(state: KillerState, first: number): KillerState {
  const n = state.participants.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  return { ...state, status: 'playing', firstStarter: first, order, pos: 0, turn: first };
}

// ---- Apply -------------------------------------------------------------------------

export function currentKillerThrower(state: KillerState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

function checkPlaying(state: KillerState): PracticeError | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

export function applyKiller(state: KillerState, e: ResolvedEvent<KillerSettings>): Result<KillerState, PracticeError> {
  switch (e.kind) {
    case 'start':
      return fail('gameOver');
    case 'starter': {
      if (state.status !== 'awaitingStarter')
        return fail(state.status === 'playing' ? 'starterAlreadySet' : 'gameOver');
      const i = state.participants.findIndex((p) => p.id === e.participantId);
      if (i < 0) return fail('unknownParticipant');
      return ok(begin(state, i));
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

/** How many hits a dart is worth on a number: 0 if its ring doesn't count. */
function hitValue(s: KillerSettings, d: Dart): number {
  if (d.multiplier === 0) return 0;
  return s.ring === 'any' ? d.multiplier : d.multiplier === 2 ? 1 : 0;
}

/** A copy of a player that can be changed while one dart is worked out. */
type Editable = { -readonly [K in keyof KillerPlayer]: KillerPlayer[K] };

/** One dart by `who`: the new players and what it did. */
function throwDart(state: KillerState, who: number, dart: Dart): { players: KillerPlayer[]; record: KillerDart } {
  const s = state.settings;
  const players: Editable[] = state.players.map((p) => ({ ...p }));
  const me = players[who] as Editable;
  me.darts += 1;
  const value = hitValue(s, dart);
  const owner = dart.segment >= 1 && dart.segment <= 20 ? players.findIndex((p) => p.number === dart.segment) : -1;
  const none: KillerDart = { dart, effect: 'none', target: null, livesLost: 0, eliminated: false, auto: false };
  if (value === 0 || owner < 0) return { players, record: none };
  const target = players[owner] as Editable;
  if (target.out) return { players, record: { ...none, target: owner } };

  const loseLives = (p: Editable, n: number): { lost: number; out: boolean } => {
    const lost = Math.min(n, p.lives);
    p.lives -= lost;
    if (lost > 0 && s.loseStatus) p.killer = false;
    return { lost, out: p.lives === 0 };
  };
  const putOut = (p: Editable): void => {
    p.out = true;
    p.killer = false;
    p.place = players.filter((x) => !x.out).length + 1; // alive after this one is out, plus this one
  };

  if (owner === who) {
    if (!me.killer) {
      if (me.earned) {
        // Status lost earlier: one qualifying hit gets it back.
        me.killer = true;
        return {
          players,
          record: { dart, effect: 'regained', target: owner, livesLost: 0, eliminated: false, auto: false },
        };
      }
      me.progress += value;
      if (me.progress >= s.hitsToKill) {
        me.progress = s.hitsToKill; // hits beyond what is needed are discarded
        me.killer = true;
        me.earned = true;
        return {
          players,
          record: { dart, effect: 'becameKiller', target: owner, livesLost: 0, eliminated: false, auto: false },
        };
      }
      return {
        players,
        record: { dart, effect: 'progress', target: owner, livesLost: 0, eliminated: false, auto: false },
      };
    }
    if (s.ownNumber === 'nothing')
      return {
        players,
        record: { dart, effect: 'wasted', target: owner, livesLost: 0, eliminated: false, auto: false },
      };
    const r = loseLives(me, value);
    if (r.out) putOut(me);
    return {
      players,
      record: { dart, effect: 'self', target: owner, livesLost: r.lost, eliminated: r.out, auto: false },
    };
  }

  if (!me.killer) {
    return {
      players,
      record: { dart, effect: 'notKiller', target: owner, livesLost: 0, eliminated: false, auto: false },
    };
  }
  const r = loseLives(target, value);
  me.livesTaken += r.lost;
  if (r.out) {
    putOut(target);
    me.kills += 1;
  }
  return {
    players,
    record: { dart, effect: 'attack', target: owner, livesLost: r.lost, eliminated: r.out, auto: false },
  };
}

function applyDart(state: KillerState, e: DartEvent): Result<KillerState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentKillerThrower(state)) return fail('wrongThrower');
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const p: KillerPending = state.pending ?? {
    participant: state.turn,
    thrower: currentKillerThrower(state),
    darts: [],
    finished: false,
    seqs: [],
  };
  if (p.finished) return fail('visitLocked');
  if (p.darts.length >= 3) return fail('visitFull');
  const { players, record } = throwDart(state, p.participant, e.dart);
  const left = players.filter((x) => !x.out).length;
  // The visit is over when the thrower is out or only one player is left.
  const finished = (players[p.participant] as KillerPlayer).out || left <= 1;
  return ok({
    ...state,
    players,
    pending: { ...p, darts: [...p.darts, record], finished, seqs: [...p.seqs, e.seq] },
  });
}

function applySubmit(state: KillerState): Result<KillerState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const darts = [...p.darts];
  let players = state.players;
  if (!p.finished) {
    // Darts not entered were misses. They were thrown, so they count as darts.
    const missing = 3 - darts.length;
    for (let i = 0; i < missing; i++)
      darts.push({ dart: MISS, effect: 'none', target: null, livesLost: 0, eliminated: false, auto: true });
    players = players.map((x, i) => (i === p.participant ? { ...x, darts: x.darts + missing } : x));
  }
  const visit: KillerVisit = {
    participant: p.participant,
    thrower: p.thrower,
    round: state.round,
    darts,
    dartsThrown: darts.length,
    seqs: [...p.seqs],
  };
  const rotation = state.rotation.map((n, j) => (j === p.participant ? n + 1 : n));
  const next: KillerState = { ...state, players, rotation, visits: [...state.visits, visit], pending: null };
  const left = alive(next);
  if (left.length <= 1) {
    const winner = left[0] ?? null;
    const done = winner === null ? next.players : next.players.map((x, i) => (i === winner ? { ...x, place: 1 } : x));
    return ok({ ...next, players: done, status: 'finished', score: { winner } });
  }
  return ok(advance(next));
}

/** The next player still in. */
function advance(state: KillerState): KillerState {
  const n = state.order.length;
  for (let k = 1; k <= n; k++) {
    const pos = (state.pos + k) % n;
    const who = state.order[pos] as number;
    if (!(state.players[who] as KillerPlayer).out) {
      return { ...state, pos, turn: who, round: state.pos + k >= n ? state.round + 1 : state.round };
    }
  }
  return state;
}

// ---- Replay ------------------------------------------------------------------------

export interface KillerReplay {
  readonly state: KillerState;
  readonly rejected: readonly { readonly seq: number; readonly error: PracticeError }[];
}

export function replayKiller(log: readonly GameEvent<KillerSettings>[]): KillerReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A Killer log must begin with a start event');
  const started = startKiller(first);
  if (!started.ok) throw new Error(`Invalid Killer start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: PracticeError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyKiller(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ----------------------------------------------------------------

export interface KillerHints {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly KillerDart[];
  readonly dartsLeft: number;
  /** The visit is over (the thrower is out, or one player is left): Submit or Undo. */
  readonly finished: boolean;
  readonly full: boolean;
  readonly canSubmit: boolean;
}

export function hintsKiller(state: KillerState): KillerHints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const darts = p?.darts ?? [];
  const finished = p?.finished ?? false;
  return {
    participant: state.turn,
    thrower: p?.thrower ?? currentKillerThrower(state),
    darts,
    dartsLeft: finished ? 0 : 3 - darts.length,
    finished,
    full: !finished && darts.length >= 3,
    canSubmit: darts.length > 0,
  };
}

// ---- Stats --------------------------------------------------------------------------

export interface KillerStats {
  readonly darts: number;
  readonly kills: number;
  /** Lives taken from opponents. */
  readonly livesTaken: number;
  /** Darts ÷ kills. Null with no kills. */
  readonly dartsPerKill: number | null;
  /** 1 for the winner; for the others, the place they went out in. Null while still in. */
  readonly place: number | null;
  readonly lives: number;
}

export function killerStats(state: KillerState): readonly KillerStats[] {
  return state.players.map((p) => ({
    darts: p.darts,
    kills: p.kills,
    livesTaken: p.livesTaken,
    dartsPerKill: p.kills === 0 ? null : p.darts / p.kills,
    place: p.place,
    lives: p.lives,
  }));
}
