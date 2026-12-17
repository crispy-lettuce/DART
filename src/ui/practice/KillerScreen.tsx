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
  type KillerDart,
  type KillerReplay,
  describeKiller,
  hintsKiller,
  latestKillerMoment,
} from '../../engine';
import { NewKiller } from '../celebrate/Moments';
import { useLatest } from '../celebrate/useCelebrations';
import { BoardPad } from '../board/BoardPad';
import { IconBoard, IconClose, IconGrid, IconSettings, IconStats } from '../components/Icons';
import { MESSAGES } from '../game/errors';
import gameStyles from '../game/game.module.css';
import { DartPad } from '../game/pads';
import { DartSlots } from '../game/panels';
import { SettingsSheet, StarterSheet } from '../game/sheets';
import type { GameSession } from '../game/useGame';
import ui from '../ui.module.css';
import { KillerResult, KillerStatsSheet } from './KillerStats';
import styles from './practice.module.css';

type SheetState = 'settings' | 'stats' | null;

/** The line under a dart in the visit slots. */
export function killerNote(d: KillerDart): string {
  switch (d.effect) {
    case 'becameKiller':
    case 'regained':
      return 'KILLER';
    case 'progress':
      return '+1';
    case 'attack':
      return `−${d.livesLost}${d.eliminated ? ' ☠' : ''}`;
    case 'self':
      return `−${d.livesLost} you${d.eliminated ? ' ☠' : ''}`;
    default:
      return '–';
  }
}

export function KillerScreen({ session }: { session: GameSession<KillerReplay> }) {
  const { loaded, send } = session;
  const navigate = useNavigate();
  const [style, setStyle, styleLoaded] = useSetting('practice.dartStyle');
  const [autoSubmit] = useSetting('autoSubmit');
  const [vibrateOn] = useSetting('vibrate');
  const [notableOn] = useSetting('notableShots');
  const tablet = useMediaQuery(TABLET_QUERY);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [message, setMessage] = useState('');

  const { game } = loaded;
  const state = loaded.replay.state;
  const playing = state.status === 'playing';
  useWakeLock(playing);
  // A player who becomes a Killer gets a moment once their visit is entered.
  const newKiller = useLatest(state.visits.length, notableOn, () => latestKillerMoment(state));

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(t);
  }, [message]);

  if (!styleLoaded) return <div className={gameStyles.phone} />;

  const names = game.participants.map((p) => participantName(game.names, p));
  const hints = hintsKiller(state);
  const s = state.settings;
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
    const last = p?.darts.at(-1);
    if (last?.eliminated && vibrateOn) vibrate(VIBRATE_GAME_SHOT);
    if (p && !p.finished && p.darts.length === 3 && autoSubmit) await submit();
  };

  const rematch = async () => {
    if (game.type !== 'killer') return;
    const g = await createGame(db, {
      type: 'killer',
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
  const me = hints ? state.players[hints.participant] : undefined;
  const active = hints ? (names[hints.participant] ?? '') : '';
  // A player who is not a Killer yet is aiming at their own number.
  const highlight: Dart | null =
    me && !me.killer ? { segment: me.number as Dart['segment'], multiplier: s.ring === 'doubles' ? 2 : 1 } : null;

  const header = (
    <header className={gameStyles.gameHeader}>
      <div className={gameStyles.titles}>
        <span className={gameStyles.title}>Killer</span>
        <span className={ui.muted}>{describeKiller(s).split(' · ').slice(1).join(' · ')}</span>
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
        if (!pl) return null;
        const here = playing && state.turn === i;
        return (
          <li
            key={n + String(i)}
            className={`${styles.player} ${here ? styles.playerActive : ''} ${pl.out ? styles.playerOut : ''}`}
            aria-label={`${n}, number ${pl.number}${here ? ', throwing now' : ''}${pl.out ? ', out' : ''}`}
            aria-current={here || undefined}
          >
            <span className={styles.playerName}>{n}</span>
            <span className={`${styles.figure} ${ui.num}`} data-testid={`number-${i}`}>
              {pl.number}
            </span>
            <span className={styles.hearts} data-testid={`lives-${i}`} aria-label={`${pl.lives} lives`}>
              {'♥'.repeat(pl.lives)}
              <span className={styles.heartsGone}>{'♥'.repeat(s.lives - pl.lives)}</span>
            </span>
            <span className={`${styles.sub} ${ui.num}`}>
              {pl.out
                ? 'Out'
                : pl.killer
                  ? 'KILLER'
                  : s.hitsToKill > 1
                    ? `${pl.progress}/${s.hitsToKill} to Killer`
                    : 'Not a Killer'}
            </span>
          </li>
        );
      })}
    </ul>
  );

  const panel =
    playing && me ? (
      <section className={`${styles.target} ${board ? styles.compact : ''}`} aria-label="Aim">
        <span className={styles.targetLabel}>{active} is throwing</span>
        <span className={styles.targetBig} data-testid="aim">
          {me.killer ? 'Attack' : me.number}
        </span>
        <span className={styles.targetNote}>
          {me.killer ? (
            <>
              <strong>Hit an opponent</strong>
              <span className={ui.muted}>
                {state.players
                  .flatMap((p, i) => (i === state.turn || p.out ? [] : [`${names[i]} ${p.number}`]))
                  .join(' · ')}
              </span>
              {s.ownNumber === 'costsLife' && <span className={ui.muted}>Your own {me.number} costs a life</span>}
            </>
          ) : (
            <>
              <strong>{s.ring === 'doubles' ? `Double ${me.number}` : `Your ${me.number}`}</strong>
              <span className={ui.muted}>Hit your own number to become a Killer</span>
            </>
          )}
        </span>
      </section>
    ) : null;

  const finishedPanel =
    playing && hints?.finished ? (
      <section className={`${styles.target} ${board ? styles.compact : ''}`} aria-label="Aim">
        <span className={styles.targetLabel}>{active}&rsquo;s visit is over</span>
        <span className={styles.targetBig} data-testid="aim">
          ☠
        </span>
        <span className={styles.targetNote}>
          <strong>{me?.out ? 'You are out' : 'One player left'}</strong>
          <span className={ui.muted}>Submit to confirm, or Undo</span>
        </span>
      </section>
    ) : null;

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
          return d ? killerNote(d) : '';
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

  const aimPanel = finishedPanel ?? panel;
  return (
    <div className={tablet ? gameStyles.tablet : gameStyles.phone}>
      {header}
      {tablet ? (
        <div className={gameStyles.tabletBody}>
          <div className={gameStyles.tabletLeft}>
            {players}
            {aimPanel}
          </div>
          <div className={gameStyles.tabletRight}>
            {entry}
            {pad}
          </div>
        </div>
      ) : (
        <>
          {players}
          {aimPanel}
          {entry}
          {pad}
        </>
      )}

      {message && (
        <div className={gameStyles.toast} role="status">
          {message}
        </div>
      )}
      {newKiller.value && playing && (
        <NewKiller
          key={newKiller.key}
          moment={newKiller.value}
          name={names[newKiller.value.participant] ?? ''}
          onDone={newKiller.dismiss}
        />
      )}
      {state.status === 'awaitingStarter' && (
        <StarterSheet
          names={names}
          onPick={(i) => void send({ kind: 'starter', participantId: game.participants[i]?.id ?? '' })}
        />
      )}
      {sheet === 'settings' && (
        <SettingsSheet game="killer" onClose={() => setSheet(null)} onAbandon={() => void abandon()} />
      )}
      {sheet === 'stats' && <KillerStatsSheet state={state} names={names} onClose={() => setSheet(null)} />}
      {state.status === 'finished' && (
        <KillerResult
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
