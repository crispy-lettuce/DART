import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { db } from '../../data';
import { type AppendError, createGame, participantName } from '../../data/games';
import { useSetting } from '../../data/hooks';
import { VIBRATE_BUST, VIBRATE_GAME_SHOT, vibrate } from '../../device/device';
import { TABLET_QUERY, useMediaQuery } from '../../device/useMediaQuery';
import { useWakeLock } from '../../device/useWakeLock';
import {
  type Dart,
  type RandomCheckoutReplay,
  describeRandomCheckout,
  hintsRandomCheckout,
  routeLabel,
  botMoveRandomCheckout,
  currentRandomThrower,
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
import { RandomResult, RandomStatsSheet, bracketLabel } from './RandomStats';
import styles from './practice.module.css';

type SheetState = 'settings' | 'stats' | null;

export function RandomCheckoutScreen({ session }: { session: GameSession<RandomCheckoutReplay> }) {
  const { loaded, send } = session;
  const navigate = useNavigate();
  const [style, setStyle, styleLoaded] = useSetting('practice.dartStyle');
  const [showCheckout] = useSetting('showCheckout');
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
    thrower: state.status === 'playing' ? currentRandomThrower(state) : null,
    inVisit: state.pending !== null,
    move: botMoveRandomCheckout,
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
  const hints = hintsRandomCheckout(state);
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
    if (p?.status === 'bust') {
      if (vibrateOn) vibrate(VIBRATE_BUST);
      setMessage('Bust');
      if (autoSubmit) await submit();
    } else if (p?.status === 'checkout') {
      if (vibrateOn) vibrate(VIBRATE_GAME_SHOT);
    } else if (p && p.darts.length === 3 && autoSubmit) {
      await submit();
    }
  };

  const rematch = async () => {
    if (game.type !== 'randomcheckout') return;
    const g = await createGame(db, {
      type: 'randomcheckout',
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
  const locked = !playing || (hints?.locked ?? null) !== null || (hints?.dartsLeft ?? 0) === 0;
  const missesToAdd = hints && !hints.locked && hints.darts.length > 0 ? hints.dartsLeft : 0;
  const active = hints ? (names[hints.participant] ?? '') : '';
  const route = showCheckout && hints?.checkout ? hints.checkout : null;
  const highlight = route?.[0] ?? null;
  const s = state.settings;
  const race = s.mode === 'race';

  const header = (
    <header className={gameStyles.gameHeader}>
      <div className={gameStyles.titles}>
        <span className={gameStyles.title}>Random Checkout</span>
        <span className={ui.muted}>{describeRandomCheckout(s).split(' · ').slice(1).join(' · ')}</span>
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
        return (
          <li
            key={n + String(i)}
            className={`${styles.player} ${here ? styles.playerActive : ''}`}
            aria-label={here ? `${n}, throwing now` : n}
            aria-current={here || undefined}
          >
            <span className={styles.playerName}>{n}</span>
            <span className={`${styles.figure} ${ui.num}`} data-testid={`figure-${i}`}>
              {race ? `${pl?.stage ?? 0}/${state.sequence.length}` : (pl?.points ?? 0)}
            </span>
            <span className={`${styles.sub} ${ui.num}`}>
              {race
                ? `${pl?.successes ?? 0} ✓ · ${pl?.done ?? 0} tries`
                : `${pl?.done ?? 0}/${s.attempts} · ${pl?.successes ?? 0} ✓`}
            </span>
          </li>
        );
      })}
    </ul>
  );

  const panel =
    playing && hints ? (
      <section className={`${styles.target} ${board ? styles.compact : ''}`} aria-label="Attempt">
        <span className={styles.targetLabel}>
          {active} ·{' '}
          {race ? `bracket ${hints.bracketNo} of ${hints.bracketCount}` : `attempt ${hints.attemptNo} of ${s.attempts}`}
        </span>
        <span className={styles.targetBig} data-testid="remaining">
          {hints.remaining}
        </span>
        <span className={styles.targetNote}>
          <strong>
            {bracketLabel(hints.bracket)}
            {race ? '' : ` · ${hints.bracket.points} pts`}
          </strong>
          <span className={ui.muted}>
            {hints.attemptDartsLeft} dart{hints.attemptDartsLeft === 1 ? '' : 's'} left
          </span>
          {hints.locked === 'checkout' && <strong>Finished: Submit</strong>}
          {route && (
            <span className={gameStyles.route} aria-label="Checkout suggestion">
              {routeLabel(route)}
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
      <DartSlots darts={hints?.darts ?? []} locked={hints?.locked ?? null} />
      {hints?.locked === 'bust' && <span className={`${gameStyles.entryMessage} ${gameStyles.entryShort}`}>Bust</span>}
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
            {panel}
          </div>
          <div className={gameStyles.tabletRight}>
            {botActive ? botPanel : entry}
            {botActive ? null : pad}
          </div>
        </div>
      ) : (
        <>
          {players}
          {panel}
          {botActive ? botPanel : entry}
          {botActive ? null : pad}
        </>
      )}

      {message && message !== 'Bust' && (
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
        <SettingsSheet game="checkout" onClose={() => setSheet(null)} onAbandon={() => void abandon()} />
      )}
      {sheet === 'stats' && <RandomStatsSheet state={state} names={names} onClose={() => setSheet(null)} />}
      {state.status === 'finished' && (
        <RandomResult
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
