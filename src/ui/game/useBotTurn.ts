import { useEffect, useRef, useState } from 'react';
import type { GameInput } from '../../data/games';
import { type BotMove, type BotSpec, type Rng, createRng, parseBotId } from '../../engine';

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
 * Plays a DartBot's turn in any game it can play: one dart about every 0.7 s, then Submit, as events
 * like any player's. `thrower` is whoever's turn it is (null when the game isn't being played),
 * `inVisit` whether that turn has darts in already, and `move` the game's bot strategy. It waits while
 * `paused` (a sheet is open, or a leg summary is waiting), and `skip` throws the rest of the turn at once.
 */
export function useBotTurn<S>({
  state,
  thrower,
  inVisit,
  move,
  send,
  paused,
}: {
  state: S;
  thrower: string | null;
  inVisit: boolean;
  move: (state: S, spec: BotSpec, rng: Rng) => BotMove | null;
  send: (input: GameInput) => Promise<unknown>;
  paused: boolean;
}): { bot: { spec: BotSpec } | null; skip: () => void } {
  const rng = useRef(createRng(freshSeed()));
  const [fast, setFast] = useState(false);
  const spec = thrower === null ? null : parseBotId(thrower);
  const isBot = spec !== null;

  useEffect(() => {
    if (!isBot && fast) setFast(false);
  }, [isBot, fast]);

  useEffect(() => {
    if (spec === null || paused) return;
    const next = move(state, spec, rng.current);
    if (next === null) return;
    const delay = fast ? 0 : inVisit ? BOT_DART_MS : BOT_START_MS;
    const timer = setTimeout(() => {
      void send(next.kind === 'dart' ? { kind: 'dart', dart: next.dart } : { kind: 'submit' });
    }, delay);
    return () => clearTimeout(timer);
    // `spec` is derived from `thrower`; the effect re-runs whenever the game state changes.
  }, [state, thrower, paused, fast, send, move, inVisit]);

  return { bot: spec === null ? null : { spec }, skip: () => setFast(true) };
}
