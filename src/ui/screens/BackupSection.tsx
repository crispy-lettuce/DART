import { useState } from 'react';
import { formatCode, generateCode, syncer, useSyncStatus } from '../../data/sync';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './BackupSection.module.css';

function ago(ms: number | null): string {
  if (ms === null) return 'not yet';
  const mins = Math.floor((Date.now() - ms) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? `today ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

type Panel = 'consent' | 'code' | 'restore' | 'off' | null;

export function BackupSection() {
  const s = useSyncStatus();
  const [panel, setPanel] = useState<Panel>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const showCode = async () => {
    setCode((await syncer.getCode()) ?? '');
    setPanel('code');
  };

  const turnOn = async () => {
    const fresh = generateCode();
    setCode(fresh);
    setPanel('code');
    await syncer.enable(fresh);
  };

  let line: string;
  if (!s.enabled) line = 'Backup is off. Your matches are saved on this device only.';
  else if (s.phase === 'syncing') line = 'Backing up…';
  else if (s.phase === 'offline')
    line = `Offline. ${s.pending} change${s.pending === 1 ? '' : 's'} will be backed up when you are back online.`;
  else if (s.phase === 'error') line = `Backup problem: ${s.error ?? 'unknown'}`;
  else if (s.pending > 0) line = `${s.pending} change${s.pending === 1 ? '' : 's'} waiting to be backed up.`;
  else line = `Backed up ${ago(s.lastSync)}.`;

  return (
    <section className={ui.section} aria-labelledby="backup-h">
      <h2 id="backup-h" className={ui.label}>
        Backup
      </h2>
      <p
        className={s.phase === 'error' ? ui.error : ''}
        style={{ margin: 0 }}
        role="status"
        data-testid="backup-status"
      >
        {line}
      </p>
      {s.conflicts > 0 && (
        <p className={ui.muted} style={{ margin: 0 }}>
          {s.conflicts} dart{s.conflicts === 1 ? ' was' : 's were'} entered on two devices at once. Each device kept its
          own copy; play a match on one device at a time.
        </p>
      )}

      {!s.enabled ? (
        <>
          <button type="button" className={ui.inverse} onClick={() => setPanel('consent')}>
            Turn on automatic backup
          </button>
          <button
            type="button"
            className={ui.button}
            onClick={() => {
              setProblem('');
              setCode('');
              setPanel('restore');
            }}
          >
            Restore from a recovery code
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className={ui.button}
            onClick={() => void syncer.syncNow()}
            disabled={s.phase === 'syncing'}
          >
            Back up now
          </button>
          <button type="button" className={ui.button} onClick={() => void showCode()}>
            Show recovery code
          </button>
          <button type="button" className={ui.button} onClick={() => setPanel('off')}>
            Turn off backup
          </button>
        </>
      )}

      {panel === 'consent' && (
        <Sheet title="Back up your matches?" onClose={() => setPanel(null)}>
          <p style={{ margin: 0 }}>
            DART will copy your players and matches (names, darts and scores) to a free online database run for this
            app, in Ireland. It happens in the background whenever you are online.
          </p>
          <p style={{ margin: 0 }}>
            You get a <strong>recovery code</strong>. It is the only way to get your data back on a new phone, and
            anyone who has it can read and change your backup. DART can&rsquo;t recover it if you lose it, so keep it
            somewhere safe.
          </p>
          <button type="button" className={ui.primary} onClick={() => void turnOn()}>
            Turn on backup
          </button>
          <button type="button" className={ui.button} onClick={() => setPanel(null)}>
            Not now
          </button>
        </Sheet>
      )}

      {panel === 'code' && <CodeSheet code={code} onDone={() => setPanel(null)} />}

      {panel === 'restore' && (
        <Sheet title="Restore a backup" onClose={() => setPanel(null)}>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              setBusy(true);
              setProblem('');
              void syncer
                .restore(code)
                .then((r) => {
                  if (r.found) setPanel(null);
                  else setProblem('No backup found for that code. Check it and try again.');
                })
                .catch((err: unknown) => setProblem(err instanceof Error ? err.message : String(err)))
                .finally(() => setBusy(false));
            }}
          >
            <label className={styles.field}>
              <span className={ui.label}>Recovery code</span>
              <input
                className={`${ui.input} ${styles.codeInput}`}
                value={code}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX-XXXX-…"
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <p className={ui.muted} style={{ margin: 0 }}>
              Matches and players from the backup are added to this device. Nothing on this device is removed.
            </p>
            {problem && (
              <p className={ui.error} role="alert">
                {problem}
              </p>
            )}
            <button type="submit" className={ui.primary} disabled={busy || code.trim() === ''}>
              {busy ? 'Restoring…' : 'Restore'}
            </button>
            <button type="button" className={ui.button} onClick={() => setPanel(null)}>
              Cancel
            </button>
          </form>
        </Sheet>
      )}

      {panel === 'off' && (
        <Sheet title="Turn off backup?" onClose={() => setPanel(null)}>
          <p style={{ margin: 0 }}>Your matches stay on this device either way.</p>
          {problem && (
            <p className={ui.error} role="alert">
              {problem}
            </p>
          )}
          <button
            type="button"
            className={ui.inverse}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setProblem('');
              void syncer
                .disable(true)
                .then(() => setPanel(null))
                .catch((err: unknown) => setProblem(err instanceof Error ? err.message : String(err)))
                .finally(() => setBusy(false));
            }}
          >
            Turn off and delete the online copy
          </button>
          <button
            type="button"
            className={ui.button}
            disabled={busy}
            onClick={() => void syncer.disable(false).then(() => setPanel(null))}
          >
            Turn off, keep the online copy
          </button>
          <button type="button" className={ui.button} onClick={() => setPanel(null)}>
            Keep backup on
          </button>
        </Sheet>
      )}
    </section>
  );
}

function CodeSheet({ code, onDone }: { code: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = formatCode(code);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  return (
    <Sheet title="Your recovery code" onClose={onDone}>
      <p style={{ margin: 0 }}>
        Keep this somewhere safe, such as a password manager or a note only you can see. You will need it to restore
        your matches on a new phone.
      </p>
      <p className={styles.code} data-testid="recovery-code">
        {text}
      </p>
      <div className={styles.twoUp}>
        <button
          type="button"
          className={ui.button}
          onClick={() => {
            void navigator.clipboard
              ?.writeText(text)
              .then(() => setCopied(true))
              .catch(() => setCopied(false));
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        {canShare && (
          <button
            type="button"
            className={ui.button}
            onClick={() => void navigator.share({ text }).catch(() => undefined)}
          >
            Share
          </button>
        )}
      </div>
      <button type="button" className={ui.primary} onClick={onDone}>
        I&rsquo;ve saved it
      </button>
    </Sheet>
  );
}
