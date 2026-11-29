import { RADIUS, SEGMENT_ORDER } from '../../engine';
import { RINGS, VIEW, polar, sector, wedge } from './geometry';

const INK = 'var(--board-black)';
const CREAM = 'var(--board-cream)';
const RED = 'var(--board-red)';
const GREEN = 'var(--board-green)';
const WIRE = 'var(--board-wire)';

/**
 * The dartboard drawing, to scale in millimetres, centred on (0, 0) with 20 at the top.
 * It is a group, so it can be used in the main board, the magnifier and the heatmap.
 * The colours are the board's own: the one exception to the three-colour rule.
 */
export function BoardArt({ numbers = true }: { numbers?: boolean }) {
  return (
    <g>
      <circle r={VIEW} fill="none" />
      <circle r={RADIUS.doubleOuter + 14} style={{ fill: INK }} />
      {SEGMENT_ORDER.map((n, i) => {
        const [a1, a2] = wedge(i);
        const dark = i % 2 === 0;
        return (
          <g key={n}>
            {RINGS.map((r) => (
              <path
                key={r.name}
                d={sector(r.from, r.to, a1, a2)}
                style={{ fill: r.name === 'treble' || r.name === 'double' ? (dark ? RED : GREEN) : dark ? INK : CREAM }}
              />
            ))}
          </g>
        );
      })}
      <circle r={RADIUS.outerBull} style={{ fill: GREEN }} />
      <circle r={RADIUS.bull} style={{ fill: RED }} />
      {[
        RADIUS.bull,
        RADIUS.outerBull,
        RADIUS.trebleInner,
        RADIUS.trebleOuter,
        RADIUS.doubleInner,
        RADIUS.doubleOuter,
      ].map((r) => (
        <circle key={r} r={r} fill="none" strokeWidth={0.8} style={{ stroke: WIRE }} />
      ))}
      {SEGMENT_ORDER.map((n, i) => {
        const a = i * 18 - 9;
        const p = polar(RADIUS.outerBull, a);
        const q = polar(RADIUS.doubleOuter, a);
        return <line key={n} x1={p.x} y1={p.y} x2={q.x} y2={q.y} strokeWidth={0.8} style={{ stroke: WIRE }} />;
      })}
      {numbers &&
        SEGMENT_ORDER.map((n, i) => {
          const p = polar(RADIUS.doubleOuter + 7.5, i * 18);
          return (
            <text
              key={n}
              x={p.x}
              y={p.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={12}
              fontWeight={700}
              style={{ fill: 'var(--board-cream)', fontFamily: 'var(--font-sans)' }}
            >
              {n}
            </text>
          );
        })}
    </g>
  );
}
