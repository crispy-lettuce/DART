import { useRef, useState } from 'react';
import { db } from '../../data';
import {
  type BackupFile,
  backupFileName,
  buildBackup,
  buildCsv,
  csvFileName,
  deleteAllData,
  importBackup,
  parseBackup,
} from '../../data/backup';
import { setValue } from '../../data/settings';
import { syncer, useSyncStatus } from '../../data/sync';
import { useLook } from '../../app/useTheme';
import { Sheet } from '../components/Sheet';
import { canShareFiles, saveFile } from '../files';
import ui from '../ui.module.css';
import styles from './BackupSection.module.css';
import { formatDate } from '../dates';

export const LAST_EXPORT_KEY = 'backup.lastExport';

type Panel = { kind: 'import'; backup: BackupFile; matches: number; players: number } | { kind: 'delete' } | null;

/** More → Your data: a backup file, a spreadsheet of every visit, importing, and deleting everything. */
export function DataSection() {
  const sync = useSyncStatus();
  const fileInput = useRef<HTMLInputElement>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [typed, setTyped] = useState('');
  const [alsoOnline, setAlsoOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const share = canShareFiles();

  const exportBackup = async (viaShare: boolean) => {
    setProblem('');
    try {
      const text = JSON.stringify(await buildBackup(db, __APP_VERSION__));
      const how = await saveFile(backupFileName(), text, 'application/json', viaShare);
      await setValue(db, LAST_EXPORT_KEY, Date.now());
      setNote(how === 'shared' ? 'Backup file shared.' : `Saved ${backupFileName()} to your downloads.`);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return; // share sheet closed
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };

  const exportCsv = async () => {
    setProblem('');
    await saveFile(csvFileName(), await buildCsv(db), 'text/csv');
    setNote(`Saved ${csvFileName()} to your downloads.`);
  };

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    setProblem('');
    setNote('');
    const parsed = parseBackup(await f.text());
    if (fileInput.current) fileInput.current.value = '';
    if (!parsed.ok) return setProblem(parsed.error);
    setPanel({ kind: 'import', backup: parsed.backup, matches: parsed.matches, players: parsed.players });
  };

  const modern = useLook() === 'modernist';
  const deleteButton = (
    <button
      type="button"
      className={modern ? ui.danger : ui.button}
      onClick={() => {
        setTyped('');
        setAlsoOnline(false);
        setProblem('');
        setPanel({ kind: 'delete' });
      }}
    >
      Delete all data…
    </button>
  );

  return (
    <>
      <section className={ui.section} aria-labelledby="data-h" id="data">
        <h2 id="data-h" className={ui.label}>
          Your data
        </h2>
        <p className={ui.muted} style={{ margin: 0 }}>
          A backup file holds every player and match. Keep one somewhere safe, such as Google Drive, as well as or
          instead of automatic backup.
        </p>
        {/* Modernist keeps one filled button per screen: Backup's "Turn on" above. */}
        <button type="button" className={modern ? ui.button : ui.inverse} onClick={() => void exportBackup(share)}>
          {share ? 'Save a backup file…' : 'Download a backup file'}
        </button>
        {share && (
          <button type="button" className={ui.button} onClick={() => void exportBackup(false)}>
            Download a backup file
          </button>
        )}
        <button type="button" className={ui.button} onClick={() => void exportCsv()}>
          Download every visit (CSV)
        </button>
        <button type="button" className={ui.button} onClick={() => fileInput.current?.click()}>
          Import a backup file
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="visually-hidden"
          aria-label="Backup file to import"
          onChange={(e) => void pickFile(e.target.files?.[0])}
        />
        {/* Under Modernist it has its own Danger block at the foot (stage 4). */}
        {!modern && deleteButton}
        {note && (
          <p className={ui.muted} role="status" style={{ margin: 0 }}>
            {note}
          </p>
        )}
        {problem && !panel && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            {problem}
          </p>
        )}

        {panel?.kind === 'import' && (
          <Sheet title="Import this backup?" onClose={() => setPanel(null)}>
            <p style={{ margin: 0 }}>
              It has {panel.matches} match{panel.matches === 1 ? '' : 'es'} and {panel.players} player
              {panel.players === 1 ? '' : 's'}, made {formatDate(Date.parse(panel.backup.exportedAt))}.
            </p>
            <p className={ui.muted} style={{ margin: 0 }}>
              They are added to this device. Nothing here is removed, and anything changed here since is kept.
            </p>
            <button
              type="button"
              className={ui.primary}
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void importBackup(db, panel.backup)
                  .then((r) => {
                    setNote(
                      r.games + r.players + r.events === 0
                        ? 'Nothing new: everything in that backup is already here.'
                        : `Imported ${r.games} match${r.games === 1 ? '' : 'es'} and ${r.players} player${r.players === 1 ? '' : 's'}.`,
                    );
                    setPanel(null);
                  })
                  .catch((e: unknown) => setProblem(e instanceof Error ? e.message : String(e)))
                  .finally(() => setBusy(false));
              }}
            >
              Import
            </button>
            <button type="button" className={ui.button} onClick={() => setPanel(null)}>
              Cancel
            </button>
          </Sheet>
        )}

        {panel?.kind === 'delete' && (
          <Sheet title="Delete all data?" onClose={() => setPanel(null)}>
            <p style={{ margin: 0 }}>
              This deletes every player and match on this device. Settings are kept. It can&rsquo;t be undone, so save a
              backup file first if you might want them back.
            </p>
            {sync.enabled && (
              <>
                <p className={ui.muted} style={{ margin: 0 }}>
                  Automatic backup is on. It will be turned off, or this device would download everything again.
                </p>
                <label className={styles.field} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <input type="checkbox" checked={alsoOnline} onChange={(e) => setAlsoOnline(e.target.checked)} />
                  <span>Also delete the online backup</span>
                </label>
              </>
            )}
            <label className={styles.field}>
              <span className={ui.label}>Type DELETE to confirm</span>
              <input
                className={ui.input}
                value={typed}
                autoComplete="off"
                autoCapitalize="characters"
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
            {problem && (
              <p className={ui.error} role="alert" style={{ margin: 0 }}>
                {problem}
              </p>
            )}
            <button
              type="button"
              className={ui.primary}
              disabled={typed.trim() !== 'DELETE' || busy}
              onClick={() => {
                setBusy(true);
                setProblem('');
                void (async () => {
                  try {
                    if (sync.enabled) await syncer.disable(alsoOnline);
                    await deleteAllData(db);
                    setPanel(null);
                    setNote('All players and matches on this device were deleted.');
                  } catch (e) {
                    setProblem(e instanceof Error ? e.message : String(e));
                  } finally {
                    setBusy(false);
                  }
                })();
              }}
            >
              Delete everything
            </button>
            <button type="button" className={ui.button} onClick={() => setPanel(null)}>
              Keep my data
            </button>
          </Sheet>
        )}
      </section>
      {modern && (
        <section className={ui.section} aria-labelledby="danger-h">
          <h2 id="danger-h" className={ui.label}>
            Danger
          </h2>
          <p className={ui.muted} style={{ margin: 0 }}>
            Deletes every player and match on this device. It can&rsquo;t be undone.
          </p>
          {deleteButton}
        </section>
      )}
    </>
  );
}
