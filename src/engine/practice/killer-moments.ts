import { label } from '../core/dart';
import type { KillerState } from './killer';

/** A player became a Killer in the visit just entered, or won the status back (docs/CELEBRATIONS.md). */
export interface KillerMoment {
  readonly participant: number;
  readonly number: number;
  readonly regained: boolean;
  /** The dart that did it: "D14". */
  readonly dart: string;
}

export function latestKillerMoment(state: KillerState): KillerMoment | null {
  const v = state.visits.at(-1);
  if (!v) return null;
  const d = v.darts.find((x) => x.effect === 'becameKiller' || x.effect === 'regained');
  if (!d) return null;
  return {
    participant: v.participant,
    number: state.players[v.participant]?.number ?? 0,
    regained: d.effect === 'regained',
    dart: label(d.dart),
  };
}
