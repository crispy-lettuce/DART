import { type X01State, replayX01 } from '../engine';
import type { DartDb, GameRecord } from './db';
import { listHistory, loadEvents, participantName } from './games';

export interface HistoryRow {
  game: GameRecord;
  state: X01State;
}

/** Every match that isn't deleted, newest first, with its replayed state. */
export async function historyRows(db: DartDb): Promise<HistoryRow[]> {
  const games = await listHistory(db);
  const rows: HistoryRow[] = [];
  for (const game of games) {
    try {
      rows.push({ game, state: replayX01(await loadEvents(db, game.id)).state });
    } catch {
      // a game whose log can't be replayed is skipped rather than breaking the list
    }
  }
  return rows;
}

export const matchNames = (game: GameRecord): string[] => game.participants.map((p) => participantName(game.names, p));

/** "Alex v Sam", or the name the user gave the match. */
export function matchTitle(game: GameRecord): string {
  return game.title ?? matchNames(game).join(' v ');
}

/** "2–1" legs (or sets, for a match played in sets), in setup order. */
export function scoreLine(state: X01State): string {
  const sets = 'sets' in state.settings.format;
  return (sets ? state.score.sets : state.score.legs).join('–');
}
