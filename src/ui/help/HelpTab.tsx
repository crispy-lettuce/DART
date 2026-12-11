import { useId, useState } from 'react';
import { Link } from 'react-router';
import { CHANGELOG, CHANGELOG_URL, REPO, splitChange } from '../../app/changelog';
import { Segmented } from '../components/Segmented';
import { showToast } from '../components/toast';
import { formatDate } from '../dates';
import ui from '../ui.module.css';
import { HOW_TO, QUICK_ANSWERS, splitLabels } from './helpContent';
import { type ReportKind, TITLE_MAX, currentFacts, reportUrl } from './report';
import styles from './help.module.css';

/** More → Help: How to, Quick answers, Report a bug or an idea, What's new, About (docs/MODERNIST.md, stage 5). */
export function HelpTab() {
  return (
    <>
      <section className={ui.section} aria-labelledby="howto-h" id="howto">
        <h2 id="howto-h" className={ui.label}>
          How to
        </h2>
        <dl className={styles.howto}>
          {HOW_TO.map((h) => (
            <div key={h.q}>
              <dt>{h.q}</dt>
              <dd>
                {splitLabels(h.a).map((p, i) =>
                  p.label ? (
                    <b key={i} className={styles.ui}>
                      {p.text}
                    </b>
                  ) : (
                    p.text
                  ),
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={ui.section} aria-labelledby="quick-h" id="quick">
        <h2 id="quick-h" className={ui.label}>
          Quick answers
        </h2>
        <ol className={styles.quick}>
          {QUICK_ANSWERS.map((a) => (
            <li key={a.to}>
              <Link to={a.to}>{a.q}</Link>
            </li>
          ))}
        </ol>
      </section>

      <ReportForm />
      <WhatsNew />

      <section className={ui.section} aria-labelledby="about-h" id="about">
        <h2 id="about-h" className={ui.label}>
          About
        </h2>
        <p className={styles.version}>
          DART <span data-testid="app-version">{__APP_VERSION__}</span>
          <span className={ui.muted}> · {__APP_COMMIT__}</span>
        </p>
        <p className={styles.prose}>
          Matches, players and settings are kept in this browser on this device. With backup on, a copy is also kept in
          DART&rsquo;s online database, found again with your backup code. Clearing this site&rsquo;s data in the
          browser removes the copy on this device.
        </p>
        <p className={`${styles.prose} ${ui.muted}`}>
          Typefaces: Inter Tight and Archivo, both under the SIL Open Font License 1.1. DART is free, and its code is on{' '}
          <a href={`https://github.com/${REPO}`} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
          .
        </p>
      </section>
    </>
  );
}

function ReportForm() {
  const [kind, setKind] = useState<ReportKind>('bug');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [problem, setProblem] = useState('');
  const id = useId();
  const send = () => {
    const url = reportUrl(kind, title, details, currentFacts(__APP_VERSION__));
    if (url === null) {
      setProblem('That is too long for GitHub’s link. Shorten it here and add the rest on the GitHub page.');
      return;
    }
    setProblem('');
    // The words stay in the boxes, in case the new tab was blocked.
    window.open(url, '_blank', 'noopener');
    showToast('GitHub is open: send it from there');
  };
  return (
    <section className={`${ui.section} ${styles.form}`} aria-labelledby="report-h" id="report">
      <h2 id="report-h" className={ui.label}>
        Report a bug or an idea
      </h2>
      <p className={`${styles.prose} ${ui.muted}`}>
        This opens a new issue on GitHub for you to send, with a GitHub account. The app adds its version, the page and
        your screen size, and nothing from your matches or names. Issues are public, so leave out anything private.
      </p>
      <Segmented<ReportKind>
        label="Bug or idea"
        value={kind}
        onChange={setKind}
        options={[
          { value: 'bug', label: 'Bug' },
          { value: 'idea', label: 'Idea' },
        ]}
      />
      <label className={styles.field} htmlFor={`${id}-title`}>
        <span className={ui.label}>Title</span>
        <input
          id={`${id}-title`}
          className={ui.input}
          maxLength={TITLE_MAX}
          value={title}
          placeholder={kind === 'bug' ? 'What went wrong, in a few words' : 'What would help, in a few words'}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className={styles.field} htmlFor={`${id}-details`}>
        <span className={ui.label}>Details</span>
        <textarea
          id={`${id}-details`}
          className={`${ui.input} ${styles.details}`}
          rows={5}
          value={details}
          placeholder={kind === 'bug' ? 'What did you do, and what happened?' : 'When would you use it?'}
          onChange={(e) => setDetails(e.target.value)}
        />
      </label>
      {problem && (
        <p className={ui.error} role="alert" style={{ margin: 0 }}>
          {problem}
        </p>
      )}
      <button type="button" className={ui.inverse} disabled={title.trim() === ''} onClick={send}>
        Report on GitHub ↗
      </button>
    </section>
  );
}

function WhatsNew() {
  return (
    <section className={ui.section} aria-labelledby="new-h" id="whats-new">
      <h2 id="new-h" className={ui.label}>
        What&rsquo;s new
      </h2>
      {CHANGELOG.slice(0, 5).map((e) => (
        <article key={e.version} className={styles.entry}>
          <h3 className={styles.entryHead}>
            {formatDate(Date.parse(`${e.date}T12:00:00Z`), 'date')} · {e.version}
            {e.issues.map((n) => (
              <span key={n}>
                {' · '}
                <a href={`https://github.com/${REPO}/issues/${n}`} target="_blank" rel="noreferrer">
                  #{n}
                </a>
              </span>
            ))}
          </h3>
          <ul className={styles.changes}>
            {e.changes.map((c) => {
              const { kind, text } = splitChange(c);
              return (
                <li key={c}>
                  {kind && <b>{kind}:</b>} {text}
                </li>
              );
            })}
          </ul>
        </article>
      ))}
      <a href={CHANGELOG_URL} target="_blank" rel="noreferrer" className={styles.more}>
        The whole list ↗
      </a>
    </section>
  );
}
