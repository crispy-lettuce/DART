import { UpdatePrompt } from './UpdatePrompt';
import styles from './App.module.css';

/** Phase 0 placeholder: proves the app installs, works offline and updates. */
export function App() {
  return (
    <main className={styles.page}>
      <h1 className={styles.mark} aria-label="DART">
        DART<span className={styles.dot}>.</span>
      </h1>
      <p className={styles.lede}>Darts scorekeeper for a real board.</p>
      <dl className={styles.facts}>
        <div>
          <dt>Status</dt>
          <dd>Foundations. Scoring arrives in the next build.</dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>{__APP_VERSION__}</dd>
        </div>
      </dl>
      <UpdatePrompt />
    </main>
  );
}
