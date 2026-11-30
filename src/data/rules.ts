import {
  type CricketError,
  type CricketReplay,
  type CricketSettings,
  type CricketState,
  type GameEvent,
  type ResolvedEvent,
  type Result,
  type StartEvent,
  type X01Error,
  type X01Replay,
  type X01Settings,
  type X01State,
  applyCricket,
  applyX01,
  replayCricket,
  replayX01,
  startCricket,
  startX01,
} from '../engine';

/** Every game the app can play, and the engine for each. */
export type GameType = 'x01' | 'cricket';
export type AnyState = X01State | CricketState;
export type AnyReplay = X01Replay | CricketReplay;
export type AnySettings = X01Settings | CricketSettings;
export type RuleError = X01Error | CricketError;

type Log = readonly GameEvent<AnySettings>[];

export function replayGame(type: GameType, log: Log): AnyReplay {
  return type === 'cricket'
    ? replayCricket(log as readonly GameEvent<CricketSettings>[])
    : replayX01(log as readonly GameEvent<X01Settings>[]);
}

export function startGame(type: GameType, e: StartEvent<AnySettings>): Result<AnyState, string[]> {
  return type === 'cricket' ? startCricket(e as StartEvent<CricketSettings>) : startX01(e as StartEvent<X01Settings>);
}

export function applyGame(state: AnyState, e: ResolvedEvent<AnySettings>): Result<AnyState, RuleError> {
  return state.kind === 'cricket'
    ? applyCricket(state, e as ResolvedEvent<CricketSettings>)
    : applyX01(state, e as ResolvedEvent<X01Settings>);
}

/** "Alex 121 · Sam 87" for X01; points (or targets closed, for No score) for Cricket. */
export function summaryLine(names: string[], state: AnyState): string {
  if (state.kind === 'x01') return names.map((n, i) => `${n} ${state.remaining[i] ?? ''}`).join(' · ');
  if (state.settings.scoring === 'noscore') {
    return names
      .map((n, i) => `${n} ${(state.marks[i] ?? []).filter((m) => m >= 3).length}/${state.targets.length} closed`)
      .join(' · ');
  }
  return names.map((n, i) => `${n} ${state.points[i] ?? 0} pts`).join(' · ');
}

export const gameName = (type: GameType, settings?: AnySettings): string =>
  type === 'x01' ? 'X01' : (settings as CricketSettings | undefined)?.variant === 'tactics' ? 'Tactics' : 'Cricket';

/** The log of a match known to be X01 (its record says so), typed for the X01 engine. */
export const x01Log = (events: readonly GameEvent<AnySettings>[]): GameEvent<X01Settings>[] =>
  events as GameEvent<X01Settings>[];
