import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { db } from '../../data';
import { loadEvents } from '../../data/games';
import { onLocalChange } from '../../data/sync/outbox';
import {
  type RemoteLink,
  type RemoteMessage,
  getLink,
  rematchRemote,
  remoteApi,
  sayRemote,
  syncRemote,
  undoTarget,
} from '../../data/remote';
import type { GameSession } from '../game/useGame';

/** Quick messages (spec: Live remote match, Extras). */
export const QUICK_MESSAGES = ['Game on', 'Nice darts', 'Well played', 'Rematch?'] as const;

/** Is an Undo now this phone's to make? Entries not yet sent carry no player and are this phone's. */
const ownsUndo = (target: string | null | undefined, me: string) => target === me || target === null;

/** How often to ask the server for news: quickly while the other player throws, slowly otherwise. */
const FAST_MS = 700;
const SLOW_MS = 2500;
/** The other phone counts as offline after this long without a word from it. */
const OFFLINE_AFTER_S = 15;

export interface RemoteControl {
  readonly link: RemoteLink;
  /** This device's player id. */
  readonly me: string;
  readonly themName: string;
  /** Is the dart or visit an Undo would take back this device's own? */
  readonly canUndo: boolean;
  /** This device couldn't reach the server on its last try: entries wait and are sent later. */
  readonly offline: boolean;
  readonly opponentOffline: boolean;
  /** A message to show for a moment ("Bob: Nice darts"). */
  readonly toast: string;
  /** The other player asked to undo; this device answers. */
  readonly undoAsked: boolean;
  /** This device asked to undo and is waiting for the answer. */
  readonly undoWaiting: boolean;
  say(text: string): void;
  askUndo(): void;
  answerUndo(allow: boolean): Promise<void>;
  rematch(): Promise<void>;
}

/**
 * Keeps a remote match's local game in step with the server while its screen is open: sends this
 * phone's darts as soon as they are saved, fetches the other phone's, and handles messages, undo
 * requests and rematches. Returns null for a game that isn't remote.
 */
export function useRemoteGame(
  session: Pick<GameSession, 'loaded' | 'send' | 'reload'>,
  /** Who is throwing now (null: nobody, e.g. waiting for the bull-up). */
  thrower: string | null,
): RemoteControl | null {
  const { loaded, send, reload } = session;
  const code = loaded.game.remote?.code ?? null;
  const gameId = loaded.game.id;
  const navigate = useNavigate();
  const [link, setLink] = useState<RemoteLink | null>(null);
  const [offline, setOffline] = useState(false);
  const [seenAgo, setSeenAgo] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [undoAsked, setUndoAsked] = useState(false);
  const [undoWaiting, setUndoWaiting] = useState(false);
  const fast = useRef(true);
  fast.current = link === null || thrower !== link.me.id;
  const kick = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!code) return;
    void getLink(db, code).then((l) => l && setLink(l));
  }, [code]);

  const handle = useCallback(
    async (messages: readonly RemoteMessage[], l: RemoteLink) => {
      const them = l.them?.name ?? 'Your opponent';
      for (const m of messages) {
        if (m.author === l.role) continue;
        if (m.kind === 'say') setToast(`${them}: ${m.text}`);
        else if (m.kind === 'undo-request') setUndoAsked(true);
        else if (m.kind === 'undo-reject') {
          setUndoWaiting(false);
          setToast(`${them} said no to the undo`);
        } else if (m.kind === 'undo-allow') {
          setUndoWaiting(false);
          // The other phone has taken back its darts since; now take back ours.
          const events = await loadEvents(db, gameId);
          if (ownsUndo(undoTarget(events), l.me.id)) await send({ kind: 'undo' });
        }
      }
    },
    [gameId, send],
  );

  // The sync loop: runs now, after every local change, and on a timer.
  useEffect(() => {
    if (!code) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      clearTimeout(timer);
      try {
        const r = await syncRemote(db, remoteApi, code);
        if (!live) return;
        setOffline(false);
        setLink(r.link);
        setSeenAgo(r.otherSeenAgo);
        if (r.added > 0 || r.rolledBack > 0) await reload?.();
        if (r.rolledBack > 0) setToast('Your opponent entered first: your last entry was taken back');
        await handle(r.messages, r.link);
        // A rematch began on the other phone: go to its game.
        if (r.link.gameId && r.link.gameId !== gameId) void navigate(`/game/${r.link.gameId}`, { replace: true });
      } catch {
        if (live) setOffline(true);
      } finally {
        running = false;
        if (live) {
          if (again) {
            again = false;
            void run();
          } else timer = setTimeout(() => void run(), fast.current ? FAST_MS : SLOW_MS);
        }
      }
    };
    kick.current = () => void run();
    void run();
    const off = onLocalChange(() => void run());
    const online = () => void run();
    window.addEventListener('online', online);
    return () => {
      live = false;
      clearTimeout(timer);
      off();
      window.removeEventListener('online', online);
    };
  }, [code, gameId, reload, handle, navigate]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  if (!code || !link) return null;
  const me = link.me.id;
  const say = (text: string) => {
    void sayRemote(db, remoteApi, code, 'say', text).then(
      () => setToast(`Sent: ${text}`),
      () => setToast('Not sent: no connection'),
    );
  };
  return {
    link,
    me,
    themName: link.them?.name ?? 'Your opponent',
    canUndo: ownsUndo(undoTarget(loaded.events), me),
    offline,
    opponentOffline: seenAgo !== null && seenAgo > OFFLINE_AFTER_S,
    toast,
    undoAsked,
    undoWaiting,
    say,
    askUndo: () => {
      setUndoWaiting(true);
      void sayRemote(db, remoteApi, code, 'undo-request', 'Undo my last visit?').catch(() => {
        setUndoWaiting(false);
        setToast('Not sent: no connection');
      });
    },
    answerUndo: async (allow) => {
      setUndoAsked(false);
      if (allow) {
        // Take back this phone's entries since the other player's last one; theirs is then the
        // latest, and their phone takes it back when it hears the answer.
        for (let i = 0; i < 12; i++) {
          const events = await loadEvents(db, gameId);
          if (!ownsUndo(undoTarget(events), me)) break;
          const r = await send({ kind: 'undo' });
          if (!r.ok) break;
        }
      }
      await sayRemote(db, remoteApi, code, allow ? 'undo-allow' : 'undo-reject', allow ? 'Yes' : 'No').catch(() =>
        setToast('Not sent: no connection'),
      );
      kick.current();
    },
    rematch: async () => {
      try {
        const l = await rematchRemote(db, remoteApi, code);
        setLink(l);
        if (l.gameId) void navigate(`/game/${l.gameId}`, { replace: true });
        else setToast(`Waiting for ${l.them?.name ?? 'your opponent'}…`);
        kick.current();
      } catch {
        setToast('No connection: try again in a moment');
      }
    },
  };
}
