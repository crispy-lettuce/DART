import { Link } from 'react-router';
import { useSetting } from '../../data/hooks';
import type { Theme } from '../../data/settings';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import { Toggle } from '../components/Toggle';
import { BackupSection } from './BackupSection';
import { DataSection } from './DataSection';

export function MoreScreen() {
  const [theme, setTheme] = useSetting('theme');
  return (
    <>
      <Header title="More" />
      <section className={ui.section}>
        <Link to="/more/players" className={ui.button}>
          Players
        </Link>
        <Link to="/more/people" className={ui.button}>
          People and sign-in
        </Link>
      </section>
      <section className={ui.section} aria-labelledby="look">
        <h2 id="look" className={ui.label}>
          Display
        </h2>
        <Segmented<Theme>
          label="Theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'system', label: 'Auto' },
            { value: 'day', label: 'Day' },
            { value: 'night', label: 'Night' },
          ]}
        />
        <p className={ui.muted} style={{ margin: 0 }}>
          Night is easier on the eyes in a dim room by the board. Auto follows your phone.
        </p>
      </section>
      <section className={ui.section} aria-labelledby="scoring">
        <h2 id="scoring" className={ui.label}>
          Scoring
        </h2>
        <GameToggles />
      </section>
      <BackupSection />
      <DataSection />
      <section className={ui.section}>
        <p className={ui.muted} style={{ margin: 0 }}>
          DART {__APP_VERSION__}. Matches are saved on this device, and backed up if you turn backup on.
        </p>
      </section>
    </>
  );
}

/** The settings also shown in the scoreboard's settings drawer. */
export function GameToggles({ checkout = true, confirm = true }: { checkout?: boolean; confirm?: boolean }) {
  const [showCheckout, setShowCheckout] = useSetting('showCheckout');
  const [autoSubmit, setAutoSubmit] = useSetting('autoSubmit');
  const [confirmGameShot, setConfirmGameShot] = useSetting('confirmGameShot');
  const [vibrateOn, setVibrate] = useSetting('vibrate');
  return (
    <div>
      {checkout && <Toggle label="Show checkout" checked={showCheckout} onChange={setShowCheckout} />}
      <Toggle
        label="Auto submit"
        hint="Submit the visit after the third dart."
        checked={autoSubmit}
        onChange={setAutoSubmit}
      />
      {confirm && (
        <Toggle
          label="Confirm game shot"
          hint="Ask before a finishing dart ends the leg."
          checked={confirmGameShot}
          onChange={setConfirmGameShot}
        />
      )}
      <Toggle label="Vibrate" hint="On bust and game shot (Android)." checked={vibrateOn} onChange={setVibrate} />
    </div>
  );
}
