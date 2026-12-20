import { type CSSProperties, useId, useState } from 'react';
import { Link } from 'react-router';
import type { DashPoint, StatFormat } from '../../engine';
import { dateLabel } from '../history/HistoryScreen';
import styles from './dashboard.module.css';
import { nearestIndex, niceTicks, scale } from './chart';

const shortDate = (ms: number) => dateLabel(ms).replace(/^\w+ /, '');

const W = 360;
const H = 180;
const M = { l: 46, r: 16, t: 14, b: 28 };

/** One player's line on the chart. The first series is the person the page is about. */
export interface ChartSeries {
  readonly id: string;
  readonly name: string;
  readonly points: readonly DashPoint[];
  /** The figure for the whole period, shown in the key when players are compared. */
  readonly figure?: string | null;
}

const SHAPES = ['circle', 'square', 'triangle', 'diamond'] as const;
type Shape = (typeof SHAPES)[number];
const shapeOf = (i: number): Shape => SHAPES[i % SHAPES.length] ?? 'circle';
/** The first player keeps the ink colour; the others take the series colours (see tokens.css). */
export const colourOf = (i: number) => (i === 0 ? 'var(--color-fg)' : `var(--series-${Math.min(i + 1, 4)})`);

/** A dot, square, triangle or diamond: each player has their own shape as well as their own colour. */
function Marker({
  shape,
  x,
  y,
  r,
  className,
  style,
}: {
  shape: Shape;
  x: number;
  y: number;
  r: number;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}) {
  if (shape === 'square') {
    return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} className={className} style={style} />;
  }
  if (shape === 'triangle') {
    const pts = `${x},${y - r * 1.25} ${x + r * 1.15},${y + r * 0.85} ${x - r * 1.15},${y + r * 0.85}`;
    return <polygon points={pts} className={className} style={style} />;
  }
  if (shape === 'diamond') {
    const pts = `${x},${y - r * 1.3} ${x + r * 1.3},${y} ${x},${y + r * 1.3} ${x - r * 1.3},${y}`;
    return <polygon points={pts} className={className} style={style} />;
  }
  return <circle cx={x} cy={y} r={r} className={className} style={style} />;
}

export function KeyMarker({ index }: { index: number }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className={styles.keyMarker}>
      <Marker
        shape={shapeOf(index)}
        x={8}
        y={8}
        r={5}
        style={{ fill: colourOf(index), stroke: colourOf(index), strokeWidth: 1 }}
      />
    </svg>
  );
}

/**
 * One statistic over the matches of a period, for one player or several: a line with a marker per
 * match for each player, a dashed line for the previous period (one player only), a readout of
 * the match under the finger or cursor (the latest by default), and a table of the same figures.
 * One axis only: to look at another statistic, pick it in the list. With several players the
 * matches of all of them share one axis, in the order they were played; each player's line joins
 * only their own matches.
 */
export function TrendChart({
  series,
  label,
  format,
  kind: format0,
  previous,
}: {
  series: readonly ChartSeries[];
  label: string;
  format: (n: number) => string;
  /** How the figure is counted, to keep whole-number axes for counts. */
  kind: StatFormat;
  previous: number | null;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const tableId = useId();

  const many = series.length > 1;
  const prev = many ? null : previous;

  // Every match of every player, once, oldest first: the positions along the bottom.
  const slotAt = new Map<string, number>();
  for (const sr of series)
    for (const p of sr.points) slotAt.set(p.gameId, Math.min(slotAt.get(p.gameId) ?? p.at, p.at));
  const slots = [...slotAt.entries()].sort((a, b) => a[1] - b[1]).map(([gameId, at]) => ({ gameId, at }));
  const slotOf = new Map(slots.map((sl, i) => [sl.gameId, i]));

  const values = series.flatMap((sr) => sr.points.map((p) => p.value));
  const lo = Math.min(...values, ...(prev === null ? [] : [prev]));
  const hi = Math.max(...values, ...(prev === null ? [] : [prev]));
  const whole = format0 === 'int' || format0 === 'darts';
  const ticks = niceTicks(lo, hi, 3, { integer: whole, nonNegative: lo >= 0 });
  const y0 = ticks[0] ?? 0;
  const y1 = ticks.at(-1) ?? 1;
  const y = scale(y0, y1, H - M.b, M.t);

  // Matches are spaced evenly in the order they were played, so several on one day stay readable.
  const x = scale(0, Math.max(1, slots.length - 1), M.l + 8, W - M.r - 8);
  const xs = slots.map((_, i) => x(i));

  const active = Math.min(picked ?? slots.length - 1, slots.length - 1);

  const pick = (clientX: number, svg: SVGSVGElement) => {
    const r = svg.getBoundingClientRect();
    const i = nearestIndex(xs, ((clientX - r.left) * W) / (r.width || W));
    if (i >= 0) setPicked(i);
  };

  if (slots.length === 0) return null;

  // Each player's match nearest the chosen position (the very match, if they played it).
  const nearest = series.map((sr) => {
    const at = nearestIndex(
      sr.points.map((p) => slotOf.get(p.gameId) ?? 0),
      active,
    );
    return sr.points[at] ?? null;
  });
  const first = series[0];
  const a = nearest[0];

  return (
    <div className={styles.chart}>
      {many && (
        <ul className={styles.key} aria-label="Players on the chart">
          {series.map((sr, i) => (
            <li key={sr.id} className={styles.keyItem}>
              <KeyMarker index={i} />
              <span>
                <strong>{sr.name}</strong>
                {sr.points.length === 0 ? (
                  <span className={styles.muted}> · no matches here</span>
                ) : sr.figure ? (
                  <span className={styles.muted}> · {sr.figure} over the period</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!many && a && (
        <p className={styles.readout} aria-live="polite" data-testid="chart-readout">
          <strong>{format(a.value)}</strong>
          <span className={styles.muted}> · {dateLabel(a.at)} · </span>
          <Link to={`/stats/${a.gameId}`}>Open match</Link>
        </p>
      )}
      {many && (
        <ul className={styles.readouts} aria-live="polite" data-testid="chart-readout">
          {series.map((sr, i) => {
            const p = nearest[i];
            if (!p) return null;
            return (
              <li key={sr.id} className={styles.readoutRow}>
                <KeyMarker index={i} />
                <span>
                  <strong>{format(p.value)}</strong>
                  <span className={styles.muted}>
                    {' '}
                    {sr.name} · {dateLabel(p.at)} ·{' '}
                  </span>
                  <Link to={`/stats/${p.gameId}`}>Open match</Link>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={`${label} by match${many ? `, ${series.map((sr) => sr.name).join(', ')}` : ''}. ${slots.length} ${slots.length === 1 ? 'match' : 'matches'}. Use the left and right arrow keys to move between them.`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') setPicked(Math.max(0, active - 1));
          else if (e.key === 'ArrowRight') setPicked(Math.min(slots.length - 1, active + 1));
          else return;
          e.preventDefault();
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className={styles.svg}
          role="img"
          aria-label={
            many
              ? `${label}: ${series.map((sr) => `${sr.name} latest ${sr.points.length > 0 ? format(sr.points.at(-1)?.value ?? 0) : 'none'}`).join('; ')}`
              : `${label}: ${slots.length} ${slots.length === 1 ? 'point' : 'points'}, latest ${format(first?.points.at(-1)?.value ?? 0)}`
          }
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
          {prev !== null && (
            <g>
              <line x1={M.l} x2={W - M.r} y1={y(prev)} y2={y(prev)} className={styles.previous} />
              <text x={W - M.r} y={y(prev) - 4} className={styles.tick} textAnchor="end">
                Before {format(prev)}
              </text>
            </g>
          )}
          <line x1={xs[active]} x2={xs[active]} y1={M.t} y2={H - M.b} className={styles.cross} />
          {series.map((sr, i) => (
            <polyline
              key={sr.id}
              points={sr.points.map((p) => `${xs[slotOf.get(p.gameId) ?? 0]},${y(p.value)}`).join(' ')}
              className={styles.line}
              style={many ? { stroke: colourOf(i) } : undefined}
            />
          ))}
          {series.map((sr, i) =>
            sr.points.map((p) => {
              const here = nearest[i] === p;
              const px = xs[slotOf.get(p.gameId) ?? 0] ?? 0;
              if (!many) {
                return (
                  <Marker
                    key={p.gameId}
                    shape="circle"
                    x={px}
                    y={y(p.value)}
                    r={here ? 6 : 4}
                    className={here ? styles.dotActive : styles.dot}
                  />
                );
              }
              const c = colourOf(i);
              return (
                <Marker
                  key={`${sr.id}:${p.gameId}`}
                  shape={shapeOf(i)}
                  x={px}
                  y={y(p.value)}
                  r={here ? 6 : 4}
                  style={{ fill: here ? c : 'var(--color-bg)', stroke: c, strokeWidth: 2 }}
                />
              );
            }),
          )}
          <text x={M.l} y={H - 8} className={styles.tick} textAnchor="start">
            {shortDate(slots[0]?.at ?? 0)}
          </text>
          <text x={W - M.r} y={H - 8} className={styles.tick} textAnchor="end">
            {shortDate(slots.at(-1)?.at ?? 0)}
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
              {many ? (
                series.map((sr) => (
                  <th key={sr.id} scope="col">
                    {sr.name}
                  </th>
                ))
              ) : (
                <th scope="col">{label}</th>
              )}
              <th scope="col">
                <span className={styles.srOnly}>Match</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...slots].reverse().map((sl) => (
              <tr key={sl.gameId}>
                <td>{dateLabel(sl.at)}</td>
                {series.map((sr) => {
                  const p = sr.points.find((q) => q.gameId === sl.gameId);
                  return <td key={sr.id}>{p ? format(p.value) : '–'}</td>;
                })}
                <td>
                  <Link to={`/stats/${sl.gameId}`}>Open</Link>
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
