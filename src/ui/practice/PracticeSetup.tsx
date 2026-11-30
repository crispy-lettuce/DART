import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { STORAGE_HELP, db, withTimeout } from '../../data';
import { appendInput, createGame, listUnfinished } from '../../data/games';
import { usePlayers, useUnfinished } from '../../data/hooks';
import { getValue, setValue } from '../../data/settings';
import {
  type AtcRing,
  type AtcSettings,
  ALL_DOUBLES,
  type BobsSettings,
  type DoublesSettings,
  type Participant,
  type PracticeSettings,
  type PracticeType,
} from '../../engine';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import screens from '../screens/SetupScreen.module.css';
import {
  Group,
  HelpSheet,
  InProgressSheet,
  PlayerSeats,
  type Seat,
  randomIndex,
  restoreSeats,
} from '../screens/setupParts';
import styles from './practice.module.css';
import { helpCard, practiceTitle, PRACTICE_HELP } from './text';

type StarterMode = 'first' | 'random' | 'bullUp';

/** What the setup remembers between sessions of a game. */
interface Saved {
  seats: { id: string; guest: boolean; name: string }[];
  starter: StarterMode;
  ring: AtcRing;
  hitsNeeded: 1 | 2 | 3;
  moveOn: boolean;
  bull: boolean;
  which: 'all' | 'custom';
  picked: number[];
  order: 'ascending' | 'random';
  endBelowZero: boolean;
}

const DEFAULTS: Saved = {
  seats: [],
  starter: 'first',
  ring: 'any',
  hitsNeeded: 1,
  moveOn: false,
  bull: true,
  which: 'all',
  picked: [...ALL_DOUBLES],
  order: 'ascending',
  endBelowZero: true,
};

export function PracticeSetup() {
  const { game } = useParams();
  const kind = (['atc', 'doubles', 'bobs27'] as const).find((k) => k === game);
  if (!kind) {
    return (
      <>
        <Header title="Practice" back="/play/practice" />
        <section className={ui.section}>
          <p style={{ margin: 0 }}>That game isn&rsquo;t here yet.</p>
        </section>
      </>
    );
  }
  return <Setup key={kind} kind={kind} />;
}

function Setup({ kind }: { kind: PracticeType }) {
  const navigate = useNavigate();
  const players = usePlayers();
  const unfinished = useUnfinished();
  const savedKey = `practice.${kind}.lastSetup`;
  const [loaded, setLoaded] = useState(false);
  const [s, setS] = useState<Saved>(DEFAULTS);
  const [seats, setSeats] = useState<Seat[]>([]);
  const [help, setHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const set = <K extends keyof Saved>(k: K, v: Saved[K]) => setS((prev) => ({ ...prev, [k]: v }));

  // Restore the last setup once the player list has loaded.
  useEffect(() => {
    if (loaded || players === undefined) return;
    void getValue<Saved>(db, savedKey).then((saved) => {
      const merged = { ...DEFAULTS, ...saved };
      setS(merged);
      setSeats(restoreSeats(merged.seats, players));
      setLoaded(true);
    });
  }, [players, loaded, savedKey]);

  const doublesOk = kind !== 'doubles' || s.which === 'all' || s.picked.length > 0;
  const canStart = seats.length > 0 && doublesOk && !busy;
  const first = seats[0]?.name ?? 'First player';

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
      const settings: PracticeSettings =
        kind === 'atc'
          ? ({
              ring: s.ring,
              hitsNeeded: s.hitsNeeded,
              moveOn: s.moveOn,
              bull: s.bull,
              firstStarter,
            } satisfies AtcSettings)
          : kind === 'doubles'
            ? ({
                targets: s.which === 'all' ? [...ALL_DOUBLES] : [...s.picked].sort((a, b) => a - b),
                order: s.order,
                firstStarter,
              } satisfies DoublesSettings)
            : ({ endBelowZero: s.endBelowZero, firstStarter } satisfies BobsSettings);
      const names = Object.fromEntries(seats.map((x) => [x.id, x.name]));
      const created = await withTimeout(
        createGame(db, { type: kind, settings, participants, names }),
        'Saving the new game',
      );
      if (s.starter === 'random' && seats.length > 1) {
        const pick = seats[randomIndex(seats.length)] as Seat;
        await withTimeout(
          appendInput(db, created.id, { kind: 'starter', participantId: pick.id }),
          'Choosing who starts',
        );
      }
      const saved: Saved = { ...s, seats: seats.map((x) => ({ id: x.id, guest: x.guest, name: x.name })) };
      await withTimeout(setValue(db, savedKey, saved), 'Remembering the setup');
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

  const toggle = (n: number) =>
    set('picked', s.picked.includes(n) ? s.picked.filter((x) => x !== n) : [...s.picked, n]);

  return (
    <>
      <Header title={practiceTitle(kind)} back="/play/practice" />

      <Group title="About" onHelp={() => setHelp(true)}>
        <p style={{ margin: 0 }}>{PRACTICE_HELP[kind].what}</p>
      </Group>

      <PlayerSeats seats={seats} setSeats={setSeats} />

      {kind === 'atc' && (
        <>
          <Group title="Ring" onHelp={() => setHelp(true)}>
            <Segmented<AtcRing>
              label="Ring"
              value={s.ring}
              onChange={(v) => set('ring', v)}
              options={[
                { value: 'any', label: 'Any' },
                { value: 'singles', label: 'Singles' },
                { value: 'doubles', label: 'Doubles' },
                { value: 'trebles', label: 'Trebles' },
              ]}
            />
          </Group>
          <Group title="Hits needed" onHelp={() => setHelp(true)}>
            <Segmented<'1' | '2' | '3'>
              label="Hits needed"
              value={String(s.hitsNeeded) as '1' | '2' | '3'}
              onChange={(v) => set('hitsNeeded', Number(v) as 1 | 2 | 3)}
              options={[
                { value: '1', label: '1' },
                { value: '2', label: '2' },
                { value: '3', label: '3' },
              ]}
            />
          </Group>
          <section className={ui.section} aria-label="Options">
            <label className={styles.check}>
              <span>Doubles and trebles move you on</span>
              <input
                type="checkbox"
                className={styles.checkBox}
                checked={s.moveOn}
                onChange={(e) => set('moveOn', e.target.checked)}
              />
            </label>
            <label className={styles.check}>
              <span>Finish on the bull</span>
              <input
                type="checkbox"
                className={styles.checkBox}
                checked={s.bull}
                onChange={(e) => set('bull', e.target.checked)}
              />
            </label>
          </section>
        </>
      )}

      {kind === 'doubles' && (
        <>
          <Group title="Doubles" onHelp={() => setHelp(true)}>
            <Segmented<'all' | 'custom'>
              label="Doubles"
              value={s.which}
              onChange={(v) => set('which', v)}
              options={[
                { value: 'all', label: 'All 20 and bull' },
                { value: 'custom', label: 'Choose' },
              ]}
            />
            {s.which === 'custom' && (
              <div className={styles.doublesGrid} role="group" aria-label="Choose doubles">
                {ALL_DOUBLES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={styles.pick}
                    aria-pressed={s.picked.includes(n)}
                    aria-label={n === 25 ? 'Bull' : `Double ${n}`}
                    onClick={() => toggle(n)}
                  >
                    {n === 25 ? 'B' : n}
                  </button>
                ))}
              </div>
            )}
          </Group>
          <Group title="Order" onHelp={() => setHelp(true)}>
            <Segmented<'ascending' | 'random'>
              label="Order"
              value={s.order}
              onChange={(v) => set('order', v)}
              options={[
                { value: 'ascending', label: 'In order' },
                { value: 'random', label: 'Random' },
              ]}
            />
          </Group>
        </>
      )}

      {kind === 'bobs27' && (
        <section className={ui.section} aria-label="Options">
          <label className={styles.check}>
            <span>Game ends below zero</span>
            <input
              type="checkbox"
              className={styles.checkBox}
              checked={s.endBelowZero}
              onChange={(e) => set('endBelowZero', e.target.checked)}
            />
          </label>
        </section>
      )}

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
            : seats.length === 0
              ? 'Add a player to start'
              : !doublesOk
                ? 'Choose at least one double'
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
      {help && <HelpSheet card={helpCard(kind)} onClose={() => setHelp(false)} />}
    </>
  );
}
