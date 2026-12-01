# DART – Compare players

1 Dec 2026 · first part of the stats dashboard (docs/SPEC.md → Stats). Two players side by side, from finished matches.

## What it does

- **Where:** Stats tab → *Compare two players*, or any player's profile → *Compare … with…*. The address is `/stats/compare?a=<player>&b=<player>`, so a comparison can be bookmarked or sent.
- **Who:** two dropdowns (Player A, Player B) and *Swap players*. A is the person signed in on this device (else the first player); B is whoever A last finished a match against (else the first other player). The same player can't be chosen twice. Members' players are on every device where someone is signed in (docs/ACCOUNTS.md), so any two members can be compared on one tablet.
- **Against each other:** matches won by each, and how many they played, from every finished match where they were on opposite sides (never narrowed by the scope below).
- **Overall:** matches, wins, losses and win rate for each.
- **Per game type:** one table for every game type either has played (X01, Cricket, practice games, Killer…), using the same statistics as a profile. The better figure in each row is underlined. Fewer is better for darts per leg, best leg, darts to finish, darts per kill and average place; more is better for the rest; counts of how much was played (finished, attempts) and rows where one side has no figure are never marked.
- **Period:** all time, past year, past 30 days (as on a profile).
- **Matches counted:** *All matches* (everything each has played, against anyone) or *Against each other* (only matches where they were on opposite sides, so the figures are like for like). This changes the overall and per-game figures, not the record against each other.

## How it works

- `src/engine/compare.ts` is a pure function: `compare(aId, bId, games, scope)`. It uses `buildProfile` for each player, so a statistic is added up from raw totals exactly as on a profile. Tests: `src/engine/compare.test.ts` ([CM1]–[CM7]).
- `src/data/compare.ts` loads both players and every finished match either was in (each replayed once), and picks the default opponent. `useCompare` and `useDefaultOpponent` are the hooks.
- `src/ui/screens/CompareScreen.tsx` is the screen. Browser tests: `tests/e2e/compare.spec.ts`.

## Not yet

Filters (start score, checkout mode), trend charts, records, heatmaps and the dashboard tabs from the spec. Teams are compared by their members' own statistics, not as a team.
