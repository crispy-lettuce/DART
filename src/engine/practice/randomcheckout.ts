import { type Dart, MISS, isValidDart, score } from '../core/dart';
import type { DartEvent, GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import { nextThrower, validateParticipants } from '../core/match';
import { resolve } from '../core/resolve';
import { createRng } from '../core/rng';
import { type Route, bestCheckout, minDartsToFinish } from '../x01/checkout';
import type { Result } from '../x01/game';
import { type FirstStarter, isBustLeave, isFinishingDart } from '../x01/rules';
import type { PracticeError } from './game';

/**
 * Random Checkout: the app deals a finish from a score bracket and you take it inside the
 * dart limit. In points mode each finish earns its bracket's points over a set number of
 * attempts. In race mode you climb through the brackets, and the first to finish one in
 * the last bracket wins.
 */

export interface Bracket {
  /** The lowest and highest score in the bracket. */
  readonly lo: number;
  readonly hi: number;
  readonly points: number;
}

export const DEFAULT_BRACKETS: readonly Bracket[] = Object.freeze([
  { lo: 2, hi: 40, points: 1 },
  { lo: 41, hi: 60, points: 2 },
  { lo: 61, hi: 80, points: 3 },
  { lo: 81, hi: 100, points: 4 },
  { lo: 101, hi: 120, points: 6 },
  { lo: 121, hi: 130, points: 8 },
  { lo: 131, hi: 170, points: 10 },
]);

export const RANDOM_DARTS: readonly number[] = Object.freeze([3, 6, 9]);

export interface RandomCheckoutSettings {
  /** The brackets in play, easiest first. */
  readonly brackets: readonly Bracket[];
  /** The order they come up in: easy to hard, or shuffled (the same all game). */
  readonly order: 'easy' | 'random';
  readonly dartsPerAttempt: number;
  readonly mode: 'points' | 'race';
  /** Points mode: attempts each player has. Race mode ignores it. */
  readonly attempts: number;
  readonly firstStarter: FirstStarter;
}

/**
 * Scores in a bracket that can be finished with double out inside the dart limit.
 * With 3 darts there are no bogey numbers (159, 162, 163, 165, 166, 168, 169). From 6 darts
 * (two visits) every score can be finished: the first visit gets it down to something a
 * visit can finish.
 */
export function finishableScores(lo: number, hi: number, limit: number): number[] {
  const out: number[] = [];
  for (let n = Math.max(2, lo); n <= Math.min(170, hi); n++) {
    if (limit >= 6 || minDartsToFinish(n, 'double') !== null) out.push(n);
  }
  return out;
}

export function validateRandomCheckoutSettings(s: RandomCheckoutSettings, participantCount: number): string[] {
  const errors: string[] = [];
  if (s.brackets.length === 0) errors.push('Choose at least one bracket');
  for (const b of s.brackets) {
    if (!Number.isInteger(b.lo) || !Number.isInteger(b.hi) || b.lo < 2 || b.hi > 170 || b.lo > b.hi)
      errors.push('A bracket runs from 2 to 170');
    else if (finishableScores(b.lo, b.hi, s.dartsPerAttempt).length === 0)
      errors.push(`${b.lo}–${b.hi} can't be finished in ${s.dartsPerAttempt} darts`);
    if (!Number.isInteger(b.points) || b.points < 1 || b.points > 99) errors.push('Points are 1 to 99');
  }
  if (!RANDOM_DARTS.includes(s.dartsPerAttempt)) errors.push('Darts per attempt is 3, 6 or 9');
  if (s.mode !== 'points' && s.mode !== 'race') errors.push('Unknown mode');
  if (s.order !== 'easy' && s.order !== 'random') errors.push('Unknown order');
  if (!Number.isInteger(s.attempts) || s.attempts < 1 || s.attempts > 99) errors.push('Attempts is 1 to 99');
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

export function describeRandomCheckout(s: RandomCheckoutSettings): string {
  const parts = [
    'Random Checkout',
    s.mode === 'race' ? 'race' : `${s.attempts} attempts`,
    `${s.dartsPerAttempt} darts`,
  ];
  parts.push(`${s.brackets.length} bracket${s.brackets.length === 1 ? '' : 's'}`);
  if (s.order === 'random') parts.push('random order');
  return parts.join(' · ');
}

// ---- State ---------------------------------------------------------------------

export interface RandomDart {
  readonly dart: Dart;
  readonly points: number;
  readonly auto: boolean;
}

export interface RandomAttempt {
  readonly participant: number;
  readonly thrower: string;
  /** Index into the settings' brackets. */
  readonly bracket: number;
  /** The score dealt. */
  readonly target: number;
  readonly success: boolean;
  readonly darts: number;
  /** Points earned: the bracket's points for a finish in points mode. */
  readonly points: number;
  readonly visits: readonly { readonly darts: readonly RandomDart[]; readonly bust: boolean }[];
  readonly seqs: readonly number[];
}

export interface RandomPending {
  readonly participant: number;
  readonly thrower: string;
  readonly startRemaining: number;
  readonly remaining: number;
  readonly darts: readonly RandomDart[];
  readonly status: 'open' | 'bust' | 'checkout';
  readonly seqs: readonly number[];
}

export interface RandomPlayer {
  /** Attempts completed. */
  readonly done: number;
  readonly successes: number;
  readonly points: number;
  /** Race: how far through the brackets (0 to the number of brackets). */
  readonly stage: number;
  /** Race: the round in which the player finished the last bracket. */
  readonly finishedRound: number | null;
}

export type RandomStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface RandomCheckoutState {
  readonly kind: 'randomcheckout';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: RandomCheckoutSettings;
  readonly participants: readonly Participant[];
  /** The brackets in the order they come up: indexes into `settings.brackets`. */
  readonly sequence: readonly number[];
  readonly seed: number;
  readonly status: RandomStatus;
  readonly firstStarter: number | null;
  readonly order: readonly number[];
  readonly pos: number;
  readonly turn: number;
  readonly round: number;
  readonly players: readonly RandomPlayer[];
  /** The attempt in progress, for whoever is throwing. */
  readonly current: {
    readonly bracket: number;
    readonly target: number;
    readonly remaining: number;
    readonly used: number;
    readonly visits: RandomAttempt['visits'];
    readonly seqs: readonly number[];
  };
  readonly attempts: readonly RandomAttempt[];
  readonly pending: RandomPending | null;
  readonly rotation: readonly number[];
  readonly score: { readonly winner: number | null };
}

const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

// ---- Start -----------------------------------------------------------------------

export function startRandomCheckout(e: StartEvent<RandomCheckoutSettings>): Result<RandomCheckoutState, string[]> {
  const errors = [
    ...validateParticipants(e.participants),
    ...validateRandomCheckoutSettings(e.settings, e.participants.length),
  ];
  if (e.participants.some((p) => p.members.length !== 1)) errors.push('Practice games are for individual players');
  if (errors.length > 0) return fail(errors);
  const s = e.settings;
  const seed = e.seed ?? 0;
  const base: RandomCheckoutState = {
    kind: 'randomcheckout',
    rules: e.rules ?? 1,
    settings: s,
    participants: e.participants,
    sequence: bracketSequence(s, seed),
    seed,
    status: 'awaitingStarter',
    firstStarter: null,
    order: e.participants.map((_, i) => i),
    pos: 0,
    turn: 0,
    round: 0,
    players: e.participants.map(() => ({ done: 0, successes: 0, points: 0, stage: 0, finishedRound: null })),
    current: { bracket: 0, target: 2, remaining: 2, used: 0, visits: [], seqs: [] },
    attempts: [],
    pending: null,
    rotation: e.participants.map(() => 0),
    score: { winner: null },
  };
  const first = s.firstStarter;
  if (first.kind === 'chosen') return ok(begin(base, first.index));
  if (e.participants.length === 1) return ok(begin(base, 0));
  return ok(base);
}

/** The brackets in the order they come up, as indexes. */
function bracketSequence(s: RandomCheckoutSettings, seed: number): number[] {
  const idx = s.brackets.map((_, i) => i);
  // Easy to hard: by the lowest score in the bracket.
  idx.sort((a, b) => (s.brackets[a] as Bracket).lo - (s.brackets[b] as Bracket).lo);
  if (s.order === 'easy') return idx;
  const rng = createRng(seed ^ 0x5bd1e995);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [idx[i], idx[j]] = [idx[j] as number, idx[i] as number];
  }
  return idx;
}

function begin(state: RandomCheckoutState, first: number): RandomCheckoutState {
  const n = state.participants.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  const started = { ...state, status: 'playing' as const, firstStarter: first, order, pos: 0, turn: first };
  return { ...started, current: deal(started, first) };
}

/** The attempt a player starts next: which bracket, and the finish dealt from it. */
function deal(state: RandomCheckoutState, who: number): RandomCheckoutState['current'] {
  const pl = state.players[who] as RandomPlayer;
  const n = state.sequence.length;
  const bracket = state.sequence[
    (state.settings.mode === 'race' ? Math.min(pl.stage, n - 1) : pl.done % n) % n
  ] as number;
  const b = state.settings.brackets[bracket] as Bracket;
  const pool = finishableScores(b.lo, b.hi, state.settings.dartsPerAttempt);
  // Each attempt is dealt from its own seeded draw, so a replay deals the same finish.
  const rng = createRng((state.seed + who * 7919 + pl.done * 104729) >>> 0);
  const target = pool[rng.int(pool.length)] as number;
  return { bracket, target, remaining: target, used: 0, visits: [], seqs: [] };
}

// ---- Apply -------------------------------------------------------------------------

export function currentRandomThrower(state: RandomCheckoutState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

function checkPlaying(state: RandomCheckoutState): PracticeError | null {
  if (state.status === 'finished' || state.status === 'abandoned') return 'gameOver';
  if (state.status === 'awaitingStarter') return 'awaitingStarter';
  return null;
}

export function applyRandomCheckout(
  state: RandomCheckoutState,
  e: ResolvedEvent<RandomCheckoutSettings>,
): Result<RandomCheckoutState, PracticeError> {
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

function applyDart(state: RandomCheckoutState, e: DartEvent): Result<RandomCheckoutState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentRandomThrower(state)) return fail('wrongThrower');
  if (!isValidDart(e.dart)) return fail('invalidDart');
  const p: RandomPending = state.pending ?? {
    participant: state.turn,
    thrower: currentRandomThrower(state),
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
  const next: RandomPending = bust
    ? { ...p, darts, remaining: p.startRemaining, status: 'bust', seqs }
    : { ...p, darts, remaining: left, status: left === 0 ? 'checkout' : 'open', seqs };
  return ok({ ...state, pending: next });
}

function applySubmit(state: RandomCheckoutState): Result<RandomCheckoutState, PracticeError> {
  const problem = checkPlaying(state);
  if (problem) return fail(problem);
  const p = state.pending;
  if (p === null || p.darts.length === 0) return fail('nothingToSubmit');
  const darts = [...p.darts];
  // Darts not entered were misses; they were thrown. A bust uses up the whole visit.
  if (p.status === 'open') while (darts.length < 3) darts.push({ dart: MISS, points: 0, auto: true });
  const visits = [...state.current.visits, { darts, bust: p.status === 'bust' }];
  const seqs = [...state.current.seqs, ...p.seqs];
  const used = state.current.used + (p.status === 'checkout' ? p.darts.length : 3);
  if (p.status === 'checkout') return ok(endAttempt(state, true, used, visits, seqs));
  if (used < state.settings.dartsPerAttempt) {
    const remaining = p.status === 'bust' ? p.startRemaining : p.remaining;
    return ok({ ...state, pending: null, current: { ...state.current, remaining, used, visits, seqs } });
  }
  return ok(endAttempt(state, false, state.settings.dartsPerAttempt, visits, seqs));
}

function endAttempt(
  state: RandomCheckoutState,
  success: boolean,
  darts: number,
  visits: RandomAttempt['visits'],
  seqs: readonly number[],
): RandomCheckoutState {
  const who = state.turn;
  const s = state.settings;
  const pl = state.players[who] as RandomPlayer;
  const cur = state.current;
  const bracket = s.brackets[cur.bracket] as Bracket;
  const race = s.mode === 'race';
  const earned = success && !race ? bracket.points : 0;
  const attempt: RandomAttempt = {
    participant: who,
    thrower: currentRandomThrower(state),
    bracket: cur.bracket,
    target: cur.target,
    success,
    darts,
    points: earned,
    visits,
    seqs,
  };
  // Race: a finish moves you on to the next bracket; finishing the last one is the win.
  const stage = race && success ? pl.stage + 1 : pl.stage;
  const next: RandomPlayer = {
    done: pl.done + 1,
    successes: pl.successes + (success ? 1 : 0),
    points: pl.points + earned,
    stage,
    finishedRound: race && success && stage >= state.sequence.length ? state.round : pl.finishedRound,
  };
  const players = state.players.map((x, i) => (i === who ? next : x));
  const rotation = state.rotation.map((n, j) => (j === who ? n + 1 : n));
  const after: RandomCheckoutState = {
    ...state,
    players,
    rotation,
    attempts: [...state.attempts, attempt],
    pending: null,
  };

  const pos = state.pos + 1;
  if (pos < state.order.length) {
    const turn = state.order[pos] as number;
    return { ...after, pos, turn, current: deal(after, turn) };
  }
  // The round is complete.
  if (race) {
    const winners = players.flatMap((x, i) => (x.finishedRound === state.round ? [i] : []));
    if (winners.length > 0) return finishGame(after, winners.length === 1 ? (winners[0] as number) : null);
  } else if (next.done >= s.attempts) {
    const top = Math.max(...players.map((x) => x.points));
    const best = players.flatMap((x, i) => (x.points === top ? [i] : []));
    return finishGame(after, best.length === 1 ? (best[0] as number) : null);
  }
  const first = state.order[0] as number;
  const round = state.round + 1;
  const started = { ...after, pos: 0, turn: first, round };
  return { ...started, current: deal(started, first) };
}

function finishGame(state: RandomCheckoutState, winner: number | null): RandomCheckoutState {
  return { ...state, status: 'finished', pending: null, score: { winner } };
}

// ---- Replay ------------------------------------------------------------------------

export interface RandomCheckoutReplay {
  readonly state: RandomCheckoutState;
  readonly rejected: readonly { readonly seq: number; readonly error: PracticeError }[];
}

export function replayRandomCheckout(log: readonly GameEvent<RandomCheckoutSettings>[]): RandomCheckoutReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A Random Checkout log must begin with a start event');
  const started = startRandomCheckout(first);
  if (!started.ok) throw new Error(`Invalid Random Checkout start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: PracticeError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyRandomCheckout(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

// ---- Hints for the UI ----------------------------------------------------------------

export interface RandomCheckoutHints {
  readonly participant: number;
  readonly thrower: string;
  readonly target: number;
  readonly bracket: Bracket;
  /** 1-based place of the bracket in the order it comes up, and how many there are. */
  readonly bracketNo: number;
  readonly bracketCount: number;
  readonly remaining: number;
  readonly darts: readonly RandomDart[];
  readonly dartsLeft: number;
  readonly locked: 'bust' | 'checkout' | null;
  readonly canSubmit: boolean;
  readonly attemptDartsLeft: number;
  /** 1-based attempt number for the player. */
  readonly attemptNo: number;
  readonly checkout: Route | null;
}

export function hintsRandomCheckout(state: RandomCheckoutState): RandomCheckoutHints | null {
  if (state.status !== 'playing') return null;
  const p = state.pending;
  const pl = state.players[state.turn] as RandomPlayer;
  const darts = p?.darts ?? [];
  const locked = p && p.status !== 'open' ? p.status : null;
  const dartsLeft = locked ? 0 : 3 - darts.length;
  const remaining = p ? p.remaining : state.current.remaining;
  const preferred = state.participants[state.turn]?.members[0]?.preferredDouble;
  return {
    participant: state.turn,
    thrower: p?.thrower ?? currentRandomThrower(state),
    target: state.current.target,
    bracket: state.settings.brackets[state.current.bracket] as Bracket,
    bracketNo: state.sequence.indexOf(state.current.bracket) + 1,
    bracketCount: state.sequence.length,
    remaining,
    darts,
    dartsLeft,
    locked,
    canSubmit: darts.length > 0,
    attemptDartsLeft: state.settings.dartsPerAttempt - state.current.used - darts.length,
    attemptNo: pl.done + 1,
    checkout:
      dartsLeft > 0
        ? bestCheckout(remaining, dartsLeft, 'double', preferred === undefined ? {} : { preferredDouble: preferred })
        : null,
  };
}

// ---- Stats --------------------------------------------------------------------------

export interface RandomCheckoutStats {
  readonly attempts: number;
  readonly successes: number;
  readonly successRate: number | null;
  readonly points: number;
  readonly averageDarts: number | null;
  /** Per bracket (in the order they come up): attempts and finishes. */
  readonly perBracket: readonly { readonly bracket: number; readonly attempts: number; readonly successes: number }[];
}

export function randomCheckoutStats(state: RandomCheckoutState): readonly RandomCheckoutStats[] {
  return state.participants.map((_, i) => {
    const mine = state.attempts.filter((a) => a.participant === i);
    const wins = mine.filter((a) => a.success);
    const pl = state.players[i] as RandomPlayer;
    return {
      attempts: mine.length,
      successes: wins.length,
      successRate: mine.length === 0 ? null : (wins.length / mine.length) * 100,
      points: pl.points,
      averageDarts: wins.length === 0 ? null : wins.reduce((n, a) => n + a.darts, 0) / wins.length,
      perBracket: state.sequence.map((bracket) => {
        const here = mine.filter((a) => a.bracket === bracket);
        return { bracket, attempts: here.length, successes: here.filter((a) => a.success).length };
      }),
    };
  });
}
