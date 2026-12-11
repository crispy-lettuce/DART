import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { db } from '../../data';
import { usePlayers } from '../../data/hooks';
import { addPlayer, cleanName } from '../../data/players';
import { type RemoteLink, joinMatch, listLinks, normaliseCode, remoteApi } from '../../data/remote';
import { getValue, setValue } from '../../data/settings';
import { Header } from '../components/Header';
import ui from '../ui.module.css';
import styles from './remote.module.css';

const LAST_ME = 'remote.lastPlayer';

/** The Remote tab: join a match with its code, see your remote matches, or learn how to host. */
export function RemoteScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const players = usePlayers();
  const links = useLiveQuery(() => listLinks(db), []);
  const [code, setCode] = useState(params.get('join') ?? '');
  const [who, setWho] = useState('');
  const [newName, setNewName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  // Remember who you played as last time.
  useEffect(() => {
    void getValue<string>(db, LAST_ME).then((id) => id && setWho((w) => w || id));
  }, []);
  const list = players ?? [];
  const chosen = list.find((p) => p.id === who) ?? (list.length > 0 && !newName ? list[0] : undefined);
  const normal = normaliseCode(code);
  const name = cleanName(newName);

  const join = async () => {
    // Join stays tappable and says what is missing, rather than greying out (docs/MODERNIST.md, stage 3).
    if (code.trim() === '') return setProblem('Type the 6-letter code first.');
    if (!normal) return setProblem('A match code is 6 letters and numbers, like K7QM2X.');
    if (!chosen && !name) return setProblem('Type your name first.');
    setBusy(true);
    setProblem('');
    try {
      const me = name ? await addPlayer(db, { name }) : chosen;
      if (!me) throw new Error('Pick who you are, or type your name.');
      await setValue(db, LAST_ME, me.id);
      const link = await joinMatch(db, remoteApi, normal, { id: me.id, name: me.name });
      void navigate(`/remote/${link.code}`);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const open = (links ?? []).filter((l) => l.status !== 'closed');

  return (
    <>
      <Header title="Remote" />
      <section className={ui.section} aria-labelledby="join">
        <h2 id="join" className={ui.label}>
          Join a match
        </h2>
        <p className={ui.muted} style={{ margin: 0 }}>
          Play someone at their own board. Type the code they sent you.
        </p>
        {/* Visible labels, not placeholders that vanish as you type (docs/MODERNIST.md, stage 4). */}
        <label className={styles.field}>
          <span className={ui.label}>Match code</span>
          <input
            className={`${ui.input} ${styles.codeInput}`}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={8}
            placeholder="6 letters"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        {list.length > 0 && (
          <label className={styles.field}>
            <span className={ui.label}>Play as</span>
            <select
              className={ui.input}
              value={chosen?.id ?? ''}
              disabled={name !== ''}
              onChange={(e) => setWho(e.target.value)}
            >
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={styles.field}>
          <span className={ui.label}>{list.length > 0 ? 'Or a new player' : 'Your name'}</span>
          <input
            className={ui.input}
            autoComplete="name"
            maxLength={24}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </label>
        {problem && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            {problem}
          </p>
        )}
        <button type="button" className={ui.primary} disabled={busy} onClick={() => void join()}>
          {busy ? 'Joining…' : 'Join'}
        </button>
      </section>

      <section className={ui.section} aria-labelledby="host">
        <h2 id="host" className={ui.label}>
          Host a match
        </h2>
        <p className={ui.muted} style={{ margin: 0 }}>
          Set up X01 or Cricket with just yourself, then tap Invite remote player. You get a code to send to the other
          player.
        </p>
        <Link to="/play" className={ui.button}>
          Set up a match
        </Link>
      </section>

      {open.length > 0 && (
        <section className={ui.section} aria-labelledby="mine">
          <h2 id="mine" className={ui.label}>
            Your remote matches
          </h2>
          <ul className={styles.list}>
            {open.map((l) => (
              <LinkRow key={l.code} link={l} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function LinkRow({ link }: { link: RemoteLink }) {
  const vs = link.them ? `v ${link.them.name}` : 'Waiting for someone to join';
  return (
    <li className={styles.item}>
      <span>
        <strong>{link.code}</strong> · {link.me.name} {vs}
      </span>
      <Link to={`/remote/${link.code}`} className={ui.button}>
        Open
      </Link>
    </li>
  );
}
