import { useEffect, useRef, useState } from 'react';
import type { GameInput } from '../../data/games';
import { type BotSpec, type X01State, botMoveX01, createRng, currentThrower, parseBotId } from '../../engine';

/** Time between a bot's darts, so each lands on screen one at a time. */
export const BOT_DART_MS = 700;
/** A little longer before its first dart, so a new turn can be seen starting. */
const BOT_START_MS = 900;

/** A random seed for a bot's throws. The throws themselves are saved as events, so a replay never needs it. */
function freshSeed(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] ?? 1;
}

/**
 * Plays a DartBot's turn in an X01 match: one dart about every 0.7 s, then Submit, as events like any
 * player's. It waits while `paused` (a sheet is open, or a leg summary is waiting to be dismissed),
 * and `skip` throws the rest of the turn at once.
 */
export function useBotTurn({
  state,
  send,
  paused,
}: {
  state: X01State;
  send: (input: GameInput) => Promise<unknown>;
  paused: boolean;
}): { bot: { spec: BotSpec } | null; skip: () => void } {
  const rng = useRef(createRng(freshSeed()));
  const [fast, setFast] = useState(false);
  const thrower = state.status === 'playing' ? currentThrower(state) : null;
  const spec = thrower === null ? null : parseBotId(thrower);
  useEffect(() => {
    if (spec === null && fast) setFast(false);
  }, [spec, fast]);

  useEffect(() => {
    if (spec === null || paused) return;
    const move = botMoveX01(state, spec, rng.current);
    if (move === null) return;
    const delay = fast ? 0 : state.pending ? BOT_DART_MS : BOT_START_MS;
    const timer = setTimeout(() => {
      void send(move.kind === 'dart' ? { kind: 'dart', dart: move.dart } : { kind: 'submit' });
    }, delay);
    return () => clearTimeout(timer);
  }, [state, spec, paused, fast, send]);

  return { bot: spec === null ? null : { spec }, skip: () => setFast(true) };
}
