import { useEffect, useRef, useState } from 'react';
import { db } from '../../data';
import { accountSyncer, useAccounts, useMembers } from '../../data/accounts';
import { usePlayers } from '../../data/hooks';
import type { GameRecord, MemberRecord, PlayerRecord } from '../../data/db';
import { addPlayer, cleanName } from '../../data/players';
import { type PreferredDouble, doubleLabel } from '../components/DoubleSelect';
import { IconClose, IconDown, IconUp } from '../components/Icons';
import { isBotId } from '../../engine';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { dismissToast, showToast } from '../components/toast';
import { BotSheet } from './BotSheet';
import ui from '../ui.module.css';
import styles from './SetupScreen.module.css';

export interface Seat {
  id: string;
  name: string;
  preferredDouble?: PreferredDouble;
  guest: boolean;
  /** Team number (1 to 5) when the game is played in teams. */
  team?: number;
}

/** The team a new seat joins: teams 1 and 2 in turn, so two pairs need no changes. */
export const nextTeam = (seats: readonly Seat[]): number => (seats.length % 2) + 1;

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
export function PlayerSeats({
  seats,
  setSeats,
  allowBot = false,
  teams,
}: {
  seats: Seat[];
  setSeats: (s: Seat[]) => void;
  /** Offer DartBot in the Add sheet (only for games a bot can play). */
  allowBot?: boolean;
  /** For games that can be played in teams: whether they are, and how to switch. */
  teams?: { on: boolean; set: (on: boolean) => void };
}) {
  const [adding, setAdding] = useState(false);
  // Undo can come after later changes, so it works on the seats as they are then.
  const latest = useRef(seats);
  useEffect(() => {
    latest.current = seats;
  });
  const toast = useRef<number | undefined>(undefined);
  useEffect(() => () => dismissToast(toast.current), []);
  const remove = (i: number) => {
    const gone = seats[i];
    if (!gone) return;
    setSeats(seats.filter((x) => x.id !== gone.id));
    toast.current = showToast(`${gone.name} removed`, {
      label: 'Undo',
      run: () => {
        const now = latest.current;
        if (now.some((x) => x.id === gone.id) || now.length >= MAX_SEATS) return;
        setSeats([...now.slice(0, i), gone, ...now.slice(i)]);
      },
    });
  };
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
        {teams && (
          <Segmented<'single' | 'teams'>
            label="Single players or teams"
            value={teams.on ? 'teams' : 'single'}
            onChange={(v) => {
              teams.set(v === 'teams');
              if (v === 'teams') setSeats(seats.map((x, i) => ({ ...x, team: x.team ?? (i % 2) + 1 })));
            }}
            options={[
              { value: 'single', label: 'Single players' },
              { value: 'teams', label: 'Teams' },
            ]}
          />
        )}
        <ol className={styles.seats}>
          {seats.map((s, i) => (
            <li key={s.id} className={ui.row}>
              <span className={`${ui.muted} ${styles.order}`}>{i + 1}</span>
              <span className={styles.seatName}>
                {s.name}
                {s.guest && <span className={ui.muted}>{isBotId(s.id) ? ' · bot' : ' · guest'}</span>}
              </span>
              {s.preferredDouble !== undefined && !teams?.on && (
                <span className={`${ui.muted} ${styles.pref}`}>{doubleLabel(s.preferredDouble)}</span>
              )}
              {teams?.on && (
                <select
                  className={styles.teamSelect}
                  aria-label={`Team for ${s.name}`}
                  value={s.team ?? 1}
                  onChange={(e) =>
                    setSeats(seats.map((x) => (x.id === s.id ? { ...x, team: Number(e.target.value) } : x)))
                  }
                >
                  {[1, 2, 3, 4, 5].map((t) => (
                    <option key={t} value={t}>
                      Team {t}
                    </option>
                  ))}
                </select>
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
              <button type="button" className={ui.iconButton} aria-label={`Remove ${s.name}`} onClick={() => remove(i)}>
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
          allowBot={allowBot}
          taken={new Set(seats.map((s) => s.id))}
          onAdd={(seat) => {
            if (seats.length < MAX_SEATS) setSeats([...seats, teams?.on ? { ...seat, team: nextTeam(seats) } : seat]);
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

const seatOf = (p: PlayerRecord): Seat => ({
  id: p.id,
  name: p.name,
  guest: false,
  ...(p.preferredDouble === undefined ? {} : { preferredDouble: p.preferredDouble }),
});

const problemText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function AddSheet({
  taken,
  onAdd,
  onClose,
  allowBot,
}: {
  taken: Set<string>;
  onAdd: (s: Seat) => void;
  onClose: () => void;
  allowBot: boolean;
}) {
  const players = usePlayers();
  const members = useMembers();
  const accounts = useAccounts();
  const [name, setName] = useState('');
  const [who, setWho] = useState<MemberRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [bot, setBot] = useState(false);

  // Fetch the member list fresh each time; the last one fetched shows meanwhile (or offline).
  useEffect(() => {
    void accountSyncer.refreshMembers().catch(() => {});
  }, []);

  const free = players?.filter((p) => !taken.has(p.id)) ?? [];
  const clean = cleanName(name);
  const signedIn = (accounts ?? []).some((a) => a.session);
  // Members not yet on this device as a player (people signed in here are added by "Who are you?").
  const linkedHere = new Set((players ?? []).flatMap((p) => (p.userId === undefined ? [] : [p.userId])));
  const accountsHere = new Set((accounts ?? []).map((a) => a.userId));
  const newMembers = (members ?? []).filter((m) => !linkedHere.has(m.userId) && !accountsHere.has(m.userId));

  const addMember = (m: MemberRecord, choice?: { playerId: string } | { name: string }) => {
    setBusy(true);
    setProblem('');
    void accountSyncer
      .addMember(m.userId, choice)
      .then((p) => (taken.has(p.id) ? onClose() : onAdd(seatOf(p))))
      .catch((e: unknown) => setProblem(problemText(e)))
      .finally(() => setBusy(false));
  };

  if (bot) return <BotSheet onAdd={onAdd} onBack={() => setBot(false)} />;

  if (who) {
    const unlinked = (players ?? []).filter(
      (p) => p.userId === undefined && !(accounts ?? []).some((a) => a.playerId === p.id),
    );
    return (
      <Sheet title="Who is this?" onClose={onClose}>
        <p style={{ margin: 0 }}>
          <strong style={{ overflowWrap: 'anywhere' }}>{who.email ?? 'This person'}</strong> has an account but no
          player yet. Is it one of the players here? Their matches here then count for them.
        </p>
        {unlinked.length > 0 && (
          <ul className={styles.pickList}>
            {unlinked.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={styles.pick}
                  disabled={busy}
                  onClick={() => addMember(who, { playerId: p.id })}
                >
                  <span>It&rsquo;s {p.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className={styles.field}>
          <span className={ui.label}>{unlinked.length > 0 ? 'Or a new name' : 'Their name'}</span>
          <input
            className={ui.input}
            value={name}
            maxLength={24}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {problem && (
          <p className={ui.error} role="alert">
            {problem}
          </p>
        )}
        <button type="button" className={ui.inverse} disabled={busy || !clean} onClick={() => addMember(who, { name })}>
          Save player
        </button>
        <button
          type="button"
          className={ui.button}
          onClick={() => {
            setWho(null);
            setProblem('');
          }}
        >
          Back
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="Add to game" onClose={onClose}>
      {free.length > 0 && (
        <ul className={styles.pickList} aria-label="Players">
          {free.map((p) => (
            <li key={p.id}>
              <button type="button" className={styles.pick} onClick={() => onAdd(seatOf(p))}>
                <span>{p.name}</span>
                {p.preferredDouble !== undefined && <span className={ui.muted}>{doubleLabel(p.preferredDouble)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {newMembers.length > 0 && (
        <>
          <h3 className={ui.label} style={{ margin: 0 }}>
            Other members
          </h3>
          <ul className={styles.pickList} aria-label="Other members">
            {newMembers.map((m) => (
              <li key={m.userId}>
                <button
                  type="button"
                  className={styles.pick}
                  disabled={busy}
                  onClick={() => {
                    setName('');
                    if (m.player) addMember(m);
                    else setWho(m);
                  }}
                >
                  <span style={{ overflowWrap: 'anywhere' }}>{m.player?.name ?? m.email ?? 'Member'}</span>
                  {!m.player && <span className={ui.muted}>not set up yet</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {!signedIn && (members ?? []).length === 0 && (
        <p className={ui.muted} style={{ margin: 0 }}>
          To pick from everyone with a DART account, sign someone in on this device (More → People).
        </p>
      )}
      {problem && (
        <p className={ui.error} role="alert">
          {problem}
        </p>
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
          onClick={() => void addPlayer(db, { name: clean }).then((p) => onAdd(seatOf(p)))}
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
      {allowBot && (
        <button type="button" className={ui.button} onClick={() => setBot(true)}>
          DartBot
        </button>
      )}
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
  saved: { id: string; guest: boolean; name: string; team?: number }[],
  players: { id: string; name: string; preferredDouble?: PreferredDouble | undefined }[],
): Seat[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  return saved.flatMap((seat): Seat[] => {
    const team = seat.team === undefined ? {} : { team: seat.team };
    if (seat.guest) return [{ id: seat.id, name: seat.name, guest: true, ...team }];
    const p = byId.get(seat.id);
    return p
      ? [
          {
            id: p.id,
            name: p.name,
            guest: false,
            ...(p.preferredDouble === undefined ? {} : { preferredDouble: p.preferredDouble }),
            ...team,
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
