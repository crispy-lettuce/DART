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
  ANY_DOUBLE,
  DEFAULT_BRACKETS,
  type RandomCheckoutSettings,
  ANY_TREBLE,
  type CheckoutSettings,
  HALVE_IT_MAX_TARGETS,
  HALVE_IT_STANDARD,
  type HalveItSettings,
  type ShanghaiSettings,
  type SinglesSettings,
  CHECKOUT_TARGET_MAX,
  CHECKOUT_TARGET_MIN,
  type DoublesSettings,
  type Participant,
  type PracticeSettings,
  isBotId,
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
  Stepper,
  randomIndex,
  restoreSeats,
} from '../screens/setupParts';
import styles from './practice.module.css';
import { type PracticeGameId, PRACTICE_HELP, aimShort, helpCard, practiceTitle } from './text';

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
  start: number;
  dartsPerAttempt: number;
  safehouse: number | null;
  increase: number;
  attempts: number;
  rounds: 7 | 20;
  shanghaiWins: boolean;
  halveStart: number;
  halveMode: 'standard' | 'custom';
  halveTargets: number[];
  rcMode: 'points' | 'race';
  rcDarts: 3 | 6 | 9;
  rcOrder: 'easy' | 'random';
  rcAttempts: number;
  rcBrackets: { on: boolean; points: number }[];
  visitsPreset: '10' | '20' | '33' | 'custom';
  visitsCustom: number;
  aim: 20 | 19 | 'any';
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
  start: 121,
  dartsPerAttempt: 9,
  safehouse: 3,
  increase: 1,
  attempts: 10,
  rounds: 7,
  shanghaiWins: true,
  halveStart: 40,
  halveMode: 'standard',
  halveTargets: [...HALVE_IT_STANDARD],
  rcMode: 'points',
  rcDarts: 6,
  rcOrder: 'easy',
  rcAttempts: 10,
  rcBrackets: DEFAULT_BRACKETS.map((b) => ({ on: true, points: b.points })),
  visitsPreset: '20',
  visitsCustom: 20,
  aim: 20,
};

export function PracticeSetup() {
  const { game } = useParams();
  const kind = (
    ['atc', 'doubles', 'bobs27', 'singles', 'shanghai', 'halveit', 'checkout121', 'score', 'randomcheckout'] as const
  ).find((k) => k === game);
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

function Setup({ kind }: { kind: PracticeGameId }) {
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
  const startOk =
    kind !== 'checkout121' ||
    (Number.isInteger(s.start) && s.start >= CHECKOUT_TARGET_MIN && s.start <= CHECKOUT_TARGET_MAX);
  const halveTargets = s.halveMode === 'standard' ? [...HALVE_IT_STANDARD] : s.halveTargets;
  const halveOk =
    kind !== 'halveit' ||
    (halveTargets.length > 0 && Number.isInteger(s.halveStart) && s.halveStart >= 0 && s.halveStart <= 999);
  const scoreVisits = s.visitsPreset === 'custom' ? s.visitsCustom : Number(s.visitsPreset);
  const scoreOk = kind !== 'score' || (Number.isInteger(scoreVisits) && scoreVisits >= 1 && scoreVisits <= 99);
  const rcOn = s.rcBrackets.filter((b) => b.on).length;
  const rcOk = kind !== 'randomcheckout' || (rcOn > 0 && s.rcAttempts >= 1 && s.rcAttempts <= 99);
  // DartBot plays Around the Clock, Bob's 27, Shanghai and Random Checkout (docs/SPEC.md → DartBot).
  const botGame = kind === 'atc' || kind === 'bobs27' || kind === 'shanghai' || kind === 'randomcheckout';
  const botsOk = botGame || !seats.some((x) => isBotId(x.id));
  const canStart = seats.length > 0 && botsOk && doublesOk && startOk && halveOk && scoreOk && rcOk && !busy;
  const first = seats[0]?.name ?? 'First player';

  // Wait for the remembered setup, so it can't overwrite what the player has just chosen.
  if (!loaded) return <Header title={practiceTitle(kind)} back="/play/practice" />;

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
      const checkout: CheckoutSettings = {
        start: s.start,
        dartsPerAttempt: s.dartsPerAttempt,
        safehouse: s.safehouse,
        increase: s.increase,
        attempts: s.attempts,
        firstStarter,
      };
      const random: RandomCheckoutSettings = {
        brackets: DEFAULT_BRACKETS.flatMap((b, i) =>
          s.rcBrackets[i]?.on ? [{ ...b, points: s.rcBrackets[i]?.points ?? b.points }] : [],
        ),
        order: s.rcOrder,
        dartsPerAttempt: s.rcDarts,
        mode: s.rcMode,
        attempts: s.rcAttempts,
        firstStarter,
      };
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
            : kind === 'singles'
              ? ({ order: s.order, bull: s.bull, firstStarter } satisfies SinglesSettings)
              : kind === 'shanghai'
                ? ({ rounds: s.rounds, shanghaiWins: s.shanghaiWins, firstStarter } satisfies ShanghaiSettings)
                : kind === 'halveit'
                  ? ({ targets: halveTargets, start: s.halveStart, firstStarter } satisfies HalveItSettings)
                  : ({ endBelowZero: s.endBelowZero, firstStarter } satisfies BobsSettings);
      const names = Object.fromEntries(seats.map((x) => [x.id, x.name]));
      const created = await withTimeout(
        createGame(
          db,
          kind === 'checkout121'
            ? { type: kind, settings: checkout, participants, names }
            : kind === 'randomcheckout'
              ? { type: 'randomcheckout', settings: random, participants, names }
              : kind === 'score'
                ? {
                    type: 'score',
                    settings: { visits: scoreVisits, target: s.aim, firstStarter },
                    participants,
                    names,
                  }
                : { type: kind, settings, participants, names },
        ),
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

      <PlayerSeats seats={seats} setSeats={setSeats} allowBot={botGame} />
      {!botsOk && (
        <p className={ui.error} role="alert" style={{ padding: '0 var(--gutter)' }}>
          DartBot doesn&rsquo;t play this game. Remove it to start.
        </p>
      )}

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

      {kind === 'singles' && (
        <>
          <Group title="Order" onHelp={() => setHelp(true)}>
            <Segmented<'ascending' | 'random'>
              label="Order"
              value={s.order}
              onChange={(v) => set('order', v)}
              options={[
                { value: 'ascending', label: '1 to 20' },
                { value: 'random', label: 'Random' },
              ]}
            />
          </Group>
          <section className={ui.section} aria-label="Options">
            <label className={styles.check}>
              <span>Include the bull</span>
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

      {kind === 'shanghai' && (
        <>
          <Group title="Rounds" onHelp={() => setHelp(true)}>
            <Segmented<'7' | '20'>
              label="Rounds"
              value={String(s.rounds) as '7' | '20'}
              onChange={(v) => set('rounds', Number(v) as 7 | 20)}
              options={[
                { value: '7', label: '1 to 7' },
                { value: '20', label: '1 to 20' },
              ]}
            />
          </Group>
          <section className={ui.section} aria-label="Options">
            <label className={styles.check}>
              <span>A Shanghai wins outright</span>
              <input
                type="checkbox"
                className={styles.checkBox}
                checked={s.shanghaiWins}
                onChange={(e) => set('shanghaiWins', e.target.checked)}
              />
            </label>
          </section>
        </>
      )}

      {kind === 'halveit' && (
        <>
          <Group title="Targets" onHelp={() => setHelp(true)}>
            <Segmented<'standard' | 'custom'>
              label="Targets"
              value={s.halveMode}
              onChange={(v) => set('halveMode', v)}
              options={[
                { value: 'standard', label: 'Standard list' },
                { value: 'custom', label: 'Make your own' },
              ]}
            />
            <ol className={styles.chips} aria-label="Target list">
              {halveTargets.map((t, i) => (
                <li key={i}>
                  {s.halveMode === 'custom' ? (
                    <button
                      type="button"
                      className={styles.chip}
                      aria-label={`Remove ${targetName(t)}, number ${i + 1}`}
                      onClick={() =>
                        set(
                          'halveTargets',
                          s.halveTargets.filter((_, j) => j !== i),
                        )
                      }
                    >
                      {aimShort('halveit', t)} ×
                    </button>
                  ) : (
                    <span className={styles.chip}>{aimShort('halveit', t)}</span>
                  )}
                </li>
              ))}
            </ol>
            {s.halveMode === 'custom' && (
              <>
                <div className={styles.doublesGrid} role="group" aria-label="Add a target">
                  {[...Array.from({ length: 20 }, (_, i) => i + 1), ANY_DOUBLE, ANY_TREBLE, 25].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={styles.pick}
                      aria-label={`Add ${targetName(t)}`}
                      disabled={s.halveTargets.length >= HALVE_IT_MAX_TARGETS}
                      onClick={() => set('halveTargets', [...s.halveTargets, t])}
                    >
                      {t === ANY_DOUBLE ? 'Dbl' : t === ANY_TREBLE ? 'Tre' : t === 25 ? 'B' : t}
                    </button>
                  ))}
                </div>
                <p className={ui.muted} style={{ margin: 0 }}>
                  Tap to add a round. Tap a round above to take it out. Up to {HALVE_IT_MAX_TARGETS}.
                </p>
              </>
            )}
          </Group>
          <Group title="Start total" onHelp={() => setHelp(true)}>
            <label className={screens.inline}>
              <span>0–999</span>
              <input
                className={`${ui.input} ${screens.number}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={999}
                value={Number.isNaN(s.halveStart) ? '' : s.halveStart}
                aria-label="Start total"
                aria-invalid={!halveOk}
                onChange={(e) => set('halveStart', e.target.valueAsNumber)}
              />
            </label>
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

      {kind === 'randomcheckout' && (
        <>
          <Group title="Mode" onHelp={() => setHelp(true)}>
            <Segmented<'points' | 'race'>
              label="Mode"
              value={s.rcMode}
              onChange={(v) => set('rcMode', v)}
              options={[
                { value: 'points', label: 'Points' },
                { value: 'race', label: 'Race' },
              ]}
            />
          </Group>
          <Group title="Darts per attempt" onHelp={() => setHelp(true)}>
            <Segmented<'3' | '6' | '9'>
              label="Darts per attempt"
              value={String(s.rcDarts) as '3' | '6' | '9'}
              onChange={(v) => set('rcDarts', Number(v) as 3 | 6 | 9)}
              options={[
                { value: '3', label: '3' },
                { value: '6', label: '6' },
                { value: '9', label: '9' },
              ]}
            />
          </Group>
          <Group title="Brackets" onHelp={() => setHelp(true)}>
            <Segmented<'easy' | 'random'>
              label="Bracket order"
              value={s.rcOrder}
              onChange={(v) => set('rcOrder', v)}
              options={[
                { value: 'easy', label: 'Easy to hard' },
                { value: 'random', label: 'Random order' },
              ]}
            />
            {DEFAULT_BRACKETS.map((b, i) => {
              const row = s.rcBrackets[i] ?? { on: true, points: b.points };
              const range = `${b.lo}–${b.hi}`;
              const update = (next: { on: boolean; points: number }) =>
                set(
                  'rcBrackets',
                  DEFAULT_BRACKETS.map((x, j) =>
                    j === i ? next : (s.rcBrackets[j] ?? { on: true, points: x.points }),
                  ),
                );
              return (
                <div key={range} className={styles.bracketRow}>
                  <label className={styles.check}>
                    <span>{range}</span>
                    <input
                      type="checkbox"
                      className={styles.checkBox}
                      checked={row.on}
                      aria-label={`Include ${range}`}
                      onChange={(e) => update({ ...row, on: e.target.checked })}
                    />
                  </label>
                  {row.on && s.rcMode === 'points' && (
                    <Stepper
                      label={`Points ${range}`}
                      value={row.points}
                      min={1}
                      max={99}
                      onChange={(v) => update({ ...row, points: v })}
                    />
                  )}
                </div>
              );
            })}
          </Group>
          {s.rcMode === 'points' && (
            <section className={ui.section} aria-label="Attempts">
              <Stepper label="Attempts" value={s.rcAttempts} min={1} max={99} onChange={(v) => set('rcAttempts', v)} />
            </section>
          )}
        </>
      )}

      {kind === 'score' && (
        <>
          <Group title="Visits" onHelp={() => setHelp(true)}>
            <Segmented<'10' | '20' | '33' | 'custom'>
              label="Visits"
              value={s.visitsPreset}
              onChange={(v) => set('visitsPreset', v)}
              options={[
                { value: '10', label: '10' },
                { value: '20', label: '20' },
                { value: '33', label: '33' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            {s.visitsPreset === 'custom' && (
              <label className={screens.inline}>
                <span>1–99 each</span>
                <input
                  className={`${ui.input} ${screens.number}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={99}
                  value={Number.isNaN(s.visitsCustom) ? '' : s.visitsCustom}
                  aria-label="Custom visits"
                  aria-invalid={!scoreOk}
                  onChange={(e) => set('visitsCustom', e.target.valueAsNumber)}
                />
              </label>
            )}
          </Group>
          <Group title="Aim at" onHelp={() => setHelp(true)}>
            <Segmented<'20' | '19' | 'any'>
              label="Aim at"
              value={String(s.aim) as '20' | '19' | 'any'}
              onChange={(v) => set('aim', v === 'any' ? 'any' : (Number(v) as 20 | 19))}
              options={[
                { value: '20', label: '20' },
                { value: '19', label: '19' },
                { value: 'any', label: 'Anywhere' },
              ]}
            />
          </Group>
        </>
      )}

      {kind === 'checkout121' && (
        <>
          <Group title="Start score" onHelp={() => setHelp(true)}>
            <label className={screens.inline}>
              <span>
                {CHECKOUT_TARGET_MIN}–{CHECKOUT_TARGET_MAX}
              </span>
              <input
                className={`${ui.input} ${screens.number}`}
                type="number"
                inputMode="numeric"
                min={CHECKOUT_TARGET_MIN}
                max={CHECKOUT_TARGET_MAX}
                value={Number.isNaN(s.start) ? '' : s.start}
                aria-label="Start score"
                aria-invalid={!startOk}
                onChange={(e) => set('start', e.target.valueAsNumber)}
              />
            </label>
          </Group>
          <Group title="Darts per attempt" onHelp={() => setHelp(true)}>
            <Segmented<'3' | '6' | '9' | '12' | '15'>
              label="Darts per attempt"
              value={String(s.dartsPerAttempt) as '3' | '6' | '9' | '12' | '15'}
              onChange={(v) => set('dartsPerAttempt', Number(v))}
              options={[
                { value: '3', label: '3' },
                { value: '6', label: '6' },
                { value: '9', label: '9' },
                { value: '12', label: '12' },
                { value: '15', label: '15' },
              ]}
            />
          </Group>
          <Group title="Safehouse" onHelp={() => setHelp(true)}>
            <Segmented<'off' | '3' | '6' | '9'>
              label="Safehouse"
              value={s.safehouse === null ? 'off' : (String(s.safehouse) as '3' | '6' | '9')}
              onChange={(v) => set('safehouse', v === 'off' ? null : Number(v))}
              options={[
                { value: 'off', label: 'Off' },
                { value: '3', label: '3 darts' },
                { value: '6', label: '6 darts' },
                { value: '9', label: '9 darts' },
              ]}
            />
          </Group>
          <section className={ui.section} aria-label="Ladder">
            <Stepper label="Increase" value={s.increase} min={1} max={10} onChange={(v) => set('increase', v)} />
            <Stepper label="Attempts" value={s.attempts} min={1} max={99} onChange={(v) => set('attempts', v)} />
          </section>
        </>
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
                : !halveOk
                  ? 'Choose at least one target'
                  : !scoreOk
                    ? 'Visits is 1 to 99'
                    : !rcOk
                      ? 'Choose at least one bracket'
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

/** A target as a phrase, for button names. */
function targetName(t: number): string {
  if (t === ANY_DOUBLE) return 'any double';
  if (t === ANY_TREBLE) return 'any treble';
  return t === 25 ? 'the bull' : `number ${t}`;
}
