import { useRef, useState } from 'react';
import { type Dart, MISS, dartFromPoint, label, score } from '../../engine';
import { PadFoot } from '../game/pads';
import { BoardArt } from './BoardArt';
import styles from './board.module.css';
import { VIEW, targetOutline } from './geometry';

/**
 * Where the magnifier goes, in screen pixels. Always above the finger, over the score
 * area if need be, so it is never hidden under your hand. Only when there is no room
 * above (the very top of a screen) does it move beside the finger, never below.
 */
export function lensPosition(t: { cx: number; cy: number; vw: number }): { left: number; top: number } {
  const above = t.cy - LENS - LIFT;
  const clampX = (x: number) => Math.min(Math.max(x, MARGIN), Math.max(t.vw - LENS - MARGIN, MARGIN));
  if (above >= MARGIN) return { left: clampX(t.cx - LENS / 2), top: above };
  const right = t.cx + SIDE;
  const left = right + LENS + MARGIN <= t.vw ? right : t.cx - SIDE - LENS;
  return { left: clampX(left), top: Math.max(MARGIN, t.cy - LENS / 2) };
}

const LIFT = 40; // gap between the fingertip and the magnifier's bottom edge
const SIDE = 48; // gap to the side when there is no room above
const MARGIN = 4;

/** Magnifier circle size in CSS pixels, and how many millimetres of board it shows across. */
const LENS = 132;
const LENS_MM = 46;

interface Touch {
  /** Millimetres from the centre, y up (the engine's convention). */
  x: number;
  y: number;
  /** Where the finger is on the screen, and the screen's width, for placing the magnifier. */
  cx: number;
  cy: number;
  vw: number;
}

/**
 * Tap-the-board entry. Press and drag to aim: a magnifier shows the board under (and
 * just above) your finger and what you would hit. Release to place the dart; its
 * position is saved with it. Lift outside the board for a miss.
 */
export function BoardPad({
  onDart,
  onUndo,
  onSubmit,
  canSubmit,
  missesToAdd,
  locked,
  highlight,
  placed,
}: {
  onDart: (d: Dart) => void;
  onUndo: () => void;
  onSubmit: () => void;
  canSubmit: boolean;
  missesToAdd: number;
  locked: boolean;
  /** The dart the checkout route says to throw next (outlined). */
  highlight: Dart | null;
  /** The darts of this visit so far, to mark on the board (those with a position). */
  placed: readonly Dart[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [touch, setTouch] = useState<Touch | null>(null);
  // The live touch is also kept in a ref, so a very quick tap (press and release before the
  // screen has redrawn) is never lost.
  const live = useRef<Touch | null>(null);
  const track = (t: Touch | null) => {
    live.current = t;
    setTouch(t);
  };

  /** The pointer position in millimetres, via the drawing's own transform. */
  const locate = (e: React.PointerEvent): Touch | null => {
    const el = svg.current;
    const m = el?.getScreenCTM();
    if (!el || !m) return null;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: pt.x, y: -pt.y, cx: e.clientX, cy: e.clientY, vw: window.innerWidth };
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (locked) return;
    // Record the touch first; capturing the pointer (so a drag that leaves the board keeps
    // working) is a bonus, and the browser can refuse it on a very quick second press.
    track(locate(e));
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // not capturable right now
    }
  };
  const move = (e: React.PointerEvent) => {
    if (live.current) track(locate(e));
  };
  const up = (e: React.PointerEvent) => {
    const t = live.current ? (locate(e) ?? live.current) : null;
    track(null);
    if (t && Number.isFinite(t.x) && Number.isFinite(t.y)) onDart(dartFromPoint(t.x, t.y));
  };

  const aimed = touch ? dartFromPoint(touch.x, touch.y) : null;
  const lens = touch ? lensPosition(touch) : null;
  const outline = highlight ? targetOutline(highlight) : [];
  const marks = placed.filter((d) => d.x !== undefined && d.y !== undefined);

  return (
    <div className={styles.pad}>
      <div className={styles.boardBox} ref={box}>
        <svg
          ref={svg}
          className={styles.board}
          viewBox={`${-VIEW} ${-VIEW} ${VIEW * 2} ${VIEW * 2}`}
          role="group"
          aria-label="Dartboard: press and drag to aim, release to place the dart"
          data-testid="board"
          data-locked={locked || undefined}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => track(null)}
        >
          <BoardArt />
          {outline.map((d, i) => (
            <path key={i} d={d} fill="none" strokeWidth={3} className={styles.hint} fillRule="evenodd" />
          ))}
          {marks.map((d, i) => (
            <g key={i} transform={`translate(${d.x ?? 0} ${-(d.y ?? 0)})`}>
              <circle r={5} className={styles.dot} />
              <text className={styles.dotNo} textAnchor="middle" dominantBaseline="central">
                {i + 1}
              </text>
            </g>
          ))}
          {touch && (
            <g transform={`translate(${touch.x} ${-touch.y})`} className={styles.aim}>
              <circle r={3} />
            </g>
          )}
        </svg>

        {touch && aimed && (
          <div
            className={styles.lens}
            style={{ left: lens?.left, top: lens?.top, width: LENS, height: LENS }}
            aria-hidden="true"
          >
            <svg
              viewBox={`${touch.x - LENS_MM / 2} ${-touch.y - LENS_MM / 2} ${LENS_MM} ${LENS_MM}`}
              width={LENS}
              height={LENS}
            >
              <BoardArt numbers={false} />
              {marks.map((d, i) => (
                <circle key={i} cx={d.x} cy={-(d.y ?? 0)} r={2.5} className={styles.dot} />
              ))}
              <line x1={touch.x - 7} y1={-touch.y} x2={touch.x + 7} y2={-touch.y} className={styles.cross} />
              <line x1={touch.x} y1={-touch.y - 7} x2={touch.x} y2={-touch.y + 7} className={styles.cross} />
            </svg>
            <span className={styles.lensLabel}>
              {aimed.multiplier === 0 ? 'Miss' : `${label(aimed)} · ${score(aimed)}`}
            </span>
          </div>
        )}
      </div>
      <p className={styles.help}>Press and drag to aim, release to place. Outside the board is a miss.</p>
      <PadFoot
        locked={locked}
        onMiss={() => onDart(MISS)}
        onUndo={onUndo}
        onSubmit={onSubmit}
        canSubmit={canSubmit}
        missesToAdd={missesToAdd}
      />
    </div>
  );
}
