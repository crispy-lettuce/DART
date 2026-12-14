import { participantName } from '../../data/games';
import type { GameRecord } from '../../data/db';
import {
  type CricketState,
  type X01State,
  type X01Timing,
  type X01Visit,
  clockText,
  describeFormat,
  describeRules,
  label,
  x01Stats,
  x01Timing,
} from '../../engine';
import { avg } from '../game/view';

/** The darts of a visit as text: "T20 T19 D12", or the typed total. */
export function visitText(v: X01Visit): string {
  if (v.entry === 'keypad') return String(v.points);
  const shown = v.darts.filter((d) => !d.auto).map((d) => label(d.dart));
  return shown.join(' ');
}

/** What a match took, for the report: playing time (breaks left out) and the time per visit of each player. */
export function timingLines(timing: X01Timing | null, names: string[]): string[] {
  if (timing === null) return [];
  const away = timing.wall - timing.playing;
  const lines = [
    `Match time ${clockText(timing.playing)}${away >= 60_000 ? ` (${clockText(timing.wall)} on the clock)` : ''}`,
  ];
  const pace = timing.pace.flatMap((p, i) =>
    p.visits === 0 ? [] : [`${names[i] ?? '?'} ${(p.ms / p.visits / 1000).toFixed(1)}s`],
  );
  if (pace.length > 0) lines.push(`Time per visit: ${pace.join(', ')}`);
  return lines;
}

/** "Leg 2 · Chris started · JoJo won", with how long a finished leg took when the match was timed. */
export function legHeading(
  state: X01State | CricketState,
  legIndex: number,
  names: string[],
  timing: X01Timing | null = null,
): string {
  const leg = state.legs[legIndex];
  if (!leg) return '';
  const sets = 'sets' in state.settings.format;
  const parts = [
    sets ? `Set ${leg.setNo} · Leg ${leg.legNo}` : `Leg ${leg.legNo}`,
    `${names[leg.starter] ?? '?'} started`,
  ];
  parts.push(leg.winner === null ? 'in progress' : `${names[leg.winner] ?? '?'} won`);
  const took = leg.winner === null ? undefined : timing?.legs.find((t) => t.legIndex === leg.legIndex);
  if (took) parts.push(clockText(took.playing));
  return parts.join(' · ');
}

/** A plain-text report of a match, for sharing. */
export function reportText(game: GameRecord, state: X01State, title: string): string {
  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = x01Stats(state).participants;
  const timing = x01Timing(state);
  const lines: string[] = [title];
  lines.push(
    `${state.settings.startScore} · ${describeFormat(state.settings.format)} · ${describeRules(state.settings)}`,
  );
  if (state.score.winner !== null) lines.push(`Winner: ${names[state.score.winner] ?? '?'}`);
  lines.push(...timingLines(timing, names));
  lines.push('');
  names.forEach((n, i) => {
    const s = stats[i];
    lines.push(
      `${n}: average ${avg(s?.average ?? null)}, first 9 ${avg(s?.first9Average ?? null)}, checkouts ${s?.checkouts ?? 0}/${s?.attempts ?? 0}, highest ${s?.highestScore ?? '–'}`,
    );
  });
  state.legs.forEach((leg, i) => {
    lines.push('', legHeading(state, i, names, timing));
    leg.visits.forEach((v, j) => {
      lines.push(
        `${j + 1}. ${names[v.participant] ?? '?'}: ${visitText(v) || '–'}${v.bust ? ' (bust)' : ''} → ${v.endScore}${v.checkout ? ' (checkout)' : ''}`,
      );
    });
  });
  return lines.join('\n');
}
