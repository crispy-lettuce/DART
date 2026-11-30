import { type Dart, MISS, isValidDart, score } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import { nextThrower, validateParticipants } from '../core/match';
import { resolve } from '../core/resolve';
import { type Route, bestCheckout, minDartsToFinish } from '../x01/checkout';
import type { Result } from '../x01/game';
import { type FirstStarter, isBustLeave, isFinishingDart } from '../x01/rules';
import type { PracticeError } from './game';

/**
 * 121 Checkout: finish a target with double out inside a dart limit. Finish it and the
 * target goes up; fail and it drops back to the safehouse (the last target finished in
 * few enough darts) or the start score. Each player climbs their own ladder, one attempt
 * each in turn.
 */

export const CHECKOUT_TARGET_MIN = 41;
export const CHECKOUT_TARGET_MAX = 170;
export const DARTS_PER_ATTEMPT: readonly number[] = Object.freeze([3, 6, 9, 12, 15]);
export const SAFEHOUSE_LIMITS: readonly number[] = Object.freeze([3, 6, 9]);

export interface CheckoutSettings {
  readonly start: number;
  /** Darts in an attempt: a multiple of 3 (one visit each). */
  readonly dartsPerAttempt: number;
  /** A finish in this many darts or fewer makes the target the new safehouse. Null: no safehouse. */
  readonly safehouse: number | null;
  /** How far the target moves up after a finish (1 to 10). */
  readonly increase: number;
  /** Attempts each player has. */
  readonly attempts: number;
  readonly firstStarter: FirstStarter;
}

export function validateCheckoutSettings(s: CheckoutSettings, participantCount: number): string[] {
  const errors: string[] = [];
  const whole = (n: number) => Number.isInteger(n);
  if (!whole(s.start) || s.start < CHECKOUT_TARGET_MIN || s.start > CHECKOUT_TARGET_MAX)
    errors.push(`The start score is ${CHECKOUT_TARGET_MIN} to ${CHECKOUT_TARGET_MAX}`);
  if (!DARTS_PER_ATTEMPT.includes(s.dartsPerAttempt)) errors.push('Darts per attempt is 3, 6, 9, 12 or 15');
  if (s.safehouse !== null && !SAFEHOUSE_LIMITS.includes(s.safehouse))
    errors.push('Safehouse limit is 3, 6 or 9 darts');
  if (!whole(s.increase) || s.increase < 1 || s.increase > 10) errors.push('The increase is 1 to 10');
  if (!whole(s.attempts) || s.attempts < 1 || s.attempts > 99) errors.push('Attempts is 1 to 99');
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!whole(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

export function describeCheckout(s: CheckoutSettings): string {
  const parts = [`${s.start} Checkout`, `${s.dartsPerAttempt} darts`, `+${s.increase}`];
  parts.push(s.safehouse === null ? 'no safehouse' : `safehouse ${s.safehouse}`);
  return parts.join(' · ');
}

// ---- State ---------------------------------------------------------------------

export interface CheckoutDart {
  readonly dart: Dart;
  readonly points: number;
  /** A miss added by Submit for a dart that wasn't entered. */
  readonly auto: boolean;
}

export interface CheckoutAttempt {
  readonly participant: number;
  readonly thrower: string;
  /** The score being finished. */
  readonly target: number;
  readonly success: boolean;
  /** Darts used: for a finish, the darts actually thrown; otherwise the whole limit. */
  readonly darts: number;
  /** What each visit scored, as entered. */
  readonly visits: readonly { readonly darts: readonly CheckoutDart[]; readonly bust: boolean }[];
  /** Sequence numbers of every event in the attempt. */
  readonly seqs: readonly number[];
}

export interface CheckoutPending {
  readonly participant: number;
  readonly thrower: string;
  /** Score left at the start of the visit, and live. */
  readonly startRemaining: number;
  readonly remaining: number;
  readonly darts: readonly CheckoutDart[];
  readonly status: 'open' | 'bust' | 'checkout';
  readonly seqs: readonly number[];
}

export interface CheckoutPlayer {
  /** The score to finish in the next attempt. */
  readonly target: number;
  readonly safehouse: number | null;
  /** Attempts completed. */
  readonly done: number;
  readonly successes: number;
  readonly streak: number;
  readonly bestStreak: number;
  /** The highest target finished. */
  readonly highest: number | null;
}

export type CheckoutStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface CheckoutState {
  readonly kind: 'checkout121';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: CheckoutSettings;
  readonly participants: readonly Participant[];
  readonly status: CheckoutStatus;
  readonly firstStarter: number | null;
  readonly order: readonly number[];
  readonly pos: number;
  readonly turn: number;
  readonly players: readonly CheckoutPlayer[];
  /** The attempt in progress, for whoever is throwing. */
  readonly current: {
    /** Score left at the start of the next visit. */
    readonly remaining: number;
    /** Darts used by earlier visits of this attempt. */
    readonly used: number;
    readonly visits: CheckoutAttempt['visits'];
    readonly seqs: readonly number[];
  };
  readonly attempts: readonly CheckoutAttempt[];
  readonly pending: CheckoutPending | null;
  readonly rotation: readonly number[];
  readonly score: { readonly winner: number | null };
}

/**
 * From rules 2, with only 3 darts, a target that three darts can't finish (the double-out bogey
 * numbers 159, 162, 163, 165, 166, 168 and 169) is skipped up to the next one that can be, so an
 * attempt is never impossible. With more darts a first visit can set up any target.
 */
export function playableTarget(target: number, s: CheckoutSettings, rules: number): number {
  if (rules < 2 || s.dartsPerAttempt !== 3) return target;
  let t = target;
  while (t < CHECKOUT_TARGET_MAX && minDartsToFinish(t, 'double') === null) t++;
  return t;
}

const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

// ---- Start -----------------------------------------------------------------------

export function startCheckout(e: StartEvent<CheckoutSettings>): Result<CheckoutState, string[]> {
  const errors = [
    ...validateParticipants(e.participants),
    ...validateCheckoutSettings(e.settings, e.participants.length),
  ];
  if (e.participants.some((p) => p.members.length !== 1)) errors.push('Practice games are for individual players');
  if (errors.length > 0) return fail(errors);
  const s = e.settings;
  const n = e.participants.length;
  const base: CheckoutState = {
    kind: 'checkout121',
    rules: e.rules ?? 1,
    settings: s,
    participants: e.participants,
    status: 'awaitingStarter',
    firstStarter: null,
    order: e.participants.map((_, i) => i),
    pos: 0,
    turn: 0,
    players: e.participants.map(() => ({
      target: playableTarget(s.start, s, e.rules ?? 1),
      safehouse: null,
      done: 0,
      successes: 0,
      streak: 0,
      bestStreak: 0,
      highest: null,
    })),
    current: { remaining: playableTarget(s.start, s, e.rules ?? 1), used: 0, visits: [], seqs: [] },
    attempts: [],
    pending: null,
    rotation: e.participants.map(() => 0),
    score: { winner: null },
  };
  if (s.firstStarter.kind === 'chosen') return ok(begin(base, s.firstStarter.index));
  if (n === 1) return ok(begin(base, 0));
  return ok(base);
}

function begin(state: CheckoutState, first: number): CheckoutState {
  const n = state.participants.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  return { ...state, status: 'playing', firstStarter: first, order, pos: 0, turn: first, current: fresh(state, first) };
}

/** A new attempt for this participant, from their current target. */
function fresh(state: CheckoutState, who: number): CheckoutState['current'] {
  return { remaining: state.players[who]?.target ?? state.settings.start, used: 0, visits: [], seqs: [] };
}

// ---- Apply -------------------------------------------------------------------------

export function currentCheckoutThrower(state: CheckoutState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

function checkPlaying(state: CheckoutState): PracticeError | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

export function applyCheckout(
  state: CheckoutState,
  e: ResolvedEvent<CheckoutSettings>,
): Result<CheckoutState, PracticeError> {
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

function applyDart(state: CheckoutState, e: DartEvent): Result<CheckoutState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentCheckoutThrower(state))
    return fail('wrongThrower');
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const p: CheckoutPending = state.pending ?? {
    participant: state.turn,
    thrower: currentCheckoutThrower(state),
    startRemaining: state.current.remaining,
    remaining: state.current.remaining,
    darts: [],
    status: 'open',
    seqs: [],
  };
  if (p.status !== 'open') return fail('visitLocked');
  if (p.darts.length >= 3) return fail('visitFull');
  const points = score(e.dart);
  const left = p.remaining - points;
  const bust = isBustLeave(left, 'double') || (left === 0 && !isFinishingDart(e.dart, 'double'));
  const darts = [...p.darts, { dart: e.dart, points, auto: false }];
  const seqs = [...p.seqs, e.seq];
  const next: CheckoutPending = bust
    ? { ...p, darts, remaining: p.startRemaining, status: 'bust', seqs }
    : { ...p, darts, remaining: left, status: left === 0 ? 'checkout' : 'open', seqs };
  return ok({ ...state, pending: next });
}

function applySubmit(state: CheckoutState): Result<CheckoutState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const who = p.participant;
  const settings = state.settings;
  const darts = [...p.darts];
  // Darts not entered were misses; they were thrown. A bust uses up the whole visit.
  if (p.status === 'open') while (darts.length < 3) darts.push({ dart: MISS, points: 0, auto: true });
  const visit = { darts, bust: p.status === 'bust' };
  const visits = [...state.current.visits, visit];
  const seqs = [...state.current.seqs, ...p.seqs];
  const used = state.current.used + (p.status === 'checkout' ? p.darts.length : 3);
  const pl = state.players[who] as CheckoutPlayer;

  if (p.status === 'open' || p.status === 'bust') {
    const remaining = p.status === 'bust' ? p.startRemaining : p.remaining;
    if (used < settings.dartsPerAttempt) {
      // The attempt goes on with the next visit.
      return ok({ ...state, pending: null, current: { remaining, used, visits, seqs } });
    }
    return ok(endAttempt(state, who, false, settings.dartsPerAttempt, visits, seqs, pl));
  }
  return ok(endAttempt(state, who, true, used, visits, seqs, pl));
}

function endAttempt(
  state: CheckoutState,
  who: number,
  success: boolean,
  darts: number,
  visits: CheckoutAttempt['visits'],
  seqs: readonly number[],
  pl: CheckoutPlayer,
): CheckoutState {
  const s = state.settings;
  const attempt: CheckoutAttempt = {
    participant: who,
    thrower: currentCheckoutThrower(state),
    target: pl.target,
    success,
    darts,
    visits,
    seqs,
  };
  let next: CheckoutPlayer;
  if (success) {
    const streak = pl.streak + 1;
    next = {
      ...pl,
      target: playableTarget(Math.min(CHECKOUT_TARGET_MAX, pl.target + s.increase), s, state.rules),
      safehouse: s.safehouse !== null && darts <= s.safehouse ? pl.target : pl.safehouse,
      done: pl.done + 1,
      successes: pl.successes + 1,
      streak,
      bestStreak: Math.max(pl.bestStreak, streak),
      highest: Math.max(pl.highest ?? 0, pl.target),
    };
  } else {
    next = { ...pl, target: pl.safehouse ?? playableTarget(s.start, s, state.rules), done: pl.done + 1, streak: 0 };
  }
  const players = state.players.map((x, i) => (i === who ? next : x));
  const rotation = state.rotation.map((n, j) => (j === who ? n + 1 : n));
  const after: CheckoutState = {
    ...state,
    players,
    rotation,
    attempts: [...state.attempts, attempt],
    pending: null,
  };
  // Players take one attempt each in turn. When the last has had their last attempt, the game is over.
  const pos = state.pos + 1;
  if (pos >= state.order.length) {
    if (next.done >= s.attempts) return finishGame(after);
    const first = state.order[0] as number;
    return { ...after, pos: 0, turn: first, current: fresh(after, first) };
  }
  const turn = state.order[pos] as number;
  return { ...after, pos, turn, current: fresh(after, turn) };
}

/** The highest target finished wins; more finishes break a tie; still level is a draw. */
function finishGame(state: CheckoutState): CheckoutState {
  const rank = (i: number) => {
    const p = state.players[i] as CheckoutPlayer;
    return [p.highest ?? 0, p.successes] as const;
  };
  const idx = state.players.map((_, i) => i);
  const best = idx.reduce((a, b) => {
    const [ah, as] = rank(a);
    const [bh, bs] = rank(b);
    return bh > ah || (bh === ah && bs > as) ? b : a;
  });
  const tied = idx.filter((i) => rank(i)[0] === rank(best)[0] && rank(i)[1] === rank(best)[1]);
  return { ...state, status: 'finished', pending: null, score: { winner: tied.length === 1 ? best : null } };
}

// ---- Replay ------------------------------------------------------------------------

export interface CheckoutReplay {
  readonly state: CheckoutState;
  readonly rejected: readonly { readonly seq: number; readonly error: PracticeError }[];
}

export function replayCheckout(log: readonly GameEvent<CheckoutSettings>[]): CheckoutReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A 121 Checkout log must begin with a start event');
  const started = startCheckout(first);
  if (!started.ok) throw new Error(`Invalid 121 Checkout start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: PracticeError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyCheckout(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ----------------------------------------------------------------

export interface CheckoutHints {
  readonly participant: number;
  readonly thrower: string;
  readonly target: number;
  /** Score left, live during a visit. */
  readonly remaining: number;
  readonly darts: readonly CheckoutDart[];
  readonly dartsLeft: number;
  readonly locked: 'bust' | 'checkout' | null;
  readonly canSubmit: boolean;
  /** Darts used in this attempt before the visit, and left in the attempt after it. */
  readonly used: number;
  readonly attemptDartsLeft: number;
  /** 1-based number of this attempt for the player. */
  readonly attemptNo: number;
  readonly checkout: Route | null;
}

export function hintsCheckout(state: CheckoutState): CheckoutHints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const pl = state.players[state.turn] as CheckoutPlayer;
  const darts = p?.darts ?? [];
  const locked = p && p.status !== 'open' ? p.status : null;
  const dartsLeft = locked ? 0 : 3 - darts.length;
  const remaining = p ? p.remaining : state.current.remaining;
  const attemptDartsLeft = state.settings.dartsPerAttempt - state.current.used - darts.length;
  const member = state.participants[state.turn]?.members[0];
  const preferred = member?.preferredDouble;
  return {
    participant: state.turn,
    thrower: p?.thrower ?? currentCheckoutThrower(state),
    target: pl.target,
    remaining,
    darts,
    dartsLeft,
    locked,
    canSubmit: darts.length > 0,
    used: state.current.used,
    attemptDartsLeft,
    attemptNo: pl.done + 1,
    checkout:
      dartsLeft > 0
        ? bestCheckout(remaining, dartsLeft, 'double', preferred === undefined ? {} : { preferredDouble: preferred })
        : null,
  };
}

// ---- Stats --------------------------------------------------------------------------

export interface CheckoutStats {
  readonly attempts: number;
  readonly successes: number;
  /** Successes ÷ attempts, as a percentage. Null with no attempts. */
  readonly successRate: number | null;
  /** The highest target finished. */
  readonly highest: number | null;
  /** The target for the next attempt. */
  readonly target: number;
  /** Darts per finish, on average. Null with no finishes. */
  readonly averageDarts: number | null;
  readonly bestStreak: number;
}

export function checkoutStats(state: CheckoutState): readonly CheckoutStats[] {
  return state.participants.map((_, i) => {
    const mine = state.attempts.filter((a) => a.participant === i);
    const wins = mine.filter((a) => a.success);
    const pl = state.players[i] as CheckoutPlayer;
    return {
      attempts: mine.length,
      successes: wins.length,
      successRate: mine.length === 0 ? null : (wins.length / mine.length) * 100,
      highest: pl.highest,
      target: pl.target,
      averageDarts: wins.length === 0 ? null : wins.reduce((n, a) => n + a.darts, 0) / wins.length,
      bestStreak: pl.bestStreak,
    };
  });
}
