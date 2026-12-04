import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../../data';
import type { GameRecord } from '../../data/db';
import { type AppendError, type GameInput, appendInput, loadDraft, loadGame, saveDraft } from '../../data/games';
import type { GameEvent } from '../../engine';
import type { AnyReplay, AnySettings } from '../../data/rules';

export interface LoadedGame<R extends AnyReplay = AnyReplay> {
  game: GameRecord;
  events: GameEvent<AnySettings>[];
  replay: R;
}

export type SendResult<R extends AnyReplay = AnyReplay> =
  { ok: true; replay: R } | { ok: false; error: AppendError | 'storageError' };

/** What a game screen gets from `useGame` once the game has loaded. */
export interface GameSession<R extends AnyReplay = AnyReplay> {
  loaded: LoadedGame<R>;
  send: (input: GameInput) => Promise<SendResult<R>>;
  digits: string;
  setDigits: (d: string) => Promise<void>;
  /** Reads the game again (after events arrived from elsewhere: a remote match). */
  reload?: () => Promise<void>;
}

/**
 * Loads a game and sends inputs to it. Inputs are queued so fast taps are saved in
 * order; each is written to the database before the screen changes.
 */
export function useGame(id: string) {
  const [loaded, setLoaded] = useState<LoadedGame | null | undefined>(undefined);
  /** A load or save that failed: shown on screen instead of failing silently. */
  const [failure, setFailure] = useState<string | null>(null);
  const [digits, setDigitsState] = useState('');
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    let live = true;
    Promise.all([loadGame(db, id), loadDraft(db, id)]).then(
      ([g, d]) => {
        if (!live) return;
        setLoaded(g ?? null);
        setDigitsState(d);
      },
      (e: unknown) => live && setFailure(describe(e)),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const enqueue = useCallback(<T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  const send = useCallback(
    (input: GameInput): Promise<SendResult> =>
      enqueue(async (): Promise<SendResult> => {
        let r;
        try {
          r = await appendInput(db, id, input);
        } catch (e) {
          setFailure(describe(e));
          return { ok: false as const, error: 'storageError' as const };
        }
        if (!r.ok) return r;
        setLoaded({ game: r.game, events: r.events, replay: r.replay });
        if (input.kind === 'visit' || input.kind === 'undo') setDigitsState('');
        return { ok: true as const, replay: r.replay };
      }),
    [enqueue, id],
  );

  const reload = useCallback(
    () =>
      enqueue(async () => {
        const g = await loadGame(db, id).catch(() => undefined);
        if (g) setLoaded(g);
      }),
    [enqueue, id],
  );

  /**
   * Every keypad digit is shown at once and saved straight away. IndexedDB runs
   * write transactions on the same store in the order they start, so the drafts and
   * the visits that clear them land in order.
   */
  const setDigits = useCallback(
    (d: string) => {
      setDigitsState(d);
      return saveDraft(db, id, d).catch((e: unknown) => {
        setFailure(describe(e));
      });
    },
    [id],
  );

  return { loaded, send, digits, setDigits, reload, failure };
}

export function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}
