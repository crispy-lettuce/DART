# Practice games

Three practice games are built: **Around the Clock**, **Bob's 27** and **Doubles training**. They are for 1 to 5 individual players taking turns (no teams), and use the same event log as X01 and Cricket. 121 Checkout is next. The other practice games and Killer come after it.

Open them from **Play → Practice games**, or the Practice tile on Home.

## Rules

Every visit is up to three darts, entered one by one, then Submit. Darts you didn't enter count as misses (they were thrown, so they count as darts).

### Around the Clock

Hit 1 to 20 in order, then the bull.

| Setting | Effect |
|---|---|
| Ring | Any, Singles, Doubles or Trebles. Only a dart in that ring hits. |
| Hits needed | 1 to 3 marks on a number before moving on. |
| Doubles and trebles move you on | A dart is worth its multiplier in marks (outer bull 1, bull 2). Each number needs the hits set above. Extra marks carry on to the next numbers. |
| Finish on the bull | Off ends the game at 20. |

- **The bull:** doubles-only needs the bull (50), trebles-only takes either bull, singles-only takes the outer bull.
- **Moving on past the end** finishes the game. With move-on and the bull on, a D20 on 20 finishes.

### Doubles training

Work through the doubles you choose (all 20 and the bull, or your own list), in order or in a random order. Only the double counts: not the single, the treble or the outer bull. The bull is 50. After a hit, the rest of the visit goes at the next double.

A random order is worked out from a seed saved with the game, so it replays the same.

### Bob's 27

Start on 27. Three darts at each double from D1 to D20, then the bull.

- Each double you hit adds its value (D1 is 2, D20 is 40, the bull is 50).
- Three misses take its value off, once.
- **Game ends below zero** (the standard rule): your game stops when your total goes below zero. Switch it off to play on in the red.
- A perfect game totals 1,437.

## Who wins

- **Around the Clock and Doubles training:** when a player finishes, the round is completed so everyone has the same number of visits. Fewest darts wins. Equal darts is a draw. Alone, finishing is the result.
- **Bob's 27:** highest total when everyone has finished or gone out. Equal totals are a draw.

A finishing dart locks the visit until Submit (or Undo).

## Stats

Darts and hit rate for each number or double, and the summary below. These show in the result, in the Stats sheet during the game, and in the match report with a visit-by-visit scoresheet.

- **Around the Clock and Doubles training:** darts to finish, numbers or doubles done, darts thrown, hit rate.
- **Bob's 27:** final score, doubles reached, darts hit, hit rate, best double (most hits, then the highest).

## Code

- `src/engine/practice/`: `rules.ts` (settings, targets, hits), `game.ts` (state, apply, replay), `stats.ts`.
- `src/data/rules.ts` sends each game type to its engine.
- `src/ui/practice/`: the hub, setup, session screen, results and report.
- Spec checks are in `practice.test.ts`, including Bob's 27 (two hits on D1 give 31, three misses on D2 give minus 4, a perfect game gives 1,437) and Around the Clock (a D20 finishes on 20 with move-on).

Editing a practice visit afterwards isn't supported yet.
