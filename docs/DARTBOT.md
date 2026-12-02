# DART – DartBot

2 Dec 2026 · phase 3, part 1: DartBot plays X01. Cricket and the practice games (Around the Clock, Bob's 27, Shanghai, Random Checkout) are the next parts. See docs/SPEC.md → DartBot.

## Using it

- **Add one:** New match → X01 → *+ Add player or guest* → *DartBot*. Choose **Level** (1 to 20) or **Custom**, then *Add*. A level shows the three-dart average it will have and the share of doubles it finishes. A bot sits in the players list like anyone else ("· bot"): reorder it, make it the starter, or remove it. Up to five players, bots included.
- **Custom:** a target three-dart average (10 to 120) and, if you want, a checkout percentage (1 to 100). "Fits the average" leaves the checkout at what that average gives. A set checkout percentage changes only how well the bot hits doubles, so its average can move a little from the target.
- **In the match:** when it is DartBot's turn it throws one dart about every 0.7 s. Each dart appears in the visit and as a numbered dot on a board, with the score and checkout updating as for anyone else. *Skip* throws the rest of its turn at once. A bust shows "Bust". It waits if a sheet is open or a leg summary hasn't been dismissed.
- **Undo** works on a bot's visit like any other: it takes the darts back and DartBot throws that visit again.
- DartBot is offered for X01 only for now. Switching a setup that has a bot to Cricket says so and won't start.

## How it throws

- **Where it aims.** For each dart it aims at the middle of a target on the board (in mm, from `src/engine/core/board.ts`): the checkout route's first dart when the score can be finished with the darts left; otherwise treble 20 while far from a finish; then the dart that leaves the shortest finish (a favourite double on a tie), never one that busts. Double In: double 20 until it opens; Master In: treble 20. `src/engine/bot/aim.ts`.
- **Where it lands.** The aim point plus random scatter: a normal spread of *σ* mm in each direction. The dart is whatever is on the board at that point, so T20 drifts to 1 and 5, or misses the board, and the position is saved with the dart (so it shows on heatmaps' darts-with-position counts and in the match). `src/engine/bot/throw.ts`.
- **Scatter by skill.** Each level has its own σ, from 37 mm (level 1) to 5.4 mm (level 20). A custom bot's σ comes from its target average; if it has a checkout percentage, darts at a double use a separate σ for which the chance of hitting a double (an 8 mm ring, about 52 mm across) equals that percentage.
- **Its moves are saved as events** like a player's (darts with positions, then Submit), so a saved match replays exactly and the random numbers are never needed again. The bot's settings are in its player id (`guest-bot-L07-…` or `guest-bot-A065C030-…`), so a rematch plays the same bot. Bots have no profile, stats page or head to head (they are guests).

## Levels

| Level | Target average | Scatter σ (mm) | Simulated average | Checkout % |
| --- | --- | --- | --- | --- |
| 1 | 20 | 37.2 | 20.0 | 4.4 |
| 5 | 39 | 20.3 | 38.9 | 12.2 |
| 10 | 63 | 12.7 | 62.7 | 23.9 |
| 15 | 86 | 8.3 | 86.5 | 36.7 |
| 20 | 110 | 5.4 | 109.9 | 53.5 |

The target runs in a straight line from 20 to 110 (about 4.7 a level), as decided in R11. The full table is `LEVELS` in `src/engine/bot/levels.ts`. DartCounter's level 5 is 30–40 average and 8–30% checkout; ours is 39 and 12%.

## Calibration

`npm run calibrate:bot` finds each level's σ by searching, measures **10,000 simulated 501 legs per level**, prints the table to paste into `levels.ts`, and fails if any level is 2 or more from its target (it takes a couple of minutes). The normal test run checks every level over 3,000 simulated legs, and that the table in the code still holds.

- **What the simulator is.** `src/engine/bot/sim.ts` plays a leg with the app's rules for opening, busting (a bust counts three darts, rules 2) and finishing. A test replays simulated legs for every start and finish rule through the real X01 engine and checks the darts, points and busts agree.
- **Average** = points ÷ darts × 3 over all legs, a bust scoring nothing and counting three darts. **Checkout %** = finishes ÷ darts thrown with the score left a one-dart finish.
- Results are the same every run (the simulation uses a fixed seed).

## Limits and not yet

- X01 only. Cricket (R10: close the highest number, score when behind, bull last) and the four practice games are next.
- It doesn't play team matches, and a match of bots only needs someone to open it and watch.
- Level ranges are one simulated figure, not the low–high bands DartCounter shows.
- "Bot score sounds" from the spec are not built (there are no score sounds yet).
- Stats against bots (head to head by level) will come with the Cricket part.

## Tests

- `src/engine/bot/bot.test.ts` ([DBT1]–[DBT11]): ids, scatter, aim, the simulator against the engine, the level table within 2 of target, custom bots, and a bot's moves in a match.
- `tests/e2e/dartbot.spec.ts`: add a level and a custom bot, the bot answers dart by dart with Skip, and DartBot is only offered for X01.
