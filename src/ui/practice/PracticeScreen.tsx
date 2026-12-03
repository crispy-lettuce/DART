import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { db } from '../../data';
import { type AppendError, createGame, participantName } from '../../data/games';
import { useSetting } from '../../data/hooks';
import { VIBRATE_GAME_SHOT, vibrate } from '../../device/device';
import { TABLET_QUERY, useMediaQuery } from '../../device/useMediaQuery';
import { useWakeLock } from '../../device/useWakeLock';
import {
  type Dart,
  type PracticeReplay,
  describePractice,
  hintsPractice,
  isRoundsGame,
  botMovePractice,
  currentPracticeThrower,
} from '../../engine';
import { BoardPad } from '../board/BoardPad';
import { IconBoard, IconClose, IconGrid, IconSettings, IconStats } from '../components/Icons';
import { MESSAGES } from '../game/errors';
import gameStyles from '../game/game.module.css';
import { DartPad } from '../game/pads';
import { BotTurn } from '../game/BotTurn';
import { useBotTurn } from '../game/useBotTurn';
import { DartSlots } from '../game/panels';
import { SettingsSheet, StarterSheet } from '../game/sheets';
import type { GameSession } from '../game/useGame';
import ui from '../ui.module.css';
import styles from './practice.module.css';
import { PracticeResult, PracticeStatsSheet } from './PracticeStats';
import { aimShort, aimWords, dartNote, scoringNote, suggestDart } from './text';

type SheetState = 'settings' | 'stats' | null;

export function PracticeScreen({ session }: { session: GameSession<PracticeReplay> }) {
  const { loaded, send } = session;
  const navigate = useNavigate();
  const [style, setStyle, styleLoaded] = useSetting('practice.dartStyle');
  const [autoSubmit] = useSetting('autoSubmit');
  const [vibrateOn] = useSetting('vibrate');
  const tablet = useMediaQuery(TABLET_QUERY);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [message, setMessage] = useState('');

  const { game } = loaded;
  const state = loaded.replay.state;
  const playing = state.status === 'playing';
  useWakeLock(playing);

  // A DartBot plays its own turns, one dart at a time, unless a sheet is open.
  const botTurn = useBotTurn({
    state,
    thrower: state.status === 'playing' ? currentPracticeThrower(state) : null,
    inVisit: state.pending !== null,
    move: botMovePractice,
    send,
    paused: sheet !== null,
  });

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(t);
  }, [message]);

  if (!styleLoaded) return <div className={gameStyles.phone} />;

  const names = game.participants.map((p) => participantName(game.names, p));
  const hints = hintsPractice(state);
  const fail = (e: AppendError | 'storageError') =>
    setMessage(e === 'storageError' ? 'Could not save' : (MESSAGES[e] ?? 'Not allowed'));

  const submit = async () => {
    const r = await send({ kind: 'submit' });
    if (!r.ok) fail(r.error);
  };

  const undo = async () => {
    setSheet(null);
    const r = await send({ kind: 'undo' });
    if (!r.ok) fail(r.error);
  };

  const onDart = async (d: Dart) => {
    const r = await send({ kind: 'dart', dart: d });
    if (!r.ok) return fail(r.error);
    const p = r.replay.state.pending;
    if (p?.finished) {
      if (vibrateOn) vibrate(VIBRATE_GAME_SHOT);
    } else if (p && p.darts.length === 3 && autoSubmit) {
      await submit();
    }
  };

  const rematch = async () => {
    if (
      game.type === 'x01' ||
      game.type === 'cricket' ||
      game.type === 'checkout121' ||
      game.type === 'score' ||
      game.type === 'randomcheckout' ||
      game.type === 'killer'
    )
      return;
    const g = await createGame(db, {
      type: game.type,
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

  const board = style === 'board';
  const locked = !playing || (hints?.finished ?? false) || (hints?.full ?? false);
  const missesToAdd = hints && !hints.finished && hints.darts.length > 0 ? hints.dartsLeft : 0;
  const aim = hints?.aim ?? null;
  const highlight = aim === null ? null : suggestDart(state, aim);
  const note = aim === null ? null : scoringNote(state, aim);
  const active = hints ? (names[hints.participant] ?? '') : '';
  const player = hints ? state.players[hints.participant] : undefined;

  const header = (
    <header className={gameStyles.gameHeader}>
      <div className={gameStyles.titles}>
        <span className={gameStyles.title}>{describePractice(state.kind, state.settings).split(' · ')[0]}</span>
        <span className={ui.muted}>
          {describePractice(state.kind, state.settings).split(' · ').slice(1).join(' · ') ||
            (state.participants.length > 1 ? `Round ${state.round + 1}` : 'Solo')}
        </span>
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
        const pl = state.players[i];
        const here = playing && state.turn === i;
        const target = state.sequence[pl?.index ?? 0] ?? null;
        const rounds = isRoundsGame(state.kind);
        const figure = rounds ? String(pl?.score ?? 0) : pl?.done ? '✓' : aimShort(state.kind, target);
        const sub = rounds
          ? pl?.out
            ? 'Out'
            : pl?.done
              ? 'Done'
              : `Next ${aimShort(state.kind, target)}`
          : `${pl?.index ?? 0}/${state.sequence.length} · ${pl?.darts ?? 0} darts`;
        return (
          <li
            key={n + String(i)}
            className={`${styles.player} ${here ? styles.playerActive : ''}`}
            aria-label={here ? `${n}, throwing now` : n}
            aria-current={here || undefined}
          >
            <span className={styles.playerName}>{n}</span>
            <span className={`${styles.figure} ${ui.num}`} data-testid={`figure-${i}`}>
              {figure}
            </span>
            <span className={`${styles.sub} ${ui.num}`}>{sub}</span>
          </li>
        );
      })}
    </ul>
  );

  const finishedPanel =
    playing && hints?.finished ? (
      <section className={`${styles.target} ${board ? styles.compact : ''}`} aria-label="Target">
        <span className={styles.targetLabel}>{active} has finished</span>
        <span className={styles.targetBig} data-testid="target">
          {state.kind === 'shanghai' ? 'Shanghai!' : '✓'}
        </span>
        <span className={styles.targetNote}>
          <strong>{state.kind === 'shanghai' ? 'A Shanghai wins' : `All ${state.sequence.length} done`}</strong>
          <span className={ui.muted}>Submit to confirm, or Undo</span>
        </span>
      </section>
    ) : null;

  const targetPanel =
    playing && aim !== null && player ? (
      <section className={`${styles.target} ${board ? styles.compact : ''}`} aria-label="Target">
        <span className={styles.targetLabel}>{active} is aiming at</span>
        <span className={styles.targetBig} data-testid="target">
          {aimShort(state.kind, aim)}
        </span>
        <span className={styles.targetNote}>
          <strong>{aimWords(state, aim)}</strong>
          {state.kind === 'atc' && state.settings.hitsNeeded > 1 && (
            <span className={ui.muted}>
              Hit {player.marks + 1} of {state.settings.hitsNeeded}
            </span>
          )}
          {note && <span className={ui.muted}>{note}</span>}
          {hints?.provisional !== null && hints?.provisional !== undefined && (
            <span className={ui.num}>
              This visit {hints.provisional > 0 ? '+' : '−'}
              {Math.abs(hints.provisional)}
            </span>
          )}
        </span>
      </section>
    ) : null;

  const botActive = botTurn.bot !== null && sheet === null;
  const botPanel = botTurn.bot && (
    <BotTurn name={names[state.turn] ?? 'DartBot'} darts={hints?.darts ?? []} locked={null} onSkip={botTurn.skip} />
  );

  const entry = (
    <div className={gameStyles.entry} aria-label="Entry">
      <button
        type="button"
        className={ui.iconButton}
        aria-label={board ? 'Switch to the number grid' : 'Switch to the dartboard'}
        onClick={() => setStyle(board ? 'grid' : 'board')}
      >
        {board ? <IconGrid /> : <IconBoard />}
      </button>
      <DartSlots
        darts={hints?.darts ?? []}
        locked={hints?.finished ? 'checkout' : null}
        value={(_, i) => {
          const d = hints?.darts[i];
          return d ? dartNote(state, d) : '';
        }}
      />
    </div>
  );

  const pad = board ? (
    <BoardPad
      onDart={(d) => void onDart(d)}
      onUndo={() => void undo()}
      onSubmit={() => void submit()}
      canSubmit={hints?.canSubmit ?? false}
      missesToAdd={missesToAdd}
      locked={locked}
      highlight={highlight}
      placed={hints?.darts.map((d) => d.dart) ?? []}
    />
  ) : (
    <DartPad
      onDart={(d) => void onDart(d)}
      onUndo={() => void undo()}
      onSubmit={() => void submit()}
      canSubmit={hints?.canSubmit ?? false}
      missesToAdd={missesToAdd}
      locked={locked}
      highlight={highlight}
    />
  );

  return (
    <div className={tablet ? gameStyles.tablet : gameStyles.phone}>
      {header}
      {tablet ? (
        <div className={gameStyles.tabletBody}>
          <div className={gameStyles.tabletLeft}>
            {players}
            {finishedPanel ?? targetPanel}
          </div>
          <div className={gameStyles.tabletRight}>
            {botActive ? botPanel : entry}
            {botActive ? null : pad}
          </div>
        </div>
      ) : (
        <>
          {players}
          {finishedPanel ?? targetPanel}
          {botActive ? botPanel : entry}
          {botActive ? null : pad}
        </>
      )}

      {message && (
        <div className={gameStyles.toast} role="status">
          {message}
        </div>
      )}
      {state.status === 'awaitingStarter' && (
        <StarterSheet
          names={names}
          onPick={(i) => void send({ kind: 'starter', participantId: game.participants[i]?.id ?? '' })}
        />
      )}
      {sheet === 'settings' && (
        <SettingsSheet game="practice" onClose={() => setSheet(null)} onAbandon={() => void abandon()} />
      )}
      {sheet === 'stats' && <PracticeStatsSheet state={state} names={names} onClose={() => setSheet(null)} />}
      {state.status === 'finished' && (
        <PracticeResult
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
