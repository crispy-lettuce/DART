import {
  type CorrectionEvent,
  type GameEvent,
  type X01Error,
  type X01Settings,
  type X01State,
  type X01Visit,
  matchShape,
  replayX01,
} from '../engine';
import type { DartDb, GameRecord } from './db';
import { loadEvents, refreshRecord } from './games';
import { x01Log } from './rules';
import { eventKey, markDirty } from './sync/outbox';

/** What a visit becomes: new darts (for a visit entered dart by dart), or a new total (for a keypad visit). */
export type Replacement = CorrectionEvent['replacement'];

export type EditPreview =
  | {
      ok: true;
      /** True if the edit changes who won a leg, set or the match, or makes later play impossible. */
      changesOutcome: boolean;
      /** The state if the edit is saved (and anything after it kept, when the outcome is unchanged). */
      after: X01State;
    }
  | { ok: false; error: X01Error };

/** The events a visit is made of that an edit replaces (not its Submit). */
function targetsOf(events: readonly GameEvent<X01Settings>[], visit: X01Visit): number[] {
  const kinds = new Map(events.map((e) => [e.seq, e.kind]));
  return [...new Set(visit.seqs)].filter((s) => {
    const k = kinds.get(s);
    return k === 'dart' || k === 'visit' || k === 'correction';
  });
}

/** Where a truncate cuts when the edit changes the outcome: just after the visit, Submit included. */
function cutAfter(events: readonly GameEvent<X01Settings>[], visit: X01Visit, correctionSeq: number): number {
  const last = visit.seqs.at(-1) ?? correctionSeq;
  const k = events.find((e) => e.seq === last)?.kind;
  return k === 'submit' ? last : correctionSeq;
}

function build(
  events: readonly GameEvent<X01Settings>[],
  visit: X01Visit,
  replacement: Replacement,
  now: number,
): { correction: CorrectionEvent; log: GameEvent<X01Settings>[] } {
  const seq = (events.at(-1)?.seq ?? 0) + 1;
  const correction: CorrectionEvent = {
    kind: 'correction',
    seq,
    createdAt: now,
    targets: targetsOf(events, visit),
    replacement,
  };
  return { correction, log: [...events, correction] };
}

/** Tries an edit without saving it. */
export function previewEdit(
  events: readonly GameEvent<X01Settings>[],
  visit: X01Visit,
  replacement: Replacement,
  now = Date.now(),
): EditPreview {
  const before = replayX01(events);
  const { correction, log } = build(events, visit, replacement, now);
  if (correction.targets.length === 0) return { ok: false, error: 'notStarted' };
  const after = replayX01(log);
  const own = after.rejected.find((r) => r.seq === correction.seq);
  if (own) return { ok: false, error: own.error };
  const changesOutcome = after.rejected.length > 0 || matchShape(after.state) !== matchShape(before.state);
  return { ok: true, changesOutcome, after: after.state };
}

export type EditResult =
  { ok: true; game: GameRecord; truncated: boolean } | { ok: false; error: X01Error | 'notFound' | 'needsConfirm' };

/**
 * Saves an edit as a correction event. If it changes the outcome, nothing is saved unless
 * `confirmed` is true; then everything after the edited visit is voided with a truncate
 * event (the events stay in the log, as the spec says, but replay skips them).
 */
export async function commitEdit(
  db: DartDb,
  gameId: string,
  visit: X01Visit,
  replacement: Replacement,
  confirmed: boolean,
  now = Date.now(),
): Promise<EditResult> {
  return db.transaction('rw', db.games, db.events, db.outbox, async (): Promise<EditResult> => {
    const game = await db.games.get(gameId);
    if (!game || game.type !== 'x01') return { ok: false, error: 'notFound' };
    const events = x01Log(await loadEvents(db, gameId));
    const preview = previewEdit(events, visit, replacement, now);
    if (!preview.ok) return preview;
    if (preview.changesOutcome && !confirmed) return { ok: false, error: 'needsConfirm' };

    const { correction } = build(events, visit, replacement, now);
    const added: GameEvent<X01Settings>[] = [correction];
    if (preview.changesOutcome) {
      added.push({
        kind: 'truncate',
        seq: correction.seq + 1,
        createdAt: now,
        afterSeq: cutAfter(events, visit, correction.seq),
      });
    }
    for (const e of added) await db.events.add({ gameId, seq: e.seq, event: e });
    const state = replayX01([...events, ...added]).state;
    const updated = refreshRecord(game, state, now);
    await db.games.put(updated);
    await markDirty(db, [
      { kind: 'game', key: gameId },
      ...added.map((e) => ({ kind: 'event' as const, key: eventKey(gameId, e.seq) })),
    ]);
    return { ok: true, game: updated, truncated: preview.changesOutcome };
  });
}
