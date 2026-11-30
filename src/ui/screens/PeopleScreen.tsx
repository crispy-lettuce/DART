import { useState } from 'react';
import { db } from '../../data';
import {
  AuthError,
  accountSyncer,
  looksLikeEmail,
  normaliseCode,
  normaliseEmail,
  useAccountStatus,
  useAccounts,
} from '../../data/accounts';
import type { AccountRecord } from '../../data/db';
import { usePlayers } from '../../data/hooks';
import { Header } from '../components/Header';
import { Sheet } from '../components/Sheet';
import ui from '../ui.module.css';
import styles from './PeopleScreen.module.css';

function ago(ms: number | null): string {
  if (ms === null) return 'not yet';
  const mins = Math.floor((Date.now() - ms) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString()
    ? `today ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const problemText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function PeopleScreen() {
  const accounts = useAccounts();
  const players = usePlayers(true);
  const [adding, setAdding] = useState<{ email?: string } | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<{ account: AccountRecord; mode: 'signOut' | 'delete' } | null>(null);

  return (
    <>
      <Header title="People" back="/more" />
      <section className={ui.section}>
        <p style={{ margin: 0 }}>
          Sign in so your profile and match history follow you to any phone or tablet. Two or more people can be signed
          in on the same device: each match is saved to everyone who played in it.
        </p>
        <p className={ui.muted} style={{ margin: 0 }}>
          You sign in with a six-digit code sent to your email. There is no password. Guests don&rsquo;t need an
          account, and nothing is saved online for them.
        </p>
        <button type="button" className={ui.inverse} onClick={() => setAdding({})}>
          + Sign in a person
        </button>
        {accounts && accounts.length > 0 && (
          <ul className={styles.list} aria-label="People on this device">
            {accounts.map((a) => (
              <PersonRow
                key={a.userId}
                account={a}
                name={players?.find((p) => p.id === a.playerId)?.name ?? null}
                onChoose={() => setChoosing(a.userId)}
                onSignIn={() => setAdding({ email: a.email })}
                onLeave={(mode) => setLeaving({ account: a, mode })}
              />
            ))}
          </ul>
        )}
      </section>
      <section className={ui.section} aria-labelledby="privacy-h">
        <h2 id="privacy-h" className={ui.label}>
          What is stored
        </h2>
        <p className={ui.muted} style={{ margin: 0 }}>
          For each person who signs in, DART keeps their email address, their player name, and a copy of the matches
          they played (names, darts and scores) in a free online database run for this app, in Ireland. It is used only
          to bring your history to your other devices. Nobody else can read it, and it is never sold or used for
          adverts. You can delete it all at any time from here.
        </p>
      </section>

      {adding && (
        <SignInSheet
          initialEmail={adding.email ?? ''}
          onClose={() => setAdding(null)}
          onSignedIn={(userId, needsPerson) => {
            setAdding(null);
            if (needsPerson) setChoosing(userId);
          }}
        />
      )}
      {choosing && <PersonSheet userId={choosing} onClose={() => setChoosing(null)} />}
      {leaving && <LeaveSheet account={leaving.account} mode={leaving.mode} onClose={() => setLeaving(null)} />}
    </>
  );
}

function PersonRow({
  account,
  name,
  onChoose,
  onSignIn,
  onLeave,
}: {
  account: AccountRecord;
  name: string | null;
  onChoose: () => void;
  onSignIn: () => void;
  onLeave: (mode: 'signOut' | 'delete') => void;
}) {
  const status = useAccountStatus(account.userId);
  const signedOut = account.session === null;
  let line: string;
  if (signedOut) line = 'Signed out. Matches stay on this device but are not being saved online.';
  else if (status.phase === 'syncing') line = 'Syncing…';
  else if (status.phase === 'offline') line = 'Offline. Changes will sync when you are back online.';
  else if (status.phase === 'error') line = `Problem: ${status.error ?? 'unknown'}`;
  else line = `Synced ${ago(account.lastSync)}.`;
  return (
    <li className={styles.person}>
      <span className={styles.name}>{name ?? 'Who are you?'}</span>
      <span className={ui.muted} style={{ overflowWrap: 'anywhere' }}>
        {account.email}
      </span>
      <span className={status.phase === 'error' ? ui.error : ui.muted} role="status">
        {line}
      </span>
      <div className={styles.actions}>
        {signedOut ? (
          <button type="button" className={ui.button} onClick={onSignIn}>
            Sign in again
          </button>
        ) : (
          <>
            {name === null && (
              <button type="button" className={ui.button} onClick={onChoose}>
                Choose
              </button>
            )}
            <button
              type="button"
              className={ui.button}
              disabled={status.phase === 'syncing'}
              onClick={() => void accountSyncer.syncAccount(account.userId)}
            >
              Sync now
            </button>
          </>
        )}
        <button type="button" className={ui.button} onClick={() => onLeave('signOut')} hidden={signedOut}>
          Sign out
        </button>
        <button type="button" className={ui.button} onClick={() => onLeave('delete')}>
          Delete account
        </button>
      </div>
    </li>
  );
}

function SignInSheet({
  initialEmail,
  onClose,
  onSignedIn,
}: {
  initialEmail: string;
  onClose: () => void;
  onSignedIn: (userId: string, needsPerson: boolean) => void;
}) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const run = (fn: () => Promise<void>) => {
    setBusy(true);
    setProblem('');
    void fn()
      .catch((e: unknown) => setProblem(e instanceof AuthError ? e.message : problemText(e)))
      .finally(() => setBusy(false));
  };

  if (step === 'email') {
    return (
      <Sheet title="Sign in" onClose={onClose}>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await accountSyncer.sendCode(email);
              setCode('');
              setStep('code');
            });
          }}
        >
          <label className={styles.field}>
            <span className={ui.label}>Email</span>
            <input
              className={ui.input}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <p className={ui.muted} style={{ margin: 0 }}>
            We&rsquo;ll email you a six-digit code. If this is your first time, that creates your account.
          </p>
          {problem && (
            <p className={ui.error} role="alert">
              {problem}
            </p>
          )}
          <button type="submit" className={ui.primary} disabled={busy || !looksLikeEmail(email)}>
            {busy ? 'Sending…' : 'Send me a code'}
          </button>
          <button type="button" className={ui.button} onClick={onClose}>
            Cancel
          </button>
        </form>
      </Sheet>
    );
  }
  return (
    <Sheet title="Enter your code" onClose={onClose}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await accountSyncer.signIn(email, code);
            onSignedIn(r.account.userId, r.needsPerson);
          });
        }}
      >
        <p style={{ margin: 0 }}>
          We sent a code to <strong>{normaliseEmail(email)}</strong>. It can take a minute, and may be in your junk
          folder.
        </p>
        <label className={styles.field}>
          <span className={ui.label}>Code</span>
          <input
            className={`${ui.input} ${styles.digits}`}
            inputMode="numeric"
            autoComplete="one-time-code"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        {problem && (
          <p className={ui.error} role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className={ui.primary} disabled={busy || normaliseCode(code).length < 6}>
          {busy ? 'Checking…' : 'Sign in'}
        </button>
        <button
          type="button"
          className={ui.button}
          disabled={busy}
          onClick={() => {
            setProblem('');
            setStep('email');
          }}
        >
          Use a different email
        </button>
      </form>
    </Sheet>
  );
}

/** Who is this person: one of the players here who isn't linked yet, or someone new. */
function PersonSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const players = usePlayers(false);
  const accounts = useAccounts();
  const free = (players ?? []).filter((p) => p.userId === undefined && !accounts?.some((a) => a.playerId === p.id));
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const choose = (choice: { playerId: string } | { name: string }) => {
    setBusy(true);
    setProblem('');
    void accountSyncer
      .linkPerson(userId, choice)
      .then(onClose)
      .catch((e: unknown) => setProblem(problemText(e)))
      .finally(() => setBusy(false));
  };
  return (
    <Sheet title="Who are you?" onClose={onClose}>
      {free.length > 0 && (
        <>
          <p style={{ margin: 0 }}>Are you one of the players already on this device?</p>
          <ul className={styles.choices}>
            {free.map((p) => (
              <li key={p.id}>
                <button type="button" className={ui.button} disabled={busy} onClick={() => choose({ playerId: p.id })}>
                  I&rsquo;m {p.name}
                </button>
              </li>
            ))}
          </ul>
          <p className={ui.muted} style={{ margin: 0 }}>
            Their past matches on this device then join your account.
          </p>
        </>
      )}
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          choose({ name });
        }}
      >
        <label className={styles.field}>
          <span className={ui.label}>{free.length > 0 ? 'Or a new name' : 'Your name'}</span>
          <input
            className={ui.input}
            value={name}
            maxLength={24}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {problem && (
          <p className={ui.error} role="alert">
            {problem}
          </p>
        )}
        <button type="submit" className={ui.primary} disabled={busy || name.trim() === ''}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

function LeaveSheet({
  account,
  mode,
  onClose,
}: {
  account: AccountRecord;
  mode: 'signOut' | 'delete';
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const go = () => {
    setBusy(true);
    setProblem('');
    void (mode === 'signOut' ? accountSyncer.signOut(account.userId) : accountSyncer.deleteAccount(account.userId))
      .then(onClose)
      .catch((e: unknown) => setProblem(problemText(e)))
      .finally(() => setBusy(false));
  };
  const signedOut = account.session === null;
  const forgetLocally = async () => {
    await db.accounts.delete(account.userId);
    onClose();
  };
  return (
    <Sheet title={mode === 'signOut' ? 'Sign out?' : 'Delete this account?'} onClose={onClose}>
      {mode === 'delete' && signedOut ? (
        <>
          <p style={{ margin: 0 }}>
            {account.email} is signed out, so DART can&rsquo;t delete the online account from here. To delete it, sign
            in again first, then choose Delete account.
          </p>
          <p className={ui.muted} style={{ margin: 0 }}>
            Or remove it from this device: the player and matches stay, and the online account is kept.
          </p>
        </>
      ) : mode === 'signOut' ? (
        <p style={{ margin: 0 }}>
          {account.email} stops syncing on this device. Their player and matches stay here, and their online copy is
          kept. Sign in again any time.
        </p>
      ) : (
        <>
          <p style={{ margin: 0 }}>
            This permanently deletes the account for <strong>{account.email}</strong> and everything saved under it
            online: their email address and their copy of their matches.
          </p>
          <p className={ui.muted} style={{ margin: 0 }}>
            Their player and matches stay on this device, and on any other device that already has them, but are no
            longer linked to an account.
          </p>
        </>
      )}
      {problem && (
        <p className={ui.error} role="alert">
          {problem}
        </p>
      )}
      {mode === 'delete' && signedOut ? (
        <button type="button" className={ui.inverse} disabled={busy} onClick={() => void forgetLocally()}>
          Remove from this device
        </button>
      ) : (
        <button type="button" className={mode === 'delete' ? ui.inverse : ui.primary} disabled={busy} onClick={go}>
          {mode === 'signOut' ? 'Sign out' : 'Delete the account'}
        </button>
      )}
      <button type="button" className={ui.button} onClick={onClose}>
        Cancel
      </button>
    </Sheet>
  );
}
