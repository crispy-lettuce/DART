import { useState } from 'react';
import { db } from '../../data';
import { usePlayers } from '../../data/hooks';
import type { GameRecord } from '../../data/db';
import { addPlayer, cleanName } from '../../data/players';
import { type PreferredDouble, doubleLabel } from '../components/DoubleSelect';
import { IconClose, IconDown, IconUp } from '../components/Icons';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './SetupScreen.module.css';

export interface Seat {
  id: string;
  name: string;
  preferredDouble?: PreferredDouble;
  guest: boolean;
}

export const MAX_SEATS = 5;

export function randomIndex(n: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 0) % n;
}

/** A group of options with a (?) button that opens a help card. */
export function Group({ title, onHelp, children }: { title: string; onHelp: () => void; children: React.ReactNode }) {
  return (
    <section className={ui.section} aria-label={title}>
      <div className={styles.groupHead}>
        <h2 className={ui.label}>{title}</h2>
        <button type="button" className={styles.help} aria-label={`About ${title.toLowerCase()}`} onClick={onHelp}>
          ?
        </button>
      </div>
      {children}
    </section>
  );
}

export interface HelpCard {
  title: string;
  text: string[];
}

export function HelpSheet({ card: h, onClose }: { card: HelpCard; onClose: () => void }) {
  return (
    <Sheet title={h.title} onClose={onClose}>
      {h.text.map((t) => (
        <p key={t} style={{ margin: 0 }}>
          {t}
        </p>
      ))}
      <button type="button" className={ui.button} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}

/** The players of a game: add, reorder and remove. */
export function PlayerSeats({ seats, setSeats }: { seats: Seat[]; setSeats: (s: Seat[]) => void }) {
  const [adding, setAdding] = useState(false);
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= seats.length) return;
    const next = [...seats];
    [next[i], next[j]] = [next[j] as Seat, next[i] as Seat];
    setSeats(next);
  };
  return (
    <>
      <section className={ui.section} aria-labelledby="players-h">
        <h2 id="players-h" className={ui.label}>
          Players · {seats.length} of {MAX_SEATS}
        </h2>
        <ol className={styles.seats}>
          {seats.map((s, i) => (
            <li key={s.id} className={ui.row}>
              <span className={`${ui.muted} ${styles.order}`}>{i + 1}</span>
              <span className={styles.seatName}>
                {s.name}
                {s.guest && <span className={ui.muted}> · guest</span>}
              </span>
              {s.preferredDouble !== undefined && (
                <span className={`${ui.muted} ${styles.pref}`}>{doubleLabel(s.preferredDouble)}</span>
              )}
              <button
                type="button"
                className={ui.iconButton}
                aria-label={`Move ${s.name} up`}
                disabled={i === 0}
                onClick={() => move(i, -1)}
              >
                <IconUp />
              </button>
              <button
                type="button"
                className={ui.iconButton}
                aria-label={`Move ${s.name} down`}
                disabled={i === seats.length - 1}
                onClick={() => move(i, 1)}
              >
                <IconDown />
              </button>
              <button
                type="button"
                className={ui.iconButton}
                aria-label={`Remove ${s.name}`}
                onClick={() => setSeats(seats.filter((x) => x.id !== s.id))}
              >
                <IconClose />
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className={ui.button}
          disabled={seats.length >= MAX_SEATS}
          onClick={() => setAdding(true)}
        >
          + Add player or guest
        </button>
      </section>
      {adding && (
        <AddSheet
          taken={new Set(seats.map((s) => s.id))}
          onAdd={(seat) => {
            if (seats.length < MAX_SEATS) setSeats([...seats, seat]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

function AddSheet({ taken, onAdd, onClose }: { taken: Set<string>; onAdd: (s: Seat) => void; onClose: () => void }) {
  const players = usePlayers();
  const [name, setName] = useState('');
  const free = players?.filter((p) => !taken.has(p.id)) ?? [];
  const clean = cleanName(name);
  return (
    <Sheet title="Add to game" onClose={onClose}>
      {free.length > 0 && (
        <ul className={styles.pickList}>
          {free.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className={styles.pick}
                onClick={() =>
                  onAdd({
                    id: p.id,
                    name: p.name,
                    guest: false,
                    ...(p.preferredDouble === undefined ? {} : { preferredDouble: p.preferredDouble }),
                  })
                }
              >
                <span>{p.name}</span>
                {p.preferredDouble !== undefined && <span className={ui.muted}>{doubleLabel(p.preferredDouble)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className={styles.field}>
        <span className={ui.label}>New name</span>
        <input
          className={ui.input}
          value={name}
          maxLength={24}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className={styles.twoUp}>
        <button
          type="button"
          className={ui.inverse}
          disabled={!clean}
          onClick={() =>
            void addPlayer(db, { name: clean }).then((p) => onAdd({ id: p.id, name: p.name, guest: false }))
          }
        >
          Save player
        </button>
        <button
          type="button"
          className={ui.button}
          disabled={!clean}
          onClick={() => onAdd({ id: `guest-${crypto.randomUUID()}`, name: clean, guest: true })}
        >
          Guest, this game
        </button>
      </div>
      <button type="button" className={ui.button} onClick={onClose}>
        Cancel
      </button>
    </Sheet>
  );
}

/** Asked when the player starts a new match while another is in progress. */
export function InProgressSheet({
  unfinished,
  onResume,
  onStartNew,
  onCancel,
}: {
  unfinished: GameRecord[];
  onResume: () => void;
  onStartNew: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet title="Match in progress" onClose={onCancel}>
      <p style={{ margin: 0 }}>
        {unfinished.length === 1
          ? `${unfinished[0]?.summary ?? ''} is still in progress.`
          : `${unfinished.length} matches are still in progress.`}{' '}
        Resume it, or start a new match? Matches you leave stay on Home until you finish or abandon them.
      </p>
      <div className={styles.twoUp}>
        <button type="button" className={ui.primary} onClick={onResume}>
          Resume
        </button>
        <button type="button" className={ui.button} onClick={onStartNew}>
          Start new
        </button>
      </div>
      <button type="button" className={ui.button} onClick={onCancel}>
        Cancel
      </button>
    </Sheet>
  );
}

/** Players saved by the last setup, matched against the current player list. */
export function restoreSeats(
  saved: { id: string; guest: boolean; name: string }[],
  players: { id: string; name: string; preferredDouble?: PreferredDouble | undefined }[],
): Seat[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  return saved.flatMap((seat): Seat[] => {
    if (seat.guest) return [{ id: seat.id, name: seat.name, guest: true }];
    const p = byId.get(seat.id);
    return p
      ? [
          {
            id: p.id,
            name: p.name,
            guest: false,
            ...(p.preferredDouble === undefined ? {} : { preferredDouble: p.preferredDouble }),
          },
        ]
      : [];
  });
}

/** A number with − and + buttons. */
export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className={styles.stepper}>
      <span className={styles.stepLabel}>{label}</span>
      <button
        type="button"
        className={ui.button}
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        −
      </button>
      <span className={`${styles.stepValue} ${ui.num}`} aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className={ui.button}
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        +
      </button>
    </div>
  );
}
