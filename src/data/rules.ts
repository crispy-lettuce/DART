import {
  type CheckoutReplay,
  type CheckoutSettings,
  type CheckoutState,
  applyCheckout,
  replayCheckout,
  startCheckout,
  type AtcSettings,
  type BobsSettings,
  type DoublesSettings,
  type PracticeError,
  type PracticeReplay,
  type PracticeSettings,
  type PracticeState,
  type PracticeType,
  PRACTICE_NAMES,
  applyPractice,
  replayPractice,
  startPractice,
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
export type GameType = 'x01' | 'cricket' | PracticeType | 'checkout121';
export type AnyState = X01State | CricketState | PracticeState | CheckoutState;
export type AnyReplay = X01Replay | CricketReplay | PracticeReplay | CheckoutReplay;
export type AnySettings = X01Settings | CricketSettings | PracticeSettings | CheckoutSettings;
export type RuleError = X01Error | CricketError | PracticeError;

export const isPractice = (t: GameType): t is PracticeType => t === 'atc' || t === 'doubles' || t === 'bobs27';
export type { AtcSettings, BobsSettings, DoublesSettings, CheckoutSettings };

type Log = readonly GameEvent<AnySettings>[];

export function replayGame(type: GameType, log: Log): AnyReplay {
  if (type === 'checkout121') return replayCheckout(log as readonly GameEvent<CheckoutSettings>[]);
  if (isPractice(type)) return replayPractice(type, log as readonly GameEvent<PracticeSettings>[]);
  return type === 'cricket'
    ? replayCricket(log as readonly GameEvent<CricketSettings>[])
    : replayX01(log as readonly GameEvent<X01Settings>[]);
}

export function startGame(type: GameType, e: StartEvent<AnySettings>): Result<AnyState, string[]> {
  if (type === 'checkout121') return startCheckout(e as StartEvent<CheckoutSettings>);
  if (isPractice(type)) return startPractice(type, e as StartEvent<PracticeSettings>);
  return type === 'cricket' ? startCricket(e as StartEvent<CricketSettings>) : startX01(e as StartEvent<X01Settings>);
}

export function applyGame(state: AnyState, e: ResolvedEvent<AnySettings>): Result<AnyState, RuleError> {
  if (state.kind === 'checkout121') return applyCheckout(state, e as ResolvedEvent<CheckoutSettings>);
  if (state.kind !== 'x01' && state.kind !== 'cricket') {
    return applyPractice(state, e as ResolvedEvent<PracticeSettings>);
  }
  return state.kind === 'cricket'
    ? applyCricket(state, e as ResolvedEvent<CricketSettings>)
    : applyX01(state, e as ResolvedEvent<X01Settings>);
}

/** "Alex 121 · Sam 87" for X01; points (or targets closed, for No score) for Cricket. */
export function summaryLine(names: string[], state: AnyState): string {
  if (state.kind === 'checkout121') return names.map((n, i) => `${n} ${state.players[i]?.target ?? 0}`).join(' · ');
  if (state.kind === 'bobs27') return names.map((n, i) => `${n} ${state.players[i]?.score ?? 0}`).join(' · ');
  if (state.kind === 'atc' || state.kind === 'doubles') {
    return names.map((n, i) => `${n} ${state.players[i]?.index ?? 0}/${state.sequence.length}`).join(' · ');
  }
  if (state.kind === 'x01') return names.map((n, i) => `${n} ${state.remaining[i] ?? ''}`).join(' · ');
  if (state.settings.scoring === 'noscore') {
    return names
      .map((n, i) => `${n} ${(state.marks[i] ?? []).filter((m) => m >= 3).length}/${state.targets.length} closed`)
      .join(' · ');
  }
  return names.map((n, i) => `${n} ${state.points[i] ?? 0} pts`).join(' · ');
}

export const gameName = (type: GameType, settings?: AnySettings): string => {
  if (type === 'checkout121') return '121 Checkout';
  if (isPractice(type)) return PRACTICE_NAMES[type];
  if (type === 'x01') return 'X01';
  return (settings as CricketSettings | undefined)?.variant === 'tactics' ? 'Tactics' : 'Cricket';
};

/** The log of a match known to be X01 (its record says so), typed for the X01 engine. */
export const x01Log = (events: readonly GameEvent<AnySettings>[]): GameEvent<X01Settings>[] =>
  events as GameEvent<X01Settings>[];
