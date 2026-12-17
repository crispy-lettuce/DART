import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { db } from '../../data';
import { type AppendError, createGame, participantName } from '../../data/games';
import { useSetting } from '../../data/hooks';
import { VIBRATE_GAME_SHOT, vibrate } from '../../device/device';
import { TABLET_QUERY, useMediaQuery } from '../../device/useMediaQuery';
import { useWakeLock } from '../../device/useWakeLock';
import {
  type CricketReplay,
  type CricketState,
  type Dart,
  type NumberSegment,
  describeCricket,
  describeFormat,
  botMoveCricket,
  currentCricketThrower,
  nextThrower,
  hintsCricket,
  label as dartLabel,
  latestCricketMoment,
} from '../../engine';
import { BoardPad } from '../board/BoardPad';
import { IconBoard, IconClose, IconGrid, IconSettings, IconStats } from '../components/Icons';
import { MESSAGES } from '../game/errors';
import gameStyles from '../game/game.module.css';
import { PadFoot } from '../game/pads';
import { DartSlots } from '../game/panels';
import { SettingsSheet, StarterSheet } from '../game/sheets';
import type { GameSession } from '../game/useGame';
import ui from '../ui.module.css';
import styles from './cricket.module.css';
import { CricketStatsSheet } from './CricketStats';
import { BotTurn } from '../game/BotTurn';
import { useBotTurn } from '../game/useBotTurn';
import { CricketLegSummary, CricketMatchResult, LegWonSheet } from './results';
import { LegShutter, MatchLegByLeg } from '../celebrate/Splashes';
import { cricketLegSplash, cricketMatchSplash } from '../celebrate/data';
import { useLatest, useSplashes } from '../celebrate/useCelebrations';
import { NineMarks } from '../celebrate/Moments';
import { Marks, targetLabel } from './Marks';
import { RemoteBanner, RemoteToast, RemoteTurn, UndoAskSheet } from '../remote/RemoteParts';
import { useRemoteGame } from '../remote/useRemoteGame';

type SheetState = 'settings' | 'stats' | null;

/** Points, or targets closed when the game has no points. */
export function standing(state: CricketState, i: number): string {
  if (state.settings.scoring === 'noscore') {
    return `${(state.marks[i] ?? []).filter((m) => m >= 3).length}/${state.targets.length}`;
  }
  return String(state.points[i] ?? 0);
}

export function CricketScreen({ session }: { session: GameSession<CricketReplay> }) {
  const { loaded, send } = session;
  const navigate = useNavigate();
  const [style, setStyle, styleLoaded] = useSetting('cricket.dartStyle');
  const [autoSubmit] = useSetting('autoSubmit');
  const [confirmWin] = useSetting('confirmGameShot');
  const [vibrateOn] = useSetting('vibrate');
  const [celebrationsOn] = useSetting('celebrations');
  const [notableOn] = useSetting('notableShots');
  const tablet = useMediaQuery(TABLET_QUERY);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [message, setMessage] = useState('');
  const [ackLegs, setAckLegs] = useState<number | null>(null);

  const { game } = loaded;
  const state = loaded.replay.state;
  const completed = state.legs.filter((l) => l.winner !== null).length;
  useWakeLock(state.status === 'playing');
  // A leg or match won while this screen is open plays its splash before the summary.
  const splash = useSplashes(completed, state.status === 'finished', celebrationsOn);
  // Nine marks in a visit: a moment on the board that closes by itself.
  const visitCount = state.legs.reduce((n, l) => n + l.visits.length, 0);
  const nineMarks = useLatest(visitCount, notableOn, () => latestCricketMoment(state));

  // Legs finished before this screen opened don't get a summary; undo can lower the count.
  const ack = ackLegs === null ? completed : Math.min(ackLegs, completed);
  if (ack !== ackLegs) setAckLegs(ack);

  // A DartBot plays its own turns, one dart at a time, unless something needs attention first.
  const legSummaryUp = state.status === 'playing' && ackLegs !== null && completed > ackLegs;
  const thrower = state.status === 'playing' ? currentCricketThrower(state) : null;
  // A remote match: the other phone enters its player's darts; this one waits and watches.
  const remote = useRemoteGame(session, thrower);
  const theirTurn = remote !== null && thrower !== null && thrower !== remote.me;
  const botTurn = useBotTurn({
    state,
    thrower,
    inVisit: state.pending !== null,
    move: botMoveCricket,
    send,
    paused: sheet !== null || legSummaryUp || nineMarks.value !== null,
  });

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(t);
  }, [message]);

  if (!styleLoaded) return <div className={gameStyles.phone} />;

  const names = game.participants.map((p) => participantName(game.names, p));
  const hints = hintsCricket(state);
  const fail = (e: AppendError | 'storageError') =>
    setMessage(e === 'storageError' ? 'Could not save' : (MESSAGES[e] ?? 'Not allowed'));

  const submit = async () => {
    const r = await send({ kind: 'submit' });
    if (!r.ok) fail(r.error);
  };

  const undo = async () => {
    setSheet(null);
    if (remote && !remote.canUndo) {
      // Their visit is the latest: only they can take it back, so ask (spec: Corrections).
      if (!remote.undoWaiting) remote.askUndo();
      return setMessage(`Asked ${remote.themName} to undo`);
    }
    const r = await send({ kind: 'undo' });
    if (!r.ok) fail(r.error);
  };

  const onDart = async (d: Dart) => {
    const r = await send({ kind: 'dart', dart: d });
    if (!r.ok) return fail(r.error);
    const p = r.replay.state.pending;
    if (p?.winner !== null && p?.winner !== undefined) {
      if (vibrateOn) vibrate(VIBRATE_GAME_SHOT);
      if (!confirmWin) await submit();
    } else if (p && p.darts.length === 3 && autoSubmit) {
      await submit();
    }
  };

  const rematch = async () => {
    if (game.type !== 'cricket') return;
    const g = await createGame(db, {
      type: 'cricket',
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

  const playing = state.status === 'playing';
  const won = hints?.winner ?? null;
  const locked = !playing || won !== null || (hints?.full ?? false);
  const missesToAdd = hints && won === null && hints.darts.length > 0 ? hints.dartsLeft : 0;
  const leg = state.legs.at(-1);
  const withSets = 'sets' in state.settings.format;
  const showLegSummary = playing && ackLegs !== null && completed > ackLegs;
  const board = style === 'board';
  const lastDart = hints?.darts.at(-1);
  const botActive = (botTurn.bot !== null && !showLegSummary && sheet === null) || theirTurn;
  const botPanel =
    remote && theirTurn ? (
      <RemoteTurn
        remote={remote}
        name={names[state.turn] ?? ''}
        darts={hints?.darts ?? []}
        locked={null}
        onUndo={() => void undo()}
      />
    ) : (
      botTurn.bot && (
        <BotTurn name={names[state.turn] ?? 'DartBot'} darts={hints?.darts ?? []} locked={null} onSkip={botTurn.skip} />
      )
    );

  const header = (
    <header className={gameStyles.gameHeader}>
      <div className={gameStyles.titles}>
        <span className={gameStyles.title}>{describeCricket(state.settings)}</span>
        <span className={ui.muted}>
          {describeFormat(state.settings.format)}
          {leg ? ` · ${withSets ? `Set ${leg.setNo} · ` : ''}Leg ${leg.legNo}` : ''}
        </span>
      </div>
      <button type="button" className={ui.iconButton} aria-label="Match stats" onClick={() => setSheet('stats')}>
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

  /** In a team: who throws its next visit (now, if it is the team's turn). */
  const teamThrower = (i: number): string | null => {
    const p = state.participants[i];
    if (!p || p.members.length < 2) return null;
    const id = playing && state.turn === i ? currentCricketThrower(state) : nextThrower(p, state.rotation[i] ?? 0);
    return game.names[id] ?? null;
  };

  const players = (
    <ul
      className={styles.players}
      aria-label="Players"
      style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}
    >
      {names.map((n, i) => {
        const active = playing && state.turn === i;
        return (
          <li
            key={n + String(i)}
            className={`${styles.player} ${active ? styles.playerActive : ''}`}
            aria-label={active ? `${n}, throwing now` : n}
            aria-current={active || undefined}
          >
            <span className={styles.playerName}>{n}</span>
            <span className={`${styles.points} ${ui.num}`} data-testid={`points-${i}`}>
              {standing(state, i)}
            </span>
            <span className={`${styles.playerLegs} ${ui.num}`}>
              {withSets && `Sets ${state.score.sets[i] ?? 0} · `}Legs {state.score.legs[i] ?? 0}
            </span>
            {teamThrower(i) && (
              <span className={`${styles.playerLegs}`} data-testid={active ? 'team-thrower' : undefined}>
                {teamThrower(i)} {active ? 'to throw' : 'next'}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );

  const entry = (
    <div className={gameStyles.entry} aria-label="Entry">
      <button
        type="button"
        className={ui.iconButton}
        aria-label={board ? 'Switch to the marks grid' : 'Switch to the dartboard'}
        onClick={() => setStyle(board ? 'grid' : 'board')}
      >
        {board ? <IconGrid /> : <IconBoard />}
      </button>
      <DartSlots
        darts={hints?.darts ?? []}
        locked={won !== null ? 'checkout' : null}
        value={(_, i) => {
          const d = hints?.darts[i];
          if (!d) return '';
          return d.marks === 0 ? '–' : `${d.marks}M`;
        }}
      />
    </div>
  );

  /** Every target with each player's marks; with the grid, also the S/D/T buttons to enter darts. */
  const grid = (withButtons: boolean) => (
    <div
      className={`${styles.grid} ${withButtons ? '' : styles.gridCompact}`}
      role="table"
      aria-label="Marks"
      style={{
        gridTemplateColumns: `3.25rem repeat(${names.length}, minmax(1.75rem, 1fr))${withButtons ? ' repeat(3, minmax(2.75rem, 1.15fr))' : ''}`,
        gridTemplateRows: `auto repeat(${state.targets.length}, minmax(0, 1fr))`,
      }}
    >
      <div role="row" className={styles.row}>
        <span role="columnheader" className={styles.headCell}>
          <span className="visually-hidden">Number</span>
        </span>
        {names.map((n, i) => (
          <span
            key={n + String(i)}
            role="columnheader"
            className={`${styles.headCell} ${playing && state.turn === i ? styles.headActive : ''}`}
          >
            <span className={styles.headName}>{n}</span>
          </span>
        ))}
        {withButtons &&
          ['S', 'D', 'T'].map((h) => (
            <span key={h} role="columnheader" className={styles.headCell}>
              <span className="visually-hidden">{h === 'S' ? 'Single' : h === 'D' ? 'Double' : 'Treble'}</span>
            </span>
          ))}
      </div>
      {state.targets.map((t, ti) => {
        const dead = hints?.dead[ti] ?? false;
        return (
          <div key={t} role="row" className={`${styles.row} ${dead ? styles.dead : ''}`}>
            <span role="rowheader" className={styles.target}>
              {targetLabel(t)}
              {dead && <span className="visually-hidden"> (closed by everyone)</span>}
            </span>
            {names.map((n, i) => (
              <span
                key={n + String(i)}
                role="cell"
                className={`${styles.markCell} ${playing && state.turn === i ? styles.markActive : ''}`}
              >
                <Marks n={state.marks[i]?.[ti] ?? 0} />
              </span>
            ))}
            {withButtons &&
              ([1, 2, 3] as const).map((m) => {
                const bull = t === 25;
                if (bull && m === 3) return <span key={m} role="cell" className={styles.noKey} />;
                const dart: Dart = { segment: t as NumberSegment | 25, multiplier: m };
                const text = bull ? (m === 1 ? '25' : '50') : (['S', 'D', 'T'][m - 1] ?? '');
                const name = bull ? (m === 1 ? 'Outer bull' : 'Bull') : `${['Single', 'Double', 'Treble'][m - 1]} ${t}`;
                return (
                  <span key={m} role="cell" className={styles.keyCell}>
                    <button
                      type="button"
                      className={styles.key}
                      aria-label={name}
                      disabled={locked}
                      onClick={() => void onDart(dart)}
                    >
                      {text}
                    </button>
                  </span>
                );
              })}
          </div>
        );
      })}
    </div>
  );

  const foot = (
    <PadFoot
      locked={locked}
      onMiss={() => void onDart({ segment: 0, multiplier: 0 })}
      onUndo={() => void undo()}
      onSubmit={() => void submit()}
      canSubmit={hints?.canSubmit ?? false}
      missesToAdd={missesToAdd}
    />
  );

  const boardPad = (
    <BoardPad
      onDart={(d) => void onDart(d)}
      onUndo={() => void undo()}
      onSubmit={() => void submit()}
      canSubmit={hints?.canSubmit ?? false}
      missesToAdd={missesToAdd}
      locked={locked}
      highlight={null}
      placed={hints?.darts.map((d) => d.dart) ?? []}
    />
  );

  return (
    <div className={tablet && board ? gameStyles.tablet : gameStyles.phone}>
      {header}
      {remote && <RemoteBanner remote={remote} />}
      {tablet && board ? (
        <div className={gameStyles.tabletBody}>
          <div className={gameStyles.tabletLeft}>
            {players}
            {grid(true)}
          </div>
          <div className={gameStyles.tabletRight}>
            {botActive ? botPanel : entry}
            {botActive ? null : boardPad}
          </div>
        </div>
      ) : (
        <>
          {players}
          {botActive ? null : entry}
          {botActive ? (
            <>
              {grid(false)}
              {botPanel}
            </>
          ) : board ? (
            <>
              {grid(false)}
              {boardPad}
            </>
          ) : (
            <>
              {grid(true)}
              {foot}
            </>
          )}
        </>
      )}

      {remote && <RemoteToast remote={remote} className={gameStyles.toast} />}
      {remote?.undoAsked && <UndoAskSheet remote={remote} />}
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
      {won !== null && confirmWin && !sheet && !botActive && (
        <LegWonSheet
          name={names[won] ?? ''}
          last={lastDart ? dartLabel(lastDart.dart) : ''}
          onYes={() => void submit()}
          onUndo={() => void undo()}
        />
      )}
      {sheet === 'settings' && (
        <SettingsSheet game="cricket" onClose={() => setSheet(null)} onAbandon={() => void abandon()} />
      )}
      {sheet === 'stats' && (
        <CricketStatsSheet state={state} names={names} people={game.names} onClose={() => setSheet(null)} />
      )}
      {showLegSummary && (
        <CricketLegSummary
          state={state}
          names={names}
          legIndex={completed - 1}
          onNext={() => setAckLegs(completed)}
          onUndo={() => void undo()}
        />
      )}
      {state.status === 'finished' && (
        <CricketMatchResult
          state={state}
          names={names}
          onRematch={() => void (remote ? remote.rematch() : rematch())}
          onHome={() => void navigate('/')}
          onUndo={() => void undo()}
        />
      )}
      {nineMarks.value && !splash.leg && !splash.match && (
        <NineMarks
          key={nineMarks.key}
          moment={nineMarks.value}
          name={names[state.legs.flatMap((l) => l.visits).at(-1)?.participant ?? -1] ?? ''}
          onDone={nineMarks.dismiss}
        />
      )}
      {splash.leg && <LegShutter data={cricketLegSplash(state, names, completed - 1)} onDone={splash.ackLeg} />}
      {splash.match && <MatchLegByLeg data={cricketMatchSplash(state, names)} onDone={splash.ackMatch} />}
    </div>
  );
}
