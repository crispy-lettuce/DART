import type { Dart } from '../../engine';
import { Sheet } from '../components/Sheet';
import { BotTurn } from '../game/BotTurn';
import ui from '../ui.module.css';
import styles from './remote.module.css';
import { QUICK_MESSAGES, type RemoteControl } from './useRemoteGame';

/** "You're offline" or "Opponent offline", under the header of a remote match. */
export function RemoteBanner({ remote }: { remote: RemoteControl }) {
  const text = remote.offline
    ? 'No connection. Your darts are saved and will be sent when you reconnect.'
    : remote.opponentOffline
      ? `${remote.themName} is offline`
      : remote.link.status === 'closed'
        ? 'This match has ended'
        : '';
  if (!text) return null;
  return (
    <p className={styles.banner} role="status" data-testid="remote-banner">
      {text}
    </p>
  );
}

export function QuickMessages({ remote }: { remote: RemoteControl }) {
  return (
    <div className={styles.quick} aria-label="Quick messages">
      {QUICK_MESSAGES.map((m) => (
        <button key={m} type="button" className={ui.button} onClick={() => remote.say(m)}>
          {m}
        </button>
      ))}
    </div>
  );
}

/** In place of the entry pad while the other player throws: their darts as they arrive. */
export function RemoteTurn({
  remote,
  name,
  darts,
  locked,
  onUndo,
}: {
  remote: RemoteControl;
  name: string;
  darts: readonly { dart: Dart }[];
  locked: 'bust' | 'checkout' | null;
  onUndo: () => void;
}) {
  return (
    <BotTurn name={name} darts={darts} locked={locked} testId="remote-turn">
      {/* Your own visit can be taken back until the other player enters a dart (spec: Corrections). */}
      {remote.canUndo && darts.length === 0 && (
        <button type="button" className={ui.button} onClick={onUndo}>
          Undo my last visit
        </button>
      )}
      <QuickMessages remote={remote} />
    </BotTurn>
  );
}

/** The other player asked to undo their last visit. */
export function UndoAskSheet({ remote }: { remote: RemoteControl }) {
  return (
    <Sheet title={`${remote.themName} asks to undo`}>
      <p className={ui.muted} style={{ margin: 0 }}>
        Their last visit is taken back. Anything you have entered since is taken back too, and you throw it again.
      </p>
      <button type="button" className={ui.primary} onClick={() => void remote.answerUndo(true)}>
        Allow
      </button>
      <button type="button" className={ui.button} onClick={() => void remote.answerUndo(false)}>
        Say no
      </button>
    </Sheet>
  );
}

/** A remote message, shown for a moment. */
export function RemoteToast({ remote, className }: { remote: RemoteControl; className?: string | undefined }) {
  if (!remote.toast) return null;
  return (
    <div className={className} role="status" data-testid="remote-toast">
      {remote.toast}
    </div>
  );
}
