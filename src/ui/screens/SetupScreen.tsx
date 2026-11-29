import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { STORAGE_HELP, db, withTimeout } from '../../data';
import { appendInput, createGame, listUnfinished } from '../../data/games';
import { usePlayers, useUnfinished } from '../../data/hooks';
import { addPlayer, cleanName } from '../../data/players';
import { getValue, setValue } from '../../data/settings';
import {
  type FinishRule,
  type FormatRule,
  type MatchFormat,
  type Participant,
  type StartRule,
  type X01Settings,
  START_SCORE_MAX,
  START_SCORE_MIN,
  describeFormat,
  winsNeeded,
} from '../../engine';
import { type PreferredDouble, doubleLabel } from '../components/DoubleSelect';
import { Header } from '../components/Header';
import { IconClose, IconDown, IconUp } from '../components/Icons';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './SetupScreen.module.css';

interface Seat {
  id: string;
  name: string;
  preferredDouble?: PreferredDouble;
  guest: boolean;
}

type StartPreset = '301' | '501' | '701' | 'custom';
type StarterMode = 'first' | 'random' | 'bullUp';

/** What the setup screen remembers between games (R: last-used settings per game). */
interface SavedSetup {
  seats: { id: string; guest: boolean; name: string }[];
  preset: StartPreset;
  custom: number;
  startRule: StartRule;
  finishRule: FinishRule;
  legs: FormatRule;
  sets: FormatRule | null;
  starter: StarterMode;
}

const DEFAULTS: SavedSetup = {
  seats: [],
  preset: '501',
  custom: 501,
  startRule: 'straight',
  finishRule: 'double',
  legs: { kind: 'bestOf', n: 3 },
  sets: null,
  starter: 'first',
};

const MAX_SEATS = 5;
const SAVED_KEY = 'x01.lastSetup';

function step(rule: FormatRule, dir: 1 | -1): FormatRule {
  const by = rule.kind === 'bestOf' ? 2 : 1;
  const n = Math.min(99, Math.max(1, rule.n + dir * by));
  return { ...rule, n };
}

function withKind(rule: FormatRule, kind: FormatRule['kind']): FormatRule {
  if (kind === 'bestOf' && rule.n % 2 === 0) return { kind, n: rule.n + 1 };
  return { kind, n: rule.n };
}

function explain(rule: FormatRule, unit: string): string {
  const need = winsNeeded(rule);
  return rule.kind === 'bestOf'
    ? `Best of ${rule.n}: first to ${need} ${unit}${need === 1 ? '' : 's'} wins. Best of only takes odd numbers.`
    : `First to ${rule.n} ${unit}${rule.n === 1 ? '' : 's'} wins.`;
}

function randomIndex(n: number): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return (a[0] ?? 0) % n;
}

export function SetupScreen() {
  const navigate = useNavigate();
  const players = usePlayers();
  const [loaded, setLoaded] = useState(false);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [preset, setPreset] = useState<StartPreset>(DEFAULTS.preset);
  const [custom, setCustom] = useState(DEFAULTS.custom);
  const [startRule, setStartRule] = useState<StartRule>(DEFAULTS.startRule);
  const [finishRule, setFinishRule] = useState<FinishRule>(DEFAULTS.finishRule);
  const [legs, setLegs] = useState<FormatRule>(DEFAULTS.legs);
  const [sets, setSets] = useState<FormatRule | null>(DEFAULTS.sets);
  const [starter, setStarter] = useState<StarterMode>(DEFAULTS.starter);
  const [adding, setAdding] = useState(false);
  const [help, setHelp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const unfinished = useUnfinished();
  const [asking, setAsking] = useState(false);

  // Restore the last setup once the player list has loaded.
  useEffect(() => {
    if (loaded || players === undefined) return;
    void getValue<SavedSetup>(db, SAVED_KEY).then((saved) => {
      const s = { ...DEFAULTS, ...saved };
      const byId = new Map(players.map((p) => [p.id, p]));
      setSeats(
        s.seats.flatMap((seat): Seat[] => {
          if (seat.guest) return [{ id: seat.id, name: seat.name, guest: true }];
          const p = byId.get(seat.id);
          return p ? [{ id: p.id, name: p.name, guest: false, preferredDouble: p.preferredDouble }] : [];
        }),
      );
      setPreset(s.preset);
      setCustom(s.custom);
      setStartRule(s.startRule);
      setFinishRule(s.finishRule);
      setLegs(s.legs);
      setSets(s.sets);
      setStarter(s.starter);
      setLoaded(true);
    });
  }, [players, loaded]);

  const startScore = preset === 'custom' ? custom : Number(preset);
  const customValid = Number.isInteger(custom) && custom >= START_SCORE_MIN && custom <= START_SCORE_MAX;
  const format: MatchFormat = sets ? { sets, legs } : { legs };
  const canStart = seats.length > 0 && (preset !== 'custom' || customValid) && !busy;

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= seats.length) return;
    const next = [...seats];
    [next[i], next[j]] = [next[j] as Seat, next[i] as Seat];
    setSeats(next);
  };

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setProblem('');
    try {
      const participants: Participant[] = seats.map((s) => ({
        id: s.id,
        members: [{ id: s.id, ...(s.preferredDouble === undefined ? {} : { preferredDouble: s.preferredDouble }) }],
      }));
      const settings: X01Settings = {
        startScore,
        startRule,
        finishRule,
        format,
        firstStarter: starter === 'first' ? { kind: 'chosen', index: 0 } : { kind: starter },
      };
      const names = Object.fromEntries(seats.map((s) => [s.id, s.name]));
      const game = await withTimeout(createGame(db, { settings, participants, names }), 'Saving the new game');
      if (starter === 'random' && seats.length > 1) {
        const pick = seats[randomIndex(seats.length)] as Seat;
        await withTimeout(appendInput(db, game.id, { kind: 'starter', participantId: pick.id }), 'Choosing who starts');
      }
      const saved: SavedSetup = {
        seats: seats.map((s) => ({ id: s.id, guest: s.guest, name: s.name })),
        preset,
        custom,
        startRule,
        finishRule,
        legs,
        sets,
        starter,
      };
      await withTimeout(setValue(db, SAVED_KEY, saved), 'Remembering the setup');
      void navigate(`/game/${game.id}`);
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : String(e)} ${STORAGE_HELP}`);
    } finally {
      setBusy(false);
    }
  };

  /** Asks first if a match is already in progress. Checks the database at the moment of the tap. */
  const startOrAsk = async () => {
    if (!canStart) return;
    const open = await listUnfinished(db).catch(() => []);
    if (open.length > 0) setAsking(true);
    else await start();
  };

  const first = seats[0]?.name ?? 'First player';

  return (
    <>
      <Header title="X01 match" />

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

      <Group title="Start score" onHelp={() => setHelp('start')}>
        <Segmented<StartPreset>
          label="Start score"
          value={preset}
          onChange={setPreset}
          options={[
            { value: '301', label: '301' },
            { value: '501', label: '501' },
            { value: '701', label: '701' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        {preset === 'custom' && (
          <label className={styles.inline}>
            <span>
              Custom score ({START_SCORE_MIN}–{START_SCORE_MAX})
            </span>
            <input
              className={`${ui.input} ${styles.number}`}
              type="number"
              inputMode="numeric"
              min={START_SCORE_MIN}
              max={START_SCORE_MAX}
              value={Number.isNaN(custom) ? '' : custom}
              onChange={(e) => setCustom(e.target.valueAsNumber)}
              aria-invalid={!customValid}
            />
          </label>
        )}
      </Group>

      <Group title="Start" onHelp={() => setHelp('in')}>
        <Segmented<StartRule>
          label="Start rule"
          value={startRule}
          onChange={setStartRule}
          options={[
            { value: 'straight', label: 'Straight in' },
            { value: 'double', label: 'Double in' },
            { value: 'master', label: 'Master in' },
          ]}
        />
      </Group>

      <Group title="Finish" onHelp={() => setHelp('out')}>
        <Segmented<FinishRule>
          label="Finish rule"
          value={finishRule}
          onChange={setFinishRule}
          options={[
            { value: 'double', label: 'Double out' },
            { value: 'master', label: 'Master out' },
            { value: 'straight', label: 'Straight out' },
          ]}
        />
      </Group>

      <Group title="Format" onHelp={() => setHelp('format')}>
        <FormatPicker unit="leg" rule={legs} onChange={setLegs} />
        <label className={styles.inline}>
          <span>Play in sets</span>
          <input
            type="checkbox"
            className={styles.check}
            checked={sets !== null}
            onChange={(e) => setSets(e.target.checked ? { kind: 'bestOf', n: 3 } : null)}
          />
        </label>
        {sets && <FormatPicker unit="set" rule={sets} onChange={setSets} />}
        <p className={ui.muted} style={{ margin: 0 }}>
          {sets ? `${explain(sets, 'set')} Each set: ${explain(legs, 'leg').toLowerCase()}` : explain(legs, 'leg')}
        </p>
      </Group>

      <Group title="First to throw" onHelp={() => setHelp('starter')}>
        <Segmented<StarterMode>
          label="First to throw"
          value={starter}
          onChange={setStarter}
          options={[
            { value: 'first', label: first },
            { value: 'random', label: 'Random' },
            { value: 'bullUp', label: 'Bull-up' },
          ]}
        />
      </Group>

      <div className={styles.startBar}>
        {problem && (
          <p className={ui.error} role="alert" style={{ marginBottom: 'var(--space-3)' }}>
            {problem}
          </p>
        )}
        <button
          type="button"
          className={`${ui.primary} ${styles.start}`}
          disabled={!canStart}
          onClick={() => void startOrAsk()}
        >
          {busy ? 'Starting…' : seats.length === 0 ? 'Add a player to start' : `Start · ${describeFormat(format)}`}
        </button>
      </div>

      {adding && (
        <AddSheet
          taken={new Set(seats.map((s) => s.id))}
          onAdd={(seat) => {
            setSeats((prev) => (prev.length >= MAX_SEATS ? prev : [...prev, seat]));
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
      {asking && unfinished && unfinished.length > 0 && (
        <Sheet title="Match in progress" onClose={() => setAsking(false)}>
          <p style={{ margin: 0 }}>
            {unfinished.length === 1
              ? `${unfinished[0]?.summary ?? ''} is still in progress.`
              : `${unfinished.length} matches are still in progress.`}{' '}
            Resume it, or start a new match? Matches you leave stay on Home until you finish or abandon them.
          </p>
          <div className={styles.twoUp}>
            <button
              type="button"
              className={ui.primary}
              onClick={() => void navigate(`/game/${unfinished[0]?.id ?? ''}`)}
            >
              Resume
            </button>
            <button
              type="button"
              className={ui.button}
              onClick={() => {
                setAsking(false);
                void start();
              }}
            >
              Start new
            </button>
          </div>
          <button type="button" className={ui.button} onClick={() => setAsking(false)}>
            Cancel
          </button>
        </Sheet>
      )}
      {help && <HelpSheet topic={help} onClose={() => setHelp(null)} />}
    </>
  );
}

function Group({ title, onHelp, children }: { title: string; onHelp: () => void; children: React.ReactNode }) {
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

function FormatPicker({ unit, rule, onChange }: { unit: string; rule: FormatRule; onChange: (r: FormatRule) => void }) {
  return (
    <div className={styles.format}>
      <Segmented<FormatRule['kind']>
        label={`${unit}s format`}
        value={rule.kind}
        onChange={(k) => onChange(withKind(rule, k))}
        options={[
          { value: 'bestOf', label: 'Best of' },
          { value: 'firstTo', label: 'First to' },
        ]}
      />
      <div className={styles.stepper}>
        <span className={styles.stepLabel}>{unit === 'leg' ? 'Legs' : 'Sets'}</span>
        <button
          type="button"
          className={ui.button}
          aria-label={`Fewer ${unit}s`}
          disabled={rule.n <= 1}
          onClick={() => onChange(step(rule, -1))}
        >
          −
        </button>
        <span className={`${styles.stepValue} ${ui.num}`} aria-live="polite">
          {rule.n}
        </span>
        <button
          type="button"
          className={ui.button}
          aria-label={`More ${unit}s`}
          disabled={rule.n >= 98}
          onClick={() => onChange(step(rule, 1))}
        >
          +
        </button>
      </div>
    </div>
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

const HELP: Record<string, { title: string; text: string[] }> = {
  start: {
    title: 'Start score',
    text: ['Everyone counts down from this score. The first to reach exactly zero wins the leg.'],
  },
  in: {
    title: 'Start rule',
    text: [
      'Straight in: every dart counts from the start.',
      'Double in: nothing counts until you hit a double (the bull counts as a double). That dart and the rest of the visit count.',
      'Master in: as Double in, but a treble also opens.',
    ],
  },
  out: {
    title: 'Finish rule',
    text: [
      'Double out: the last dart must be a double or the bull. Going below zero, or leaving 1, is a bust.',
      'Master out: a treble can also finish.',
      'Straight out: any dart can finish; leaving 1 is fine.',
      'A bust scores nothing and the score goes back to where the visit started.',
    ],
  },
  format: {
    title: 'Format',
    text: [
      'Best of N (odd): first to win more than half. Best of 5 means first to 3.',
      'First to N: first to win N.',
      'With sets, each set is played as legs, and sets decide the match.',
      'The player who starts changes every leg, right through the match.',
    ],
  },
  starter: {
    title: 'First to throw',
    text: [
      'Pick the first player in the list, let the app choose at random, or throw for the bull and tell the app who won.',
    ],
  },
};

function HelpSheet({ topic, onClose }: { topic: string; onClose: () => void }) {
  const h = HELP[topic];
  if (!h) return null;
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
