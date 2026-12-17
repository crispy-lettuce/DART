import { useState } from 'react';
import type { X01Leg, X01State } from '../../engine';
import { SCORE_BANDS, describeFormat, describeRules, x01Stats } from '../../engine';
import { Heatmap, positionsFor } from '../board/Heatmap';
import { useSetting } from '../../data/hooks';
import type { DartStyle, EntryMode, Theme } from '../../data/settings';
import { Segmented } from '../components/Segmented';
import { Sheet } from '../components/Sheet';
import { GameToggles } from '../screens/MoreScreen';
import ui from '../ui.module.css';
import styles from './game.module.css';
import { avg } from './view';

/** Per-dart game shot: the finishing dart is in; confirm it, or undo it. */
export function GameShotSheet({ name, onYes, onUndo }: { name: string; onYes: () => void; onUndo: () => void }) {
  return (
    <Sheet title="Game shot?">
      <p className={ui.muted} style={{ margin: 0 }}>
        {name} checks out. Yes ends the leg.
      </p>
      <div className={styles.twoOne}>
        <button type="button" className={ui.primary} onClick={onYes}>
          Yes, game shot
        </button>
        <button type="button" className={ui.button} onClick={onUndo}>
          Undo
        </button>
      </div>
    </Sheet>
  );
}

export interface KeypadFinish {
  total: number;
  left: number;
  askGameShot: boolean;
  dartsUsed: readonly (1 | 2 | 3)[];
  askAtDoubleOnCheckout: boolean;
  /** Ask darts at a double if the answer to "Game shot?" is No (a bust). */
  askAtDoubleOnBust: boolean;
}

/**
 * Keypad total equal to the score left (P2). Step 1: "Game shot?" (skipped under
 * Straight out). Yes: darts used and darts at a double. No: a bust, which may ask
 * darts at a double.
 */
export function KeypadFinishSheet({
  name,
  finish,
  onCheckout,
  onBust,
  onCancel,
}: {
  name: string;
  finish: KeypadFinish;
  onCheckout: (darts: 1 | 2 | 3, atDouble: number | undefined) => void;
  onBust: (atDouble: number | undefined) => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState<'ask' | 'yes' | 'no'>(finish.askGameShot ? 'ask' : 'yes');
  const [darts, setDarts] = useState<1 | 2 | 3>(finish.dartsUsed[0] ?? 3);
  const [atDouble, setAtDouble] = useState(1);
  if (step === 'ask') {
    return (
      <Sheet title="Game shot?" onClose={onCancel}>
        <p className={ui.muted} style={{ margin: 0 }}>
          {name} typed {finish.total} with {finish.left} left. Yes checks out for the leg; No counts it as a bust.
        </p>
        <div className={styles.twoOne}>
          <button type="button" className={ui.primary} onClick={() => setStep('yes')}>
            Yes, game shot
          </button>
          <button
            type="button"
            className={ui.button}
            onClick={() => (finish.askAtDoubleOnBust ? setStep('no') : onBust(undefined))}
          >
            No, bust
          </button>
        </div>
      </Sheet>
    );
  }
  if (step === 'no') {
    return <AtDoubleSheet max={3} min={0} onPick={onBust} onCancel={onCancel} />;
  }
  const maxAt = darts;
  return (
    <Sheet title="Game shot" onClose={onCancel}>
      <fieldset className={styles.fieldset}>
        <legend className={ui.label}>Darts used</legend>
        <Segmented<number>
          label="Darts used"
          value={darts}
          onChange={(v) => {
            setDarts(v as 1 | 2 | 3);
            setAtDouble((a) => Math.min(a, v));
          }}
          options={[1, 2, 3].map((n) => ({
            value: n,
            label: String(n),
            disabled: !finish.dartsUsed.includes(n as 1 | 2 | 3),
          }))}
        />
      </fieldset>
      {finish.askAtDoubleOnCheckout && (
        <fieldset className={styles.fieldset}>
          <legend className={ui.label}>Darts at a double</legend>
          <Segmented<number>
            label="Darts at a double"
            value={atDouble}
            onChange={setAtDouble}
            options={[1, 2, 3].map((n) => ({ value: n, label: String(n), disabled: n > maxAt }))}
          />
        </fieldset>
      )}
      <div className={styles.twoOne}>
        <button
          type="button"
          className={ui.primary}
          onClick={() => onCheckout(darts, finish.askAtDoubleOnCheckout ? Math.min(atDouble, darts) : undefined)}
        >
          Confirm
        </button>
        <button type="button" className={ui.button} onClick={onCancel}>
          Back
        </button>
      </div>
    </Sheet>
  );
}

/** "How many darts at a double?" One tap answers and saves (R1). */
export function AtDoubleSheet({
  min,
  max,
  onPick,
  onCancel,
}: {
  min: number;
  max: number;
  onPick: (n: number) => void;
  onCancel: () => void;
}) {
  const options = Array.from({ length: max - min + 1 }, (_, i) => i + min);
  return (
    <Sheet title="Darts at a double?" onClose={onCancel}>
      <p className={ui.muted} style={{ margin: 0 }}>
        How many of this visit&rsquo;s darts were thrown at a finishing double? It keeps checkout % right.
      </p>
      <div className={styles.atDouble}>
        {options.map((n) => (
          <button key={n} type="button" className={ui.inverse} onClick={() => onPick(n)}>
            {n}
          </button>
        ))}
      </div>
      <button type="button" className={ui.button} onClick={onCancel}>
        Back
      </button>
    </Sheet>
  );
}

/** Bull-up result: who throws first. */
export function StarterSheet({ names, onPick }: { names: string[]; onPick: (i: number) => void }) {
  return (
    <Sheet title="Who won the bull-up?">
      <p className={ui.muted} style={{ margin: 0 }}>
        Each player throws one dart at the bull. Closest throws first.
      </p>
      <div className={styles.starterList}>
        {names.map((n, i) => (
          <button key={n + String(i)} type="button" className={ui.inverse} onClick={() => onPick(i)}>
            {n}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

export function SettingsSheet({
  onClose,
  onAbandon,
  game = 'x01',
}: {
  onClose: () => void;
  onAbandon: () => void;
  /** Cricket has no visit-total entry and no checkouts. */
  game?: 'x01' | 'cricket' | 'practice' | 'checkout' | 'score' | 'killer';
}) {
  const [mode, setMode] = useSetting('x01.entryMode');
  const [style, setStyle] = useSetting(
    game === 'cricket'
      ? 'cricket.dartStyle'
      : game === 'practice' || game === 'checkout' || game === 'killer'
        ? 'practice.dartStyle'
        : 'x01.dartStyle',
  );
  const [theme, setTheme] = useSetting('theme');
  const [confirming, setConfirming] = useState(false);
  return (
    <Sheet title="Settings" onClose={onClose}>
      {game === 'x01' && (
        <fieldset className={styles.fieldset}>
          <legend className={ui.label}>Entry</legend>
          <Segmented<EntryMode>
            label="Entry"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'keypad', label: 'Visit total' },
              { value: 'darts', label: 'Dart by dart' },
            ]}
          />
        </fieldset>
      )}
      {game !== 'score' && (
        <fieldset className={styles.fieldset}>
          <legend className={ui.label}>{game === 'x01' ? 'Dart by dart' : 'Entry'}</legend>
          <Segmented<DartStyle>
            label={game === 'x01' ? 'Dart by dart' : 'Entry'}
            value={style}
            onChange={setStyle}
            options={[
              {
                value: 'grid',
                label: game === 'x01' ? 'Number grid' : game === 'cricket' ? 'Marks grid' : 'Number grid',
              },
              { value: 'board', label: 'Dartboard' },
            ]}
          />
        </fieldset>
      )}
      <fieldset className={styles.fieldset}>
        <legend className={ui.label}>Theme</legend>
        <Segmented<Theme>
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: 'Auto' },
            { value: 'day', label: 'Day' },
            { value: 'night', label: 'Night' },
          ]}
        />
      </fieldset>
      {game !== 'score' && (
        <GameToggles
          checkout={game === 'x01' || game === 'checkout'}
          confirm={game === 'x01' || game === 'cricket'}
          x01={game === 'x01'}
          notable={game === 'x01' || game === 'cricket' || game === 'killer'}
          inGame
        />
      )}
      {confirming ? (
        <div className={styles.twoOne}>
          <button type="button" className={ui.primary} onClick={onAbandon}>
            Yes, abandon
          </button>
          <button type="button" className={ui.button} onClick={() => setConfirming(false)}>
            Keep playing
          </button>
        </div>
      ) : (
        <button type="button" className={ui.button} onClick={() => setConfirming(true)}>
          Abandon match
        </button>
      )}
      <button type="button" className={ui.inverse} onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}

const ROWS: [string, (s: ReturnType<typeof x01Stats>['participants'][number]) => string][] = [
  ['3-dart average', (s) => avg(s.average)],
  ['First 9 average', (s) => avg(s.first9Average)],
  ['Checkouts', (s) => (s.attempts > 0 || s.checkouts > 0 ? `${s.checkouts}/${s.attempts}` : '–')],
  ['Checkout rate', (s) => (s.checkoutRate === null ? '–' : `${s.checkoutRate.toFixed(1)}%`)],
  ['Highest score', (s) => String(s.highestScore ?? '–')],
  ['Highest finish', (s) => String(s.highestCheckout ?? '–')],
  ['Best leg', (s) => (s.bestLeg === null ? '–' : `${s.bestLeg} darts`)],
  ['Worst leg', (s) => (s.worstLeg === null ? '–' : `${s.worstLeg} darts`)],
  ['180s', (s) => String(s.bands['180'])],
  ['140+', (s) => String(s.bands['140+'] + s.bands['160+'])],
  ['100+', (s) => String(s.bands['100+'] + s.bands['120+'])],
];

/** A person's own figures in a team match: legs are a team result, so those rows are left out. */
const PERSON_ROWS = ROWS.filter(([label]) => label !== 'Best leg' && label !== 'Worst leg');

/** Stats table for a whole match, or for one leg. */
export function StatsTable({
  state,
  names,
  leg,
  people,
}: {
  state: X01State;
  names: string[];
  leg?: X01Leg;
  /** Names by player id: in a team match, adds a table of each player's own figures. */
  people?: Record<string, string>;
}) {
  const all = x01Stats(leg ? { ...state, legs: [leg] } : state);
  const stats = all.participants;
  const rows = leg ? ([['Darts', (s) => String(s.darts)], ...ROWS.slice(0, 3), ROWS[4]] as typeof ROWS) : ROWS;
  const table = (
    <table className={styles.statsTable}>
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Stat</span>
          </th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, f]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {stats.map((s, i) => (
              <td key={i}>{f(s)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  const members = state.participants.flatMap((p) => p.members.map((m) => m.id));
  if (!people || state.participants.every((p) => p.members.length < 2)) return table;
  return (
    <>
      {table}
      <h3 className={styles.peopleHeading}>Each player</h3>
      <table className={styles.statsTable} aria-label="Each player">
        <thead>
          <tr>
            <th scope="col">
              <span className="visually-hidden">Stat</span>
            </th>
            {members.map((id) => (
              <th key={id} scope="col">
                {people[id] ?? '?'}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {PERSON_ROWS.map(([label, f]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              {members.map((id) => {
                const s = all.players[id];
                return <td key={id}>{s ? f(s) : '–'}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Visits by score band (180 exactly, 160–179, … 40–59), side by side. */
export function BandsTable({ state, names }: { state: X01State; names: string[] }) {
  const stats = x01Stats(state).participants;
  return (
    <table className={styles.statsTable} aria-label="Score bands">
      <thead>
        <tr>
          <th scope="col">
            <span className="visually-hidden">Band</span>
          </th>
          {names.map((n, i) => (
            <th key={n + String(i)} scope="col">
              {n}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {SCORE_BANDS.map((b) => (
          <tr key={b}>
            <th scope="row">{b === '180' ? '180' : `${b.slice(0, -1)}–${Number(b.slice(0, -1)) + 19}`}</th>
            {stats.map((s, i) => (
              <td key={i}>{s.bands[b]}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatsSheet({
  state,
  names,
  people,
  onClose,
}: {
  state: X01State;
  names: string[];
  people?: Record<string, string>;
  onClose: () => void;
}) {
  const [page, setPage] = useState<'summary' | 'heatmap' | 'bands'>('summary');
  const anyPositions = names.some((_, i) => positionsFor(state, i).length > 0);
  return (
    <Sheet title="Match stats" onClose={onClose}>
      <p className={ui.muted} style={{ margin: 0 }}>
        {describeFormat(state.settings.format)} · {describeRules(state.settings)}
      </p>
      <Segmented<'summary' | 'heatmap' | 'bands'>
        label="Stats page"
        value={page}
        onChange={setPage}
        options={[
          { value: 'summary', label: 'Summary' },
          { value: 'heatmap', label: 'Heatmap' },
          { value: 'bands', label: 'Score bands' },
        ]}
      />
      {page === 'summary' && <StatsTable state={state} names={names} {...(people ? { people } : {})} />}
      {page === 'heatmap' &&
        (anyPositions ? (
          <Heatmap state={state} names={names} />
        ) : (
          <p style={{ margin: 0 }} data-testid="no-heatmap">
            No darts with a position yet. Enter darts on the dartboard to see where they land.
          </p>
        ))}
      {page === 'bands' && <BandsTable state={state} names={names} />}
      <button type="button" className={ui.inverse} onClick={onClose}>
        Close
      </button>
    </Sheet>
  );
}
