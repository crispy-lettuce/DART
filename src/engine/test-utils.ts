/** Helpers for writing engine tests as short scripts. Not used by the app. */
import { parseDart } from './core/dart';
import type { GameEvent, Participant } from './core/events';
import type { MatchFormat } from './core/match';
import { replayX01 } from './x01/game';
import type { FinishRule, StartRule, X01Settings } from './x01/rules';

type Input = GameEvent<X01Settings> extends infer E ? (E extends { seq: number } ? Omit<E, 'seq'> : never) : never;

export function players(...ids: string[]): Participant[] {
  return ids.map((id) => ({ id, members: [{ id }] }));
}

export function teams(...rosters: string[][]): Participant[] {
  return rosters.map((r) => ({ id: r.join('+'), members: r.map((id) => ({ id })) }));
}

export interface GameOptions {
  startScore?: number;
  startRule?: StartRule;
  finishRule?: FinishRule;
  format?: MatchFormat;
  participants?: Participant[];
  firstStarter?: X01Settings['firstStarter'];
}

export function settings(o: GameOptions = {}): X01Settings {
  return {
    startScore: o.startScore ?? 501,
    startRule: o.startRule ?? 'straight',
    finishRule: o.finishRule ?? 'double',
    format: o.format ?? { legs: { kind: 'bestOf', n: 1 } },
    firstStarter: o.firstStarter ?? { kind: 'chosen', index: 0 },
  };
}

/**
 * Builds an event log. Script steps: dart labels ("T20", "D12", "M"), "submit" or "/"
 * (Submit), "undo", or objects for anything else.
 */
export class Script {
  readonly log: GameEvent<X01Settings>[] = [];
  private seq = 0;

  constructor(o: GameOptions = {}) {
    this.push({ kind: 'start', settings: settings(o), participants: o.participants ?? players('A', 'B') });
  }

  push(e: Input): this {
    this.log.push({ ...e, seq: ++this.seq });
    return this;
  }

  get lastSeq(): number {
    return this.seq;
  }

  /** "T20 T20 T20 / T20 T19 D12 /" */
  darts(text: string): this {
    for (const t of text.split(/\s+/).filter(Boolean)) {
      const lower = t.toLowerCase();
      if (lower === '/' || lower === 'submit') this.push({ kind: 'submit' });
      else if (lower === 'undo') this.push({ kind: 'undo' });
      else this.push({ kind: 'dart', dart: parseDart(t) });
    }
    return this;
  }

  visit(total: number, extra: { darts?: 1 | 2 | 3; dartsAtDouble?: number; gameShot?: boolean } = {}): this {
    return this.push({ kind: 'visit', total, ...extra });
  }

  /** A visit total for each listed score, alternating players as the game goes. */
  visits(...totals: number[]): this {
    for (const t of totals) this.visit(t);
    return this;
  }

  undo(): this {
    return this.push({ kind: 'undo' });
  }

  replay() {
    return replayX01(this.log);
  }

  /** Replays and fails loudly if the engine rejected anything. */
  state() {
    const r = replayX01(this.log);
    if (r.rejected.length > 0) throw new Error(`Rejected: ${JSON.stringify(r.rejected)}`);
    return r.state;
  }
}
