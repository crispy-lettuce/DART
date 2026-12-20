# DART – Stats dashboard

1 Dec 2026 · the Stats tab (docs/SPEC.md → Stats). Trends, filters, periods, records and head to head, from finished matches. Builds on player profiles (`src/engine/profile.ts`, shown under More → Players) and comparison (`docs/COMPARE.md`).

## What it does

The Stats tab has five pages, linked at the top: **Dashboard**, **Records**, **Heatmap**, **Matches** (the old list of every match) and **Compare**.

**Dashboard**
- **Whose:** a Player dropdown (archived players are left out of it, of the "Also show" lists, of Compare and of Head to head; More → Players, *Show archived*, is the one place they stay visible, to restore them). It starts on the person signed in on this device, else the first player. The address keeps the choice, so a view can be bookmarked or sent.
- **Which game:** a Game dropdown listing the kinds of game that player has finished, grouped as the spec's tabs: X01, Cricket (and Tactics), Practice and Party (Killer).
- **X01 filters:** Start score (any, or one that was played) and Finish (any, Double, Master or Straight out). They narrow every figure on the page.
- **Period:** Month, Year, All time or Dates. Month and Year are calendar ones with ‹ › arrows (the arrow back stops at the first match, and you can't go past now). Dates takes a from and a to date, both included.
- **Results:** a bar of matches won, drawn and lost in the period (just a count for solo practice games).
- **Compare players:** *Also show on the chart* lists the other saved players as tick boxes; tick up to three and each is drawn as its own line on the same chart, for the same game, filters and period. The first player keeps the ink colour; the others take blue, orange and green (`--series-2…4` in `tokens.css`, each readable in Day and Night). Colour is never the only cue: each player also has their own marker (circle, square, triangle, diamond), the key names them with the figure for the period, and the readout and the table give each player's number. The choice is kept in the address (`?c=`). The dashed "before" line is shown for one player only.
- **Trend chart:** one statistic at a time, one dot per match in the order they were played, with a dashed line at the figure for the period before. Press or drag across the chart, or use the arrow keys, to read any match: its figure, date and a link to the match. *Show as table* lists the same figures.
- **Statistics:** a row per statistic with a small trend line, the figure for the period, how it moved against the period before (▲ or ▼ and by how much, spoken as "up/down … better/worse"), and an eye button that puts it on the chart. "Better" takes account of statistics where fewer is better (darts per leg, best leg, darts to finish…).
- **Progress measures (X01).** Besides the averages, a few figures chosen because a player can actually move them. Counts and rates that should **fall**: *Busts* and *Bust rate* (% of visits), *Missed doubles* (darts at a finishing double that didn't finish the leg), *Misses* (darts that missed the board altogether, hitting no number) and *Miss rate* (% of darts entered one by one; keypad totals and the misses Submit adds for darts not entered are left out, since they can't be told from a real miss), and *Weak visits* (% scoring under 40). Rates that should **rise**: *Scoring visits of 60+, 80+ and 100+ (%)*. These shares are of visits made with more than 180 left, so finishing visits (which can't score much) don't drag them down. They are there because a count of 180s is a distant target for most players, whereas the share of visits reaching 60, 80 or 100 moves with ordinary improvement. Cricket has *Rounds of 3+ marks (%)* and *Blank rounds (%)*. Fewer-is-better figures are marked so ▲ ▼ reads "better" or "worse" correctly.
- **Hit rate by number (practice games).** For Doubles training, Bob's 27, Singles training, Around the Clock and Shanghai, a table of how often each double (or number) was hit over the period: the percentage, the hits and darts behind it, and a bar. With one player each row also shows ▲ ▼ in percentage points against the period before, so a weak double can be watched as it improves; the weakest number (with at least 6 darts at it) is named underneath. With other players ticked, each gets a column (marked as on the chart) and the change is left out. Rates are added up from every dart in the period, never averaged from matches (`hitsByNumber` in `src/engine/dashboard.ts`, tests [DB11]–[DB13]). Halve It is left out: its targets aren't single numbers.
- **Head to head:** the opponents in the period with the record against each, linking to Compare. Each DartBot level (or custom setting) has its own row, "DartBot 7", counting every bot of that level; guests have none.

**Records:** *Also show records for* adds up to two more players beside the first: each record is one line with a cell per player (figure, date, link to their match), "none yet" where they have none, and *best* beside the better figure (higher for scores, lower for darts; nobody on a tie). Personal bests over all time, by game, each with its date and a link to the match: X01 highest match average, best leg, highest checkout, highest score, most 180s in a match, and a 9-darter (a 501 leg won in nine darts); Cricket and Tactics best MPR, best leg, most 9-mark rounds; the best result in each practice game and Killer.

**Heatmap:** where a player's darts have landed, over every finished match in the chosen period and kind of game (or all games).
- Only darts entered on the **dartboard** have a position, in every game that has the board (X01, Cricket, the practice games, Killer). Darts entered with the grid or keypad, and the misses Submit adds for darts not entered, have none, and Score training has none. The page says so when there is nothing to show.
- The picture is a smoothed density: each dart lights the board around it, so a cluster glows and a stray dart stays faint. *Show each dart* adds a dot per dart (on by default up to 150 darts).
- Under it: how many darts, from how many matches, the most-hit segments (T20, S19…) and how many missed the board or scored nothing.
- In a team match each member has only their own darts.
- Player and Game as on the dashboard, and the same period controls (Month, Year, All time, Dates), kept in the address.

## How it works

- `src/engine/dashboard.ts` is pure: `dashboard(player, games, filters, window, previousWindow)` and `personalRecords(player, games)`. Every figure comes from `buildProfile` (one match at a time for the trend points, all the period's matches for the period figure), so a number here is the number on the player's profile: statistics are added up from raw totals, never averages of averages. Tests: `src/engine/dashboard.test.ts` ([DB3]–[DB8]).
- `src/data/periods.ts` turns Month, Year or Dates into a time window in local time (the engine has no clock). Tests: [DB1], [DB2].
- `src/ui/dashboard/chart.ts` holds the chart arithmetic (axis ticks on round numbers, whole numbers for counts, never below zero for figures that can't be); `TrendChart.tsx` draws it as SVG using the app's colours, so it follows the Day and Night themes.
- `src/engine/heat.ts` is pure too: `dartSpots` (a player's positioned darts in any finished game), `heatCells` (the smoothed density on a 6 mm grid, 12 mm reach) and `summariseSpots`. Tests: [HM1]–[HM6].
- Screens: `DashboardScreen.tsx`, `RecordsScreen.tsx`, `HeatmapScreen.tsx`, `StatsNav.tsx`; the period controls are shared (`ui/dashboard/period.tsx`). Browser tests: `tests/e2e/dashboard.spec.ts`.

## Design choices

- **One statistic on the chart at a time.** The eye button moves the chart to another statistic rather than overlaying several: statistics have different units, and two scales on one chart mislead. Players, though, are overlaid: the same statistic has the same unit for everyone.
- **With several players the matches share one axis.** Every match of every player is placed once, in the order played, evenly spaced; a match two of them played together sits at one position. Each line joins only that player's own matches, and the readout shows each player's nearest match to the position chosen.
- **Matches are spaced evenly, not by date.** Several matches on one day would sit on top of each other on a time axis. The first and last dates are shown at the ends.
- **No red or green for better and worse.** The signal red marks the selected point and row only; changes are shown by ▲ ▼ and in words.

## Not yet

Filter chips (the filters are dropdowns), and a checkout-mode filter beyond finish rule. A heatmap per target (for example only darts thrown at T20) and a heatmap of unfinished matches are possible follow-ups. Teams are counted by their members' own statistics.
