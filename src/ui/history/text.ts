import { participantName } from '../../data/games';
import type { GameRecord } from '../../data/db';
import {
  type CricketState,
  type X01State,
  type X01Visit,
  describeFormat,
  describeRules,
  label,
  x01Stats,
} from '../../engine';
import { avg } from '../game/view';

/** The darts of a visit as text: "T20 T19 D12", or the typed total. */
export function visitText(v: X01Visit): string {
  if (v.entry === 'keypad') return String(v.points);
  const shown = v.darts.filter((d) => !d.auto).map((d) => label(d.dart));
  return shown.join(' ');
}

export function legHeading(state: X01State | CricketState, legIndex: number, names: string[]): string {
  const leg = state.legs[legIndex];
  if (!leg) return '';
  const sets = 'sets' in state.settings.format;
  const parts = [
    sets ? `Set ${leg.setNo} · Leg ${leg.legNo}` : `Leg ${leg.legNo}`,
    `${names[leg.starter] ?? '?'} started`,
  ];
  parts.push(leg.winner === null ? 'in progress' : `${names[leg.winner] ?? '?'} won`);
  return parts.join(' · ');
}

/** A plain-text report of a match, for sharing. */
export function reportText(game: GameRecord, state: X01State, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = x01Stats(state).participants;
  const lines: string[] = [title];
  lines.push(
    `${state.settings.startScore} · ${describeFormat(state.settings.format)} · ${describeRules(state.settings)}`,
  );
  if (state.score.winner !== null) lines.push(`Winner: ${names[state.score.winner] ?? '?'}`);
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(
      `${n}: average ${avg(s?.average ?? null)}, first 9 ${avg(s?.first9Average ?? null)}, checkouts ${s?.checkouts ?? 0}/${s?.attempts ?? 0}, highest ${s?.highestScore ?? '–'}`,
    );
  });
  state.legs.forEach((leg, i) => {
    lines.push('', legHeading(state, i, names));
    leg.visits.forEach((v, j) => {
      lines.push(
        `${j + 1}. ${names[v.participant] ?? '?'}: ${visitText(v) || '–'}${v.bust ? ' (bust)' : ''} → ${v.endScore}${v.checkout ? ' (checkout)' : ''}`,
      );
    });
  });
  return lines.join('\n');
}
