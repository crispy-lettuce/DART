# Cricket and Tactics

## Rules

| | Cricket | Tactics |
|---|---|---|
| Numbers | 20 to 15 and the bull | 20 to 10 and the bull |

- **Marks.** A single is one mark, a double two, a treble three. The outer bull is one mark, the bull two. Three marks close a number.
- **Extra marks** on a number you have closed:
  - **Standard:** score its value for you, while any opponent still has it open. Most points wins.
  - **Cut-throat:** add its value to every opponent who still has it open. Fewest points wins.
  - **No score:** count for nothing. The first to close everything wins.
- **Dead numbers.** A number everyone has closed is out of play. It is struck through and greyed on the grid. Its buttons still work, so a dart thrown at it is recorded as thrown (it shows in the scoresheet), but it scores no marks and no points.
- **Winning a leg.** You win when you have closed every number and are not behind on points: no one ahead in Standard, no one lower in Cut-throat.
  - This is checked after every dart, so a leg can end on the first or second dart of a visit.
  - Only the thrower can win on their own dart. If no one else has closed everything, the others are not checked.
- **Legs and sets.** Format, starter rotation and teams come from the same match layer as X01.

## Engine

- **Code:** `src/engine/cricket/`.
  - `rules.ts`: settings, targets and validation.
  - `game.ts`: start, apply, replay and hints.
  - `stats.ts`: marks per round (MPR), 5- to 9-mark rounds and best leg.
- **Events:** the same append-only log as X01 (`start`, `starter`, `dart`, `submit`, `undo`, `abandon`). Visit totals are refused (`notSupported`): Cricket is always entered dart by dart.
- **Submit:** fills missing darts with misses, unless the visit won the leg.
- **Marks per round:** marks on numbers in play (extra marks included) ÷ darts × 3.
- **Spec checks:** CC1–CC4 are tests in `cricket.test.ts`, with a property test that random play never breaks the rules.

## Storage

Games now have a type. `GameRecord` is `{ type: 'x01', settings: X01Settings } | { type: 'cricket', settings: CricketSettings }`, and `src/data/rules.ts` sends each log to the right engine. Things that only apply to X01:

- **Editing a visit:** Cricket matches show their scoresheet without Edit buttons.
- **The CSV export:** a visit-by-visit X01 sheet. Cricket matches are in the JSON backup file and the online backup.

## Screens

- **Setup:** New match → Game: X01 or Cricket. Then choose Numbers (Cricket 15–20 or Tactics 10–20) and Scoring (Standard, Cut-throat or No score). Home has a Cricket quick-start tile (`#/play?game=cricket`).
- **Scoreboard:**
  - Each player shows their points (or numbers closed, for No score) and legs won. The thrower is in red.
  - The marks grid is also the entry pad: one row per number, a column of marks per player (/, X, circled X), and S/D/T buttons. The bull row has 25 and 50.
  - Miss, Undo and Submit sit underneath, as in X01.
- **Dartboard:** with the dartboard, the grid shrinks to a compact table above the board. On a tablet, the full grid and the board sit side by side, and both can be used.
- **Leg won?** The winning dart asks "Leg won?" (Yes or Undo), unless Confirm game shot is off.
- **Results:** a leg summary and match result with the MPR stats table, Rematch and Undo.
- **History:** stats and a scoresheet showing darts, marks and points per visit, plus Share as text.
