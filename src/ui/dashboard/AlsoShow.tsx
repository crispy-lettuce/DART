import type { PlayerRecord } from '../../data/db';
import ui from '../ui.module.css';
import styles from './dashboard.module.css';

/**
 * Tick boxes for the other players to show alongside the first, up to `max`. Once `max` are
 * ticked the rest are switched off until one is unticked. Nothing is shown with nobody else saved.
 */
export function AlsoShow({
  players,
  primary,
  chosen,
  max,
  onChange,
  legend = 'Also show',
}: {
  players: readonly PlayerRecord[];
  primary: string;
  chosen: readonly string[];
  max: number;
  onChange: (ids: string[]) => void;
  legend?: string;
}) {
  const others = players.filter((p) => p.id !== primary);
  if (others.length === 0) return null;
  const full = chosen.length >= max;
  return (
    <fieldset className={styles.alsoShow}>
      <legend className={ui.label}>
        {legend} (up to {max})
      </legend>
      <div className={styles.alsoList}>
        {others.map((p) => {
          const on = chosen.includes(p.id);
          const off = full && !on;
          return (
            <label key={p.id} className={styles.alsoItem} data-off={off ? 'true' : undefined}>
              <input
                type="checkbox"
                checked={on}
                disabled={off}
                onChange={() => onChange(on ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])}
              />
              <span>
                {p.name}
                {p.archived ? ' (archived)' : ''}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
