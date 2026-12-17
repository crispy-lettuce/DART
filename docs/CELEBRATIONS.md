# DART – Celebrations

17 Dec 2026 · leg and match splashes, and notable shots. Designs picked from the design canvas (L3 Shutter, G5 Leg by leg, B2 Banner, 180-2 Odometer, M1 Crossed slots, H1 Leaderboard; then from More moments: Bust Stamp, Nine darts, PB Ribbons, Cricket On the board, Killer New Killer).

## What shows when

| Moment | Game | Design | Closes |
| --- | --- | --- | --- |
| Leg (or set) won | X01, Cricket | Shutter: strips close, "LEG WON" / "SET WON", winner, checkout detail, score | Tap, click or any key |
| Match won | X01, Cricket | Leg by leg: one column per leg (per set in a sets match), then "Alex wins 3–1" | Tap, click or any key |
| 180 | X01 | Odometer: digits roll to 1-8-0, "Maximum." | By itself after 2.6 s, or a tap |
| Bullseye (inner bull, 50) | X01 | Banner: red band across the scoreboard | 1.9 s, or a tap |
| New match high | X01 | Leaderboard: top visits of the match, the new one highlighted | 2.3 s, or a tap |
| Three misses | X01 | Crossed slots, "No score this visit · Sam to throw" | 2.1 s, or a tap |
| Bust | X01 | Stamp: a red BUST lands on the scoreboard, which shakes; "Alex stays on 32" | 1.3 s, or a tap |
| Nine-darter | X01 | Nine darts: a 3 × 3 grid of the darts (a typed visit fills a row with its total), then "NINE DARTER." Shown instead of the Shutter | Tap, click or any key |
| Personal best | X01 | Ribbons: a red line under the Shutter for each personal best set in the leg | With the Shutter |
| Nine marks | Cricket | On the board: a panel slides over the board with the three closed marks and a big 9; says "A white horse" when it is one | 2.6 s, or a tap |
| New Killer | Killer | A red flood, a crosshair spins onto the player's number, "KILLER" | 2.4 s, or a tap |

Each splash plays straight after the visit is entered; nothing needs a click to start. A tap anywhere moves on to the screen that would have shown anyway (the leg summary, *Next leg*, or the match result).

## Rules

- One notable shot per visit, in this order: 180, bullseye, match high, three misses. A bust is its own notable shot. A checkout never is (the leg splash covers it).
- **Bullseye**: any dart in the visit hit the inner bull. The outer bull (25) doesn't count.
- **New match high**: more than every earlier visit in the match, by anyone, once every player has thrown at least once.
- **Three misses**: three darts entered off the board, or a keypad 0. Misses the app adds when Submit is pressed early don't count, and nor does a keypad 0 before a player has opened in a Double-in or Master-in game.
- **Nine-darter**: a 501 leg won in nine darts, Double or Master out (as on the Records screen).
- **Personal best**: the leg's checkout beats the player's highest checkout, or its darts beat their best leg at that start score (a 301 leg is only compared with 301 legs). Their figures come from their finished X01 matches and the earlier legs of this one. There has to be an earlier figure to beat, so a player's first leg is never one. Saved players only: not guests, DartBot or teams.
- A deciding leg that is a nine-darter or has a personal best shows its own splash first, then the match splash.
- **Nine marks** (Cricket and Tactics): a visit scoring nine marks, the most three darts can. It is also a **white horse** when the darts are trebles on three different numbers. A visit that wins the leg shows the leg splash instead.
- **New Killer**: a player becomes a Killer, or wins the status back, in the visit just entered. Shown once the visit is submitted.
- Undo hides a splash and never replays one. A match reopened from History doesn't replay its splashes.
- DartBot waits while a notable shot is on screen.

## Settings

More → Settings → Scoring, and the scoreboard's cog: *Leg and match celebrations* (with the nine-darter and personal bests) and *Notable shots* (X01, Cricket and Killer). Both on by default. They start off in an automated test browser (`navigator.webdriver`), so the other end-to-end tests aren't blocked; `tests/e2e/celebrate.spec.ts` turns them on.

## Accessibility

Splashes are a dialog (leg and match) or a status (notable shots) with a spoken label, e.g. "Leg won by Alex", "One hundred and eighty, Alex". The Continue / Close button covering the screen takes focus. With reduced motion or Large text and high contrast, each splash appears at its final frame without animation.

## Code

`src/engine/x01/moments.ts` (which visit is notable, top visits), `src/engine/x01/bests.ts` (nine-darters and personal bests), `src/engine/cricket/moments.ts`, `src/engine/practice/killer-moments.ts`, `src/ui/celebrate/` (overlay, hooks, data and the designs), wired into `src/ui/game/GameScreen.tsx`, `src/ui/cricket/CricketScreen.tsx` and `src/ui/practice/KillerScreen.tsx`.

## Tests

`src/engine/x01/moments.test.ts`, `src/engine/celebrations.test.ts`; `tests/e2e/celebrate.spec.ts` (phone and tablet).
