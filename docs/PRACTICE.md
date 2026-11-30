# Practice games

All nine practice games and the party game Killer are built: **Around the Clock**, **Bob's 27**, **Doubles training**, **121 Checkout**, **Singles training**, **Shanghai**, **Halve It**, **Score training** and **Random Checkout**. They are for 1 to 5 individual players taking turns (no teams), and use the same event log as X01 and Cricket. Killer comes next.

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

### Singles training

Three darts at each number from 1 to 20, then the bull (which can be left out), in order or in a random order. Every dart that hits the number scores its multiplier: single 1, double 2, treble 3, whatever the number. The outer bull scores 1 and the bull 2. Highest total wins, and a perfect game is 186.

### Shanghai

Rounds 1 to 7 (or 1 to 20). In round *r*, score only on the number *r*, at its value times its ring (a treble 5 in round 5 is 15). A single, a double and a treble of the number in one visit, in any order, is a **Shanghai**. It wins outright, and the game ends there (switch it off to play on). Otherwise the highest total after the last round wins.

### Halve It

A list of targets, one round each, three darts a round.

- **Targets:** the standard list is 20, 16, any double, 17, 18, any treble, 19, 15, bull. Or make your own list of up to 30: numbers, any double, any treble and the bull.
- **Scoring:** a number scores the darts that hit it. Any double and any treble score the value of the ring hit, and the bull counts as a double. In the bull round the outer bull (25) and the bull (50) both count.
- **Halving:** three darts with no hit halve your total, rounding down (37 becomes 18).
- **Start total:** 40 by default (set it to 0 for the plain game; halving 0 leaves 0). The spec doesn't give a start, so I chose 40.

### Score training

Type in the total of each visit, for a set number of visits (10, 20, 33 or your own number, up to 99 each), on the same keypad as X01. The target (20, 19 or anywhere) is a label only: the app scores what you type, and refuses totals that three darts can't make (163, 166, 169, 172, 173, 175, 176, 178, 179 and anything over 180). Everyone gets the same number of visits. The highest total wins, and equal totals are a draw. It has its own engine (`score.ts`), because there are no darts.

Stats: total, average, best and worst visit, 100+ and 180s. A half-typed total survives closing the app.

### Random Checkout

The app deals a finish from a score bracket, and you take it with a double inside the dart limit (3, 6 or 9 darts, in visits of three).

- **Brackets:** the defaults are 2–40 (1 point), 41–60 (2), 61–80 (3), 81–100 (4), 101–120 (6), 121–130 (8) and 131–170 (10). Leave any out, and change any bracket's points (1 to 99, in points mode).
- **Order:** easy to hard, or a shuffled order that stays the same for the whole game.
- **Dealt finishes:** only scores that can be finished inside the dart limit are dealt, so there are no bogey numbers (159, 162, 163, 165, 166, 168, 169) with 3 darts. From 6 darts every score can be finished. A score can come up again. Finishes are drawn from a seed saved with the game, so it replays the same.
- **Busts:** a bust ends that visit only, as in 121 Checkout.
- **Points mode:** each player has a set number of attempts (1 to 99). Attempt *n* uses bracket *n* in the order, round and round. A finish earns the bracket's points. The most points wins, and equal points are a draw.
- **Race mode:** you climb through the brackets. A finish moves you to the next bracket, and a failed attempt deals another finish from the same bracket. The first to finish a score in the last bracket wins once the round is completed, and two finishing in the same round draw.
- **Stats:** points (or brackets cleared), finishes out of attempts, success rate, darts per finish, and finishes in each bracket.

### 121 Checkout

Finish the target score with a double. Each player has their own ladder, and players take one attempt each in turn.

| Setting | Effect |
|---|---|
| Start score | 41 to 170 (121 is the usual). |
| Darts per attempt | 3, 6, 9, 12 or 15: that many darts, in visits of three. |
| Safehouse | Off, or 3, 6 or 9 darts. A finish in that many darts or fewer makes the target your safehouse. |
| Increase | How far the target goes up after a finish (1 to 10, never above 170). |
| Attempts | How many attempts each player has. |

- **A finish** moves the target up by the increase.
- **A failed attempt** drops you back to your safehouse, or to the start score if you have none yet (or the safehouse is off).
- **A bust** ends that visit only: the score goes back to where the visit began, and the visit uses all three darts. If the dart limit is used up, the attempt fails.
- **Checkout suggestion:** the usual route for the score left, with the darts left in the visit, if Show checkout is on in settings.
- **Winner:** the highest target finished. More finishes break a tie, and still level is a draw. Alone, finishing the attempts is the result.
- **Stats:** highest target, finishes out of attempts, success rate, average darts per finish, best streak.
- A finishing dart locks the visit until Submit (or Undo).

## Who wins

- **Around the Clock and Doubles training:** when a player finishes, the round is completed so everyone has the same number of visits. Fewest darts wins. Equal darts is a draw. Alone, finishing is the result.
- **Bob's 27, Singles training and Halve It:** highest total when everyone has finished (or, in Bob's 27, gone out). Equal totals are a draw.
- **Shanghai:** a Shanghai wins at once. Otherwise the highest total after the last round, and equal totals are a draw.

A finishing dart locks the visit until Submit (or Undo).

## Stats

Darts and hit rate for each number or double, and the summary below. These show in the result, in the Stats sheet during the game, and in the match report with a visit-by-visit scoresheet.

- **Around the Clock and Doubles training:** darts to finish, numbers or doubles done, darts thrown, hit rate.
- **Bob's 27:** final score, doubles reached, darts hit, hit rate, best double (most hits, then the highest).
- **Singles training, Shanghai and Halve It:** final score, targets played, darts hit, hit rate and best target (the one that added the most). The report shows points at each target.

## Code

- `src/engine/practice/`: `rules.ts` (settings, targets, hits, scoring), `game.ts` (state, apply, replay: the same engine runs every game that plays a target at a time), `stats.ts`, and `checkout.ts` (121 Checkout, which has its own state because attempts and a ladder work differently).
- `src/data/rules.ts` sends each game type to its engine.
- `src/ui/practice/`: the hub, setup, session screen, results and report.
- Spec checks are in `practice.test.ts` and `checkout.test.ts`, including Bob's 27 (two hits on D1 give 31, three misses on D2 give minus 4, a perfect game gives 1,437) Around the Clock (a D20 finishes on 20 with move-on) and 121 Checkout (finish 121 in 3 darts and 122 in 7, then fail 123: the next attempt is 121).

Editing a practice visit afterwards isn't supported yet.

## Killer

Killer is a party game for 2 to 5 players, from **Home → Killer** or **Play → Party games: Killer**. It uses the same dart-by-dart entry and event log as the others.

Each player owns a number from 1 to 20 (all different). Hit your own number to become a **Killer**, then hit the other players' numbers to take their lives. The last player with lives wins.

| Setting | Options (default first) |
|---|---|
| Numbers | Random (with a Shuffle button), chosen by each player, or each player throws one dart with their weaker hand and you enter the number it hit |
| Lives | 3, 5 or custom (1 to 9) |
| Hits to become a Killer | 1, 2 or 3 |
| Target ring | Doubles only, or any ring |
| Your own number as a Killer | Costs a life, or no effect |
| Losing a life removes Killer status | Off, or on |

- **Hits:** with *doubles only*, a double on the number is 1 hit and nothing else counts. With *any ring*, a single is 1, a double 2 and a treble 3, for becoming a Killer and for attacking.
- **Becoming a Killer:** hits on your own number add up to the number needed. Hits beyond that are thrown away, so a treble when you need 1 hit makes you a Killer and no more.
- **Attacking:** a Killer takes one life (any ring: 1, 2 or 3) for each hit on an opponent's number. Before you are a Killer, hits on opponents do nothing. Lives never go below 0.
- **Out:** a player on 0 lives is out at once. Their number is dead and they are skipped.
- **Your own number as a Killer:** if it costs a life, it costs it the same way (a treble is 3 in any ring), and removing your own last life puts you out. Otherwise it does nothing.
- **Losing status:** with this on, any life lost (to yourself or an opponent) removes Killer status. One qualifying hit on your own number gets it back, whatever the hits needed to become a Killer, and costs nothing.
- **The end:** it ends as soon as one player is left. The visit locks with "Submit to confirm, or Undo", the same as a finish elsewhere. A visit also ends early if the thrower puts themselves out.
- **Stats:** place (1st for the winner, and for the others the place they went out in), kills, lives taken, lives left, darts, and darts per kill (darts ÷ kills). A kill is the dart that puts a player out.

The code is `src/engine/practice/killer.ts`, with the spec checks in `killer.test.ts`: any ring with a treble needing 1 hit, losing and regaining status, and the game ending the moment one player is left.
