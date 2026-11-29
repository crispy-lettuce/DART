import { useState } from 'react';
import { type X01State } from '../../engine';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import { BoardArt } from './BoardArt';
import styles from './board.module.css';
import { VIEW } from './geometry';

/** The darts a participant threw that have a position (those entered on the board). */
export function positionsFor(state: X01State, participant: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const leg of state.legs)
    for (const v of leg.visits)
      if (v.participant === participant)
        for (const d of v.darts)
          if (!d.auto && d.dart.x !== undefined && d.dart.y !== undefined) out.push({ x: d.dart.x, y: d.dart.y });
  return out;
}

/** Where each player's darts landed: a spot per dart, so busy areas show up darker. Only board entries have positions. */
export function Heatmap({ state, names }: { state: X01State; names: string[] }) {
  const counts = names.map((_, i) => positionsFor(state, i).length);
  const first = Math.max(
    0,
    counts.findIndex((c) => c > 0),
  );
  const [who, setWho] = useState(first);
  const spots = positionsFor(state, who);
  if (counts.every((c) => c === 0)) return null;
  return (
    <>
      {names.length > 1 && (
        <Segmented<number>
          label="Player"
          value={who}
          onChange={setWho}
          options={names.map((n, i) => ({ value: i, label: n }))}
        />
      )}
      <svg
        className={styles.heat}
        viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
        role="img"
        aria-label={`Heatmap: where ${names[who] ?? 'the player'}'s darts landed`}
        data-testid="heatmap"
      >
        <BoardArt />
        {spots.map((p, i) => (
          <circle key={i} cx={p.x} cy={-p.y} r={9} className={styles.spot} />
        ))}
      </svg>
      <p className={ui.muted} style={{ margin: 0 }} data-testid="heatmap-count">
        {spots.length} dart{spots.length === 1 ? '' : 's'} with a position. Darts entered with the grid or the keypad
        have none.
      </p>
    </>
  );
}
