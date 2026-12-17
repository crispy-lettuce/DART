# DART – Celebrations

17 Dec 2026 · leg and match splashes, and notable shots. Designs picked from the design canvas (L3 Shutter, G5 Leg by leg, B2 Banner, 180-2 Odometer, M1 Crossed slots, H1 Leaderboard).

## What shows when

| Moment | Game | Design | Closes |
| --- | --- | --- | --- |
| Leg (or set) won | X01, Cricket | Shutter: strips close, "LEG WON" / "SET WON", winner, checkout detail, score | Tap, click or any key |
| Match won | X01, Cricket | Leg by leg: one column per leg (per set in a sets match), then "Alex wins 3–1" | Tap, click or any key |
| 180 | X01 | Odometer: digits roll to 1-8-0, "Maximum." | By itself after 2.6 s, or a tap |
| Bullseye (inner bull, 50) | X01 | Banner: red band across the scoreboard | 1.9 s, or a tap |
| New match high | X01 | Leaderboard: top visits of the match, the new one highlighted | 2.3 s, or a tap |
| Three misses | X01 | Crossed slots, "No score this visit · Sam to throw" | 2.1 s, or a tap |

Each splash plays straight after the visit is entered; nothing needs a click to start. A tap anywhere moves on to the screen that would have shown anyway (the leg summary, *Next leg*, or the match result).

## Rules

- One notable shot per visit, in this order: 180, bullseye, match high, three misses. A checkout or a bust is never a notable shot (the leg splash covers the checkout).
- **Bullseye**: any dart in the visit hit the inner bull. The outer bull (25) doesn't count.
- **New match high**: more than every earlier visit in the match, by anyone, once every player has thrown at least once.
- **Three misses**: three darts entered off the board, or a keypad 0. Misses the app adds when Submit is pressed early don't count, and nor does a keypad 0 before a player has opened in a Double-in or Master-in game.
- Undo hides a splash and never replays one. A match reopened from History doesn't replay its splashes.
- DartBot waits while a notable shot is on screen.

## Settings

More → Settings → Scoring, and the scoreboard's cog: *Leg and match celebrations* and *Notable shots* (X01 only). Both on by default. They start off in an automated test browser (`navigator.webdriver`), so the other end-to-end tests aren't blocked; `tests/e2e/celebrate.spec.ts` turns them on.

## Accessibility

Splashes are a dialog (leg and match) or a status (notable shots) with a spoken label, e.g. "Leg won by Alex", "One hundred and eighty, Alex". The Continue / Close button covering the screen takes focus. With reduced motion or Large text and high contrast, each splash appears at its final frame without animation.

## Code

`src/engine/x01/moments.ts` (which visit is notable, top visits), `src/ui/celebrate/` (overlay, hooks, data, the six designs), wired into `src/ui/game/GameScreen.tsx` and `src/ui/cricket/CricketScreen.tsx`.

## Tests

`src/engine/x01/moments.test.ts`; `tests/e2e/celebrate.spec.ts` (phone and tablet).
