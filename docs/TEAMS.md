# DART – Teams

3 Dec 2026 · the setup screens for teams (docs/SPEC.md → Game setup and Rules decisions → Teams). The rules engine has supported teams since phase 1.

## Using it

- In the X01 or Cricket setup, switch **Single players / Teams** to *Teams*. Each player gets a **Team** dropdown (Team 1 to 5); players join teams 1 and 2 in turn, so two pairs need no changes. Teams can differ in size (for example 2 v 3), up to 5 people in all.
- **Order:** teams throw in team number order (from the first starter); inside a team, members throw in the order they are listed, and the rotation carries on across legs without resetting.
- *First to throw* offers Team 1, Random (a random team) or Bull-up.
- Start needs **at least two teams**. **DartBot can't join a team** (spec, version 1); the setup says so. Switching back to Single players keeps everyone.
- The setup is remembered with its teams.

## In the match

- The team plays as one: one score (X01) or one set of marks and points (Cricket), named "Ann & Cat".
- The scoreboard says who throws: "Ann to throw" on the team throwing, "Ben next" on the others, and the keypad reads "Visit total for Ann".
- **Stats:** the match stats and the match report show the team figures, then **Each player** with each person's own darts (legs are a team result, so best and worst leg are only shown for the team). The scoresheet names the person who threw each visit.
- Profiles, the dashboard and records count each person's own darts, and a team's win as a win for each member.

## Not in teams

Practice games, Killer and DartBot are individual (spec).

## Tests

`tests/e2e/teams.spec.ts`: X01 in two teams with the rotation and each person's figures; two teams needed and no DartBot; Cricket shows who throws next. The engine's team rules are covered by `[RC11]` and the match-layer tests.
