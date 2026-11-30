import type { Dart, NumberSegment } from './dart';

/**
 * The event log is the only source of truth for a game. Events hold only raw input;
 * bust, checkout, attempts and stats are always worked out on replay, so fixing a
 * rule later also fixes old games.
 *
 * Every event carries a sequence number, unique and increasing within a game.
 * The storage layer adds the game id; the engine doesn't need it.
 */
export interface EventMeta {
  readonly seq: number;
  /** Milliseconds since 1970, given by the caller (the engine never reads the clock). */
  readonly createdAt?: number;
}

export interface Member {
  readonly id: string;
  /** Double the player likes to finish on (1–20, or 25 for the bull). */
  readonly preferredDouble?: NumberSegment | 25;
}

/** A player, or a team of players sharing one score. A single player is a team of one. */
export interface Participant {
  readonly id: string;
  /** Throwing rotation, in setup order. */
  readonly members: readonly Member[];
}

export interface StartEvent<Settings = unknown> extends EventMeta {
  readonly kind: 'start';
  readonly settings: Settings;
  readonly participants: readonly Participant[];
  /** Seed for anything random later (DartBot). */
  readonly seed?: number;
  /**
   * Which version of the rules this game was started under. Absent means 1, the rules
   * before versions were recorded. A game is always replayed under its own version, so a
   * rule fix never changes a game that was already played.
   */
  readonly rules?: number;
}

/** The rules version new games are started under (see docs/RULES-VERIFICATION.md, "Rule versions"). */
export const RULES_VERSION = 2;

/** Who throws first in the match (bull-up or random draw result). */
export interface StarterEvent extends EventMeta {
  readonly kind: 'starter';
  readonly participantId: string;
}

/** One dart, entered with the grid or the board. */
export interface DartEvent extends EventMeta {
  readonly kind: 'dart';
  readonly dart: Dart;
  /** Who threw it. Optional: the engine knows whose turn it is and rejects a mismatch. */
  readonly throwerPlayerId?: string;
}

/** A whole visit typed on the keypad. It needs no Submit: it is complete on its own. */
export interface VisitEvent extends EventMeta {
  readonly kind: 'visit';
  readonly total: number;
  /** Darts used. Only a finishing visit can use fewer than 3; omitted means 3. */
  readonly darts?: 1 | 2 | 3;
  /** Darts thrown at a finishing double (or treble with Master out), when the app asked. */
  readonly dartsAtDouble?: number;
  /** The answer to "Game shot?" when the total equals the score left (P2). */
  readonly gameShot?: boolean;
  readonly throwerPlayerId?: string;
}

/** Ends the pending per-dart visit and passes the turn (or confirms a game shot). */
export interface SubmitEvent extends EventMeta {
  readonly kind: 'submit';
}

/** Cancels the latest dart or keypad visit, re-opening a submitted visit if needed (P10). */
export interface UndoEvent extends EventMeta {
  readonly kind: 'undo';
}

/** Replaces past darts or a past keypad visit (scoresheet edit). */
export interface CorrectionEvent extends EventMeta {
  readonly kind: 'correction';
  /** Sequence numbers of the dart or visit events being replaced. */
  readonly targets: readonly number[];
  readonly replacement:
    | { readonly darts: readonly Dart[] }
    | {
        readonly total: number;
        readonly darts?: 1 | 2 | 3;
        readonly dartsAtDouble?: number;
        readonly gameShot?: boolean;
      };
}

/** Voids every effective event after the one with this sequence number (an edit changed the outcome). */
export interface TruncateEvent extends EventMeta {
  readonly kind: 'truncate';
  readonly afterSeq: number;
}

export interface AbandonEvent extends EventMeta {
  readonly kind: 'abandon';
}

export type GameEvent<Settings = unknown> =
  | StartEvent<Settings>
  | StarterEvent
  | DartEvent
  | VisitEvent
  | SubmitEvent
  | UndoEvent
  | CorrectionEvent
  | TruncateEvent
  | AbandonEvent;

/** Events that remain after undo, correction and truncate have been applied. */
export type PlayEvent<Settings = unknown> =
  StartEvent<Settings> | StarterEvent | DartEvent | VisitEvent | SubmitEvent | AbandonEvent;

/**
 * An effective event. Events created by a correction carry the correction's seq and
 * a `part` index, so a later correction can target them again by that seq.
 */
export type ResolvedEvent<Settings = unknown> = PlayEvent<Settings> & { readonly part?: number };
