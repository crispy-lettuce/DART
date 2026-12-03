import {
  describeKiller,
  describeRandomCheckout,
  describeScore,
  isRoundsGame,
  describeCheckout,
  describeCricket,
  describeFormat,
  describePractice,
  describeRules,
} from '../engine';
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
  if (state.kind === 'killer') return state.players.map((p) => (p.out ? 'out' : p.lives)).join(' · ');
  if (state.kind === 'randomcheckout') {
    return state.players
      .map((p) => (state.settings.mode === 'race' ? `${p.stage}/${state.sequence.length}` : p.points))
      .join(' · ');
  }
  if (state.kind === 'score') return state.totals.join(' · ');
  if (state.kind === 'checkout121') return state.players.map((p) => p.highest ?? '–').join(' · ');
  if (state.kind !== 'x01' && state.kind !== 'cricket') {
    return state.players
      .map((p) => (isRoundsGame(state.kind) ? p.score : `${p.index}/${state.sequence.length}`))
      .join(' · ');
  }
  const sets = 'sets' in state.settings.format;
  return (sets ? state.score.sets : state.score.legs).join('–');
}

/** The game in a few words: "501" or "Tactics · Cut-throat". */
export function gameShort(game: GameRecord): string {
  if (game.type === 'x01') return String(game.settings.startScore);
  if (game.type === 'cricket') return describeCricket(game.settings);
  if (game.type === 'checkout121') return describeCheckout(game.settings);
  if (game.type === 'score') return describeScore(game.settings);
  if (game.type === 'randomcheckout') return describeRandomCheckout(game.settings);
  if (game.type === 'killer') return describeKiller(game.settings);
  return describePractice(game.type, game.settings);
}

/** "501 · First to 3 legs · Double out", or "Cricket · Standard · First to 3 legs"; remote matches say so. */
export function gameLabel(game: GameRecord): string {
  return game.remote ? `Remote · ${baseLabel(game)}` : baseLabel(game);
}

function baseLabel(game: GameRecord): string {
  if (game.type === 'x01') {
    return `${game.settings.startScore} · ${describeFormat(game.settings.format)} · ${describeRules(game.settings)}`;
  }
  if (game.type === 'cricket') return `${describeCricket(game.settings)} · ${describeFormat(game.settings.format)}`;
  if (game.type === 'checkout121') return describeCheckout(game.settings);
  if (game.type === 'score') return describeScore(game.settings);
  if (game.type === 'randomcheckout') return describeRandomCheckout(game.settings);
  if (game.type === 'killer') return describeKiller(game.settings);
  return describePractice(game.type, game.settings);
}
