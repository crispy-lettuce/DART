import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { db } from '../../data';
import { type AppendError, createGame, participantName } from '../../data/games';
import { usePlayedHere, useSetting } from '../../data/hooks';
import { VIBRATE_BUST, VIBRATE_GAME_SHOT, vibrate } from '../../device/device';
import { TABLET_QUERY, useMediaQuery } from '../../device/useMediaQuery';
import { useWakeLock } from '../../device/useWakeLock';
import {
  type CheckoutReplay,
  type CricketReplay,
  type Dart,
  type KillerReplay,
  type PracticeReplay,
  type RandomCheckoutReplay,
  type ScoreReplay,
  type X01Replay,
  EMPTY_HISTORY,
  botMoveX01,
  currentThrower,
  isNineDarter,
  keypadHint,
  legBests,
} from '../../engine';
import { IconBoard, IconClose, IconGrid, IconKeypad, IconSettings, IconStats } from '../components/Icons';
import { BoardPad } from '../board/BoardPad';
import ui from '../ui.module.css';
import styles from './game.module.css';
import { BotTurn } from './BotTurn';
import { DartPad, Keypad } from './pads';
import { useBotTurn } from './useBotTurn';
import { useCaller } from './useCaller';
import { DartSlots, LegTable, PhonePlayers, TabletPlayers } from './panels';
import { LegSummary, MatchResult } from './results';
import {
  AtDoubleSheet,
  GameShotSheet,
  type KeypadFinish,
  KeypadFinishSheet,
  SettingsSheet,
  StarterSheet,
  StatsSheet,
} from './sheets';
import { MESSAGES } from './errors';
import { type GameSession, useGame } from './useGame';
import { CricketScreen } from '../cricket/CricketScreen';
import { CheckoutScreen } from '../practice/CheckoutScreen';
import { KillerScreen } from '../practice/KillerScreen';
import { RandomCheckoutScreen } from '../practice/RandomCheckoutScreen';
import { ScoreScreen } from '../practice/ScoreScreen';
import { PracticeScreen } from '../practice/PracticeScreen';
import { boardView } from './view';
import { RemoteBanner, RemoteToast, RemoteTurn, UndoAskSheet } from '../remote/RemoteParts';
import { useRemoteGame } from '../remote/useRemoteGame';
import { Notable } from '../celebrate/Notables';
import { LegShutter, MatchLegByLeg, NineDarter } from '../celebrate/Splashes';
import { x01LegSplash, x01MatchSplash, x01NineSplash } from '../celebrate/data';
import { useX01Bests } from '../celebrate/useBests';
import { useNotable, useSplashes } from '../celebrate/useCelebrations';
import celebrate from '../celebrate/celebrate.module.css';

type SheetState =
  | { kind: 'settings' }
  | { kind: 'stats' }
  | { kind: 'finish'; finish: KeypadFinish }
  | { kind: 'atDouble'; total: number }
  | null;

/** Opens a game by id and shows the screen for its type. */
export function GameScreen() {
  const { id = '' } = useParams();
  const { loaded, send, digits, setDigits, reload, failure } = useGame(id);
  const here = usePlayedHere(id);
  if (failure) return <Failure text={failure} />;
  if (loaded === undefined || here === undefined) return <Opening />;
  if (loaded === null) return <NotHere />;
  if (!here) return <Elsewhere id={id} />;
  if (loaded.game.type === 'killer') {
    return <KillerScreen key={id} session={{ loaded, send, digits, setDigits } as GameSession<KillerReplay>} />;
  }
  if (loaded.game.type === 'randomcheckout') {
    return (
      <RandomCheckoutScreen
        key={id}
        session={{ loaded, send, digits, setDigits } as GameSession<RandomCheckoutReplay>}
      />
    );
  }
  if (loaded.game.type === 'score') {
    return <ScoreScreen key={id} session={{ loaded, send, digits, setDigits } as GameSession<ScoreReplay>} />;
  }
  if (loaded.game.type === 'checkout121') {
    return <CheckoutScreen key={id} session={{ loaded, send, digits, setDigits } as GameSession<CheckoutReplay>} />;
  }
  if (loaded.game.type !== 'x01' && loaded.game.type !== 'cricket') {
    return <PracticeScreen key={id} session={{ loaded, send, digits, setDigits } as GameSession<PracticeReplay>} />;
  }
  if (loaded.game.type === 'cricket') {
    return (
      <CricketScreen key={id} session={{ loaded, send, digits, setDigits, reload } as GameSession<CricketReplay>} />
    );
  }
  return <X01Screen key={id} session={{ loaded, send, digits, setDigits, reload } as GameSession<X01Replay>} />;
}

function NotHere() {
  return (
    <main className={ui.section}>
      <p>That game isn&rsquo;t on this device.</p>
      <Link to="/" className={ui.button}>
        Home
      </Link>
    </main>
  );
}

/** The other phone's record of a remote match: playing on here would change its live match. */
function Elsewhere({ id }: { id: string }) {
  return (
    <main className={ui.section}>
      <p>This remote match is played on another device.</p>
      <Link to={`/stats/${id}`} className={ui.inverse}>
        View the match
      </Link>
      <Link to="/" className={ui.button}>
        Home
      </Link>
    </main>
  );
}

function X01Screen({ session }: { session: GameSession<X01Replay> }) {
  const { loaded, send, digits, setDigits } = session;
  const navigate = useNavigate();
  const [savedMode, setMode, modeLoaded] = useSetting('x01.entryMode');
  const [style, setStyle] = useSetting('x01.dartStyle');
  const [showCheckout] = useSetting('showCheckout');
  const [autoSubmit] = useSetting('autoSubmit');
  const [confirmGameShot] = useSetting('confirmGameShot');
  const [vibrateOn] = useSetting('vibrate');
  const [showAverage] = useSetting('showAverage');
  const [celebrationsOn] = useSetting('celebrations');
  const [notableOn] = useSetting('notableShots');
  const tablet = useMediaQuery(TABLET_QUERY);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [message, setMessage] = useState('');
  const [ackLegs, setAckLegs] = useState<number | null>(null);

  const state = loaded.replay.state;
  useCaller(
    state,
    loaded.game.participants.map((p) => participantName(loaded.game.names, p)),
  );
  const completed = state.legs.filter((l) => l.winner !== null).length;
  useWakeLock(state.status === 'playing');
  // A leg or match won while this screen is open plays its splash first; a notable visit plays briefly.
  const history = useX01Bests(loaded.game.id, state, celebrationsOn);
  // The leg just won: a nine-darter has its own splash, and a personal best adds a ribbon.
  const lastLeg = completed - 1;
  const winner = state.legs[lastLeg]?.winner;
  const winnerId = winner === undefined || winner === null ? undefined : state.participants[winner]?.members[0]?.id;
  const nine = lastLeg >= 0 && isNineDarter(state, lastLeg);
  const bests =
    lastLeg >= 0 && winnerId !== undefined && history?.has(winnerId)
      ? legBests(state, lastLeg, winnerId, history.get(winnerId) ?? EMPTY_HISTORY)
      : [];
  const splash = useSplashes(completed, state.status === 'finished', celebrationsOn, nine || bests.length > 0);
  const notable = useNotable(state, notableOn);

  // Legs finished before this screen opened don't get a summary; undo can lower the count.
  const ack = ackLegs === null ? completed : Math.min(ackLegs, completed);
  if (ack !== ackLegs) setAckLegs(ack);

  // A DartBot plays its own turns, one dart at a time, unless something needs attention first.
  const legSummaryUp = state.status === 'playing' && ackLegs !== null && completed > ackLegs;
  const thrower = state.status === 'playing' ? currentThrower(state) : null;
  // A remote match: the other phone enters its player's darts; this one waits and watches.
  const remote = useRemoteGame(session, thrower);
  const theirTurn = remote !== null && thrower !== null && thrower !== remote.me;
  const botTurn = useBotTurn({
    state,
    thrower,
    inVisit: state.pending !== null,
    move: botMoveX01,
    send,
    paused: sheet !== null || legSummaryUp || notable.moment !== null,
  });

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(t);
  }, [message]);

  if (!modeLoaded) return <Opening />;

  const { game } = loaded;
  // A visit entered dart by dart stays on the dart grid until it is submitted or undone,
  // so its darts are always on screen (including after closing and reopening the app).
  const mode = state.pending ? 'darts' : savedMode;
  const names = game.participants.map((p) => participantName(game.names, p));
  const view = boardView(state, game.names, showCheckout, showAverage);
  const hints = view.hints;
  const buzz = (pattern: number | number[]) => vibrateOn && vibrate(pattern);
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
    if (p?.status === 'bust') {
      buzz(VIBRATE_BUST);
      setMessage('Bust');
      if (autoSubmit) await submit();
    } else if (p?.status === 'checkout') {
      buzz(VIBRATE_GAME_SHOT);
      if (!confirmGameShot) await submit();
    } else if (p && p.darts.length === 3 && autoSubmit) {
      await submit();
    }
  };

  const sendVisit = async (v: { total: number; darts?: 1 | 2 | 3; dartsAtDouble?: number; gameShot?: boolean }) => {
    setSheet(null);
    const r = await send({ kind: 'visit', ...v });
    if (!r.ok) return fail(r.error);
    const last = r.replay.state.legs.flatMap((l) => l.visits).at(-1);
    if (last?.bust) {
      buzz(VIBRATE_BUST);
      setMessage('Bust');
    } else if (last?.checkout) buzz(VIBRATE_GAME_SHOT);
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

  const onKeypadSubmit = () => {
    if (digits === '') return setMessage('Type the visit total');
    const total = Number(digits);
    const h = keypadHint(state, total);
    if (!h.valid) return setMessage(`${total} can't be scored with three darts`);
    const left = state.remaining[state.turn] ?? 0;
    if (h.askGameShot || h.outcome === 'checkout') {
      setSheet({
        kind: 'finish',
        finish: {
          total,
          left,
          askGameShot: h.askGameShot,
          dartsUsed: h.dartsUsed,
          askAtDoubleOnCheckout: h.askDartsAtDouble,
          askAtDoubleOnBust: h.askDartsAtDouble,
        },
      });
    } else if (h.askDartsAtDouble) {
      setSheet({ kind: 'atDouble', total });
    } else {
      void sendVisit({ total });
    }
  };

  const rematch = async () => {
    if (game.type !== 'x01') return;
    const g = await createGame(db, { settings: game.settings, participants: game.participants, names: game.names });
    void navigate(`/game/${g.id}`, { replace: true });
  };

  const abandon = async () => {
    await send({ kind: 'abandon' });
    void navigate('/');
  };

  const pendingCheckout = state.pending?.status === 'checkout' && confirmGameShot;
  const locked = hints?.locked ?? null;
  // Three darts in: the grid greys out until Submit or Undo, so a fourth can't be entered.
  const visitFull = locked === null && (hints?.darts.length ?? 0) >= 3;
  const showLegSummary = state.status === 'playing' && ackLegs !== null && completed > ackLegs;

  const botActive = botTurn.bot !== null && !showLegSummary && sheet === null;
  const waiting = botActive || theirTurn;

  const header = (
    <header className={styles.gameHeader}>
      <div className={styles.titles}>
        <span className={styles.title}>{view.title}</span>
        <span className={ui.muted}>
          {view.rules} · {view.legLabel}
        </span>
      </div>
      <button
        type="button"
        className={ui.iconButton}
        aria-label="Match stats"
        onClick={() => setSheet({ kind: 'stats' })}
      >
        <IconStats />
      </button>
      <button
        type="button"
        className={ui.iconButton}
        aria-label="Settings"
        onClick={() => setSheet({ kind: 'settings' })}
      >
        <IconSettings />
      </button>
      <button type="button" className={ui.iconButton} aria-label="Leave game" onClick={() => void navigate('/')}>
        <IconClose />
      </button>
    </header>
  );
  const banner = remote && <RemoteBanner remote={remote} />;

  const entry = (
    <div className={styles.entry} aria-label="Entry">
      <button
        type="button"
        className={ui.iconButton}
        aria-label={mode === 'keypad' ? 'Switch to dart-by-dart entry' : 'Switch to visit total entry'}
        onClick={() => setMode(mode === 'keypad' ? 'darts' : 'keypad')}
        disabled={state.pending !== null}
      >
        {mode === 'keypad' ? <IconGrid /> : <IconKeypad />}
      </button>
      {mode === 'darts' && (
        <button
          type="button"
          className={ui.iconButton}
          aria-label={style === 'board' ? 'Switch to the number grid' : 'Switch to the dartboard'}
          onClick={() => setStyle(style === 'board' ? 'grid' : 'board')}
        >
          {style === 'board' ? <IconGrid /> : <IconBoard />}
        </button>
      )}
      {mode === 'keypad' ? (
        <>
          <span className={`${styles.entryLabel} ${message ? styles.entryMessage : ''}`} role="status">
            {message || (view.active ? `Visit total for ${view.active.thrower ?? view.active.name}` : '')}
          </span>
          <span className={`${styles.digits} ${ui.num}`} data-testid="digits">
            {digits}
            <span className={styles.caret} aria-hidden="true" />
          </span>
        </>
      ) : (
        <>
          <DartSlots darts={hints?.darts ?? []} locked={locked} />
          {locked === 'bust' && <span className={`${styles.entryMessage} ${styles.entryShort}`}>Bust</span>}
        </>
      )}
    </div>
  );

  const nextDart = hints?.checkout?.[0] ?? null;
  const pad =
    mode === 'keypad' ? (
      <Keypad onDigit={onDigit} onUndo={onKeypadUndo} onSubmit={onKeypadSubmit} disabled={state.status !== 'playing'} />
    ) : style === 'board' ? (
      <BoardPad
        onDart={(d) => void onDart(d)}
        onUndo={() => void undo()}
        onSubmit={() => void submit()}
        canSubmit={hints?.canSubmit ?? false}
        missesToAdd={hints && !hints.locked && hints.darts.length > 0 ? hints.dartsLeft : 0}
        locked={locked !== null || visitFull || state.status !== 'playing'}
        highlight={nextDart}
        placed={hints?.darts.map((d) => d.dart) ?? []}
      />
    ) : (
      <DartPad
        onDart={(d) => void onDart(d)}
        onUndo={() => void undo()}
        onSubmit={() => void submit()}
        canSubmit={hints?.canSubmit ?? false}
        missesToAdd={hints && !hints.locked && hints.darts.length > 0 ? hints.dartsLeft : 0}
        locked={locked !== null || visitFull || state.status !== 'playing'}
        highlight={nextDart}
      />
    );

  const botPanel =
    remote && theirTurn ? (
      <RemoteTurn
        remote={remote}
        name={view.active?.name ?? ''}
        darts={hints?.darts ?? []}
        locked={locked}
        onUndo={() => void undo()}
      />
    ) : (
      botTurn.bot && (
        <BotTurn
          name={view.active?.name ?? 'DartBot'}
          darts={hints?.darts ?? []}
          locked={locked}
          onSkip={botTurn.skip}
        />
      )
    );

  return (
    <div
      className={`${tablet ? styles.tablet : styles.phone} ${notable.moment === 'bust' && !splash.leg && !splash.match ? celebrate.shake : ''}`}
    >
      {header}
      {banner}
      {tablet ? (
        <div className={styles.tabletBody}>
          <div className={styles.tabletLeft}>
            <TabletPlayers view={view} />
            <LegTable leg={state.legs.at(-1)} names={names} />
          </div>
          <div className={styles.tabletRight}>
            {waiting ? botPanel : entry}
            {waiting ? null : pad}
          </div>
        </div>
      ) : (
        <>
          <PhonePlayers view={view} compact={mode === 'darts' || waiting} />
          {waiting ? botPanel : entry}
          {waiting ? null : pad}
        </>
      )}

      {remote && <RemoteToast remote={remote} className={styles.toast} />}
      {remote?.undoAsked && <UndoAskSheet remote={remote} />}
      {mode === 'darts' && message && message !== 'Bust' && (
        <div className={styles.toast} role="status">
          {message}
        </div>
      )}
      {state.status === 'awaitingStarter' && (
        <StarterSheet
          names={names}
          onPick={(i) => void send({ kind: 'starter', participantId: game.participants[i]?.id ?? '' })}
        />
      )}
      {pendingCheckout && !sheet && !waiting && (
        <GameShotSheet name={view.active?.name ?? ''} onYes={() => void submit()} onUndo={() => void undo()} />
      )}
      {sheet?.kind === 'finish' && (
        <KeypadFinishSheet
          name={view.active?.name ?? ''}
          finish={sheet.finish}
          onCheckout={(darts, atDouble) =>
            void sendVisit({
              total: sheet.finish.total,
              darts,
              ...(sheet.finish.askGameShot ? { gameShot: true } : {}),
              ...(atDouble === undefined ? {} : { dartsAtDouble: atDouble }),
            })
          }
          onBust={(atDouble) =>
            void sendVisit({
              total: sheet.finish.total,
              gameShot: false,
              ...(atDouble === undefined ? {} : { dartsAtDouble: atDouble }),
            })
          }
          onCancel={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'atDouble' && (
        <AtDoubleSheet
          min={0}
          max={3}
          onPick={(n) => void sendVisit({ total: sheet.total, dartsAtDouble: n })}
          onCancel={() => setSheet(null)}
        />
      )}
      {sheet?.kind === 'settings' && <SettingsSheet onClose={() => setSheet(null)} onAbandon={() => void abandon()} />}
      {sheet?.kind === 'stats' && (
        <StatsSheet state={state} names={names} people={game.names} onClose={() => setSheet(null)} />
      )}
      {showLegSummary && (
        <LegSummary
          state={state}
          names={names}
          legIndex={completed - 1}
          onNext={() => setAckLegs(completed)}
          onUndo={() => void undo()}
        />
      )}
      {splash.leg &&
        (nine ? (
          <NineDarter data={x01NineSplash(state, names, lastLeg)} onDone={splash.ackLeg} />
        ) : (
          <LegShutter data={x01LegSplash(state, names, lastLeg)} bests={bests} onDone={splash.ackLeg} />
        ))}
      {notable.moment && !splash.leg && !splash.match && (
        <Notable key={notable.key} moment={notable.moment} state={state} names={names} onDone={notable.dismiss} />
      )}
      {state.status === 'finished' && (
        <MatchResult
          state={state}
          names={names}
          onRematch={() => void (remote ? remote.rematch() : rematch())}
          onHome={() => void navigate('/')}
          onUndo={() => void undo()}
        />
      )}
      {splash.match && <MatchLegByLeg data={x01MatchSplash(state, names)} onDone={splash.ackMatch} />}
    </div>
  );
}

/** Shown while a game opens; says so if it takes a while instead of staying blank. */
export function Opening() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 1500);
    return () => clearTimeout(t);
  }, []);
  return (
    <main className={styles.loading}>
      {slow && (
        <div className={ui.section}>
          <p style={{ margin: 0 }}>Opening the game…</p>
          <p className={ui.muted} style={{ margin: 0 }}>
            If this doesn&rsquo;t finish, close DART completely and open it again.
          </p>
          <Link to="/" className={ui.button}>
            Home
          </Link>
        </div>
      )}
    </main>
  );
}

/** A load or save failed. Shows what went wrong so it can be reported. */
export function Failure({ text }: { text: string }) {
  return (
    <main className={ui.section}>
      <h1 className={ui.sheetTitle}>Something went wrong</h1>
      <p style={{ margin: 0 }}>The game could not be loaded or saved. Nothing already saved has been lost.</p>
      <p className={ui.muted} style={{ margin: 0, overflowWrap: 'anywhere' }}>
        {text}
      </p>
      <button type="button" className={ui.inverse} onClick={() => window.location.reload()}>
        Reload
      </button>
      <Link to="/" className={ui.button}>
        Home
      </Link>
    </main>
  );
}
