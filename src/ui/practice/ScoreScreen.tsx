import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { db } from '../../data';
import { type AppendError, createGame, participantName } from '../../data/games';
import { TABLET_QUERY, useMediaQuery } from '../../device/useMediaQuery';
import { useWakeLock } from '../../device/useWakeLock';
import { type ScoreReplay, describeScore, isPossibleTotal, scoreStats } from '../../engine';
import { IconClose, IconSettings, IconStats } from '../components/Icons';
import { MESSAGES } from '../game/errors';
import gameStyles from '../game/game.module.css';
import { Keypad } from '../game/pads';
import { SettingsSheet, StarterSheet } from '../game/sheets';
import type { GameSession } from '../game/useGame';
import ui from '../ui.module.css';
import styles from './practice.module.css';
import { ScoreResult, ScoreStatsSheet } from './ScoreStats';

type SheetState = 'settings' | 'stats' | null;

export function ScoreScreen({ session }: { session: GameSession<ScoreReplay> }) {
  const { loaded, send, digits, setDigits } = session;
  const navigate = useNavigate();
  const tablet = useMediaQuery(TABLET_QUERY);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [message, setMessage] = useState('');

  const { game } = loaded;
  const state = loaded.replay.state;
  const playing = state.status === 'playing';
  useWakeLock(playing);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(t);
  }, [message]);

  const names = game.participants.map((p) => participantName(game.names, p));
  const stats = scoreStats(state);
  const fail = (e: AppendError | 'storageError') =>
    setMessage(e === 'storageError' ? 'Could not save' : (MESSAGES[e] ?? 'Not allowed'));

  const undo = async () => {
    setSheet(null);
    const r = await send({ kind: 'undo' });
    if (!r.ok) fail(r.error);
  };

  const onDigit = (d: string) => {
    const next = (digits + d).replace(/^0+(?=\d)/, '');
    if (next.length > 3 || Number(next) > 180) return setMessage('180 is the most a visit can score');
    void setDigits(next);
  };

  const onKeypadUndo = () => {
    if (digits) void setDigits(digits.slice(0, -1));
    else void undo();
  };

  const onSubmit = async () => {
    if (digits === '') return setMessage('Type the visit total');
    const total = Number(digits);
    if (!isPossibleTotal(total)) return setMessage(`${total} can't be scored with three darts`);
    const r = await send({ kind: 'visit', total });
    if (!r.ok) fail(r.error);
  };

  const rematch = async () => {
    if (game.type !== 'score') return;
    const g = await createGame(db, {
      type: 'score',
      settings: game.settings,
      participants: game.participants,
      names: game.names,
    });
    void navigate(`/game/${g.id}`, { replace: true });
  };

  const abandon = async () => {
    await send({ kind: 'abandon' });
    void navigate('/');
  };

  const s = state.settings;
  const active = playing ? (names[state.turn] ?? '') : '';
  const last = state.visits.at(-1);

  const header = (
    <header className={gameStyles.gameHeader}>
      <div className={gameStyles.titles}>
        <span className={gameStyles.title}>Score training</span>
        <span className={ui.muted}>{describeScore(s).split(' · ').slice(1).join(' · ')}</span>
      </div>
      <button type="button" className={ui.iconButton} aria-label="Stats" onClick={() => setSheet('stats')}>
        <IconStats />
      </button>
      <button type="button" className={ui.iconButton} aria-label="Settings" onClick={() => setSheet('settings')}>
        <IconSettings />
      </button>
      <button type="button" className={ui.iconButton} aria-label="Leave game" onClick={() => void navigate('/')}>
        <IconClose />
      </button>
    </header>
  );

  const players = (
    <ul
      className={styles.players}
      aria-label="Players"
      style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}
    >
      {names.map((n, i) => {
        const here = playing && state.turn === i;
        const st = stats[i];
        return (
          <li
            key={n + String(i)}
            className={`${styles.player} ${here ? styles.playerActive : ''}`}
            aria-label={here ? `${n}, throwing now` : n}
            aria-current={here || undefined}
          >
            <span className={styles.playerName}>{n}</span>
            <span className={`${styles.figure} ${ui.num}`} data-testid={`figure-${i}`}>
              {state.totals[i] ?? 0}
            </span>
            <span className={`${styles.sub} ${ui.num}`}>
              avg {st?.average === null || st === undefined ? '–' : st.average.toFixed(1)} · {st?.visits ?? 0}/
              {s.visits}
            </span>
          </li>
        );
      })}
    </ul>
  );

  const panel = playing ? (
    <section className={styles.target} aria-label="Visit">
      <span className={styles.targetLabel}>
        {active} · visit {state.round + 1} of {s.visits}
      </span>
      <span className={styles.targetBig} data-testid="aim">
        {s.target === 'any' ? 'Any' : s.target}
      </span>
      <span className={styles.targetNote}>
        <strong>{s.target === 'any' ? 'Aim anywhere' : `Aim at the ${s.target}`}</strong>
        {last && (
          <span className={ui.muted}>
            Last: {names[last.participant]} {last.total}
          </span>
        )}
      </span>
    </section>
  ) : null;

  const entry = (
    <div className={gameStyles.entry} aria-label="Entry">
      <span className={`${gameStyles.entryLabel} ${message ? gameStyles.entryMessage : ''}`} role="status">
        {message || (playing ? `Visit total for ${active}` : '')}
      </span>
      <span className={`${gameStyles.digits} ${ui.num}`} data-testid="digits">
        {digits}
        <span className={gameStyles.caret} aria-hidden="true" />
      </span>
    </div>
  );

  const pad = <Keypad onDigit={onDigit} onUndo={onKeypadUndo} onSubmit={() => void onSubmit()} disabled={!playing} />;

  return (
    <div className={tablet ? gameStyles.tablet : gameStyles.phone}>
      {header}
      {tablet ? (
        <div className={gameStyles.tabletBody}>
          <div className={gameStyles.tabletLeft}>
            {players}
            {panel}
          </div>
          <div className={gameStyles.tabletRight}>
            {entry}
            {pad}
          </div>
        </div>
      ) : (
        <>
          {players}
          {panel}
          {entry}
          {pad}
        </>
      )}

      {state.status === 'awaitingStarter' && (
        <StarterSheet
          names={names}
          onPick={(i) => void send({ kind: 'starter', participantId: game.participants[i]?.id ?? '' })}
        />
      )}
      {sheet === 'settings' && (
        <SettingsSheet game="score" onClose={() => setSheet(null)} onAbandon={() => void abandon()} />
      )}
      {sheet === 'stats' && <ScoreStatsSheet state={state} names={names} onClose={() => setSheet(null)} />}
      {state.status === 'finished' && (
        <ScoreResult
          state={state}
          names={names}
          onRematch={() => void rematch()}
          onHome={() => void navigate('/')}
          onUndo={() => void undo()}
        />
      )}
    </div>
  );
}
