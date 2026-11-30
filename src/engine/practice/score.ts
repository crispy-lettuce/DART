import type { GameEvent, Participant, ResolvedEvent, StartEvent } from '../core/events';
import { nextThrower, validateParticipants } from '../core/match';
import { resolve } from '../core/resolve';
import { isPossibleTotal } from '../x01/keypad';
import type { Result } from '../x01/game';
import type { FirstStarter } from '../x01/rules';
import type { PracticeError } from './game';

/**
 * Score training: type in the total of each visit, for a set number of visits. The target
 * is only a label (what you are aiming at); scoring uses the totals.
 */
export interface ScoreSettings {
  /** Visits each player has. */
  readonly visits: number;
  /** What the players are aiming at: the 20, the 19, or anything. A label only. */
  readonly target: 20 | 19 | 'any';
  readonly firstStarter: FirstStarter;
}

export type ScoreError = PracticeError | 'impossibleTotal';

export function validateScoreSettings(s: ScoreSettings, participantCount: number): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(s.visits) || s.visits < 1 || s.visits > 99) errors.push('Visits is 1 to 99');
  if (s.target !== 20 && s.target !== 19 && s.target !== 'any') errors.push('The target is 20, 19 or any');
  if (s.firstStarter.kind === 'chosen') {
    const i = s.firstStarter.index;
    if (!Number.isInteger(i) || i < 0 || i >= participantCount) errors.push('Chosen starter is not in the game');
  }
  return errors;
}

export function describeScore(s: ScoreSettings): string {
  return `Score training · ${s.visits} visits${s.target === 'any' ? '' : ` · aim at ${s.target}`}`;
}

export interface ScoreVisit {
  readonly participant: number;
  readonly thrower: string;
  /** 0-based visit number for the player. */
  readonly round: number;
  readonly total: number;
  readonly seq: number;
}

export type ScoreStatus = 'awaitingStarter' | 'playing' | 'finished' | 'abandoned';

export interface ScoreState {
  readonly kind: 'score';
  /** Rules version the game was started under (see StartEvent.rules). */
  readonly rules: number;
  readonly settings: ScoreSettings;
  readonly participants: readonly Participant[];
  readonly status: ScoreStatus;
  readonly firstStarter: number | null;
  readonly order: readonly number[];
  readonly pos: number;
  readonly turn: number;
  readonly round: number;
  readonly totals: readonly number[];
  readonly visits: readonly ScoreVisit[];
  readonly rotation: readonly number[];
  readonly score: { readonly winner: number | null };
}

const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
const fail = <E>(error: E): Result<never, E> => ({ ok: false, error });

export function startScore(e: StartEvent<ScoreSettings>): Result<ScoreState, string[]> {
  const errors = [...validateParticipants(e.participants), ...validateScoreSettings(e.settings, e.participants.length)];
  if (e.participants.some((p) => p.members.length !== 1)) errors.push('Practice games are for individual players');
  if (errors.length > 0) return fail(errors);
  const n = e.participants.length;
  const base: ScoreState = {
    kind: 'score',
    rules: e.rules ?? 1,
    settings: e.settings,
    participants: e.participants,
    status: 'awaitingStarter',
    firstStarter: null,
    order: e.participants.map((_, i) => i),
    pos: 0,
    turn: 0,
    round: 0,
    totals: e.participants.map(() => 0),
    visits: [],
    rotation: e.participants.map(() => 0),
    score: { winner: null },
  };
  const first = e.settings.firstStarter;
  if (first.kind === 'chosen') return ok(begin(base, first.index));
  if (n === 1) return ok(begin(base, 0));
  return ok(base);
}

function begin(state: ScoreState, first: number): ScoreState {
  const n = state.participants.length;
  const order = Array.from({ length: n }, (_, k) => (first + k) % n);
  return { ...state, status: 'playing', firstStarter: first, order, pos: 0, turn: first };
}

export function currentScoreThrower(state: ScoreState): string {
  const p = state.participants[state.turn];
  if (p === undefined) throw new Error('No participant for this turn');
  return nextThrower(p, state.rotation[state.turn] ?? 0);
}

export function applyScore(state: ScoreState, e: ResolvedEvent<ScoreSettings>): Result<ScoreState, ScoreError> {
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
      return ok({ ...state, status: 'abandoned' });
    case 'dart':
    case 'submit':
      return fail('notSupported');
    case 'visit': {
      if (state.status === 'finished' || state.status === 'abandoned') return fail('gameOver');
      if (state.status === 'awaitingStarter') return fail('awaitingStarter');
      if (e.throwerPlayerId !== undefined && e.throwerPlayerId !== currentScoreThrower(state))
        return fail('wrongThrower');
      if (!isPossibleTotal(e.total)) return fail('impossibleTotal');
      return ok(recordVisit(state, e.total, e.seq));
    }
  }
}

function recordVisit(state: ScoreState, total: number, seq: number): ScoreState {
  const who = state.turn;
  const visit: ScoreVisit = {
    participant: who,
    thrower: currentScoreThrower(state),
    round: state.round,
    total,
    seq,
  };
  const totals = state.totals.map((t, i) => (i === who ? t + total : t));
  const rotation = state.rotation.map((n, j) => (j === who ? n + 1 : n));
  const next: ScoreState = { ...state, totals, rotation, visits: [...state.visits, visit] };
  const pos = state.pos + 1;
  if (pos < state.order.length) return { ...next, pos, turn: state.order[pos] as number };
  // The round is complete.
  const round = state.round + 1;
  if (round < state.settings.visits) return { ...next, pos: 0, turn: state.order[0] as number, round };
  const top = Math.max(...totals);
  const best = totals.flatMap((t, i) => (t === top ? [i] : []));
  return { ...next, round, status: 'finished', score: { winner: best.length === 1 ? (best[0] as number) : null } };
}

export interface ScoreReplay {
  readonly state: ScoreState;
  readonly rejected: readonly { readonly seq: number; readonly error: ScoreError }[];
}

export function replayScore(log: readonly GameEvent<ScoreSettings>[]): ScoreReplay {
  const events = resolve(log);
  const first = events[0];
  if (first?.kind !== 'start') throw new Error('A Score training log must begin with a start event');
  const started = startScore(first);
  if (!started.ok) throw new Error(`Invalid Score training start: ${started.error.join('; ')}`);
  let state = started.value;
  const rejected: { seq: number; error: ScoreError }[] = [];
  for (const e of events.slice(1)) {
    const r = applyScore(state, e);
    if (r.ok) state = r.value;
    else rejected.push({ seq: e.seq, error: r.error });
  }
  return { state, rejected };
}

export interface ScoreStats {
  readonly visits: number;
  readonly total: number;
  /** Total ÷ visits. Null with no visits. */
  readonly average: number | null;
  readonly best: number | null;
  readonly worst: number | null;
  /** Visits of 100 or more. */
  readonly hundredPlus: number;
  readonly oneEighties: number;
}

export function scoreStats(state: ScoreState): readonly ScoreStats[] {
  return state.participants.map((_, i) => {
    const mine = state.visits.filter((v) => v.participant === i).map((v) => v.total);
    const total = mine.reduce((a, b) => a + b, 0);
    return {
      visits: mine.length,
      total,
      average: mine.length === 0 ? null : total / mine.length,
      best: mine.length === 0 ? null : Math.max(...mine),
      worst: mine.length === 0 ? null : Math.min(...mine),
      hundredPlus: mine.filter((t) => t >= 100).length,
      oneEighties: mine.filter((t) => t === 180).length,
    };
  });
}
