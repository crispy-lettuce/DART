import { type Dart, MISS, isValidDart, score } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent, VisitEvent } from '../core/events';
import {
  type MatchScore,
  legStarter,
  newMatchScore,
  nextThrower,
  recordLegWin,
  validateParticipants,
} from '../core/match';
import { resolve } from '../core/resolve';
import { type Route, bestCheckout, bogeyNumbers } from './checkout';
import { asksDartsAtDouble, classifyTotal, dartsUsedOptions } from './keypad';
import {
  type X01Settings,
  isBustLeave,
  isFinishingDart,
  isOneDartFinish,
  isOpeningDart,
  maxFinish,
  validateX01Settings,
} from './rules';

// ---- State ---------------------------------------------------------------------

export interface VisitDart {
  readonly dart: Dart;
  /** Points this dart counted for (0 before a Double/Master-in player has opened). */
  readonly points: number;
  /** Thrown while the score left was a one-dart finish: a checkout attempt (R2). */
  readonly attempt: boolean;
  /** A miss added by Submit for a dart that wasn't entered (P1). */
  readonly auto: boolean;
}

export interface X01Visit {
  readonly participant: number;
  readonly thrower: string;
  readonly entry: 'darts' | 'keypad';
  /** The darts, for per-dart entry. Empty for a keypad visit. */
  readonly darts: readonly VisitDart[];
  readonly dartsThrown: number;
  /** Points scored: 0 for a bust. */
  readonly points: number;
  readonly startScore: number;
  readonly endScore: number;
  readonly bust: boolean;
  readonly checkout: boolean;
  /** Darts thrown at a finishing double (or treble with Master out). */
  readonly attempts: number;
  /** Sequence numbers of the events that make up this visit (for scoresheet edits). */
  readonly seqs: readonly number[];
  /** When the first dart was entered. Absent for a keypad visit (typed all at once) or an untimed log. */
  readonly startedAt?: number;
  /** When the visit was entered: its Submit, or the keypad total. Absent in an untimed log. */
  readonly endedAt?: number;
}

export interface X01Leg {
  readonly legIndex: number;
  readonly setNo: number;
  readonly legNo: number;
  readonly starter: number;
  readonly visits: readonly X01Visit[];
  readonly winner: number | null;
}

/** The visit being entered dart by dart, before Submit. */
export interface PendingVisit {
  readonly participant: number;
  readonly thrower: string;
  readonly startScore: number;
  /** Score left now (back to the start score after a bust). */
  readonly remaining: number;
  readonly openedAtStart: boolean;
  readonly opened: boolean;
  readonly darts: readonly VisitDart[];
  /** A bust or checkout locks the visit until Submit (P1). */
  readonly status: 'open' | 'bust' | 'checkout';
  readonly seqs: readonly number[];
  /** When its first dart was entered. */
  readonly startedAt?: number;
}

export type X01Status = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface X01State {
  /** Which game's state this is. */
  readonly kind: 'x01';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: X01Settings;
  readonly participants: readonly Participant[];
  readonly status: X01Status;
  readonly firstStarter: number | null;
  readonly score: MatchScore;
  /** Every leg so far; while playing, the last one is the current leg. */
  readonly legs: readonly X01Leg[];
  /** Score left for each participant in the current leg. */
  readonly remaining: readonly number[];
  /** Has each participant opened (always true with Straight in)? */
  readonly opened: readonly boolean[];
  /** Whose turn it is (participant index). */
  readonly turn: number;
  readonly pending: PendingVisit | null;
  /** Visits taken by each participant across the match: picks the next team member (P6). */
  readonly rotation: readonly number[];
  /** When the match was set up (the start event's time). Absent in an untimed log. */
  readonly createdAt?: number;
}

export type X01Error =
  | 'gameOver'
  | 'awaitingStarter'
  | 'starterAlreadySet'
  | 'unknownParticipant'
  | 'invalidDart'
  | 'visitLocked'
  | 'visitFull'
  | 'wrongThrower'
  | 'nothingToSubmit'
  | 'visitInProgress'
  | 'impossibleTotal'
  | 'needsGameShotAnswer'
  | 'needsDartsUsed'
  | 'impossibleDartsUsed'
  | 'needsDartsAtDouble'
  | 'invalidDartsAtDouble'
  | 'notStarted';

export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };
const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

// ---- Start -------------------------------------------------------------------

export function startX01(e: StartEvent<X01Settings>): Result<X01State, string[]> {
  const errors = [...validateParticipants(e.participants), ...validateX01Settings(e.settings, e.participants.length)];
  if (errors.length > 0) return fail(errors);
  const count = e.participants.length;
  const s = e.settings;
  const base: X01State = {
    kind: 'x01',
    rules: e.rules ?? 1,
    ...(e.createdAt === undefined ? {} : { createdAt: e.createdAt }),
    settings: s,
    participants: e.participants,
    status: 'awaitingStarter',
    firstStarter: null,
    score: newMatchScore(count),
    legs: [],
    remaining: e.participants.map(() => s.startScore),
    opened: e.participants.map(() => s.startRule === 'straight'),
    turn: 0,
    pending: null,
    rotation: e.participants.map(() => 0),
  };
  if (s.firstStarter.kind === 'chosen') return ok(beginMatch(base, s.firstStarter.index));
  if (count === 1) return ok(beginMatch(base, 0));
  return ok(base);
}

function beginMatch(state: X01State, first: number): X01State {
  return beginLeg({ ...state, firstStarter: first, status: 'playing' });
}

function beginLeg(state: X01State): X01State {
  const count = state.participants.length;
  const starter = legStarter(state.firstStarter ?? 0, state.score, count, state.rules);
  const leg: X01Leg = {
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
    remaining: state.participants.map(() => state.settings.startScore),
    opened: state.participants.map(() => state.settings.startRule === 'straight'),
    turn: starter,
    pending: null,
  };
}

// ---- Apply -------------------------------------------------------------------

/** Who throws the current visit. */
export function currentThrower(state: X01State): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

function checkPlaying(state: X01State): X01Error | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

function checkThrower(state: X01State, e: { throwerPlayerId?: string }): X01Error | null {
  return e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentThrower(state) ? 'wrongThrower' : null;
}

/** Applies one effective event (anything but `start`) to the state. */
export function applyX01(state: X01State, e: ResolvedEvent<X01Settings>): Result<X01State, X01Error> {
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
    case 'dart':
      return applyDart(state, e);
    case 'submit':
      return applySubmit(state, e.seq, e.createdAt);
    case 'visit':
      return applyKeypad(state, e);
  }
}

function applyDart(state: X01State, e: DartEvent): Result<X01State, X01Error> {
  const problem = checkPlaying(state) ?? checkThrower(state, e);
  if (problem) return fail(problem);
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const { startRule, finishRule } = state.settings;
  const p: PendingVisit = state.pending ?? {
    participant: state.turn,
    thrower: currentThrower(state),
    startScore: state.remaining[state.turn] ?? 0,
    remaining: state.remaining[state.turn] ?? 0,
    openedAtStart: state.opened[state.turn] ?? false,
    opened: state.opened[state.turn] ?? false,
    darts: [],
    status: 'open',
    seqs: [],
    ...(e.createdAt === undefined ? {} : { startedAt: e.createdAt }),
  };
  if (p.status !== 'open') return fail('visitLocked');
  if (p.darts.length >= 3) return fail('visitFull');

  const attempt = p.opened && isOneDartFinish(p.remaining, finishRule);
  const opened = p.opened || isOpeningDart(e.dart, startRule);
  const points = opened ? score(e.dart) : 0;
  const left = p.remaining - points;
  const bust = isBustLeave(left, finishRule) || (left === 0 && !isFinishingDart(e.dart, finishRule));
  const darts = [...p.darts, { dart: e.dart, points, attempt, auto: false }];
  const next: PendingVisit = bust
    ? { ...p, darts, remaining: p.startScore, opened: p.openedAtStart, status: 'bust', seqs: [...p.seqs, e.seq] }
    : { ...p, darts, remaining: left, opened, status: left === 0 ? 'checkout' : 'open', seqs: [...p.seqs, e.seq] };
  return ok({ ...state, pending: next });
}

function applySubmit(state: X01State, seq: number, at?: number): Result<X01State, X01Error> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const darts = [...p.darts];
  if (p.status === 'open') {
    // Darts not entered were thrown and missed (P1).
    const attempt = p.opened && isOneDartFinish(p.remaining, state.settings.finishRule);
    while (darts.length < 3) darts.push({ dart: MISS, points: 0, attempt, auto: true });
  }
  const bust = p.status === 'bust';
  const visit: X01Visit = {
    participant: p.participant,
    thrower: p.thrower,
    entry: 'darts',
    darts,
    // A bust ends the visit and counts all three darts from rules 2 (rules 1 counted only those entered).
    dartsThrown: bust && state.rules >= 2 ? 3 : darts.length,
    points: bust ? 0 : p.startScore - p.remaining,
    startScore: p.startScore,
    endScore: p.remaining,
    bust,
    checkout: p.status === 'checkout',
    attempts: darts.filter((d) => d.attempt).length,
    seqs: [...p.seqs, seq],
    ...(p.startedAt === undefined ? {} : { startedAt: p.startedAt }),
    ...(at === undefined ? {} : { endedAt: at }),
  };
  return ok(commitVisit({ ...state, pending: null }, visit, p.opened));
}

function applyKeypad(state: X01State, e: VisitEvent): Result<X01State, X01Error> {
  const problem = checkPlaying(state) ?? checkThrower(state, e);
  if (problem) return fail(problem);
  if (state.pending !== null) return fail('visitInProgress');
  const rule = state.settings.finishRule;
  const left = state.remaining[state.turn] ?? 0;
  const wasOpened = state.opened[state.turn] ?? false;
  const opening = state.rules >= 2 && !wasOpened ? { start: state.settings.startRule } : undefined;
  const cls = classifyTotal(left, e.total, rule, opening);
  if (cls.kind === 'invalid') return fail('impossibleTotal');
  let outcome;
  if (cls.kind === 'askGameShot') {
    if (e.gameShot === undefined) return fail('needsGameShotAnswer');
    outcome = e.gameShot ? ('checkout' as const) : ('bust' as const);
  } else {
    outcome = cls.outcome;
  }

  let dartsThrown: number;
  if (outcome === 'checkout') {
    if (e.darts === undefined) return fail('needsDartsUsed');
    if (!dartsUsedOptions(left, rule, opening).includes(e.darts)) return fail('impossibleDartsUsed');
    dartsThrown = e.darts;
  } else {
    if (e.darts !== undefined && e.darts !== 3) return fail('impossibleDartsUsed');
    dartsThrown = 3;
  }

  // With Double/Master in, any points mean the opening dart was in this visit.
  const opened = wasOpened || (outcome !== 'bust' && e.total > 0);
  const asks = asksDartsAtDouble(left, e.total, outcome, rule, wasOpened);
  const atDouble = e.dartsAtDouble;
  if (asks && atDouble === undefined) return fail('needsDartsAtDouble');
  if (atDouble !== undefined) {
    const min = outcome === 'checkout' ? 1 : 0;
    const max = asks ? dartsThrown : 0;
    if (!Number.isInteger(atDouble) || atDouble < min || atDouble > max) return fail('invalidDartsAtDouble');
  }

  const bust = outcome === 'bust';
  const visit: X01Visit = {
    participant: state.turn,
    thrower: currentThrower(state),
    entry: 'keypad',
    darts: [],
    dartsThrown,
    points: bust ? 0 : e.total,
    startScore: left,
    endScore: bust ? left : left - e.total,
    bust,
    checkout: outcome === 'checkout',
    attempts: atDouble ?? 0,
    seqs: [e.seq],
    ...(e.createdAt === undefined ? {} : { endedAt: e.createdAt }),
  };
  return ok(commitVisit(state, visit, bust ? wasOpened : opened));
}

/** Adds a finished visit to the current leg and moves play on. */
function commitVisit(state: X01State, visit: X01Visit, openedAfter: boolean): X01State {
  const i = visit.participant;
  const legs = [...state.legs];
  const leg = legs[legs.length - 1] as X01Leg;
  legs[legs.length - 1] = {
    ...leg,
    visits: [...leg.visits, visit],
    winner: visit.checkout ? i : null,
  };
  const rotation = state.rotation.map((n, j) => (j === i ? n + 1 : n));
  const remaining = state.remaining.map((n, j) => (j === i ? visit.endScore : n));
  const opened = state.opened.map((o, j) => (j === i ? openedAfter : o));
  const next: X01State = { ...state, legs, rotation, remaining, opened };
  if (!visit.checkout) return { ...next, turn: (i + 1) % state.participants.length };
  const score = recordLegWin(state.score, state.settings.format, i);
  if (score.winner !== null) return { ...next, score, status: 'finished' };
  return beginLeg({ ...next, score });
}

// ---- Replay --------------------------------------------------------------------

export interface X01Replay {
  readonly state: X01State;
  /** Effective events the engine refused, with the reason. A correct caller has none. */
  readonly rejected: readonly { readonly seq: number; readonly error: X01Error }[];
}

/** Rebuilds the game from its log: resolve(), then apply each effective event in order. */
export function replayX01(log: readonly GameEvent<X01Settings>[]): X01Replay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('An X01 log must begin with a start event');
  const started = startX01(first);
  if (!started.ok) throw new Error(`Invalid X01 start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: X01Error }[] = [];
  for (const e of events.slice(1)) {
    const r = applyX01(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ------------------------------------------------------------

export interface X01Hints {
  readonly participant: number;
  readonly thrower: string;
  /** Score left, live during a per-dart visit. */
  readonly remaining: number;
  readonly darts: readonly VisitDart[];
  readonly dartsLeft: number;
  readonly locked: 'bust' | 'checkout' | null;
  readonly canSubmit: boolean;
  /** Suggested route with the darts left, honouring the thrower's preferred double. */
  readonly checkout: Route | null;
  /** The score is within one-visit range but has no checkout ("no checkout"). */
  readonly noCheckout: boolean;
}

export function hintsX01(state: X01State): X01Hints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const thrower = currentThrower(state);
  const remaining = p ? p.remaining : (state.remaining[state.turn] ?? 0);
  const opened = p ? p.opened : (state.opened[state.turn] ?? false);
  const darts = p?.darts ?? [];
  const locked = p && p.status !== 'open' ? p.status : null;
  const dartsLeft = locked ? 0 : 3 - darts.length;
  const rule = state.settings.finishRule;
  const member = state.participants[state.turn]?.members.find((m) => m.id === thrower);
  const preferred = member?.preferredDouble;
  const checkout =
    opened && dartsLeft > 0
      ? bestCheckout(remaining, dartsLeft, rule, preferred === undefined ? {} : { preferredDouble: preferred })
      : null;
  return {
    participant: state.turn,
    thrower,
    remaining,
    darts,
    dartsLeft,
    locked,
    canSubmit: darts.length > 0,
    checkout,
    noCheckout: opened && remaining <= maxFinish(rule) && bogeyNumbers(rule).includes(remaining),
  };
}

/** What the keypad should do with a typed total for the current visit. */
export interface KeypadHint {
  readonly valid: boolean;
  readonly askGameShot: boolean;
  /** Outcome if the total is entered (for askGameShot: the outcome of answering Yes). */
  readonly outcome: 'score' | 'bust' | 'checkout' | null;
  /** Ask "darts at a double?" (for askGameShot: after a Yes; a No asks too, as a bust). */
  readonly askDartsAtDouble: boolean;
  /** Choices for "darts used" on a checkout. */
  readonly dartsUsed: readonly (1 | 2 | 3)[];
}

export function keypadHint(state: X01State, total: number): KeypadHint {
  const rule = state.settings.finishRule;
  const left = state.remaining[state.turn] ?? 0;
  const opened = state.opened[state.turn] ?? false;
  const opening = state.rules >= 2 && !opened ? { start: state.settings.startRule } : undefined;
  const cls = classifyTotal(left, total, rule, opening);
  if (cls.kind === 'invalid') {
    return { valid: false, askGameShot: false, outcome: null, askDartsAtDouble: false, dartsUsed: [] };
  }
  const outcome = cls.kind === 'askGameShot' ? 'checkout' : cls.outcome;
  return {
    valid: true,
    askGameShot: cls.kind === 'askGameShot',
    outcome,
    askDartsAtDouble: asksDartsAtDouble(left, total, outcome, rule, opened),
    dartsUsed: outcome === 'checkout' ? dartsUsedOptions(left, rule, opening) : [],
  };
}

/**
 * A fingerprint of how a match went: who started and who won each finished leg (and in
 * which set), and who won the match. An edit that changes this changes the result, so
 * everything after it can't be kept (R7).
 */
export function matchShape(state: X01State): string {
  return JSON.stringify({
    legs: state.legs.filter((l) => l.winner !== null).map((l) => [l.setNo, l.starter, l.winner]),
    winner: state.score.winner,
    over: state.status === 'finished',
  });
}
