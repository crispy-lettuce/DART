import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { requireCall, say, speechAvailable, voices } from '../../device/caller';
import styles from './MoreScreen.module.css';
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
      <SoundSection />
      <section className={ui.section} aria-labelledby="input">
        <h2 id="input" className={ui.label}>
          Input and display
        </h2>
        <InputToggles />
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
export function GameToggles({
  checkout = true,
  confirm = true,
  x01 = true,
  notable = true,
  inGame = false,
}: {
  checkout?: boolean;
  confirm?: boolean;
  /** Show the X01-only settings (the average on the cards; in a game, the score caller). */
  x01?: boolean;
  /** Show the Notable shots switch (X01, Cricket and Killer). */
  notable?: boolean;
  /** In the scoreboard's drawer: the caller and accessibility mode are here too (spec). */
  inGame?: boolean;
}) {
  const [showCheckout, setShowCheckout] = useSetting('showCheckout');
  const [autoSubmit, setAutoSubmit] = useSetting('autoSubmit');
  const [confirmGameShot, setConfirmGameShot] = useSetting('confirmGameShot');
  const [vibrateOn, setVibrate] = useSetting('vibrate');
  const [showAverage, setShowAverage] = useSetting('showAverage');
  const [caller, setCaller] = useSetting('caller');
  const [callRequire, setCallRequire] = useSetting('callRequire');
  const [accessible, setAccessible] = useSetting('accessible');
  const [celebrations, setCelebrations] = useSetting('celebrations');
  const [notableShots, setNotableShots] = useSetting('notableShots');
  return (
    <div>
      {checkout && <Toggle label="Show checkout" checked={showCheckout} onChange={setShowCheckout} />}
      {x01 && <Toggle label="Show average in match" checked={showAverage} onChange={setShowAverage} />}
      {inGame && x01 && speechAvailable() && (
        <>
          <Toggle label="Score caller" hint="Calls each visit out loud." checked={caller} onChange={setCaller} />
          {caller && (
            <Toggle
              label="“You require” call"
              hint="Says what the next player needs when they are on a finish."
              checked={callRequire}
              onChange={setCallRequire}
            />
          )}
        </>
      )}
      {inGame && (
        <Toggle
          label="Accessibility mode"
          hint="Larger text and stronger contrast."
          checked={accessible}
          onChange={setAccessible}
        />
      )}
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
      {confirm && (
        <Toggle
          label="Leg and match celebrations"
          hint="An animation when a leg or the match is won, with any personal best. Tap to carry on."
          checked={celebrations}
          onChange={setCelebrations}
        />
      )}
      {notable && (
        <Toggle
          label="Notable shots"
          hint="X01: 180s, bullseyes, three misses, busts and match highs. Cricket: nine marks. Killer: a new Killer."
          checked={notableShots}
          onChange={setNotableShots}
        />
      )}
    </div>
  );
}

/** Settings → Input and display: hand, larger text and contrast, keeping the screen on. */
function InputToggles() {
  const [leftHanded, setLeftHanded] = useSetting('leftHanded');
  const [accessible, setAccessible] = useSetting('accessible');
  const [keepAwake, setKeepAwake] = useSetting('keepAwake');
  return (
    <div>
      <Toggle
        label="Left-handed"
        hint="Submit on the left of the keypad and dart pads, Undo and Miss on the right."
        checked={leftHanded}
        onChange={setLeftHanded}
      />
      <Toggle
        label="Large text and high contrast"
        hint="Accessibility mode: bigger text everywhere and stronger greys and lines."
        checked={accessible}
        onChange={setAccessible}
      />
      <Toggle
        label="Keep screen on"
        hint="During a game, so it doesn't lock between visits."
        checked={keepAwake}
        onChange={setKeepAwake}
      />
    </div>
  );
}

/** Settings → Sound: the score caller and its voice. */
function SoundSection() {
  const [caller, setCaller] = useSetting('caller');
  const [callRequire, setCallRequire] = useSetting('callRequire');
  const [voice, setVoice] = useSetting('callerVoice');
  const [list, setList] = useState(() => voices());
  // Browsers load their voices a moment after the page; refresh the list when they arrive.
  useEffect(() => {
    if (!speechAvailable()) return;
    const update = () => setList(voices());
    window.speechSynthesis.addEventListener('voiceschanged', update);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);
  return (
    <section className={ui.section} aria-labelledby="sound">
      <h2 id="sound" className={ui.label}>
        Sound
      </h2>
      {!speechAvailable() ? (
        <p className={ui.muted} style={{ margin: 0 }}>
          This browser can&rsquo;t speak, so the score caller isn&rsquo;t available.
        </p>
      ) : (
        <>
          <Toggle
            label="Score caller"
            hint="X01: calls each visit (“One hundred and eighty!”) and “Game shot”."
            checked={caller}
            onChange={setCaller}
          />
          <Toggle
            label="“You require” call"
            hint="Says what the next player needs when they are on a finish."
            checked={callRequire}
            onChange={setCallRequire}
          />
          <label className={styles.voice}>
            <span className={ui.label}>Voice</span>
            <select
              className={ui.input}
              value={voice}
              aria-label="Caller voice"
              onChange={(e) => setVoice(e.target.value)}
            >
              <option value="">British English (default)</option>
              {list.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={ui.button}
            onClick={() => say(['One hundred and eighty!', requireCall(32, null)], voice)}
          >
            Test the caller
          </button>
        </>
      )}
    </section>
  );
}
