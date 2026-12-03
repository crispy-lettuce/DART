import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { db } from '../../data';
import {
  type RemoteLink,
  closeRemote,
  forgetLink,
  getLink,
  remoteApi,
  startHosted,
  syncRemote,
} from '../../data/remote';
import type { GameRecord } from '../../data/db';
import { gameLabel } from '../../data/history';
import { Header } from '../components/Header';
import ui from '../ui.module.css';
import styles from './remote.module.css';

/** The link that opens the Remote tab with the code filled in. */
export function joinUrl(code: string): string {
  return `${window.location.origin}${window.location.pathname}#/remote?join=${code}`;
}

/** The waiting room: the code to share, who has joined, and Start for the host. */
export function RemoteRoom() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const [link, setLink] = useState<RemoteLink | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void getLink(db, code).then((l) => live && setLink(l ?? null));
    const tick = async () => {
      try {
        const r = await syncRemote(db, remoteApi, code);
        if (!live) return;
        setLink(r.link);
        setOffline(false);
        // The match has begun (or this device is already in it): go to the game.
        if (r.link.gameId) return void navigate(`/game/${r.link.gameId}`, { replace: true });
      } catch (e) {
        if (!live) return;
        if (e instanceof Error && /No remote match/.test(e.message)) return;
        setOffline(true);
      }
      if (live) timer = setTimeout(() => void tick(), 1000);
    };
    void tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code, navigate]);

  if (link === undefined) return <Header title="Remote match" />;
  if (link === null) {
    return (
      <>
        <Header title="Remote match" />
        <section className={ui.section}>
          <p style={{ margin: 0 }}>This device isn&rsquo;t in match {code}.</p>
          <Link to={`/remote?join=${code}`} className={ui.button}>
            Join it
          </Link>
        </section>
      </>
    );
  }

  const host = link.role === 'host' ? link.me : link.them;
  const guest = link.role === 'guest' ? link.me : link.them;
  const url = joinUrl(link.code);
  const text = `Play darts with me on DART. Match code ${link.code}: ${url}`;

  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'DART match', text });
      else {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      }
    } catch {
      // Cancelled, or not allowed: the code is on screen anyway.
    }
  };

  const start = async () => {
    setBusy(true);
    setProblem('');
    try {
      const l = await startHosted(db, remoteApi, link.code);
      if (l.gameId) void navigate(`/game/${l.gameId}`, { replace: true });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    await closeRemote(db, remoteApi, link.code).catch(() => undefined);
    await forgetLink(db, link.code);
    void navigate('/remote', { replace: true });
  };

  return (
    <>
      <Header title="Remote match" />
      {offline && (
        <p className={styles.banner} role="status">
          No connection. Trying again…
        </p>
      )}
      <section className={ui.section} aria-labelledby="code">
        <h2 id="code" className={ui.label}>
          Match code
        </h2>
        <p className={styles.code} data-testid="match-code">
          {link.code}
        </p>
        <p className={ui.muted} style={{ margin: 0, textAlign: 'center' }}>
          {gameLabel({ type: link.game.type, settings: link.game.settings } as GameRecord)}
        </p>
        {link.role === 'host' && (
          <button type="button" className={ui.button} onClick={() => void share()}>
            {copied ? 'Copied: paste it in a message' : 'Share the code'}
          </button>
        )}
      </section>
      <section className={ui.section} aria-label="Players">
        <div className={styles.people}>
          <div>
            <span className={ui.muted}>Host</span>
            <strong>{host?.name ?? '…'}</strong>
          </div>
          <div>
            <span className={ui.muted}>Guest</span>
            <strong>{guest?.name ?? 'Waiting…'}</strong>
          </div>
        </div>
        <p role="status" className={ui.muted} style={{ margin: 0, textAlign: 'center' }}>
          {link.status === 'closed'
            ? 'This match has been cancelled.'
            : link.role === 'host'
              ? guest
                ? `${guest.name} is here. Start when you're both ready.`
                : 'Waiting for the other player to join with the code…'
              : `Waiting for ${host?.name ?? 'the host'} to start…`}
        </p>
        {problem && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            {problem}
          </p>
        )}
        {link.role === 'host' && link.status !== 'closed' && (
          <button type="button" className={ui.primary} disabled={!guest || busy} onClick={() => void start()}>
            {busy ? 'Starting…' : 'Start match'}
          </button>
        )}
        <button type="button" className={ui.button} onClick={() => void cancel()}>
          {link.role === 'host' ? 'Cancel match' : 'Leave'}
        </button>
      </section>
    </>
  );
}
