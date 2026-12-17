# DART – Settings

3 Dec 2026 · the settings from docs/SPEC.md → Settings, data and backup.

## More → Settings

| Section | Setting | Default | What it does |
| --- | --- | --- | --- |
| Display | Theme | Auto | Day, Night, or follow the phone |
| Scoring | Show checkout | On | The checkout route on the scoreboard |
| Scoring | Show average in match | On | The three-dart average on the X01 player cards |
| Scoring | Auto submit | Off | Submit after the third dart |
| Scoring | Confirm game shot | On | Ask before a finishing dart ends a leg |
| Scoring | Vibrate | On | On bust and game shot (Android) |
| Scoring | Leg and match celebrations | On | A full-screen splash when a leg, set or the match is won, with any personal best, and its own for a nine-darter; tap to carry on (docs/CELEBRATIONS.md) |
| Scoring | Notable shots | On | A short moment that closes by itself. X01: a 180, a bullseye, three misses, a bust or a new match high. Cricket: nine marks. Killer: a new Killer (docs/CELEBRATIONS.md) |
| Sound | Score caller | Off | X01: calls each visit ("One hundred and eighty!", "No score." for nothing or a bust) and "Game shot!" / "Game shot, and the match!" |
| Sound | "You require" call | On | With the caller: "Alex, you require thirty-two." when the next player is on a finish they can take out in one visit |
| Sound | Voice | British English | Any of the phone's voices; *Test the caller* plays a sample |
| Input and display | Left-handed | Off | Submit on the left of the keypad and dart pads; Undo and Miss on the right |
| Input and display | Large text and high contrast | Off | Accessibility mode: every size about 19% larger, muted text and lines darker (lighter at night) |
| Input and display | Keep screen on | On | Holds the screen on during a game |

The scoreboard's settings drawer (cog) has the scoring settings, and for X01 the score caller and "You require" call, plus accessibility mode, applied straight away (spec).

## Notes

- The caller uses the phone's own text-to-speech (Web Speech API). Where a browser can't speak, More says so and the caller is hidden. DartBot's visits are called too.
- Numbers are spoken in British English words, so every voice says "one hundred and eighty".
- Nothing on the scoresheet when a match opens is called, and an undo is never called.

## Not built

Sound effects other than the caller, editing each game's remembered defaults from More (each setup still remembers its last settings), and player colours.

## Tests

`src/device/caller.test.ts` (number words and what is called); `tests/e2e/celebrate.spec.ts` (splashes and notable shots); `tests/e2e/settings.spec.ts` (the caller with a recorded voice, left-handed layout, accessibility mode, hiding the average).
