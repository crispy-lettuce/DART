import {
  type CricketState,
  type GameEvent,
  type X01State,
  currentCricketThrower,
  currentThrower,
  resolve,
} from '../../engine';
import { type AnySettings, replayGame } from '../rules';
import type { RemoteRole } from './client';

/**
 * The check both phones make on every event of a remote match ("phones check", docs/REMOTE.md).
 * The server only knows which device wrote an event; the rules are applied here, the same way on
 * both phones, so they always agree on the score.
 *
 * - A dart or visit counts for the player of the device that wrote it, whatever the event says,
 *   so nobody can throw for the other player; the rules then refuse it if it isn't their turn.
 * - Submit counts only from the device whose player is throwing.
 * - Undo counts only if the dart or visit it takes back is that device's own.
 * - Scoresheet edits (correction, truncate) and a second start are not used in remote play.
 *
 * An event that doesn't count is kept in its place as a no-op, so the sequence numbers stay the
 * same on both phones and on the server.
 */

/** An event that changes nothing: a correction with no targets is skipped by `resolve`. */
export function voidEvent(seq: number, createdAt?: number): GameEvent<AnySettings> {
  return {
    kind: 'correction',
    seq,
    ...(createdAt === undefined ? {} : { createdAt }),
    targets: [],
    replacement: { total: 0 },
  };
}

/** True for an event this module turned into a no-op. */
export const isVoid = (e: GameEvent<unknown>): boolean => e.kind === 'correction' && e.targets.length === 0;

export interface RemotePlayers {
  readonly host: string;
  readonly guest: string;
}

/** Who is throwing now, or null if nobody is (waiting for a starter, or the match is over). */
export function throwing(type: 'x01' | 'cricket', log: readonly GameEvent<AnySettings>[]): string | null {
  const { state } = replayGame(type, [...log]);
  if (state.status !== 'playing') return null;
  return type === 'x01' ? currentThrower(state as X01State) : currentCricketThrower(state as CricketState);
}

/**
 * The player whose dart or visit an Undo would take back: undefined if there is none, null if it
 * doesn't say (this phone's own entries before they are sent, which are then credited to it).
 */
export function undoTarget(log: readonly GameEvent<AnySettings>[]): string | null | undefined {
  const last = resolve(log).findLast((e) => e.kind === 'dart' || e.kind === 'visit');
  if (last === undefined || (last.kind !== 'dart' && last.kind !== 'visit')) return undefined;
  return last.throwerPlayerId ?? null;
}

function accepted(type: 'x01' | 'cricket', log: readonly GameEvent<AnySettings>[], e: GameEvent<AnySettings>) {
  return !replayGame(type, [...log, e]).rejected.some((r) => r.seq === e.seq);
}

/** Checks a well-formed start event: one of the two players each, nothing else. */
export function validStart(e: GameEvent<unknown>, players: RemotePlayers): boolean {
  if (e.kind !== 'start' || e.seq !== 1) return false;
  const ids = e.participants.map((p) => (p.members.length === 1 ? p.members[0]?.id : null));
  return ids.length === 2 && ids.includes(players.host) && ids.includes(players.guest);
}

/**
 * The event as it is stored on this phone: `e` as written by `author`, checked against the log
 * before it (`log`, which already holds every earlier event of this round).
 */
export function vetEvent(
  type: 'x01' | 'cricket',
  log: readonly GameEvent<AnySettings>[],
  e: GameEvent<AnySettings>,
  author: RemoteRole,
  players: RemotePlayers,
): GameEvent<AnySettings> {
  const me = players[author];
  const no = () => voidEvent(e.seq, e.createdAt);
  switch (e.kind) {
    case 'start':
      return validStart(e, players) ? e : no();
    case 'dart':
    case 'visit': {
      // The rules decide the rest; a dart they refuse is voided too, so an Undo can't land on it.
      const mine = { ...e, throwerPlayerId: me };
      return accepted(type, log, mine) ? mine : no();
    }
    case 'submit':
      return throwing(type, log) === me ? e : no();
    case 'undo':
      return undoTarget(log) === me ? e : no();
    case 'starter':
      return accepted(type, log, e) ? e : no();
    case 'abandon':
      return e;
    default:
      return no();
  }
}
