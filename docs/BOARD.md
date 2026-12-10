# DART – Tap-the-board entry and heatmap

29 Nov 2026 · part of phase 1b.

## Using it

- In a match, switch to dart-by-dart entry, then tap the **board icon** in the entry bar (or Settings → Dart by dart → Dartboard). The choice is remembered; the grid icon switches back.
- **Press and drag to aim, release to place.** While your finger is down, a magnifier above it shows the board up close with crosshairs, and names what you'd hit (e.g. "T20 · 60"). It always sits above your finger, floating over the score above the board if need be; only where there's no room above (the very top of a screen) does it move beside the finger. It never goes under your hand. Lift outside the board for a miss; the Miss button works too.
- Each dart is marked with a numbered dot. The checkout route's next dart is outlined on the board; on the grid it is marked with red words over a red bar.
- After three darts the board greys out until Submit or Undo, as the grid does. Submit with fewer darts counts the rest as misses ("+2 misses").

## What is stored

Every dart placed on the board keeps its position: `x` and `y` in millimetres from the centre, y up (the spec's data model). Darts entered with the grid or keypad have no position. Positions are backed up with everything else.

## Heatmap

The match report has a **Heatmap** section when any dart has a position: the board with a translucent red spot for each of the chosen player's darts, so busy areas show darker. It says how many darts have a position.

## How it is built

- `src/ui/board/geometry.ts` and `BoardArt.tsx`: the board drawn to scale in mm from the engine's sizes (bull 6.35, outer bull 15.9, treble 99–107, double 162–170), in the board's own muted colours (the one exception to the three-colour rule).
- `BoardPad.tsx`: the interactive board. The touch position is converted to mm through the drawing's own transform, and `dartFromPoint` in the engine decides the dart, so the board, the engine and the stored position always agree.
- `Heatmap.tsx`: the report's heatmap.
- Tests: two browser tests (aim with the magnifier, release, positions saved and in the heatmap; the checkout outline).

## Not done yet

- Keyboard and screen-reader users should use the grid; the board is pointer-only.
- Heatmaps across many matches are on Stats → Heatmap (`docs/DASHBOARD.md`).
