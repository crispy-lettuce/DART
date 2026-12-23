import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { db } from '../../data';
import { deleteGame, renameGame } from '../../data/games';
import { useLiveGame, usePlayedHere } from '../../data/hooks';
import { gameLabel, matchNames, matchTitle, scoreLine } from '../../data/history';
import { x01Log } from '../../data/rules';
import { type GameEvent, type X01Settings, type X01State, type X01Visit, x01Timing } from '../../engine';
import { CricketReport, cricketReportText } from '../cricket/CricketReport';
import { CheckoutReport, checkoutReportText } from '../practice/CheckoutReport';
import { checkoutResultLine } from '../practice/CheckoutStats';
import { KillerReport, killerReportText } from '../practice/KillerReport';
import { killerResultLine } from '../practice/KillerStats';
import { RandomReport, randomReportText } from '../practice/RandomReport';
import { randomResultLine } from '../practice/RandomStats';
import { ScoreReport, scoreReportText } from '../practice/ScoreReport';
import { scoreResultLine } from '../practice/ScoreStats';
import { PracticeReport, practiceReportText } from '../practice/PracticeReport';
import { resultLine } from '../practice/PracticeStats';
import { Header } from '../components/Header';
import { Sheet } from '../components/Sheet';
import { Heatmap, positionsFor } from '../board/Heatmap';
import { StatsTable } from '../game/sheets';
import ui from '../ui.module.css';
import { EditVisitSheet } from './EditVisitSheet';
import { dateLabel } from './HistoryScreen';
import styles from './history.module.css';
import { legHeading, reportText, timingLines, visitText } from './text';

type Panel = 'rename' | 'delete' | null;

export function MatchReport() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const loaded = useLiveGame(id);
  const here = usePlayedHere(id);
  const [panel, setPanel] = useState<Panel>(null);
  const [title, setTitle] = useState('');
  const [shared, setShared] = useState('');

  if (loaded === undefined) return <Header title="Match" back="/stats/matches" />;
  if (loaded === null || loaded.game.deletedAt !== undefined) {
    return (
      <>
        <Header title="Match" back="/stats/matches" />
        <section className={ui.section}>
          <p style={{ margin: 0 }}>That match isn&rsquo;t on this device.</p>
          <Link to="/stats/matches" className={ui.button}>
            All matches
          </Link>
        </section>
      </>
    );
  }

  const { game, events, replay } = loaded;
  const state = replay.state;
  const names = matchNames(game);
  const heading = matchTitle(game);
  const winner = state.score.winner === null ? null : names[state.score.winner];
  const elsewhere = here === false && game.status === 'inProgress';

  const share = async () => {
    const text =
      state.kind === 'x01'
        ? reportText(game, state, heading)
        : state.kind === 'cricket'
          ? cricketReportText(game, state, heading)
          : state.kind === 'killer'
            ? killerReportText(game, state, heading)
            : state.kind === 'randomcheckout'
              ? randomReportText(game, state, heading)
              : state.kind === 'score'
                ? scoreReportText(game, state, heading)
                : state.kind === 'checkout121'
                  ? checkoutReportText(game, state, heading)
                  : practiceReportText(game, state, heading);
    try {
      if (typeof navigator.share === 'function') await navigator.share({ title: heading, text });
      else {
        await navigator.clipboard.writeText(text);
        setShared('Copied to the clipboard');
      }
    } catch {
      // the share sheet was dismissed
    }
  };

  return (
    <>
      <Header title={heading} back="/stats/matches" />

      <section className={ui.section} aria-label="Result">
        <p className={ui.muted} style={{ margin: 0 }}>
          {dateLabel(game.startedAt)} · {gameLabel(game)}
        </p>
        {game.status === 'finished' && (
          <p className={styles.resultLine}>
            {state.kind === 'killer' ? (
              <>
                {killerResultLine(state, names)} <span className={ui.num}>{scoreLine(state)}</span>
              </>
            ) : state.kind === 'randomcheckout' ? (
              <>
                {randomResultLine(state, names)} <span className={ui.num}>{scoreLine(state)}</span>
              </>
            ) : state.kind === 'score' ? (
              <>
                {scoreResultLine(state, names)} <span className={ui.num}>{scoreLine(state)}</span>
              </>
            ) : state.kind === 'checkout121' ? (
              <>
                {checkoutResultLine(state, names)} <span className={ui.num}>{scoreLine(state)}</span>
              </>
            ) : state.kind !== 'x01' && state.kind !== 'cricket' ? (
              <>
                {resultLine(state, names)} <span className={ui.num}>{scoreLine(state)}</span>
              </>
            ) : (
              <>
                {winner ?? '?'} won <span className={ui.num}>{scoreLine(state)}</span>
              </>
            )}
          </p>
        )}
        {game.status === 'abandoned' && <p className={styles.resultLine}>Abandoned</p>}
        {game.status === 'inProgress' && (
          <>
            <p className={styles.resultLine}>In progress</p>
            {here === true && (
              <Link to={`/game/${game.id}`} className={ui.inverse}>
                Resume
              </Link>
            )}
            {elsewhere && (
              <p className={ui.muted} style={{ margin: 0 }}>
                This remote match is being played on another device.
              </p>
            )}
          </>
        )}
      </section>

      {state.kind === 'x01' ? (
        <X01Report
          state={state}
          names={names}
          gameId={game.id}
          people={game.names}
          events={x01Log(events)}
          rejected={replay.rejected.length}
          editable={!game.remote}
        />
      ) : state.kind === 'cricket' ? (
        <CricketReport state={state} names={names} people={game.names} rejected={replay.rejected.length} />
      ) : state.kind === 'killer' ? (
        <KillerReport state={state} names={names} rejected={replay.rejected.length} />
      ) : state.kind === 'randomcheckout' ? (
        <RandomReport state={state} names={names} rejected={replay.rejected.length} />
      ) : state.kind === 'score' ? (
        <ScoreReport state={state} names={names} rejected={replay.rejected.length} />
      ) : state.kind === 'checkout121' ? (
        <CheckoutReport state={state} names={names} rejected={replay.rejected.length} />
      ) : (
        <PracticeReport state={state} names={names} rejected={replay.rejected.length} />
      )}

      <section className={ui.section} aria-label="Actions">
        <button type="button" className={ui.button} onClick={() => void share()}>
          Share as text
        </button>
        {shared && (
          <p className={ui.muted} role="status" style={{ margin: 0 }}>
            {shared}
          </p>
        )}
        {/* Saving this device's record of a match in play elsewhere could overwrite the live one. */}
        {!elsewhere && (
          <button
            type="button"
            className={ui.button}
            onClick={() => {
              setTitle(game.title ?? '');
              setPanel('rename');
            }}
          >
            Rename
          </button>
        )}
        <button type="button" className={ui.button} onClick={() => setPanel('delete')}>
          Delete match
        </button>
      </section>

      {panel === 'rename' && (
        <Sheet title="Rename match" onClose={() => setPanel(null)}>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              void renameGame(db, game.id, title).then(() => setPanel(null));
            }}
          >
            <label className={styles.form}>
              <span className={ui.label}>Name</span>
              <input
                className={ui.input}
                value={title}
                maxLength={60}
                placeholder={names.join(' v ')}
                autoComplete="off"
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <button type="submit" className={ui.primary}>
              Save
            </button>
            <button type="button" className={ui.button} onClick={() => setPanel(null)}>
              Cancel
            </button>
          </form>
        </Sheet>
      )}

      {panel === 'delete' && (
        <Sheet title="Delete this match?" onClose={() => setPanel(null)}>
          <p style={{ margin: 0 }}>
            It disappears from this device
            {` and, if backup is on, from your other devices`}. This can&rsquo;t be undone.
          </p>
          {elsewhere && (
            <p style={{ margin: 0 }}>It may still be in play on another device. Deleting it removes it there too.</p>
          )}
          <button
            type="button"
            className={ui.primary}
            onClick={() => void deleteGame(db, game.id).then(() => navigate('/stats/matches', { replace: true }))}
          >
            Delete
          </button>
          <button type="button" className={ui.button} onClick={() => setPanel(null)}>
            Keep
          </button>
        </Sheet>
      )}
    </>
  );
}

/** Stats, heatmap and the editable scoresheet of an X01 match. */
function X01Report({
  state,
  names,
  gameId,
  people,
  events,
  rejected,
  editable,
}: {
  state: X01State;
  names: string[];
  gameId: string;
  people: Record<string, string>;
  events: readonly GameEvent<X01Settings>[];
  rejected: number;
  /** Remote matches can't be edited: both phones must keep the same scoresheet. */
  editable: boolean;
}) {
  const [editing, setEditing] = useState<{ visit: X01Visit; who: string } | null>(null);
  const timing = x01Timing(state);
  const timeLines = timingLines(timing, names);
  return (
    <>
      <section className={ui.section} aria-labelledby="stats-h">
        <h2 id="stats-h" className={ui.label}>
          Stats
        </h2>
        <StatsTable state={state} names={names} people={people} />
        {timeLines.map((line) => (
          <p key={line} className={ui.muted} style={{ margin: 0 }} data-testid="match-time">
            {line}
          </p>
        ))}
      </section>

      {names.some((_, i) => positionsFor(state, i).length > 0) && (
        <section className={ui.section} aria-labelledby="heat-h">
          <h2 id="heat-h" className={ui.label}>
            Heatmap
          </h2>
          <Heatmap state={state} names={names} />
        </section>
      )}

      <section className={ui.section} aria-labelledby="sheet-h">
        <h2 id="sheet-h" className={ui.label}>
          Scoresheet
        </h2>
        <p className={ui.muted} style={{ margin: 0 }}>
          {editable
            ? 'Tap Edit on any visit to correct it. Later scores are recalculated.'
            : 'A remote match can’t be edited, so both players keep the same scoresheet.'}
        </p>
        {state.legs.map((leg, li) => (
          <div key={li} className={styles.leg}>
            <h3 className={styles.legHeading}>{legHeading(state, li, names, timing)}</h3>
            <table className={styles.sheet}>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Player</th>
                  <th scope="col">Darts</th>
                  <th scope="col">Scored</th>
                  <th scope="col">Left</th>
                  <th scope="col">
                    <span className="visually-hidden">Edit</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {leg.visits.map((v, vi) => {
                  // In a team match, the person who threw the visit.
                  const who =
                    (state.participants[v.participant]?.members.length ?? 1) > 1
                      ? (people[v.thrower] ?? '?')
                      : (names[v.participant] ?? '?');
                  return (
                    <tr key={vi} className={v.checkout ? styles.checkoutRow : undefined}>
                      <td className={ui.muted}>{vi + 1}</td>
                      <td>{who}</td>
                      <td className={styles.dartsCell}>
                        {v.entry === 'keypad' ? <span className={ui.muted}>total</span> : visitText(v)}
                      </td>
                      <td className={styles.scored}>
                        {v.bust ? <span className={ui.error}>Bust</span> : v.points}
                        {v.checkout && <span className={styles.tag}> ✓</span>}
                      </td>
                      <td className={ui.muted}>{v.endScore}</td>
                      <td>
                        {editable && (
                          <button
                            type="button"
                            className={styles.editButton}
                            aria-label={`Edit visit ${vi + 1} of leg ${leg.legNo}, ${who}`}
                            onClick={() => setEditing({ visit: v, who })}
                          >
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        {rejected > 0 && (
          <p className={ui.error} role="alert" style={{ margin: 0 }}>
            Some saved entries don&rsquo;t fit the rules and are ignored.
          </p>
        )}
      </section>

      {editing && (
        <EditVisitSheet
          gameId={gameId}
          visit={editing.visit}
          events={events}
          who={editing.who}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
