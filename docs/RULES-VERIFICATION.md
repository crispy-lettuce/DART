# DART: game-play and calculation methods

**For external verification.** This document states, for every game in DART, exactly how it is played and how every number is worked out, as the app implements it today. It is written so that someone who knows darts, but not the code, can check each rule and each formula, and say where it differs from how the game is really played or scored.

- **Version:** the `main` branch after the Killer release (all nine practice games, Cricket/Tactics, X01 and Killer are built).
- **Where the rules live:** `src/engine/` (pure TypeScript, no screen, storage or clock). Every rule below names its source file.
- **How to check the rules run as stated:** `npm install`, then `npm test`. The tests named in square brackets, such as `[AC1]`, are quoted in this document. A test (`tests/unit/rules-document.test.ts`, which also checks the worked examples marked `[V1]` to `[V4]`) fails if this document cites a test that no longer exists.
- **What is not covered:** DartBot, team setup screens, remote play and the statistics dashboard are not built yet (see section 10). The rules engine already supports teams of two or more in X01 and Cricket; there is no screen to set them up.

## How to read this document

- **Notation.** S20 is a single 20, D16 a double 16, T19 a treble 19. BULL is the bull (50, a double) and 25 is the outer bull (a single). M is a miss. A visit is up to three darts.
- **Rule numbers.** Each rule has a number (for example `X01-7`) so you can refer to it in comments.
- **Sources.** Rules marked *(spec)* come from the project's own specification (`docs/SPEC.md`), which follows common darts practice and the DartCounter app. Rules marked *(assumption)* are decisions the specification did not settle. Every assumption is listed again in section 9 for you to confirm or correct.
- **Averages** are always "points ÷ darts × 3": a *three-dart average*.

---

## 1. Rules common to every game

| # | Rule |
|---|---|
| G-1 | **Dart values.** A number 1 to 20 can be hit as a single (×1), double (×2) or treble (×3). The outer bull (segment 25, ×1) is worth 25 and the bull (segment 25, ×2) is worth 50. A miss is worth 0. A dart's score is segment × multiplier. `src/engine/core/dart.ts` |
| G-2 | **The bull is a double.** BULL counts as a double wherever a rule needs a double (double in, double out, doubles-only games, "any double"). The outer bull does not. |
| G-3 | **Visits.** A visit is up to three darts, entered one at a time, then confirmed with Submit. Darts that were not entered when Submit is pressed are recorded as misses. They count as darts thrown. This affects every average and every "darts" count. (The exception is a visit that ended early, such as a checkout; see each game.) |
| G-4 | **Order of play.** Players throw in the order set up, starting with the chosen starter. The starter is the first player, a random pick, or the winner of a bull-up that the players enter. With one player the game starts at once. |
| G-5 | **Match format** (X01 and Cricket). "Best of N" (N odd) needs ⌊N ÷ 2⌋ + 1 wins. "First to N" needs N wins. Best of an even number is refused. With sets, a set is won by winning the legs needed, and the match by winning the sets needed. `src/engine/core/match.ts` |
| G-6 | **Who starts each leg.** The first leg of each set is started by the player (first starter + set number − 1) mod (number of players), and the legs within a set then alternate: (set starter + leg number − 1) mod (number of players). So the starter of the first leg of a set always passes on, even when the previous set ended after an even number of legs. Two players over two sets of best of 3 legs: A, B, A, then B, A, B `[RC8]`; if A wins set 1 by two legs to none (A, B), set 2 still begins with B `[RV1]`. With legs only (no sets) this is simply (first starter + leg number − 1) mod players. *Rules 1 (games played before rule versions were recorded) counted legs across the whole match and ignored set boundaries; see "Rule versions".* |
| G-7 | **Teams** (engine only). Members of a team take their visits in turn: member number (visits the team has thrown) mod (team size). The counter never resets, even between legs. Personal stats use only that person's darts; leg wins belong to the team. `[RC11]` |
| G-8 | **Undo and edits.** Every entry is stored in an append-only log; undo adds an event that cancels the latest dart or typed visit (and a Submit after it). All state and statistics are recalculated by replaying the log, so a corrected rule *could* correct old games. To keep a rule fix from changing a game that was already played, every game records the **rules version** it was started under and is always replayed under it (see "Rule versions"). Dealt targets in seeded games (Singles training, Doubles training, Random Checkout) are worked out from the saved seed under that same version, so they replay identically. They are not stored dart by dart; instead frozen tests `[RV8]` and `[RV9]` fail if the dealing ever changes, and any such change must go in a new rules version. |
| G-9 | **Draws.** In every game that compares totals, equal results are a draw: no winner is recorded. A one-player game that is completed counts as finished with that player as the result. |
| G-10 | **Board geometry** (tap-the-board entry only). Measured in millimetres from the centre: bull to 6.35, outer bull to 15.9, treble ring 99 to 107, double ring 162 to 170. Numbers run clockwise from the top: 20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5. A point exactly on a wire counts as the area inside it; beyond 170 mm is a miss. `src/engine/core/board.ts` |

---

## 2. X01 (301, 501, 701 or any start from 101 to 1001)

Source: `src/engine/x01/`.

### 2.1 Setup

| # | Rule |
|---|---|
| X01-1 | **Start score** is a whole number from 101 to 1001 (301, 501 and 701 are presets). *(spec)* |
| X01-2 | **Start rule:** *Straight in* (every dart counts), *Double in* (nothing counts until a double or the bull is hit) or *Master in* (as Double in, but a treble also opens). |
| X01-3 | **Finish rule:** *Double out* (the last dart must be a double or the bull), *Master out* (a treble also finishes) or *Straight out* (any dart finishes). |
| X01-4 | **Format and starter** as in G-4 to G-6. Every leg begins again on the start score, and a Double or Master in player must open again. |

### 2.2 Scoring a visit, dart by dart

| # | Rule |
|---|---|
| X01-5 | **Opening.** With Double or Master in, a player who has not opened scores 0 for each dart until an opening dart is thrown. The opening dart itself and every dart after it in the visit count. Example: S20, D20, T20 scores 0 + 40 + 60 = **100**, with 3 darts thrown `[RC2]`. Master in: T20 opens and scores 60 `[RC3]`. |
| X01-6 | **Score left** is the score before the visit minus the points scored. |
| X01-7 | **Bust.** A dart is a bust if it takes the score below zero, or leaves 1 (Double and Master out), or reaches exactly zero with a dart that cannot finish under the finish rule. Straight out may leave 1. A bust scores nothing: the score returns to what it was at the start of the visit, and a player who had not opened before the visit has still not opened. A bust ends the visit at once. Examples: 32 left, S20 then S12 is a bust and the score stays 32 `[AC2]`. 2 left, S1 is a bust under double out `[AC3]`. Straight out, 2 left, S1 leaves 1 and is not a bust `[RC5]`. |
| X01-8 | **Checkout.** Reaching exactly zero with a finishing dart wins the leg. Master out: 60 left, T20 wins; 50 left, BULL wins; 20 left, S20 is a bust `[RC4]`. The visit locks until Submit confirms it (or Undo takes the dart back). |
| X01-9 | **Darts counted for a visit.** A visit that ends in a bust or a checkout counts the darts actually entered, except that a bust always counts **3 darts** and scores 0, as in tournament averages `[RV2]`. A bust on the first dart counted 1 dart under rules 1 `[RC9]`. A visit that ends without busting or finishing is padded to three darts with misses (G-3). |
| X01-10 | **Example of a whole leg.** 501, double out, T20 T20 T20 / T20 T20 T20 / T20 T19 D12: 180 + 180 + 141 leaves 0. The leg is won in 9 darts and the three-dart average is 501 ÷ 9 × 3 = **167.00** `[AC1]`. |

### 2.3 Scoring a visit by typing its total (keypad)

| # | Rule |
|---|---|
| X01-11 | **Possible totals.** A visit total must be a whole number from 0 to 180 that three darts can make. The totals 163, 166, 169, 172, 173, 175, 176, 178 and 179 cannot be made and are refused; 181 or more is refused. 180 is accepted `[AC4]`. **Before a Double or Master in player has opened** (rules 2), darts before the opening dart score nothing, so fewer totals are possible: at most 170 under Double in (BULL, T20, T20), and none of 1, 162, 165, 168, 171, 174, 177 or 180 `[RV3]`; under Master in, 1 is also impossible, and 180 is possible (three opening trebles). Any non-zero accepted total opens the player; 0 does not. |
| X01-12 | **Outcome of a typed total.** If the total takes the score below zero or leaves 1 (Double and Master out) it is a bust: the score is unchanged and the visit counts 3 darts. If the total equals the score left and that score can be finished in three darts, the app asks "Game shot?": Yes is a checkout, No is a bust (a typed total equal to the score left but not finishable in three darts is a bust). Before opening, "finishable" means one visit can both open and finish: under Double in with Double out the most is 160 (BULL, T20, BULL), so a start of 161 to 170 can't be checked out in the opening visit `[RV3]`. Straight out needs no question. Otherwise the score goes down by the total. |
| X01-13 | **Darts used in a checkout.** After a typed checkout the app asks how many darts the finish used (1, 2 or 3, limited to what the score allows). The visit counts that many darts. |
| X01-14 | **Darts at a double.** For the checkout percentage the app also asks how many darts were thrown at a finishing double (or treble under Master out) when the visit could have contained one: always after a checkout; after a bust, or when the visit ended within reach of a finish, if the visit started on 170 or less (180 or less under Master out) and the player had opened. Never under Straight out. The answer is recorded as the visit's checkout attempts. The answer is at least 1 after a checkout and at most the darts in the visit (so a one-dart checkout has exactly 1) `[DC8]`; after a bust or a non-finishing visit it is 0 to 3. When the visit started on a score three darts can't reach a double from, the question is still asked, and "0" is the answer. `src/engine/x01/keypad.ts` |

### 2.4 Statistics (per player, and per team)

All are recalculated from the log. `src/engine/x01/stats.ts`

| Statistic | Formula |
|---|---|
| **Three-dart average** | points ÷ darts × 3, over every visit. A bust scores 0 points but its darts count. Not shown with no darts. |
| **First 9 average** | The first nine darts of each leg, added across all legs: points ÷ darts × 3. A leg that ends sooner contributes the darts it had. In a per-dart visit each dart's points are counted (a bust contributes 0). A typed visit that straddles dart nine is counted in proportion. |
| **Checkout attempts** | Per-dart entry: each dart thrown, after the player has opened, when the score left was a one-dart finish (even 2 to 40, and 50 under Double out; also trebles up to 60 under Master out). Typed entry: the "darts at a double" answer (X01-14). Not defined for Straight out. |
| **Checkout percentage** | checkouts ÷ attempts × 100. Not shown for Straight out or with no attempts. |
| **Highest score** | The most points in one visit. |
| **Highest checkout** | The score left at the start of the visit that checked out, maximised. |
| **100+ checkouts** | Checkouts from a start score of 100 or more. |
| **Score bands** | Each visit that did not bust is counted in exactly one band: 180; 160 to 179; 140 to 159; 120 to 139; 100 to 119; 80 to 99; 60 to 79; 40 to 59. |
| **Legs won / sets won** | As the match shows. For a person in a team of two or more these are not kept (leg results belong to the team). |
| **Darts per leg, best leg, worst leg** | Over the legs won: the mean, the fewest and the most darts the player threw in them. |

Worked examples: visits of 100 and 60 in six darts give an average of 160 ÷ 6 × 3 = **80.00** `[V1]`. 180, 100, then a bust on the first dart (T20 on 21 left) is 280 points in 3 + 3 + 1 = 7 darts, an average of **120.00** under rules 1 `[V2]`. Under rules 2 the bust counts 3 darts: 280 points in 9 darts, an average of **93.33** `[RV2b]`. For the first 9 average, 180, 180, 118 and then a visit of 1 (479 in 12 darts) give a first 9 average of 478 ÷ 9 × 3 = **159.33** and an overall average of **119.75** `[V3]`. Keypad 40 left, a visit of 20 with 2 darts at a double, then D10 to finish with 1 dart at a double: **checkouts 1 from 3 attempts** `[RC6]`.

### 2.5 Checkout suggestions

The app shows the best route for the score left with the darts left in the visit. The rules below apply in this order, for Double out; **Master out and Straight out use only rules 1, 2 and 4** (there is no hand-picked chart for them).

1. The route with the **fewest darts** (up to three).
2. A route ending on the player's **preferred double**, if set.
3. For Double out, a hand-picked route from published checkout charts, used **instead of** rules 1 and 2 when no fewest-darts route ends on the player's preferred double (or none is set) and the route fits in the darts left. It may use one dart more than the fewest, to avoid needing the bull on 101, 104, 107 and 110 with three darts in hand. A listed route is never used when the player's preferred double finishes the score in the fewest darts. The scores in the table are the only ones affected: for example 50 is always BULL (one dart), with a preferred double or without. `docs/CHECKOUTS.md` lists every route and marks each override; the sources are the Darts501 and William Hill charts.
4. Otherwise the route with fewest bulls, then no double as a set-up dart, then fewest trebles as set-ups, then the most commonly used finishing double (D16, D20, D8, D12, D10, D18, D4, D6, D14, D2, then the rest, bull last), then T20 and T19 first as set-ups with the biggest set-up dart thrown first.
5. The highest finish is 170 (T20 T20 BULL). The scores with no three-dart finish are 159, 162, 163, 165, 166, 168 and 169, and show "no checkout" `[RC10]`.

---

## 3. Cricket and Tactics

Source: `src/engine/cricket/`.

| # | Rule |
|---|---|
| CR-1 | **Numbers in play.** Cricket: 20, 19, 18, 17, 16, 15 and the bull. Tactics: 20 down to 10 and the bull. |
| CR-2 | **Marks.** A single scores 1 mark, a double 2, a treble 3. The outer bull is 1 mark and the bull 2. Three marks close a number for a player. Darts at numbers not in play, and misses, score nothing. |
| CR-3 | **Extra marks.** Marks beyond the third on a number a player has closed are *extra marks*. A hit that takes a player from 2 to 3 marks and has some left over scores the left-over marks as extra. |
| CR-4 | **Points: Standard.** Each extra mark scores the number's value for the thrower (25 for the bull), but only while at least one opponent has that number open (fewer than 3 marks). Example: 2 marks on 20, then T20, while an opponent has 20 open: the number closes and the thrower scores 2 extra marks → +40 `[CC2]`. |
| CR-5 | **Points: Cut-throat.** Each extra mark adds the number's value to **every opponent who still has it open**, not to the thrower. Fewest points wins. |
| CR-6 | **Points: No score.** Nothing is ever scored. The first to close everything wins. |
| CR-7 | **Dead numbers.** A number closed by every player is out of play: hits on it score no marks and no points. They are still recorded as the dart thrown. `[CC4]`: a number that one player has closed stays in play until all have closed it. |
| CR-8 | **Winning.** After every dart, in order thrower first and then the other players (from rules 2, the other players in the order they closed every number this leg; before, in seat order): a player wins if they have closed every number and (Standard) their points are equal to or more than every opponent's, or (Cut-throat) equal to or fewer than every opponent's, or (No score) simply closed everything. A player who has closed everything but is behind in Standard does not win and keeps scoring on numbers opponents still have open `[CC1]`. Level on points wins in Standard, and level-lowest wins in Cut-throat `[CC3]`. If two other players both qualify at once (possible in Cut-throat with four players: two have closed everything and are level on the lowest points, and the thrower's points then push a third player above them), the one who closed everything first wins `[RV6]`. |
| CR-9 | **The winning dart** ends the visit: it locks until Submit confirms ("Leg won?") or Undo takes the dart back. Darts after it are not thrown and not counted. |
| CR-10 | **Format.** Legs and sets as in G-5 and G-6. Marks and points start from zero in every leg. |

### Cricket statistics

| Statistic | Formula |
|---|---|
| **Marks per round (MPR)** | all marks hit on numbers not yet closed by every player (extra marks beyond the third included, even if nobody could be scored on, as in No score) ÷ darts thrown × 3. Hits on a number everyone has closed are out of play (CR-7) and count nothing, so they never raise MPR or a mark round `[DC9]`. "In play" here always means "not closed by all"; the seven (or twelve) numbers of the game are called *targets*. |
| **Mark rounds** | Visits that scored exactly 5, 6, 7, 8 or 9 marks, counted separately. |
| **Best leg** | The fewest darts the player threw in a leg they won. |
| **Legs / sets won** | As in X01. |

---

## 4. Practice games

Every practice game is for 1 to 5 individual players (no teams) and uses three-dart visits and Submit as in G-3. Source: `src/engine/practice/`.

Settings and their defaults:

| Game | Defaults |
|---|---|
| Around the Clock | Ring: any. Hits needed: 1. Doubles and trebles move you on: off. Finish on the bull: on. |
| Bob's 27 | Game ends below zero: on. |
| Doubles training | All 20 doubles and the bull, in order. |
| 121 Checkout | Start 121. 9 darts. Safehouse 3. Increase 1. 10 attempts. |
| Singles training | In order 1 to 20, bull included. |
| Shanghai | Rounds 1 to 7. A Shanghai wins outright: on. |
| Halve It | Standard list, start total 40. |
| Score training | 20 visits, aim at 20. |
| Random Checkout | Points mode, 6 darts, easy-to-hard order, 10 attempts, all seven brackets. |

### 4.1 Race games: Around the Clock and Doubles training

| # | Rule |
|---|---|
| RC-1 | **Around the Clock.** Hit the numbers 1 to 20 in order, then the bull (if included). A dart only counts if it hits the number being aimed at; you cannot skip. After a hit the next dart in the visit goes at the next number. |
| RC-2 | **Ring.** *Any*: any single, double or treble of the number. *Singles*, *Doubles*, *Trebles*: only that ring. On the bull: *any* and *trebles* accept either bull (there is no treble bull); *singles* accepts the outer bull only; *doubles* accepts the bull only. |
| RC-3 | **Hits needed** (1, 2 or 3): that many marks on a number before moving on. A hit is 1 mark. |
| RC-4 | **Doubles and trebles move you on.** With this on, a dart is worth its multiplier in marks (outer bull 1, bull 2). Marks beyond what a number needs carry on to the next numbers. With 1 hit needed a double moves you on two numbers and a treble three. Past the end finishes the game. `[ATC]`: under rules 1, with this on and the bull included, on 20 a D20 finished the game. From rules 2 a move can't go past the bull: D20 on 20 lands you on the bull, and a bull hit finishes `[RV7]`. |
| RC-5 | **Doubles training.** Work through the chosen doubles (from 1 to 20 and the bull) in order, or in a random order. Only the double counts: not a single, a treble or the outer bull. The bull is 50. After a hit the rest of the visit goes at the next double. A random order is a shuffle worked out from a seed saved with the game, so the game replays the same. |
| RC-6 | **Finishing.** A player finishes when the last target is hit. That dart ends the visit (it locks until Submit). Only the darts actually thrown count. |
| RC-7 | **Rounds stay equal.** When anyone finishes, the round is completed so every player has had the same number of visits. The fewest darts to finish wins. Equal darts is a draw. |

Statistics: **darts to finish**, targets done, darts thrown, and **hit rate** = hits ÷ darts thrown × 100 (a hit is a dart that hits its target, whatever the progress it gave). The per-target table shows hits ÷ darts aimed at each number or double.

### 4.2 Games that add to a total

In these a visit is three darts at one target, then the next target. Players take a visit each, round by round. When a player has had all the targets (or in Bob's 27 has gone out) they are done and skipped. The game ends when everyone is done. The highest total wins; equal totals are a draw. A visit always counts three darts (G-3).

**Bob's 27**

| # | Rule |
|---|---|
| BB-1 | Start on **27**. Targets D1 to D20, then the bull (D25, worth 50): 21 visits. |
| BB-2 | A dart counts only if it is exactly the double (D1 is 2, D20 is 40, the bull is 50). Each double hit adds its value. `[B1]`: two hits on D1 take 27 to 31. |
| BB-3 | If all three darts miss the double, its value is **taken away, once**. `[B2]`: three misses on D2 take off 4. |
| BB-4 | **Ends below zero** (standard): if the total goes below zero after a visit, that player is out and stops with that total. Switched off, play continues in the red. **Ranking** (rules 2): a player who got through every double outranks one who went out; among players who went out, the one who got further outranks the other, then the higher total. So a player who busts out early on a small negative total does not beat one who survived longer and busted out later on a larger one `[RV5]`. Equal on all three is a draw. Rules 1 simply took the highest total. |
| BB-5 | A perfect game (three hits on every double, including the bull) totals **1,437**: 27 + 6 × (1 + 2 + … + 20) + 3 × 50. `[B3]` |

**Singles training**

| # | Rule |
|---|---|
| ST-1 | Three darts at each number from 1 to 20, then the bull if included, in order or in a seeded random order. |
| ST-2 | Every dart that hits the number scores its **multiplier**: single 1, double 2, treble 3, **whatever the number**. The outer bull scores 1 and the bull 2. `[S1]` Darts at other numbers score 0. |
| ST-3 | A perfect game is 20 × 9 + 6 = **186**. |

**Shanghai**

| # | Rule |
|---|---|
| SH-1 | Rounds 1 to 7 (or 1 to 20). In round *r* only darts on the number *r* score, at the number × the ring: a treble 5 in round 5 is 15. |
| SH-2 | **Shanghai:** a single, a double and a treble of the round's number in the same visit, in any order `[DC1]`. With the instant win on, the game ends on the dart that completes it, with that player the winner. The visit locks until Submit confirms it. With it off, those darts are just scored. `[SH]` |
| SH-3 | Otherwise the highest total after the last round wins. |

**Halve It**

| # | Rule |
|---|---|
| HI-1 | The standard list is 20, 16, any double, 17, 18, any treble, 19, 15, bull. A custom list of 1 to 30 targets may be made from the numbers 1 to 20, "any double", "any treble" and the bull; the same target may appear more than once, and each round is scored on its own. The per-target table groups the rounds that share a target. |
| HI-2 | A number scores the sum of the darts that hit it (S20 is 20, T20 is 60). *Any double* and *any treble* score the actual value of the ring hit (D16 is 32, T19 is 57); the bull counts as a double (50). In the bull round the outer bull (25) and the bull (50) both count. |
| HI-3 | If none of the three darts is a valid hit, the total is **halved, rounding down**: 37 becomes 18. `[HI]` Halving 0 leaves 0. |
| HI-4 | The total starts at 40 *(assumption A1)*. |

Statistics for these games: **final score**, targets played, darts hit ÷ darts, hit rate, and **best target**: Bob's 27 the double hit most (ties: the higher number, since every double is aimed at with the same three darts, so hit rates are always equal); the others the target that added the most points. The report also shows points at each target (hits and darts for Bob's 27).

### 4.3 121 Checkout

Source: `src/engine/practice/checkout.ts`.

| # | Rule |
|---|---|
| CO-1 | The player must finish a **target** with double out inside the **dart limit** (3, 6, 9, 12 or 15 darts, in visits of three). |
| CO-2 | **A bust ends that visit only.** The score returns to where the visit began, and the visit counts all three darts towards the limit. If the limit is used up the attempt fails. |
| CO-3 | **A finish** moves the target up by the **increase** (1 to 10, never above 170). With a **dart limit of 3** (rules 2) a target that three darts can't finish (159, 162, 163, 165, 166, 168, 169) is skipped up to the next one that can, so an attempt is never impossible; a start score on one of them begins at the next playable target `[RV4]`. With 6 or more darts every target can be set up. |
| CO-4 | **Safehouse.** A finish in the safehouse limit (3, 6 or 9 darts) or fewer makes that target the player's new safehouse. The darts counted are those used in the attempt, including a bust visit's three. Safehouse off: there is none. |
| CO-5 | **A failed attempt** returns the target to the latest safehouse, or to the start score if there is none. `[121]`: finish 121 in 3 darts, 122 in 7, then fail 123 → the next attempt is 121. |
| CO-6 | Each player has their own ladder, and players take one attempt each in turn. The game ends when everyone has had the set number of attempts. |
| CO-7 | **Winner:** the highest target finished; more finishes break a tie; still level is a draw *(assumption A5)*. |

Statistics: highest target finished, finishes ÷ attempts, success rate = finishes ÷ attempts × 100, **darts per finish** = darts used in finished attempts ÷ finished attempts, and the best streak of consecutive finishes.

### 4.4 Random Checkout

Source: `src/engine/practice/randomcheckout.ts`.

| # | Rule |
|---|---|
| RA-1 | The app **deals** a finish from a score bracket. Default brackets and points: 2–40 (1), 41–60 (2), 61–80 (3), 81–100 (4), 101–120 (6), 121–130 (8), 131–170 (10). Brackets can be left out and their points changed (1 to 99). |
| RA-2 | **Only finishable scores are dealt.** With 3 darts, no bogey number (159, 162, 163, 165, 166, 168, 169) is dealt. From 6 darts every score 2 to 170 can be dealt *(assumption A6)*. A score may be dealt again. |
| RA-3 | The dealt score is drawn from a seeded random generator, one draw per attempt, so a game replays the same finishes. |
| RA-4 | The attempt is played as in CO-1 and CO-2: dart limit 3, 6 or 9; a bust ends the visit only. |
| RA-5 | **Bracket order** is easy to hard (lowest score first) or a seeded shuffle that stays fixed all game. |
| RA-6 | **Points mode.** Each player has a set number of attempts. Attempt *n* uses bracket *n* in the order, cycling. A finish earns the bracket's points. The most points wins; equal is a draw. |
| RA-7 | **Race mode.** A finish moves a player to the next bracket and a failed attempt deals another finish from the same bracket. The first to finish a score in the **last** bracket wins once the round is completed; two finishing in the same round draw. |

Statistics: points (or brackets cleared), finishes ÷ attempts, success rate, darts per finish, and finishes ÷ attempts in each bracket.

### 4.5 Score training

Source: `src/engine/practice/score.ts`.

| # | Rule |
|---|---|
| SC-1 | Each player types the **total of each visit** for a set number of visits (10, 20, 33 or 1 to 99). The aim (20, 19 or anywhere) is only a label. |
| SC-2 | A total must be one three darts can make (X01-11). Players take a visit each in turn, and everyone has the same number. |
| SC-3 | The highest total wins; equal totals are a draw. |

Statistics: total, **average** = total ÷ visits (each visit is three darts, so this is also the three-dart average), best visit, worst visit, visits of 100 or more, and 180s.

---

## 5. Killer

Source: `src/engine/practice/killer.ts`. For 2 to 5 individual players.

| # | Rule |
|---|---|
| KI-1 | **Numbers.** Each player owns a number from 1 to 20; all are different. At setup the numbers are drawn at random, chosen by each player, or each player throws one dart (with their weaker hand) and the number it hit is entered. All three produce a fixed list stored with the game. |
| KI-2 | **Hits.** *Doubles only* (default): a double on a number is 1 hit and nothing else counts. *Any ring*: a single is 1 hit, a double 2, a treble 3. |
| KI-3 | **Becoming a Killer.** Hits on your own number add up to the number needed (1, 2 or 3). Hits beyond that are **thrown away**. `[K1]`: any ring, 1 hit needed, a treble on your own number makes you a Killer and no more. |
| KI-4 | **Attacking.** A Killer takes lives from a player for each hit on that player's number (any ring: 1, 2 or 3). Lives never go below 0. Before you are a Killer, hits on other players' numbers do nothing. A player already out cannot be hit. |
| KI-5 | **Out.** A player on 0 lives is out at once. Their number is dead and they are skipped. The dart that puts a player out is a **kill** for the thrower, unless the thrower put themselves out with their own number, which is never a kill `[DC3]`. |
| KI-6 | **Your own number as a Killer.** Either it costs lives the same way (any ring: a treble is 3) and removing your own last life puts you out, or it has no effect. A treble on your own number as a Killer, in Any ring, takes 3 lives in one dart and removes Killer status once, not three times `[DC2]`. |
| KI-7 | **Losing status.** With this on, any life lost (to yourself or an opponent) removes Killer status. One qualifying hit on your own number gets it back (whatever the hits normally needed), and costs nothing; any further hits in the same dart are thrown away, like KI-3. Losing a life before becoming a Killer leaves your progress towards it as it was `[DC4]`. `[K3]` |
| KI-8 | **The end.** The game ends as soon as one player is left: the visit locks until Submit confirms the winner. A visit also ends early if the thrower puts themselves out. `[K2]` |

Statistics: **place** (1st for the winner; the others the place they went out in, 5th for the first out of five), kills, lives taken, lives left, darts, and **darts per kill** = darts ÷ kills.

---

## 6. Index of calculations

| Quantity | Formula | Section |
|---|---|---|
| Three-dart average (X01) | points ÷ darts × 3 | 2.4 |
| First 9 average | first nine darts of each leg, points ÷ darts × 3 | 2.4 |
| Checkout % | checkouts ÷ attempts × 100 | 2.4 |
| Marks per round | marks on numbers in play ÷ darts × 3 | 3 |
| Wins needed | Best of N: ⌊N ÷ 2⌋ + 1; First to N: N | G-5 |
| Leg starter | first leg of each set: (first starter + set number − 1) mod players; then (set starter + leg number − 1) mod players (rules 1: (first starter + leg index) mod players across the whole match) | G-6 |
| Bob's 27 total | 27 + Σ(hits × 2n on a hit visit) − Σ(2n on a visit of three misses) | 4.2 |
| Singles training total | Σ multiplier of every dart that hits the target | 4.2 |
| Halve It halving | ⌊total ÷ 2⌋ | 4.2 |
| Hit rate (practice) | hits ÷ darts × 100 | 4.1 |
| Darts per finish (121, Random) | darts in finished attempts ÷ finished attempts | 4.3 |
| Score training average | total ÷ visits | 4.5 |
| Darts per kill | darts ÷ kills | 5 |

---

## 6A. Player profile statistics

A player's profile (More → Players → Profile) adds up their finished matches. Source: `src/engine/profile.ts`.

| # | Rule |
| --- | --- |
| PF-1 | **Which matches count.** Finished matches that were not deleted, in which the player is a member of a participant (alone or in a team). Abandoned and unfinished matches are left out of every statistic, including averages *(assumption A13)*. Guests have no profile. |
| PF-2 | **Period.** *All time*, *Past year* (matches that ended in the last 365 days) or *Past 30 days*. The matches are chosen by when they ended. *(assumption A15)* |
| PF-3 | **Combining matches.** Statistics are added up from raw totals (points, darts, marks, attempts, hits) and then divided once. They are never averages of match averages. Test `[PR2]`. |
| PF-4 | **Wins, losses and draws** are counted only in matches with two or more participants: a win if the player's participant won, a loss if another won, a draw if there was no winner. A solo session counts as played but is not a win or a loss. **Win rate** = wins ÷ (wins + losses + draws) × 100. Tests `[PR1]` and `[PR6]`. |
| PF-5 | **Head to head.** For every other saved player in those matches (single-player participants only; guests and teams are left out): *played* = matches against them, *won* = matches the player won, *lost* = matches that opponent won, *drawn* = matches with no winner. A match won by a third player counts as played only. Test `[PR3]`. |
| PF-6 | **Sections.** One section per game, with Cricket and Tactics kept apart. A section shows only if the player has finished that game in the period. |

Statistics by game (all formulas use raw totals as in PF-3):

| Game | Statistic | How it is worked out |
| --- | --- | --- |
| X01 | Three-dart average | Σ points ÷ Σ darts × 3 |
| X01 | First 9 average | Σ first-nine points ÷ Σ first-nine darts × 3 |
| X01 | Best match average | The highest three-dart average in a single match |
| X01 | Checkout % | Σ checkouts ÷ Σ attempts × 100 (not shown if every match was Straight out) |
| X01 | Highest checkout, highest score | The largest value in any match (as in 2.4) |
| X01 | 100+ checkouts, 180s | Totals over all matches. 100+ visits counts every non-bust visit of 100 or more |
| X01 | Legs won, darts per leg won, best leg | Totals over matches played as an individual (leg results belong to the team in a team match): Σ darts in won legs ÷ legs won; the fewest darts in a won leg |
| Cricket, Tactics | Marks per round | Σ marks ÷ Σ darts × 3 |
| Cricket, Tactics | Best match MPR, best leg | The highest MPR in a single match; the fewest darts in a won leg |
| Cricket, Tactics | Rounds of 5 or more marks, 9-mark rounds | Totals of visits scoring 5 to 9 marks, and exactly 9 |
| Around the Clock, Doubles training | Finished, fewest darts to finish, average darts to finish | Games finished; the lowest and the mean of darts to finish over games the player finished |
| Around the Clock, Doubles training | Hit rate | Σ hits ÷ Σ darts × 100 |
| Bob's 27, Singles training | Best score, average score, hit rate | The highest final total; the mean final total; Σ hits ÷ Σ darts × 100 |
| Shanghai | Best score, average score, Shanghais | As above; the number of visits that completed a Shanghai |
| Halve It | Best score, average score | The highest and the mean final total |
| 121 Checkout | Highest target finished, success rate, darts per finish, best streak, attempts | The highest target finished in any session; Σ finishes ÷ Σ attempts × 100; Σ darts in finished attempts ÷ Σ finishes; the longest run of consecutive finishes in any session; total attempts |
| Random Checkout | Best points (points mode), success rate, darts per finish, attempts | The highest points in a points-mode session; as in 121 Checkout |
| Score training | Three-dart average, best visit, 100+ visits, 180s | Σ totals ÷ Σ visits; the highest visit; totals |
| Killer | Kills, lives taken, darts per kill, average place | Totals; Σ darts ÷ Σ kills; the mean place (1st is the winner) |

## 7. Worked examples and the tests that check them

| Example | Expected | Test |
|---|---|---|
| 501: T20 T20 T20 / T20 T20 T20 / T20 T19 D12 | Won in 9 darts, average 167.00 | `[AC1]` |
| 32 left, S20 then S12 | Bust, score stays 32 | `[AC2]` |
| 2 left, S1 | Bust | `[AC3]` |
| Keypad 179 and 181 | Refused; 180 accepted | `[AC4]` |
| Undo across a finished leg | Previous leg's state restored | `[AC6]` |
| Best of 4 / First to 4 | Refused / accepted | `[RC1]` |
| Double in S20 D20 T20 | 100 points, 3 darts | `[RC2]` |
| Master in T20 | Opens and scores 60 | `[RC3]` |
| Master out: 60 T20, 50 BULL, 20 S20 | Won, won, bust | `[RC4]` |
| Straight out 2 left S1 | 1 left, no bust | `[RC5]` |
| Keypad 40 left, 2 darts at a double, then D10 | Checkouts 1 from 3 attempts | `[RC6]` |
| Best of 5 / First to 4 | 3 wins / 4 wins | `[RC7]` |
| Two sets of best of 3 | Starters A B A / B A B | `[RC8]` |
| Per-dart bust on dart 1 | Visit ends, 1 dart counted | `[RC9]` |
| 170 and the seven bogey numbers | T20 T20 BULL; no checkout | `[RC10]` |
| Teams 2 v 2 | Members alternate; rotation carries over | `[RC11]` |
| Two visits of 100 and 60 | Average 80.00 | `[V1]` |
| 180, 100, then a bust on dart 1 | 280 points in 7 darts, average 120.00 | `[V2]` |
| 180, 180, 118, then 1 | First 9 average 159.33, overall 119.75 | `[V3]` |
| Cricket T20 T20 T19 | 9 marks in 3 darts, MPR 9.00 | `[V4]` |
| Two matches, one win and one loss | Matches 2, wins 1, losses 1, win rate 50% | `[PR1]` |
| Scores of 101 and 0 in 3 darts each | Profile average 50.5 (raw totals), not a mean of means | `[PR2]` |
| A guest opponent | Counts as a match; no head-to-head row | `[PR3]` |
| Unfinished game, or a player not in it | Left out | `[PR4]` |
| Draw in a two-player game | Counts as a draw, not a loss | `[PR6]` |
| Cricket Standard, behind on points | Closing everything does not win | `[CC1]` |
| 2 marks on 20, T20, opponent open | 20 closed, +40 points | `[CC2]` |
| Level on points | Standard wins; Cut-throat level-lowest wins | `[CC3]` |
| A number closed by one player | Stays in play until all close it | `[CC4]` |
| Around the Clock, moves on, on 20 D20 | Finishes the game | `[ATC]` |
| Bob's 27: two hits on D1 | 27 → 31 | `[B1]` |
| Bob's 27: three misses on D2 | −4 | `[B2]` |
| Bob's 27: perfect game | 1,437 | `[B3]` |
| Singles training: outer bull, bull | 1 and 2 | `[S1]` |
| Shanghai: T, S, D of the round's number | A Shanghai; wins outright | `[SH]` |
| Halve It: 37, three misses | 18 | `[HI]` |
| 121 Checkout: 121 in 3, 122 in 7, fail 123 | Next attempt 121 | `[121]` |
| Killer any ring, 1 hit, a treble on your own | Killer, surplus discarded | `[K1]` |
| Killer: one player left | Visit locks; Submit confirms the winner | `[K2]` |
| Killer: lose a life, regain status | One hit on your own number | `[K3]` |

---

## 8. How the rules are tested

- **Named tests.** The tests in square brackets above are written straight from the specification's own acceptance and rules checks.
- **Property tests.** For every game, random sequences of darts, Submits and Undos are replayed. They check that a replay always gives the same result, that undo restores the earlier state, and the game's own limits (for example lives never below 0, marks never above 3, a finished Killer game has one player left).
- **Coverage.** The rules engine is held to at least 95% line coverage in the automated build; it is currently about 99%.
- **Browser tests.** A real browser plays each game on a phone-sized and a tablet-sized screen.

---

## 8A. Rule versions

Every game records the rules version it was started under, and is always replayed under that version. This is so a rule fix never changes a game that was already played: a corrected starter order, a different count of darts for a bust or a changed pool of dealt targets would otherwise silently re-score history. Games saved before versions were recorded are **rules 1**; every game started now is **rules 2**.

| Rule | Rules 1 | Rules 2 | Test |
|---|---|---|---|
| G-6 starter of each leg | counts legs across the whole match | first leg of each set alternates by set | `[RV1]` |
| X01-9 a bust in per-dart entry | counts the darts entered | counts 3 darts | `[RV2]` |
| X01-11/12 totals before opening (Double/Master in) | any total three darts can make | only totals that include an opening dart | `[RV3]` |
| CO-3 121 Checkout with 3 darts | a bogey target is played | a bogey target is skipped up | `[RV4]` |
| BB-4 Bob's 27 ranking when players go out | highest total | survivors, then furthest, then total | `[RV5]` |
| RC-4 Around the Clock bonus moves with the bull | can finish without a bull hit | stop at the bull | `[RV7]` |
| CR-8 two others qualify at once (Cut-throat) | first in seat order | first to close everything | `[RV6]` |

Everything else is the same in both. The worked examples in section 7 marked `[V2]`, `[RC8]` and `[RC9]` describe rules 1; the matching rules 2 results are the `[RV…]` tests above.

---

## 9. Assumptions to confirm

These are places where the specification was silent or ambiguous and a decision was made. Please say if any is wrong.

| # | Assumption | Where |
|---|---|---|
| A1 | **Halve It starts on 40** (a common pub rule). It is a setting; 0 gives the plain game. | HI-4 |
| A2 | In Halve It, the **bull counts as a double** for "any double". | HI-2 |
| A3 | In Around the Clock with "doubles and trebles move you on" and more than 1 hit needed, **marks carry over** to the following numbers (a treble on a number needing 2 hits is 1 target and 1 mark carried). | RC-4 |
| A4 | In Around the Clock, "singles" accepts the **outer bull only**, "doubles" the bull only, "any" and "trebles" either bull. | RC-2 |
| A5 | 121 Checkout: the **winner** is the highest target finished, then more finishes, else a draw. A bust visit uses all three darts of the limit. The safehouse limit counts the darts of the whole attempt. The start score is limited to 41 to 170 and the target never goes above 170. | CO-2, CO-4, CO-7 |
| A6 | Random Checkout: with **6 or more darts every score from 2 to 170** may be dealt, because a first visit can set up a finishable score. With 3 darts, bogey numbers are never dealt. Points mode has a setting "attempts each" (default 10), and attempt *n* uses bracket *n* in the order, cycling. Race mode ignores the attempts setting. | RA-2, RA-6 |
| A7 | Score training: only totals three darts can make are accepted (X01-11). | SC-2 |
| A8 | Killer: a **kill** is the dart that puts a player out (not the number of lives taken). A hit that regains Killer status costs nothing. Numbers are fixed at setup; the "throw a dart" option is only a way of entering them. | KI-5, KI-7, KI-1 |
| A9 | X01: a bust counts **3 darts** in both per-dart and typed entry (rules 2; rules 1 counted only the darts entered in per-dart entry). In the practice checkout games a bust always counts the full visit of 3 darts. | X01-9, X01-12, CO-2 |
| A10 | Darts not entered at Submit are counted as **darts thrown** (misses) in every average, MPR and "darts to finish". | G-3 |
| A11 | Cricket: after a leg is won the next starts with the next starter; marks and points reset. Extra marks on a number every opponent has closed score nothing in Standard (no one has it open). | CR-4, CR-10 |
| A12 | In race games, a player who finishes ends their own visit, and the round is completed for the others before the winner is decided. | RC-7 |
| A13 | Profiles use **finished matches only** for every statistic, including averages. The specification only says abandoned matches are left out of win/loss statistics; leaving their darts out of averages too is my decision. | PF-1 |
| A14 | Win rate counts draws in the denominator (wins ÷ wins, losses and draws). | PF-4 |
| A15 | Profile periods are rolling windows (30 and 365 days back from now), not calendar months or years. | PF-2 |
| A16 | **Checkout attempts count every dart thrown at a one-dart finish**, as DartCounter does, whatever the player was aiming at. The app has no way to know a dart was a deliberate set-up dart (for example S18 on 50 to leave D16, which DART does not suggest: it suggests BULL), so such a dart counts as a missed attempt. | X01-14, §2.4 |
| A17 | **Killer starts each player on 3 lives** (setup lets you choose 1 to 9; 3 is the default). A treble on your own number as a Killer takes 3 lives at once. | KI-6 |
| A18 | **Around the Clock with the bull and "doubles and trebles move you on":** a bonus move carries you at most as far as the bull; finishing needs a hit on the bull itself (rules 2 `[RV7]`; rules 1 finished on a D20 on 20 `[ATC]`). | RC-4 |
| A19 | **Statistics with nothing to divide by** (no kills, no finishes, no darts at a target) show "–" in the app and are left out of totals and averages, never counted as zero `[DC5]` `[DC6]`. | §2.4, §4, §5 |
| A20 | **Individual statistics in a team match** use only that player's own darts: first 9 is their own first nine darts in the leg, and darts per leg, best and worst leg are shown for the team only, since a leg is a team result `[DC7]`. | G-7, §2.4 |
| A21 | **Random Checkout, Points mode:** each attempt deals its own random target from its bracket, so two players can be dealt different finishes for the same points. Race mode ends in a draw if two players finish the last bracket in the same round (it does not compare darts). | RA-6, RA-7 |
| A22 | **121 Checkout restarts from the safehouse** (or the start score) after a failed attempt, not one lower. | CO-5 |

---

## 10. What is not covered yet

- **DartBot** (a simulated opponent), the **statistics dashboard** (trends, filters and charts across all players), **team setup** screens, and **remote play** are not built. Each player's profile does give lifetime statistics for every game (section 6A). The X01 and Cricket engines already handle teams.
- Editing a past visit is built for X01 only. Cricket, practice games and Killer scoresheets are read-only.
- The CSV export covers X01 matches only; every game is in the JSON backup.

---

## 11. Source map

| Area | Files |
|---|---|
| Darts, board, events, match layer, undo | `src/engine/core/` |
| X01 | `src/engine/x01/` (`game.ts`, `rules.ts`, `keypad.ts`, `checkout.ts`, `stats.ts`) |
| Cricket and Tactics | `src/engine/cricket/` |
| Around the Clock, Doubles, Bob's 27, Singles, Shanghai, Halve It | `src/engine/practice/rules.ts`, `game.ts`, `stats.ts` |
| 121 Checkout, Random Checkout, Score training, Killer | `src/engine/practice/checkout.ts`, `randomcheckout.ts`, `score.ts`, `killer.ts` |
| Spec | `docs/SPEC.md` |
