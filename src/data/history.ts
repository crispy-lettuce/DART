import { describeCricket, describeFormat, describeRules } from '../engine';
import type { DartDb, GameRecord } from './db';
import { listHistory, loadEvents, participantName } from './games';
import { type AnyState, replayGame } from './rules';

export interface HistoryRow {
  game: GameRecord;
  state: AnyState;
}

/** Every match that isn't deleted, newest first, with its replayed state. */
export async function historyRows(db: DartDb): Promise<HistoryRow[]> {
  const games = await listHistory(db);
  const rows: HistoryRow[] = [];
  for (const game of games) {
    try {
      rows.push({ game, state: replayGame(game.type, await loadEvents(db, game.id)).state });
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
export function scoreLine(state: AnyState): string {
  const sets = 'sets' in state.settings.format;
  return (sets ? state.score.sets : state.score.legs).join('–');
}

/** The game in a few words: "501" or "Tactics · Cut-throat". */
export function gameShort(game: GameRecord): string {
  return game.type === 'x01' ? String(game.settings.startScore) : describeCricket(game.settings);
}

/** "501 · First to 3 legs · Double out", or "Cricket · Standard · First to 3 legs". */
export function gameLabel(game: GameRecord): string {
  const format = describeFormat(game.settings.format);
  return game.type === 'x01'
    ? `${game.settings.startScore} · ${format} · ${describeRules(game.settings)}`
    : `${describeCricket(game.settings)} · ${format}`;
}
