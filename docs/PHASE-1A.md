# Phase 1a – Play X01 at the board

29 Nov 2026 · detail for phase 1a of `docs/PLAN.md` · status: **done** (29 Nov 2026)

## What's in it

- **Design first.** The screens were agreed on the canvas "DART phase 1a screens" before building: keypad and per-dart scoreboards (day and night), the game-shot question, setup, leg summary, Home with resume, and the tablet scoreboard.
- **Players** (More → Players): add, edit (name, preferred double), archive and restore. Guests can be added for one game at setup.
- **X01 setup** (Play): up to 5 players in throwing order (move up/down), start score 301/501/701/custom 101–1001, start and finish rules, Best of / First to legs with an optional sets level, and who throws first (first in the list, random, or bull-up). A (?) on each section explains the option. The last setup is remembered.
- **Scoreboard**:
  - Visit-total keypad and dart-by-dart grid, switched from the entry bar. The last mode used is remembered.
  - Undo: on the keypad it deletes a typed digit first, then undoes the last visit. In per-dart mode it removes one dart at a time, back into earlier legs.
  - The checkout route, honouring each player's preferred double; on the grid, the next dart of the route is outlined.
  - Bust is shown at once; Submit passes the turn.
  - **Game shot?** Per-dart: Yes or Undo. Keypad, when the total equals the score left: Game shot? → Yes (darts used and darts at a double) or No (a bust).
  - **Darts at a double?** Asked only when it can change the stats (R1).
  - Leg summary between legs, and a match result with stats, Rematch and Home.
  - Stats button (match stats) and a settings drawer: entry mode, theme, show checkout, auto submit, confirm game shot, vibrate, abandon match.
- **Saved as you go**: every dart, visit and keypad digit is written to the device's database (IndexedDB, via Dexie) before the screen updates. Home offers **Resume X01** for the latest unfinished game.
- **Layouts**: phone portrait (the player throwing gets the big panel), and tablet landscape (a full column per player, this leg's visits, and a large keypad), chosen automatically by screen shape.
- **Night mode** (More → Display: Auto, Day, Night), the screen is kept awake during a game, vibration on bust and game shot (Android), and the app asks the browser to keep its storage.

## Tests

- Unit tests for the storage layer (`src/data/data.test.ts`, with an in-memory IndexedDB).
- Browser tests (`tests/e2e/x01.spec.ts`), run in CI:
  - **Exit check:** a best-of-5 on the tablet layout, closed partway through a dart-by-dart visit, reopened from Home's Resume with the exact darts restored, played to the end, with leg summaries and the match result.
  - Half-typed keypad digits survive closing the app.
  - Dart by dart: bust, undo re-opening a submitted visit, the game-shot question with Undo and Yes, and undo from the leg summary back into the finished leg.
  - Bull-up starter, players (add, edit, archive) and night mode.

## Decisions taken while building

- **The keypad's game-shot question is two steps**: "Game shot?" first, then darts used and darts at a double, or a darts-at-a-double question for a bust. The canvas showed them on one sheet; two steps avoid answering questions that don't apply.
- **Auto submit** also submits a bust straight away, not only the third dart.
- **25 and 50** on the grid are entered with one tap, not via the ring.
- **Players are reordered** with up/down buttons rather than drag, which also works with a screen reader.
- **Not in this build:** setting up **teams** (the engine supports them; the setup screen comes in phase 1b), and the history and scoresheet screens (phase 1b).

## Changes after the first test at the board (29 Nov 2026)

- **The ring is outlined too.** When the suggested dart is a double or treble, the Double or Treble button is outlined until it is chosen, then the number. The bull buttons are outlined for a bull finish.
- **After three darts the grid greys out** until Submit or Undo, and the panel says "Visit done: Submit", so a fourth dart can't be tapped. Other messages in dart-by-dart mode appear as a short bar over the grid instead of squeezing the dart slots.
- **Submit says what it will add.** With fewer than three darts entered, the dart grid's Submit button reads "Submit +2 misses" (or "+1 miss"), because the missing darts count as thrown misses (P1).
- **Unfinished matches are all listed.** Home shows the most recent on the red Resume banner and the rest under "Other matches in progress", each with Resume and Abandon (one confirming tap; an abandoned match stays in history, out of win/loss stats). Starting a new match while one is unfinished asks first: Resume, Start new, or Cancel.
- **A half-entered visit always reopens on the dart grid.** Previously, if the app reopened in visit-total mode, the darts already entered in that visit were saved but not shown. The grid now stays up until that visit is submitted or undone, and the switch to visit total is disabled meanwhile.

## Exit check

Done on 29 Nov 2026: matches played on your phone and tablet, closed partway through a visit and resumed, with every issue found along the way fixed (checkout ring outline, a half-entered visit on resume, the grid after three darts, visible storage failures, Submit's added misses, and unfinished matches on Home).
