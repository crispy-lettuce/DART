import { Link } from 'react-router';
import { Header } from '../components/Header';
import ui from '../ui.module.css';
import styles from './practice.module.css';

const READY = [
  { id: 'atc', name: 'Around the Clock', text: 'Hit 1 to 20 in order, then the bull.' },
  { id: 'bobs27', name: "Bob's 27", text: 'Three darts at each double. Hits add, misses cost.' },
  { id: 'doubles', name: 'Doubles training', text: 'Hit each chosen double in turn. Fewest darts wins.' },
  { id: 'singles', name: 'Singles training', text: 'Three darts at each number. Scores the multiplier.' },
  { id: 'shanghai', name: 'Shanghai', text: "Score on the round's number. S, D and T wins." },
  { id: 'halveit', name: 'Halve It', text: 'Score on each target. Miss them all and halve.' },
  { id: 'randomcheckout', name: 'Random Checkout', text: 'Take finishes dealt from score brackets.' },
  { id: 'score', name: 'Score training', text: 'Type in each visit total. Track your average.' },
  { id: 'checkout121', name: '121 Checkout', text: 'Finish the target. Finish it and it goes up.' },
] as const;

const LATER: string[] = [];

/** The practice games: pick one to set it up. */
export function PracticeHub() {
  return (
    <>
      <Header title="Practice games" back="/play" />
      <section className={ui.section} aria-label="Games">
        <div className={styles.tiles}>
          {READY.map((g) => (
            <Link key={g.id} to={`/play/practice/${g.id}`} className={styles.tile}>
              <span className={styles.tileName}>{g.name}</span>
              <span className={ui.muted}>{g.text}</span>
            </Link>
          ))}
          {LATER.map((name) => (
            <div key={name} className={styles.tileLater}>
              <span className={styles.tileName}>{name}</span>
              <span>Coming soon</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
