import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { STORAGE_HELP, db, withTimeout } from '../../data';
import { appendInput, createGame, listUnfinished } from '../../data/games';
import { usePlayers, useUnfinished } from '../../data/hooks';
import { getValue, setValue } from '../../data/settings';
import { type KillerSettings, type Participant, createRng, validateKillerSettings } from '../../engine';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import screens from '../screens/SetupScreen.module.css';
import {
  Group,
  type HelpCard,
  HelpSheet,
  InProgressSheet,
  PlayerSeats,
  type Seat,
  Stepper,
  randomIndex,
  restoreSeats,
} from '../screens/setupParts';
import ui from '../ui.module.css';
import styles from './practice.module.css';

type StarterMode = 'first' | 'random' | 'bullUp';
type NumberMode = 'random' | 'choose' | 'throw';

/** What the setup remembers (not the numbers: those are picked each game). */
interface Saved {
  seats: { id: string; guest: boolean; name: string }[];
  starter: StarterMode;
  numberMode: NumberMode;
  lives: number;
  /** The Custom button is chosen, so the stepper stays even on 3 or 5 lives. */
  livesCustom: boolean;
  hitsToKill: 1 | 2 | 3;
  ring: 'doubles' | 'any';
  ownNumber: 'costsLife' | 'nothing';
  loseStatus: boolean;
}

const DEFAULTS: Saved = {
  seats: [],
  starter: 'first',
  numberMode: 'random',
  lives: 3,
  livesCustom: false,
  hitsToKill: 1,
  ring: 'doubles',
  ownNumber: 'costsLife',
  loseStatus: false,
};

const SAVED_KEY = 'practice.killer.lastSetup';

const HELP: HelpCard = {
  title: 'Killer',
  text: [
    'What is it: each player owns a number. Hit your own number to become a Killer, then hit the other players’ numbers to take their lives.',
    'How to play: three darts a visit. Doubles only by default: a double on a number is one hit (any ring counts a single as 1, a double 2 and a treble 3). A Killer takes a life for each hit on an opponent’s number. Hitting your own number as a Killer can cost a life. Hits beyond what you need to become a Killer are thrown away.',
    'How to win: be the last player with lives. A player on no lives is out at once, and the game ends as soon as one player is left.',
    'Numbers: drawn at random, chosen by each player, or each player throws one dart (with their weaker hand) and you enter the number it hit. Every number is different.',
  ],
};

/** The first n numbers of a seeded shuffle of 1 to 20. */
function draw(n: number, seed: number): number[] {
  const nums = Array.from({ length: 20 }, (_, i) => i + 1);
  const rng = createRng(seed);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [nums[i], nums[j]] = [nums[j] as number, nums[i] as number];
  }
  return nums.slice(0, n);
}

const newSeed = (): number => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] ?? 1;
};

export function KillerSetup() {
  const navigate = useNavigate();
  const players = usePlayers();
  const unfinished = useUnfinished();
  const [loaded, setLoaded] = useState(false);
  const [s, setS] = useState<Saved>(DEFAULTS);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [seed, setSeed] = useState(newSeed);
  /** Numbers picked by hand, by seat id. */
  const [picked, setPicked] = useState<Record<string, number | undefined>>({});
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const set = <K extends keyof Saved>(k: K, v: Saved[K]) => setS((prev) => ({ ...prev, [k]: v }));

  useEffect(() => {
    if (loaded || players === undefined) return;
    void getValue<Saved>(db, SAVED_KEY).then((saved) => {
      const merged = { ...DEFAULTS, ...saved };
      setS(merged);
      setSeats(restoreSeats(merged.seats, players));
      setLoaded(true);
    });
  }, [players, loaded]);

  const drawn = draw(seats.length, seed);
  const numbers = seats.map((x, i) => (s.numberMode === 'random' ? drawn[i] : picked[x.id]));
  const taken = (own: string) =>
    new Set(seats.flatMap((x) => (x.id === own || picked[x.id] === undefined ? [] : [picked[x.id] as number])));
  const numbersOk = numbers.every((n) => n !== undefined);
  const canStart = seats.length >= 2 && numbersOk && !busy;
  const first = seats[0]?.name ?? 'First player';

  if (!loaded) return <Header title="Killer" back="/play" />;

  const start = async () => {
    if (!canStart) return;
    setBusy(true);
    setProblem('');
    try {
      const participants: Participant[] = seats.map((x) => ({
        id: x.id,
        members: [{ id: x.id, ...(x.preferredDouble === undefined ? {} : { preferredDouble: x.preferredDouble }) }],
      }));
      const firstStarter = s.starter === 'first' ? ({ kind: 'chosen', index: 0 } as const) : { kind: s.starter };
      const settings: KillerSettings = {
        numbers: numbers,
        lives: s.lives,
        hitsToKill: s.hitsToKill,
        ring: s.ring,
        ownNumber: s.ownNumber,
        loseStatus: s.loseStatus,
        firstStarter,
      };
      const errors = validateKillerSettings(settings, seats.length);
      if (errors.length > 0) throw new Error(errors.join('; '));
      const names = Object.fromEntries(seats.map((x) => [x.id, x.name]));
      const created = await withTimeout(
        createGame(db, { type: 'killer', settings, participants, names }),
        'Saving the new game',
      );
      if (s.starter === 'random') {
        const pick = seats[randomIndex(seats.length)] as Seat;
        await withTimeout(
          appendInput(db, created.id, { kind: 'starter', participantId: pick.id }),
          'Choosing who starts',
        );
      }
      const saved: Saved = { ...s, seats: seats.map((x) => ({ id: x.id, guest: x.guest, name: x.name })) };
      await withTimeout(setValue(db, SAVED_KEY, saved), 'Remembering the setup');
      void navigate(`/game/${created.id}`);
    } catch (e) {
      setProblem(`${e instanceof Error ? e.message : String(e)} ${STORAGE_HELP}`);
    } finally {
      setBusy(false);
    }
  };

  const startOrAsk = async () => {
    if (!canStart) return;
    const open = await listUnfinished(db).catch(() => []);
    if (open.length > 0) setAsking(true);
    else await start();
  };

  return (
    <>
      <Header title="Killer" back="/play" />

      <Group title="About" onHelp={() => setHelp(true)}>
        <p style={{ margin: 0 }}>
          Own a number. Hit it to become a Killer, then take the other players&rsquo; lives. Last one standing wins.
        </p>
      </Group>

      <PlayerSeats seats={seats} setSeats={setSeats} />
      {seats.length < 2 && (
        <p className={ui.muted} style={{ margin: '0 var(--gutter)' }}>
          Killer needs 2 to 5 players.
        </p>
      )}

      <Group title="Numbers" onHelp={() => setHelp(true)}>
        <Segmented<NumberMode>
          label="Numbers"
          value={s.numberMode}
          onChange={(v) => set('numberMode', v)}
          options={[
            { value: 'random', label: 'Random' },
            { value: 'choose', label: 'Choose' },
            { value: 'throw', label: 'Throw a dart' },
          ]}
        />
        {s.numberMode === 'random' ? (
          <>
            <ul className={styles.chips} aria-label="Numbers drawn">
              {seats.map((x, i) => (
                <li key={x.id} className={styles.chip}>
                  {x.name} {drawn[i]}
                </li>
              ))}
            </ul>
            <button type="button" className={ui.button} onClick={() => setSeed(newSeed())}>
              Shuffle
            </button>
          </>
        ) : (
          <>
            <p className={ui.muted} style={{ margin: 0 }}>
              {s.numberMode === 'throw'
                ? 'Each player throws one dart with their weaker hand. Enter the number it hit.'
                : 'Each player picks a number.'}
            </p>
            {seats.map((x) => (
              <label key={x.id} className={screens.inline}>
                <span>{x.name}</span>
                <select
                  className={ui.input}
                  value={picked[x.id] ?? ''}
                  aria-label={`Number for ${x.name}`}
                  onChange={(e) =>
                    setPicked((p) => ({ ...p, [x.id]: e.target.value === '' ? undefined : Number(e.target.value) }))
                  }
                >
                  <option value="">Choose…</option>
                  {Array.from({ length: 20 }, (_, i) => i + 1)
                    .filter((n) => !taken(x.id).has(n))
                    .map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                </select>
              </label>
            ))}
          </>
        )}
      </Group>

      <Group title="Lives" onHelp={() => setHelp(true)}>
        <Segmented<'3' | '5' | 'custom'>
          label="Lives"
          value={s.livesCustom ? 'custom' : s.lives === 5 ? '5' : '3'}
          onChange={(v) =>
            setS((prev) =>
              v === 'custom' ? { ...prev, livesCustom: true } : { ...prev, livesCustom: false, lives: Number(v) },
            )
          }
          options={[
            { value: '3', label: '3' },
            { value: '5', label: '5' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        {s.livesCustom && <Stepper label="Lives" value={s.lives} min={1} max={9} onChange={(v) => set('lives', v)} />}
      </Group>

      <Group title="Hits to become a Killer" onHelp={() => setHelp(true)}>
        <Segmented<'1' | '2' | '3'>
          label="Hits to become a Killer"
          value={String(s.hitsToKill) as '1' | '2' | '3'}
          onChange={(v) => set('hitsToKill', Number(v) as 1 | 2 | 3)}
          options={[
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
          ]}
        />
      </Group>

      <Group title="Target ring" onHelp={() => setHelp(true)}>
        <Segmented<'doubles' | 'any'>
          label="Target ring"
          value={s.ring}
          onChange={(v) => set('ring', v)}
          options={[
            { value: 'doubles', label: 'Doubles only' },
            { value: 'any', label: 'Any ring' },
          ]}
        />
      </Group>

      <Group title="Your own number as a Killer" onHelp={() => setHelp(true)}>
        <Segmented<'costsLife' | 'nothing'>
          label="Your own number as a Killer"
          value={s.ownNumber}
          onChange={(v) => set('ownNumber', v)}
          options={[
            { value: 'costsLife', label: 'Costs a life' },
            { value: 'nothing', label: 'No effect' },
          ]}
        />
        <label className={styles.check}>
          <span>Losing a life removes Killer status</span>
          <input
            type="checkbox"
            className={styles.checkBox}
            checked={s.loseStatus}
            onChange={(e) => set('loseStatus', e.target.checked)}
          />
        </label>
      </Group>

      {seats.length > 1 && (
        <Group title="First to throw" onHelp={() => setHelp(true)}>
          <Segmented<StarterMode>
            label="First to throw"
            value={s.starter}
            onChange={(v) => set('starter', v)}
            options={[
              { value: 'first', label: first },
              { value: 'random', label: 'Random' },
              { value: 'bullUp', label: 'Bull-up' },
            ]}
          />
        </Group>
      )}

      <div className={screens.startBar}>
        {problem && (
          <p className={ui.error} role="alert" style={{ marginBottom: 'var(--space-3)' }}>
            {problem}
          </p>
        )}
        <button
          type="button"
          className={`${ui.primary} ${screens.start}`}
          disabled={!canStart}
          onClick={() => void startOrAsk()}
        >
          {busy
            ? 'Starting…'
            : seats.length < 2
              ? 'Add at least 2 players'
              : !numbersOk
                ? 'Give everyone a number'
                : 'Start'}
        </button>
      </div>

      {asking && unfinished && unfinished.length > 0 && (
        <InProgressSheet
          unfinished={unfinished}
          onResume={() => void navigate(`/game/${unfinished[0]?.id ?? ''}`)}
          onStartNew={() => {
            setAsking(false);
            void start();
          }}
          onCancel={() => setAsking(false)}
        />
      )}
      {help && <HelpSheet card={HELP} onClose={() => setHelp(false)} />}
    </>
  );
}
