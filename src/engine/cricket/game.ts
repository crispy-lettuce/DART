import { type Dart, MISS, isValidDart } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import {
  type MatchScore,
  legStarter,
  newMatchScore,
  nextThrower,
  recordLegWin,
  validateParticipants,
} from '../core/match';
import { resolve } from '../core/resolve';
import type { Result } from '../x01/game';
import { type CricketSettings, marksOf, targetValue, targetsFor, validateCricketSettings } from './rules';

// ---- State ---------------------------------------------------------------------

export interface CricketDart {
  readonly dart: Dart;
  /** The target it hit, if that target was still in play (not closed by everyone). */
  readonly target: number | null;
  /** Marks on an active target, extra marks included (these count for MPR). */
  readonly marks: number;
  /** Points it scored: for the thrower (Standard) or for opponents (Cut-throat). */
  readonly points: number;
  /** A miss added by Submit for a dart that wasn't entered. */
  readonly auto: boolean;
}

export interface CricketVisit {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly CricketDart[];
  readonly dartsThrown: number;
  readonly marks: number;
  /** The visit ended the leg (someone won during it). */
  readonly won: boolean;
  readonly seqs: readonly number[];
}

export interface CricketLeg {
  readonly legIndex: number;
  readonly setNo: number;
  readonly legNo: number;
  readonly starter: number;
  readonly visits: readonly CricketVisit[];
  readonly winner: number | null;
}

export interface CricketPending {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly CricketDart[];
  /** Somebody has won the leg during this visit: it is locked until Submit (or Undo). */
  readonly winner: number | null;
  readonly seqs: readonly number[];
}

export type CricketStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface CricketState {
  readonly kind: 'cricket';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: CricketSettings;
  readonly participants: readonly Participant[];
  readonly targets: readonly number[];
  readonly status: CricketStatus;
  readonly firstStarter: number | null;
  readonly score: MatchScore;
  readonly legs: readonly CricketLeg[];
  /** Marks per participant per target (same order as `targets`), 0–3. */
  readonly marks: readonly (readonly number[])[];
  readonly points: readonly number[];
  /** Participants in the order they closed every number this leg (breaks a tie in Cut-throat from rules 2). */
  readonly closedOrder: readonly number[];
  readonly turn: number;
  readonly pending: CricketPending | null;
  readonly rotation: readonly number[];
}

export type CricketError =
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

// ---- Start -----------------------------------------------------------------------

export function startCricket(e: StartEvent<CricketSettings>): Result<CricketState, string[]> {
  const errors = [
    ...validateParticipants(e.participants),
    ...validateCricketSettings(e.settings, e.participants.length),
  ];
  if (errors.length > 0) return fail(errors);
  const s = e.settings;
  const n = e.participants.length;
  const targets = targetsFor(s.variant);
  const base: CricketState = {
    kind: 'cricket',
    rules: e.rules ?? 1,
    settings: s,
    participants: e.participants,
    targets,
    status: 'awaitingStarter',
    firstStarter: null,
    score: newMatchScore(n),
    legs: [],
    marks: e.participants.map(() => targets.map(() => 0)),
    points: e.participants.map(() => 0),
    closedOrder: [],
    turn: 0,
    pending: null,
    rotation: e.participants.map(() => 0),
  };
  if (s.firstStarter.kind === 'chosen') return ok(beginMatch(base, s.firstStarter.index));
  if (n === 1) return ok(beginMatch(base, 0));
  return ok(base);
}

function beginMatch(state: CricketState, first: number): CricketState {
  return beginLeg({ ...state, firstStarter: first, status: 'playing' });
}

function beginLeg(state: CricketState): CricketState {
  const starter = legStarter(state.firstStarter ?? 0, state.score, state.participants.length, state.rules);
  const leg: CricketLeg = {
    legIndex: state.score.legIndex,
    setNo: state.score.setNo,
    legNo: state.score.legNo,
    starter,
    visits: [],
    winner: null,
  };
  return {
    ...state,
    legs: [...state.legs, leg],
    marks: state.participants.map(() => state.targets.map(() => 0)),
    points: state.participants.map(() => 0),
    closedOrder: [],
    turn: starter,
    pending: null,
  };
}

// ---- Rules -------------------------------------------------------------------------

/** Has everyone closed this target (index)? Then it is out of play. */
export function closedByAll(state: Pick<CricketState, 'marks'>, t: number): boolean {
  return state.marks.every((m) => (m[t] ?? 0) >= 3);
}

/** Has this participant closed every target? */
export function closedEverything(state: Pick<CricketState, 'marks'>, p: number): boolean {
  return (state.marks[p] ?? []).every((m) => m >= 3);
}

/**
 * Who has won, if anyone. Standard: closed everything with points equal to or more than every
 * opponent. Cut-throat: closed everything with points equal to or fewer than every opponent.
 * No score: closed everything. The thrower is checked first. If more than one of the others
 * qualifies at once (possible in Cut-throat with three or more players, when the thrower's points
 * push a rival above two tied players who have both closed everything), rules 2 give the leg to
 * whoever closed everything first; rules 1 took the first in seat order.
 */
export function cricketWinner(state: CricketState, thrower: number): number | null {
  const others = state.participants.map((_, i) => i).filter((i) => i !== thrower);
  if (state.rules >= 2) others.sort((a, b) => rankClosed(state, a) - rankClosed(state, b));
  const order = [thrower, ...others];
  for (const p of order) {
    if (!closedEverything(state, p)) continue;
    const mine = state.points[p] ?? 0;
    const rivals = state.points.filter((_, i) => i !== p);
    const { scoring } = state.settings;
    if (scoring === 'noscore') return p;
    if (scoring === 'standard' && rivals.every((o) => mine >= o)) return p;
    if (scoring === 'cutthroat' && rivals.every((o) => mine <= o)) return p;
  }
  return null;
}

function rankClosed(state: Pick<CricketState, 'closedOrder'>, p: number): number {
  const at = state.closedOrder.indexOf(p);
  return at < 0 ? Number.MAX_SAFE_INTEGER : at;
}

/** Applies one dart's marks and points for participant p. Returns the new marks/points and the dart's record. */
function scoreDart(
  state: CricketState,
  p: number,
  dart: Dart,
): { marks: number[][]; points: number[]; record: CricketDart } {
  const marks = state.marks.map((m) => [...m]);
  const points = [...state.points];
  const t = state.targets.indexOf(dart.segment);
  if (dart.multiplier === 0 || t < 0 || closedByAll(state, t)) {
    return { marks, points, record: { dart, target: null, marks: 0, points: 0, auto: false } };
  }
  const hits = marksOf(dart);
  const mine = marks[p] as number[];
  const before = mine[t] ?? 0;
  const extra = Math.max(0, before + hits - 3);
  mine[t] = Math.min(3, before + hits);
  let scored = 0;
  if (extra > 0) {
    const value = targetValue(state.targets[t] ?? 0) * extra;
    const open = marks.map((m, i) => i !== p && (m[t] ?? 0) < 3);
    if (state.settings.scoring === 'standard' && open.some(Boolean)) {
      points[p] = (points[p] ?? 0) + value;
      scored = value;
    } else if (state.settings.scoring === 'cutthroat') {
      open.forEach((isOpen, i) => {
        if (isOpen) points[i] = (points[i] ?? 0) + value;
      });
      if (open.some(Boolean)) scored = value;
    }
  }
  return {
    marks,
    points,
    record: { dart, target: state.targets[t] ?? null, marks: hits, points: scored, auto: false },
  };
}

// ---- Apply -------------------------------------------------------------------------

export function currentCricketThrower(state: CricketState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

function checkPlaying(state: CricketState): CricketError | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

export function applyCricket(
  state: CricketState,
  e: ResolvedEvent<CricketSettings>,
): Result<CricketState, CricketError> {
  switch (e.kind) {
    case 'start':
      return fail('gameOver');
    case 'starter': {
      if (state.status !== 'awaitingStarter')
        return fail(state.status === 'playing' ? 'starterAlreadySet' : 'gameOver');
      const i = state.participants.findIndex((p) => p.id === e.participantId);
      if (i < 0) return fail('unknownParticipant');
      return ok(beginMatch(state, i));
    }
    case 'abandon':
      if (state.status === 'finished' || state.status === 'abandoned') return fail('gameOver');
      return ok({ ...state, status: 'abandoned', pending: null });
    case 'visit':
      return fail('notSupported');
    case 'dart':
      return applyDart(state, e);
    case 'submit':
      return applySubmit(state, e.seq);
  }
}

function applyDart(state: CricketState, e: DartEvent): Result<CricketState, CricketError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentCricketThrower(state))
    return fail('wrongThrower');
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const p = state.pending ?? {
    participant: state.turn,
    thrower: currentCricketThrower(state),
    darts: [],
    winner: null,
    seqs: [],
  };
  if (p.winner !== null) return fail('visitLocked');
  if (p.darts.length >= 3) return fail('visitFull');
  const { marks, points, record } = scoreDart(state, p.participant, e.dart);
  const closedOrder =
    state.closedOrder.includes(p.participant) || !closedEverything({ marks }, p.participant)
      ? state.closedOrder
      : [...state.closedOrder, p.participant];
  const next: CricketState = { ...state, marks, points, closedOrder };
  const winner = cricketWinner(next, p.participant);
  return ok({ ...next, pending: { ...p, darts: [...p.darts, record], winner, seqs: [...p.seqs, e.seq] } });
}

function applySubmit(state: CricketState, seq: number): Result<CricketState, CricketError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const darts = [...p.darts];
  if (p.winner === null) {
    while (darts.length < 3) darts.push({ dart: MISS, target: null, marks: 0, points: 0, auto: true });
  }
  const visit: CricketVisit = {
    participant: p.participant,
    thrower: p.thrower,
    darts,
    dartsThrown: darts.length,
    marks: darts.reduce((n, d) => n + d.marks, 0),
    won: p.winner !== null,
    seqs: [...p.seqs, seq],
  };
  const legs = [...state.legs];
  const leg = legs[legs.length - 1] as CricketLeg;
  legs[legs.length - 1] = { ...leg, visits: [...leg.visits, visit], winner: p.winner };
  const rotation = state.rotation.map((n, j) => (j === p.participant ? n + 1 : n));
  const next: CricketState = { ...state, legs, rotation, pending: null };
  if (p.winner === null) return ok({ ...next, turn: (p.participant + 1) % state.participants.length });
  const score = recordLegWin(state.score, state.settings.format, p.winner);
  if (score.winner !== null) return ok({ ...next, score, status: 'finished' });
  return ok(beginLeg({ ...next, score }));
}

// ---- Replay ------------------------------------------------------------------------

export interface CricketReplay {
  readonly state: CricketState;
  readonly rejected: readonly { readonly seq: number; readonly error: CricketError }[];
}

export function replayCricket(log: readonly GameEvent<CricketSettings>[]): CricketReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A Cricket log must begin with a start event');
  const started = startCricket(first);
  if (!started.ok) throw new Error(`Invalid Cricket start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: CricketError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyCricket(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ----------------------------------------------------------------

export interface CricketHints {
  readonly participant: number;
  readonly thrower: string;
  readonly darts: readonly CricketDart[];
  readonly dartsLeft: number;
  /** Somebody has won during this visit: confirm with Submit or Undo. */
  readonly winner: number | null;
  readonly full: boolean;
  readonly canSubmit: boolean;
  /** Per target (same order as `targets`): out of play because everyone has closed it. */
  readonly dead: readonly boolean[];
}

export function hintsCricket(state: CricketState): CricketHints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const darts = p?.darts ?? [];
  const winner = p?.winner ?? null;
  return {
    participant: state.turn,
    thrower: p?.thrower ?? currentCricketThrower(state),
    darts,
    dartsLeft: winner !== null ? 0 : 3 - darts.length,
    winner,
    full: winner === null && darts.length >= 3,
    canSubmit: darts.length > 0,
    dead: state.targets.map((_, t) => closedByAll(state, t)),
  };
}
