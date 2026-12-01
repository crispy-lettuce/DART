import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAccounts } from '../../data/accounts';
import { useCompare, useDefaultOpponent, usePlayers } from '../../data/hooks';
import { type CompareRow, type CompareScope, type Period, compare, inPeriod } from '../../engine';
import { Header } from '../components/Header';
import { Segmented } from '../components/Segmented';
import ui from '../ui.module.css';
import styles from './CompareScreen.module.css';
import profileStyles from './ProfileScreen.module.css';
import { formatStat } from './ProfileScreen';

const PERIODS: { value: Period; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'year', label: 'Past year' },
  { value: 'month', label: 'Past 30 days' },
];

const SCOPES: { value: CompareScope; label: string }[] = [
  { value: 'all', label: 'All matches' },
  { value: 'between', label: 'Against each other' },
];

const pct = (v: number | null) => (v === null ? '–' : `${v.toFixed(0)}%`);

/** Two players side by side: their results against each other, and each one's statistics. */
export function CompareScreen() {
  const [params, setParams] = useSearchParams();
  const players = usePlayers(true);
  const accounts = useAccounts();
  const [period, setPeriod] = useState<Period>('all');
  const [scope, setScope] = useState<CompareScope>('all');
  // The clock is read once, when the screen opens, so the periods are steady while it is on screen.
  const [now] = useState(() => Date.now());

  const known = new Set(players?.map((p) => p.id));
  const fromUrl = (k: string) => {
    const v = params.get(k);
    return v !== null && known.has(v) ? v : '';
  };
  // A: the link, else the first person signed in on this device, else the first player.
  const signedInPlayer = accounts?.find((x) => x.playerId !== null && known.has(x.playerId))?.playerId ?? '';
  const aId = fromUrl('a') || signedInPlayer || (players?.find((p) => !p.archived) ?? players?.[0])?.id || '';
  const opponent = useDefaultOpponent(aId);
  const bId = fromUrl('b') || (opponent && opponent !== aId ? opponent : '') || '';

  const data = useCompare(aId, bId);

  const set = (k: 'a' | 'b', v: string) => {
    const next = new URLSearchParams(params);
    next.set('a', k === 'a' ? v : aId);
    next.set('b', k === 'b' ? v : bId);
    setParams(next, { replace: true });
  };
  const swap = () => {
    const next = new URLSearchParams(params);
    next.set('a', bId);
    next.set('b', aId);
    setParams(next, { replace: true });
  };

  const header = <Header title="Compare players" back="/stats" />;
  if (players === undefined || accounts === undefined) return header;
  if (players.length < 2) {
    return (
      <>
        {header}
        <section className={ui.section}>
          <p style={{ margin: 0 }}>You need at least two saved players to compare.</p>
          <Link to="/more/players" className={ui.button}>
            Players
          </Link>
        </section>
      </>
    );
  }

  const picker = (which: 'a' | 'b', value: string, other: string) => (
    <label className={styles.field}>
      <span className={ui.label}>Player {which.toUpperCase()}</span>
      <select
        className={styles.select}
        value={value}
        onChange={(e) => set(which, e.target.value)}
        aria-label={`Player ${which.toUpperCase()}`}
      >
        {value === '' && <option value="">Choose…</option>}
        {players.map((p) => (
          <option key={p.id} value={p.id} disabled={p.id === other}>
            {p.name}
            {p.archived ? ' (archived)' : ''}
          </option>
        ))}
      </select>
    </label>
  );

  let body: React.ReactNode = null;
  if (aId && bId && data) {
    const games = inPeriod(data.games, period, now);
    const c = compare(aId, bId, games, scope);
    const a = data.a.name;
    const b = data.b.name;
    const cell = (r: CompareRow, side: 'a' | 'b') => (
      <td className={r.better === side ? styles.best : undefined} data-better={r.better === side ? 'true' : undefined}>
        {formatStat({ value: r[side], format: r.format })}
      </td>
    );
    body = (
      <>
        <section className={ui.section} aria-label="Against each other">
          <h2 className={profileStyles.gameTitle}>Against each other</h2>
          {c.direct.played === 0 ? (
            <p className={ui.muted} style={{ margin: 0 }}>
              {a} and {b} haven&rsquo;t finished a match against each other in this period.
            </p>
          ) : (
            <>
              <div className={styles.direct}>
                <div className={styles.directSide}>
                  <span className={styles.directWins} data-testid="a-wins">
                    {c.direct.aWon}
                  </span>
                  <span className={styles.directName}>{a}</span>
                </div>
                <span className={ui.muted}>won</span>
                <div className={styles.directSide}>
                  <span className={styles.directWins} data-testid="b-wins">
                    {c.direct.bWon}
                  </span>
                  <span className={styles.directName}>{b}</span>
                </div>
              </div>
              <p className={ui.muted} style={{ margin: 0, textAlign: 'center' }}>
                {c.direct.played} {c.direct.played === 1 ? 'match' : 'matches'}
                {c.direct.drawn > 0 ? ` · ${c.direct.drawn} drawn` : ''}
              </p>
            </>
          )}
        </section>

        <section className={ui.section} aria-label="Scope">
          <Segmented<CompareScope> label="Matches counted" value={scope} onChange={setScope} options={SCOPES} />
          <p className={ui.muted} style={{ margin: 0 }}>
            {scope === 'all'
              ? 'Everything each of them has played, against anyone.'
              : 'Only matches where they played on opposite sides, so the figures are like for like.'}
          </p>
        </section>

        <section className={ui.section} aria-label="Overall">
          <h2 className={profileStyles.gameTitle}>Overall</h2>
          <table className={styles.compareTable} aria-label="Overall">
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">Statistic</span>
                </th>
                <th scope="col">{a}</th>
                <th scope="col">{b}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Matches</th>
                <td>{c.a.played}</td>
                <td>{c.b.played}</td>
              </tr>
              <tr>
                <th scope="row">Wins</th>
                <td>{c.a.wins}</td>
                <td>{c.b.wins}</td>
              </tr>
              <tr>
                <th scope="row">Losses</th>
                <td>{c.a.losses}</td>
                <td>{c.b.losses}</td>
              </tr>
              <tr>
                <th scope="row">Win rate</th>
                <td
                  className={
                    c.a.winRate !== null && c.b.winRate !== null && c.a.winRate > c.b.winRate ? styles.best : undefined
                  }
                >
                  {pct(c.a.winRate)}
                </td>
                <td
                  className={
                    c.a.winRate !== null && c.b.winRate !== null && c.b.winRate > c.a.winRate ? styles.best : undefined
                  }
                >
                  {pct(c.b.winRate)}
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        {c.sections.length === 0 && (
          <section className={ui.section}>
            <p style={{ margin: 0 }}>No finished matches to compare in this period.</p>
          </section>
        )}

        {c.sections.map((s) => (
          <section key={s.key} className={ui.section} aria-labelledby={`cmp-${s.key}`}>
            <div className={profileStyles.gameHead}>
              <h2 id={`cmp-${s.key}`} className={profileStyles.gameTitle}>
                {s.label}
              </h2>
              <span className={ui.muted}>
                {s.a.played} · {s.b.played} played
              </span>
            </div>
            <table className={styles.compareTable} aria-label={`${s.label} comparison`}>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="visually-hidden">Statistic</span>
                  </th>
                  <th scope="col">{a}</th>
                  <th scope="col">{b}</th>
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row">{r.label}</th>
                    {cell(r, 'a')}
                    {cell(r, 'b')}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
        <p className={ui.muted} style={{ margin: '0 var(--gutter)' }}>
          The underlined figure is the better one. Finished matches only.
        </p>
      </>
    );
  }

  return (
    <>
      {header}
      <section className={ui.section} aria-label="Players">
        <div className={styles.pickers}>
          {picker('a', aId, bId)}
          {picker('b', bId, aId)}
        </div>
        <button type="button" className={ui.button} onClick={swap} disabled={!aId || !bId}>
          Swap players
        </button>
      </section>
      <section className={ui.section} aria-label="Period">
        <Segmented<Period> label="Period" value={period} onChange={setPeriod} options={PERIODS} />
      </section>
      {!bId && (
        <section className={ui.section}>
          <p style={{ margin: 0 }}>Choose the second player to compare with.</p>
        </section>
      )}
      {body}
    </>
  );
}
