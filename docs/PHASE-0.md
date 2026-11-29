# Phase 0 – Foundations

29 Nov 2026 · detail for phase 0 of `docs/PLAN.md` · status: **done** (29 Nov 2026, see section 10)

## 1. Purpose and exit

Phase 0 builds everything that has to be right before any screen exists: the project set-up, the automatic checks, the Option B design tokens, and the pure-TypeScript X01 engine with every X01 check from the spec turned into a test.

The first thing you will see is a green test run, plus an installable placeholder page at `crispy-lettuce.github.io/DART/`.

**Phase 0 is done when:**
1. `npm ci && npm run lint && npm run typecheck && npm test && npm run build` passes locally and in CI.
2. All 16 spec checks in section 6 pass as named tests.
3. The engine's line coverage is at least 95% (enforced in CI), and it cannot import anything from the browser or the UI (enforced by the compiler and the linter).
4. The placeholder installs to the home screen on your Android phone and the tablet and opens offline. This needs the actions in section 8.
5. `docs/DESIGN.md` and `src/ui/tokens.css` exist and a test checks every text/background colour pair for contrast.

**Not in phase 0:** any screen, IndexedDB, Cricket, Killer, practice games, DartBot, remote play, backup. The engine is built so those plug in later.

---

## 2. What the review of the X01 spec found

I re-read the X01 sections as if I had to write the code tomorrow. The spec is good, but these points need an answer before the engine can be finished. Each has the default I'll use unless you say otherwise.

| # | Gap or error in the spec | Proposed answer |
| --- | --- | --- |
| **P1** | **Visit lifecycle.** The spec says every dart is saved at once, a bust is detected "the moment it happens", and Submit commits the visit. It doesn't say what a bust looks like before Submit, or what Submit does with fewer than 3 darts entered. | Darts are saved as they're entered and sit in a *pending visit*. A bust (or checkout) locks the pending visit; the player then presses Submit (or "Yes" on the game-shot dialog) to pass the turn. Submitting with fewer than 3 darts counts the missing darts as thrown misses. With auto-submit on, the third dart submits for you. |
| **P2** | **Keypad total equal to the score left.** Typing 40 when 40 is left could mean "D20, checkout" or "S20 S20, bust". The spec only says a finishing visit asks how many darts were used. | The engine returns *needs confirmation* when the total equals the score left and that score can be finished. The UI asks "Game shot?" (Yes: checkout, then asks darts used; No: bust). A total equal to the score left that can't be finished (e.g. 180 left, typed 180) is a bust with no question. |
| **P3** | **"Best of N" with 3 or more players.** With 3 players, best of 3 can end 1–1–1 and nobody has the 2 wins the spec says are needed. | Best of N means "first to floor(N ÷ 2) + 1 wins", exactly as the spec's wording says. With 3+ players the match can therefore run past N legs. The header still reads "Best of N legs". With 2 players it makes no difference. |
| **P4** | **Bogey numbers depend on the finish rule.** The spec says 159, 162, 163, 165, 166, 168 and 169 have "no checkout". That is true for Double out only. I checked by brute force: under Master out the numbers with no checkout are 163, 166, 169, 172, 173, 175, 176, 178 and 179, and the maximum finish is 180, not 170. The same is true for Straight out. | The checkout finder is generated from the rules, not hard-coded, so it is right for all three finish rules. The spec's list is kept as the Double out test. |
| **P5** | **Highest checkout 170 is a Double out limit.** | Same fix as P4. |
| **P6** | **Team rotation across legs.** "Members throw in setup order, and the rotation carries on across legs" is clear for equal teams, but not what happens in 2 v 3. | Each team has its own rotation counter that never resets. A team's next visit is always taken by its next member, whichever leg it is. Tested with 2 v 2 and 2 v 3. |
| **P7** | **Team averages.** A visit belongs to one thrower, but the team's score is shared. | Personal stats use that person's darts. Team stats use all the team's darts. A checkout counts for both (this is in the spec); an average for the team is total points ÷ total darts × 3. |
| **P8** | **Solo X01 (1 player).** Best-of-5 for one player is just "win 3 legs". Is the result a win? | The match plays normally. It's kept in history and counts toward averages, but not toward wins/losses or head-to-head (there is nobody to beat). Decided when stats are built in phase 1b; the engine already allows 1 player. |
| **P9** | **Night mode in Option B has a contrast bug.** My earlier note said Signal red stays the same in night mode. It doesn't pass: Signal text on the dark Ink background is only 3.5:1 (needs 4.5:1). Light text on Signal red fills is fine (4.6:1). | Night mode: Signal *fills* keep light text; Signal used as *text or a thin line* on dark uses a lighter red (about `#EB3D33`, to be confirmed by the contrast test). Option B's design notes get corrected. |
| **P10** | **Undo and Submit.** "Undo goes back one dart or visit at a time". It doesn't say whether Submit is its own undo step. | It isn't. Undo removes the last dart (or the last keypad visit). If that dart was in a submitted visit, the visit re-opens without it. So after Submit, one Undo takes the last dart back, not an empty step. |

P1, P2, P3, P6 and P10 change what the engine does; I'd like a yes or no from you on those. The rest I'll just do.

---

## 3. Work breakdown

Sizes are relative (S ≈ an hour, M ≈ half a day, L ≈ a day). Tests are written first from the spec wherever a spec check exists.

| Step | Work | Size | Depends on |
| --- | --- | --- | --- |
| **0.1** | **Tooling.** `package.json` (npm, Node 22), TypeScript strict, Vite, Vitest, fast-check, ESLint + typescript-eslint, Prettier, `.editorconfig`, `.nvmrc`, `.gitignore` | S | – |
| **0.2** | **Engine isolation.** Separate `tsconfig.engine.json` with `lib: ["ES2023"]` and `types: []`, so `window`, `document` and `indexedDB` don't compile. ESLint forbids importing `ui`, `data`, `device` or `react` from `src/engine`, and forbids `Math.random`, `Date.now` and `new Date()` inside it (time and randomness are passed in) | S | 0.1 |
| **0.3** | **CI.** `ci.yml`: install, lint, type-check, test with coverage thresholds, build, and a Playwright smoke test (page loads, manifest valid, service worker registers). Runs on push and pull request | S | 0.1 |
| **0.4** | **Design tokens.** `docs/DESIGN.md`, `src/ui/tokens.css` (light and night), a token test that computes contrast for every pair, fixes P9, and picks the dartboard's one-exception palette | M | – |
| **0.5** | **Placeholder PWA and deploy.** Vite `base: '/DART/'`, hash routing, `vite-plugin-pwa`, a "DART." placeholder page, icons (a "D" with a red dot on Ink; SVG source plus generated 192/512/maskable PNGs), update prompt, `deploy.yml` for GitHub Pages | M | 0.1, 0.3, 0.4 |
| **0.6** | **Engine core: darts and board.** `Dart` type, scoring, board geometry in mm (bull 6.35 radius, outer bull 15.9, treble 99–107, double 162–170, miss beyond 170), `dartFromPoint(x, y)` with boundary tests, seeded random number generator (for tests and, later, DartBot) | M | 0.2 |
| **0.7** | **Engine core: events and replay.** Event types (`start`, `starter`, `dart`, `visit`, `submit`, `undo`, `correction`, `truncate`, `abandon`), `resolve(log)` applying undo, correction and truncate, `replay(rules, log)`, the pending-visit model (P1, P10) | L | 0.6 |
| **0.8** | **X01 rules.** Start/finish rules (straight, double, master), bust, double-in/master-in "opening dart", Bull as double, keypad validation (the 9 impossible totals plus above 180), P2 confirmation, game shot, `hints()` for the UI | L | 0.7 |
| **0.9** | **Checkout finder.** Enumerates every legal 1-, 2- and 3-dart finish for a given score, darts left and finish rule, ranks them (fewest darts, preferred double, common doubles, T20/T19 set-ups, avoid bull), plus a small override table for well-known routes. Brute-force oracle test over all scores | M | 0.6 |
| **0.10** | **Match layer.** Best of / first to for legs and sets (P3), the odd-N rule, starter rotation across sets, bull-up/random/chosen first starter, teams with per-team rotation (P6, P7), match winner | L | 0.8 |
| **0.11** | **X01 stats.** 3-dart average, first-9 average, checkout rate and counts, darts per leg, best/worst leg, highest score and finish, score bands (non-overlapping), for people and teams | M | 0.8, 0.10 |
| **0.12** | **Spec-check suite and property tests** (section 6 and 7) | M | 0.8–0.11 |
| **0.13** | **Docs.** Update `PLAN.md` with the amendments from section 2, and record the open items | S | all |

Suggested order: 0.1 → 0.2 → 0.3 (CI green early) → 0.6 → 0.7 → 0.8 → 0.9 → 0.10 → 0.11 → 0.12, with 0.4 and 0.5 done alongside once the repo is public (they need your actions in section 8).

---

## 4. Engine design (the parts worth agreeing now)

### Darts and events

```ts
type Dart = { segment: 0 | 1..20 | 25; multiplier: 0 | 1 | 2 | 3; x?: number; y?: number; intended?: string };
// score = segment × multiplier; bull is segment 25, multiplier 2; outer bull is 25 × 1; a miss is 0 × 0.
// Bull counts as a double for double in / double out.

type Event =
  | { kind: 'start'; settings; participants; seed? }
  | { kind: 'starter'; participantId }                       // bull-up / random result
  | { kind: 'dart'; dart: Dart; throwerPlayerId? }           // per-dart entry
  | { kind: 'visit'; total: number; darts?: 1|2|3; dartsAtDouble?: number; gameShot?: boolean; throwerPlayerId? } // keypad entry
  | { kind: 'submit' }
  | { kind: 'undo' }
  | { kind: 'correction'; targets: seq[]; replacement: { darts: Dart[] } | { total, darts?, dartsAtDouble?, gameShot? } }
  | { kind: 'truncate'; afterSeq: seq }                      // after an edit changes the result
  | { kind: 'abandon' };
// every event also carries seq and createdAt (given by the caller); the storage layer adds gameId.
// throwerPlayerId is optional: the engine knows whose turn it is and rejects a mismatch.
// gameShot is the answer to "Game shot?" (P2), stored because it is raw input.
```

Events store only the raw input. Bust, checkout, attempts, averages and the scoresheet are always worked out on replay, so fixing a rule later also fixes old matches.

### Pending visit (P1, P10)

```
idle ── dart ──► pending(1) ── dart ──► pending(2) ── dart ──► pending(3, full)
                   │ bust or checkout at any dart ──► locked(bust | checkout)
pending / locked ── submit ──► visit committed, turn passes (a game shot also ends the leg)
undo: removes the last dart, or the last keypad visit; a submitted visit re-opens without it
```

A keypad `visit` event is a complete visit by itself (and has no pending stage), so it doesn't need a `submit` event; the UI's Submit button simply creates it.

### Layers

- **Match layer** (`engine/core`): legs, sets, who starts, who throws next, teams, match winner. It knows nothing about X01 scoring.
- **Rules module** (`engine/x01`): one leg of X01, via the interface in `PLAN.md` section 3.
- Practice games (phase 2) are sessions, not matches; the match layer accepts a `session` mode with no legs, so they plug in without changing it.

### Rules for starting and turns

- The starter of leg *n* is `order[(first + n − 1) mod count]`, counting legs across the whole match, ignoring set boundaries.
- Within a leg, throwing order goes from the starter round the participants in setup order.
- Within a team, the next visit is taken by the team's next member (P6).

### Checkout finder (P4)

1. Enumerate every dart sequence of 1–3 darts that ends exactly on zero under the finish rule (a brute-force enumeration is under 250,000 combinations, fast enough to cache).
2. Rank: fewest darts, then ends on the player's preferred double, then most common doubles (D16, D20, D8, D12, D10…), then T20/T19 first, then avoid the bull.
3. A hand-picked override table (about 40 entries) for scores where the ranking disagrees with standard charts. The spec's example, 121 = T20 T11 D14, is one. **I'll ask you to look at these** (see section 8), because you'll notice a route that looks wrong faster than I will.

I've confirmed by brute force that the spec's seven "no checkout" numbers are exactly right for Double out, and that Master out and Straight out have a different set of nine numbers and a maximum of 180 (P4).

---

## 5. Repository additions for phase 0

```
.github/workflows/ci.yml, deploy.yml
docs/DESIGN.md                      Option B tokens and rules (with the P9 correction)
public/                             icon.svg + generated icons
src/engine/core/                    dart.ts  board.ts  events.ts  resolve.ts  replay.ts  match.ts  rng.ts
src/engine/x01/                     rules.ts  keypad.ts  checkout.ts  checkout-overrides.ts  stats.ts
src/engine/**/*.test.ts             unit tests next to the code
src/ui/tokens.css  tokens.test.ts   design tokens and the contrast check
src/app/                            main.tsx  placeholder page  service worker registration
tests/e2e/smoke.spec.ts             Playwright smoke test
tsconfig.json  tsconfig.engine.json  eslint.config.js  vite.config.ts  vitest.config.ts
```

---

## 6. Spec checks covered in phase 0

Each becomes one named test (e.g. `[AC1] 9-dart leg averages 167.00`). The rest wait for the phase that builds them.

| ID | Spec check | Test |
| --- | --- | --- |
| AC1 | 501 double out: T20 T20 T20 / T20 T20 T20 / T20 T19 D12 → leg won in 9 darts, average 167.00 | replay; stats |
| AC2 | Remaining 32, S20 then S12 → bust; back to 32 | engine |
| AC3 | Remaining 2, S1 → bust | engine |
| AC4 | Keypad rejects 179 and 181, accepts 180 | keypad validation (all 9 impossible totals and above 180) |
| AC6 | Undo back across a finished leg restores the previous leg's state | replay with undo |
| RC1 | Best of 4 rejected; First to 4 accepted | settings validation |
| RC2 | Double in: S20, D20, T20 → 0 + 40 + 60 = 100, 3 darts thrown | engine |
| RC3 | Master in: T20 opens and scores 60 | engine |
| RC4 | Master out: 60 left T20 wins; 50 left bull wins; 20 left S20 busts | engine |
| RC5 | Straight out: 2 left, S1 → 1 left, no bust | engine |
| RC6 | Keypad: 40 left, visit of 20 with 2 darts at a double; next visit D10 → checkouts 1/3 | stats |
| RC7 | Best of 5 needs 3 wins; First to 4 needs 4 | match layer |
| RC8 | Starter across two sets of best of 3: A, B, A \| B, A, B | match layer |
| RC9 | Per-dart bust on dart 1 ends the visit and counts 1 dart thrown | engine |
| RC10 | 170 = T20 T20 bull; all seven bogey numbers show no checkout (Double out) | checkout finder |
| RC11 | Teams 2 v 2: members alternate; personal and team averages both update; rotation carries into leg 2 | match layer; stats |

**Not in phase 0:** AC5 and the half-typed keypad digits check (phase 1a, they need storage), AC7 to AC10 (phases 2–4), and every Cricket, Bob's 27, Halve It, Killer, Around the Clock, Singles, Shanghai and 121 check (phase 2).

---

## 7. Extra tests beyond the spec

- **Property tests (fast-check)**
  - Random legal X01 games replay to the same state twice.
  - Undo after any event restores exactly the state from before.
  - The score never goes below 0 or leaves 1 under Double/Master out.
  - A checkout route always adds up to the score and ends on a legal finishing dart.
  - A visit never has more than 3 darts, and a leg ends on the first finishing dart.
- **Oracle test:** the checkout finder is compared with a separate brute-force enumerator for every score from 2 to 180 under all three finish rules.
- **Board geometry:** points either side of every ring and segment boundary, and across the full 360° at 1° steps, resolve to the right dart.
- **Tokens:** every text/background pair in light and night mode is at least 4.5:1 (3:1 for 24 px and larger).
- **Isolation:** a test that compiles the engine with no DOM types, and one that fails if `src/engine` imports outside itself.

---

## 8. What I need from you

**Decisions** (defaults apply if you don't answer):
1. **P1, P2, P3, P6, P10** above: are these right?
2. **Branch for deployment.** GitHub Pages deploys from the repository's default branch, which is currently my session branch `ccr-6906fd67-0i9lm9` (the only branch). I'm only allowed to push to that branch. Choose one:
   - **(a)** You create a `main` branch and make it the default; I keep working on my branch and open a pull request into `main` when you ask. *(My recommendation.)*
   - **(b)** Keep the session branch as the default for now and deploy from it, switching later.
3. **Licence.** With none, the code is visible but nobody may reuse it. MIT lets anyone reuse it. Default: none.

**Actions on GitHub** (about two minutes, needed for step 0.5 and the exit check):
1. Make `crispy-lettuce/DART` public (Settings → General → Danger Zone).
2. Settings → Pages → Source: **GitHub Actions**.
3. Turn on "Keep my email addresses private" in your GitHub email settings before committing from your own machine.

**Later in phase 0:** a five-minute look at the checkout override table, for routes you'd never throw.

## 9. Risks specific to phase 0

| Risk | Mitigation |
| --- | --- |
| Pending-visit and undo rules get tangled (P1, P10) | Pin them with tests before writing the UI; keep `resolve()` small |
| Checkout routes look wrong to a real player | Override table; you review it; easy to change |
| Pages deploy blocked by branch rules | Settle question 2 first |
| Coverage threshold slows early progress | Applies to `src/engine` only; set at 95% |
| Playwright in CI is slow or flaky | One smoke test only in phase 0; the full end-to-end suite starts in phase 1a |

---

## 10. Progress

**29 Nov 2026: phase 0 is done.** All steps (0.1–0.13) are complete and every exit check passes. The P1–P10 defaults were used, since no other answer was given; each is pinned by tests, so changing one later is a small, visible change.

| Exit check | State |
| --- | --- |
| 1. `npm ci && npm run lint && npm run typecheck && npm test && npm run build` | Passes locally; `ci.yml` runs the same, plus the Playwright smoke test |
| 2. All 16 spec checks as named tests | `src/engine/x01/spec-checks.test.ts`, all passing |
| 3. Engine coverage ≥ 95%, engine isolated | 100% of lines; the 95% threshold is enforced by `vitest.config.ts`. Isolation is enforced by `tsconfig.engine.json`, ESLint rules and `tests/unit/engine-isolation.test.ts` |
| 4. Installs and opens offline on the phone and tablet | Live at https://crispy-lettuce.github.io/DART/ (deployed from `main` by `deploy.yml`). Installed and opened offline on your devices, 29 Nov 2026. The smoke test also checks this in Chromium at phone and tablet sizes |
| 5. `docs/DESIGN.md`, `src/ui/tokens.css`, contrast test | Done; P9 fixed with `#EF4A40` for red text at night |

**Changes from the plan above, found while building:**
- `truncate` takes `afterSeq` (void everything after this event) instead of `fromSeq`, because corrected events are placed where the old ones were, so "after this point in play" is clearer than a sequence number.
- `correction` takes a list of `targets`, so a per-dart visit (several dart events) can be replaced in one go. Replacement events carry the correction's own seq, so a later edit can target them again.
- Keypad visits store the "Game shot?" answer (`gameShot`) as raw input.
- `throwerPlayerId` is optional on input events: the engine works out whose turn it is (P6) and rejects an event naming anyone else.
- Undo only cancels darts and keypad visits (and the Submit after them, P10). Undoing a correction ("undo the edit") is left for phase 1b, where edits are built.
- Checkout ranking, as built: fewest darts; preferred double; the override table (Double out); fewest bulls; no doubles as set-up darts; fewest trebles as set-up darts (so 60 is S20 D20, not a treble); most common double (D16, D20, D8, D12, D10, D18…); T20/T19 set-ups first. The result is in `docs/CHECKOUTS.md`, which a test keeps in step with the code. The override table now holds 26 routes: 25 from two published checkout charts and 121 from the spec (see `docs/CHECKOUTS.md` for the sources and rule).
- The "darts at a double?" question (R1) is also skipped when the visit started above 170 (180 for Master out), since no dart in it could have been at a finish.
- Vite 8, Vitest 5, React 19.3, TypeScript 6.0 (typescript-eslint doesn't support 7 yet), Playwright 1.63, vite-plugin-pwa 2.0.

**Known issue:** `npm audit` reports 4 moderate advisories in `workbox-build`'s dependencies (used only at build time by `vite-plugin-pwa`; nothing reaches the app). The suggested fix downgrades the plugin, so it is left until upstream updates.

**Settled from section 8:** the repository is public; `main` is the default branch and deploys to Pages; work arrives through pull requests from the session branch; no licence for now.

**Deployment note:** the `github-pages` environment is set to "No restriction" for deployment branches. Its first rule only allowed the old session branch, which blocked the first deploy.

**Carried into phase 1a:**
- Any change you want to the P1–P10 defaults.
