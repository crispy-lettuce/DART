import { useState } from 'react';
import { Link } from 'react-router';
import { db } from '../../data';
import type { PlayerRecord } from '../../data/db';
import { usePlayers } from '../../data/hooks';
import { addPlayer, deletePlayer, updatePlayer } from '../../data/players';
import { DoubleSelect, type PreferredDouble, doubleLabel } from '../components/DoubleSelect';
import { Header } from '../components/Header';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './PlayersScreen.module.css';
import profileStyles from './ProfileScreen.module.css';

export function PlayersScreen() {
  const [showArchived, setShowArchived] = useState(false);
  const players = usePlayers(true);
  const [editing, setEditing] = useState<PlayerRecord | 'new' | null>(null);
  const visible = players?.filter((p) => showArchived || !p.archived);
  const archivedCount = players?.filter((p) => p.archived).length ?? 0;
  return (
    <>
      <Header title="Players" back="/more" />
      <section className={ui.section}>
        <button type="button" className={ui.inverse} onClick={() => setEditing('new')}>
          + Add player
        </button>
        {players && players.length === 0 && (
          <p className={ui.muted} style={{ margin: 0 }}>
            Add the people who play here. Guests can also be added for one game at setup.
          </p>
        )}
        <ul className={styles.list}>
          {visible?.map((p) => (
            <li key={p.id} className={ui.row}>
              <button type="button" className={styles.rowButton} onClick={() => setEditing(p)}>
                <span className={styles.name}>{p.name}</span>
                <span className={ui.muted}>
                  {p.archived ? 'Archived' : p.preferredDouble ? `Prefers ${doubleLabel(p.preferredDouble)}` : ''}
                </span>
              </button>
              <Link
                to={`/more/players/${p.id}`}
                className={profileStyles.profileLink}
                aria-label={`Profile of ${p.name}`}
              >
                Profile
              </Link>
            </li>
          ))}
        </ul>
        {archivedCount > 0 && (
          <button type="button" className={ui.button} onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
          </button>
        )}
      </section>
      {editing && <PlayerSheet player={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function PlayerSheet({ player, onClose }: { player: PlayerRecord | null; onClose: () => void }) {
  const [name, setName] = useState(player?.name ?? '');
  const [preferred, setPreferred] = useState<PreferredDouble>(player?.preferredDouble);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = async () => {
    try {
      if (player) await updatePlayer(db, player.id, { name, preferredDouble: preferred ?? null });
      else await addPlayer(db, { name, ...(preferred === undefined ? {} : { preferredDouble: preferred }) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };
  if (player && confirmDelete) {
    return (
      <Sheet title="Delete this player?" onClose={onClose}>
        <div className={styles.form}>
          <p style={{ margin: 0 }}>
            <strong>{player.name}</strong> will be deleted for good: their profile, statistics and records go, and this
            can&rsquo;t be undone. Their matches stay in History under the name they were played with.
          </p>
          {error && <p className={ui.error}>{error}</p>}
          <button
            type="button"
            className={ui.inverse}
            onClick={() =>
              void deletePlayer(db, player.id)
                .then(onClose)
                .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not delete'))
            }
          >
            Delete {player.name}
          </button>
          <button type="button" className={ui.button} onClick={() => setConfirmDelete(false)}>
            Keep {player.name}
          </button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title={player ? 'Edit player' : 'New player'} onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label className={styles.field}>
          <span className={ui.label}>Name</span>
          <input
            className={ui.input}
            value={name}
            maxLength={24}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className={styles.field} htmlFor="pref-double">
          <span className={ui.label}>Preferred double</span>
          <DoubleSelect id="pref-double" value={preferred} onChange={setPreferred} />
        </label>
        {error && <p className={ui.error}>{error}</p>}
        <button type="submit" className={ui.primary}>
          Save
        </button>
        {player && (
          <button
            type="button"
            className={ui.button}
            onClick={() => void updatePlayer(db, player.id, { archived: !player.archived }).then(onClose)}
          >
            {player.archived ? 'Restore player' : 'Archive player'}
          </button>
        )}
        {player?.archived &&
          (player.userId === undefined ? (
            <button type="button" className={ui.button} onClick={() => setConfirmDelete(true)}>
              Delete player…
            </button>
          ) : (
            <p className={ui.muted} style={{ margin: 0 }}>
              This player is linked to an account, so it can&rsquo;t be deleted here.
            </p>
          ))}
        <button type="button" className={ui.button} onClick={onClose}>
          Cancel
        </button>
      </form>
    </Sheet>
  );
}
