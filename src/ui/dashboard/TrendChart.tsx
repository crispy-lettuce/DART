import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { DashPoint, StatFormat } from '../../engine';
import { dateLabel } from '../history/HistoryScreen';
import styles from './dashboard.module.css';
import { nearestIndex, niceTicks, scale } from './chart';

const shortDate = (ms: number) => dateLabel(ms).replace(/^\w+ /, '');

const W = 360;
const H = 180;
const M = { l: 46, r: 16, t: 14, b: 28 };

/**
 * One statistic over the matches of a period: a line with a dot per match, a dashed line for the
 * previous period, a readout of the match under the finger or cursor (the latest by default),
 * and a table of the same figures. One axis only, one series only: to look at another statistic,
 * pick it in the list.
 */
export function TrendChart({
  points,
  label,
  format,
  kind: format0,
  previous,
}: {
  points: readonly DashPoint[];
  label: string;
  format: (n: number) => string;
  /** How the figure is counted, to keep whole-number axes for counts. */
  kind: StatFormat;
  previous: number | null;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const tableId = useId();

  const values = points.map((p) => p.value);
  const lo = Math.min(...values, ...(previous === null ? [] : [previous]));
  const hi = Math.max(...values, ...(previous === null ? [] : [previous]));
  const whole = format0 === 'int' || format0 === 'darts';
  const ticks = niceTicks(lo, hi, 3, { integer: whole, nonNegative: lo >= 0 });
  const y0 = ticks[0] ?? 0;
  const y1 = ticks.at(-1) ?? 1;
  const y = scale(y0, y1, H - M.b, M.t);

  // Matches are spaced evenly in the order they were played, so several on one day stay readable.
  const x = scale(0, Math.max(1, points.length - 1), M.l + 8, W - M.r - 8);
  const xs = points.map((_, i) => x(i));

  const active = Math.min(picked ?? points.length - 1, points.length - 1);
  const a = points[active];

  const pick = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const i = nearestIndex(xs, ((clientX - r.left) * W) / (r.width || W));
    if (i >= 0) setPicked(i);
  };

  if (points.length === 0 || a === undefined) return null;
  return (
    <div className={styles.chart}>
      <p className={styles.readout} aria-live="polite" data-testid="chart-readout">
        <strong>{format(a.value)}</strong>
        <span className={styles.muted}> · {dateLabel(a.at)} · </span>
        <Link to={`/stats/${a.gameId}`}>Open match</Link>
      </p>
      <div
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={`${label} by match. ${points.length} ${points.length === 1 ? 'match' : 'matches'}. Use the left and right arrow keys to move between them.`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setPicked(Math.max(0, active - 1));
          else if (e.key === 'ArrowRight') setPicked(Math.min(points.length - 1, active + 1));
          else return;
          e.preventDefault();
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={styles.svg}
          role="img"
          aria-label={`${label}: ${points.length} ${points.length === 1 ? 'point' : 'points'}, latest ${format(points.at(-1)?.value ?? 0)}`}
          onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
          onPointerMove={(e) =>
            e.buttons > 0 || e.pointerType === 'mouse' ? pick(e.clientX, e.currentTarget) : undefined
          }
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className={styles.grid} />
              <text x={M.l - 6} y={y(t)} className={styles.tick} textAnchor="end" dominantBaseline="middle">
                {format(t)}
              </text>
            </g>
          ))}
          {previous !== null && (
            <g>
              <line x1={M.l} x2={W - M.r} y1={y(previous)} y2={y(previous)} className={styles.previous} />
              <text x={W - M.r} y={y(previous) - 4} className={styles.tick} textAnchor="end">
                Before {format(previous)}
              </text>
            </g>
          )}
          <polyline points={points.map((p, i) => `${xs[i]},${y(p.value)}`).join(' ')} className={styles.line} />
          <line x1={xs[active]} x2={xs[active]} y1={M.t} y2={H - M.b} className={styles.cross} />
          {points.map((p, i) => (
            <circle
              key={p.gameId}
              cx={xs[i]}
              cy={y(p.value)}
              r={i === active ? 6 : 4}
              className={i === active ? styles.dotActive : styles.dot}
            />
          ))}
          <text x={M.l} y={H - 8} className={styles.tick} textAnchor="start">
            {shortDate(points[0]?.at ?? 0)}
          </text>
          <text x={W - M.r} y={H - 8} className={styles.tick} textAnchor="end">
            {shortDate(points.at(-1)?.at ?? 0)}
          </text>
        </svg>
      </div>
      <button
        type="button"
        className={styles.linkButton}
        aria-expanded={table}
        aria-controls={tableId}
        onClick={() => setTable(!table)}
      >
        {table ? 'Hide table' : 'Show as table'}
      </button>
      {table && (
        <table id={tableId} className={styles.table}>
          <caption className={styles.srOnly}>{label} by match</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">{label}</th>
              <th scope="col">
                <span className={styles.srOnly}>Match</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.gameId}>
                <td>{dateLabel(p.at)}</td>
                <td>{format(p.value)}</td>
                <td>
                  <Link to={`/stats/${p.gameId}`}>Open</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** A tiny line of a statistic over the period, for the list. Decoration: the figures are in the text. */
export function Sparkline({ points }: { points: readonly DashPoint[] }) {
  const w = 72;
  const h = 24;
  if (points.length === 0) return <span className={styles.sparkEmpty} aria-hidden="true" />;
  const vs = points.map((p) => p.value);
  const y = scale(Math.min(...vs), Math.max(...vs), h - 3, 3);
  const x = scale(0, Math.max(1, points.length - 1), 3, w - 3);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={styles.spark} aria-hidden="true">
      {points.length > 1 && (
        <polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} className={styles.sparkLine} />
      )}
      <circle cx={x(points.length - 1)} cy={y(points.at(-1)?.value ?? 0)} r={2.5} className={styles.sparkDot} />
    </svg>
  );
}
