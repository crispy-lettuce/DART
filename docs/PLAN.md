# DART – Implementation plan

22 Nov 2026 · for use with *DART – Product Spec* (21 Nov 2026) and the Option B (modernist) design on the mock-up canvas.

Status: **draft for review**. Nothing is built yet. Section 2 lists where this plan differs from the spec and why; each item says whether it is already decided or still needs a yes from you.

---

## 1. Decisions so far

| Topic | Decision | Source |
| --- | --- | --- |
| Visual design | Option B, modernist: Paper `#F2F0EB`, Ink `#141414`, Signal `#D3201A`; Inter Tight; square corners, ruled grid | You, 22 Nov |
| Dartboard colours | The dartboard drawing is the one exception to the three-colour rule: real board colours, muted | You, 22 Nov |
| Hosting | GitHub Pages from `crispy-lettuce/DART`, made public, served at `crispy-lettuce.github.io/DART/` | You, 22 Nov |
| Keypad "darts at double" question | Asked only when it can change the stats (see R1) | You, 22 Nov |
| Main devices | Android phones and a landscape tablet by the board. iPhone is best-effort | You, 22 Nov |
| Remote backend | Supabase project `DART` (`zswvdzunwtertujqukmy`, eu-west-1), kept awake by a scheduled GitHub Action | Spec; you, 22 Nov |
| Price | £0: free static hosting, free Supabase tier, no paid libraries | Spec |

---

## 2. Spec review: issues, gaps and proposed answers

Label key: **Decided** = you've already agreed. **Proposed** = my default, which I'll use unless you say otherwise. **Question** = I need your answer before that phase starts.

### Scoring and stats

**R1 · Keypad "darts at double" question (Decided).** The score left can only go down during a visit, so a double can only be thrown at if the visit *ends* on a one-dart finish or less. The rule is to ask only when the visit ends on 50 or less, busts or finishes (60 or less for Master out, because trebles count). Checkout % stays exactly as accurate and most of the questions disappear.

**R2 · Checkout attempts with per-dart entry (Proposed).** The spec says per-dart modes "work this out themselves" but doesn't say how. Rule: a dart counts as an attempt when it is thrown while the score left is a one-dart finish under the finish rule (Double out: 2–40 even, or 50; Master out also adds trebles up to 60). A dart thrown on 3 to set up a double is not an attempt. The same rule sets `intendedTarget` for the Doubles stat.

**R3 · Entering a bust on the keypad (Proposed).** The spec doesn't say how a bust is typed in. The player types what they actually scored; the app sees it's a bust, shows BUST and counts 3 darts. Typing 0 is also accepted for "bust, didn't add it up". Both count as 3 darts thrown and 0 scored, as the spec says.

**R4 · X01 with 3–5 players (Proposed).** The leg ends as soon as one player checks out, with no playing on for 2nd and 3rd place. This is standard and matches the spec's "first to reach exactly zero wins the leg".

**R5 · Checkout suggestions need a clear ranking (Proposed).** "The best route" isn't defined, and published checkout charts disagree with each other. Approach:
1. List every legal 1-, 2- and 3-dart finish.
2. Rank them: fewest darts, then end on the player's preferred double, then the most common doubles (D16, D20, D8, D12, D10…), then prefer T20/T19 setup darts, then avoid needing the bull.
3. A small table of hand-picked routes for well-known finishes (e.g. 170 = T20 T20 Bull) overrides the ranking where it gives something odd.

Tests cover every score from 2 to 170 and confirm the 7 bogey numbers show none. Possible extra, not in the spec: when no finish is possible, suggest a setup ("leave 32").

### Event log, undo and edits

**R6 · "Nothing is ever deleted" clashes with other features (Proposed).** The spec also says matches can be deleted, data can be reset, and remote matches are deleted from the server after 7 days. Proposed meaning: within one game the event log is append-only, but deleting a whole game, resetting, or the 7-day server clean-up do remove data.

**R7 · An edit that changes the outcome (Proposed).** The spec says these "discard all play after that point", which is a deletion. Proposed: add a `truncate` event that marks every later event as void. Replay skips them, but they stay in the log. That keeps the log append-only and allows "undo the edit" later.

**R8 · Event types the data model is missing (Proposed).** Add the following event kinds next to `dart`, `visit`, `undo` and `correction`:
- `start` (settings and order fixed)
- `starter` (bull-up result)
- `submit` (ends a per-dart visit, see R20)
- `truncate`
- `abandon`
- `chat` (remote only)

Game shot needs no special event: the finishing dart is appended, and "Undo" in the confirmation adds an `undo` event. Each event stores only the raw input; checkouts, bust, attempts and stats are always worked out on replay, so a rule fix applies to past games too.

### Practice games and DartBot

**R9 · 121 Checkout defaults are missing (Proposed).** The spec gives no default for the safehouse limit or the session length. The acceptance check (121 in 3, 122 in 7, fail 123 → back to 121) only works if the safehouse limit is 3. Defaults: safehouse 3 darts, session of 10 attempts.

**R10 · How DartBot plays Cricket isn't defined (Proposed).** Strategy:
- Close the highest number it hasn't closed yet.
- When behind on points, score on a number it has closed and an opponent hasn't.
- Go for the bull last.

The calibration test checks MPR, not just the X01 average.

**R11 · DartBot level targets (Proposed).** The spec fixes level 1 at about 20 and level 20 at about 110, and quotes DartCounter's level 5 ranges. We set our own target average per level by straight-line steps (about 4.7 points per level). We then tune each level's scatter (in mm) by simulation until 10,000 legs land within ±2 of the target. The ranges shown before you confirm a level come from that simulation, not from DartCounter's table.

### Live remote play

**R12 · Supabase Realtime can't enforce turn order on its own (Decided: phones check).** Its broadcast channels relay messages without checking them. Decided: the server (database functions) only enforces the sequence number and that just the two phones in a match can write; both phones run the same rules engine on every event and ignore anything out of turn. No Edge Function, no anonymous sign-in, and polling instead of Realtime. See `docs/REMOTE.md`.

**R13 · The Supabase free tier pauses inactive projects (Decided: keep it awake).** A free project is paused after about a week without database activity.
- **Project:** `DART`, id `zswvdzunwtertujqukmy`, region eu-west-1 (Ireland). Together with `RecipeWrangler` this uses both of the free plan's 2 active projects.
- **Keep-alive:** a database function `public.keep_alive()` (`supabase/migrations/`) is called twice a week by `.github/workflows/supabase-keep-alive.yml`, which can also be run by hand from the Actions tab.
- **Caveats:**
  - Scheduled workflows only run from the repository's default branch.
  - GitHub turns off schedules in a public repository after 60 days with no commits, and emails before it does; re-enabling takes one click. This won't happen while we're building.
  - If a run fails, the job's error says to restore the project from the Supabase dashboard.
- Recipe Wrangler isn't covered by this job.

### Platform

**R14 · Device capabilities (Decided by device choice).** Vibration works on Android Chrome but not on iPhone, which gets a visual flash only. Wake Lock works on both recent Chrome and Safari. The app asks for persistent storage (`navigator.storage.persist()`) so the browser is less likely to clear the database.

**R15 · Daylight vs night (Proposed).** Option B's Paper background is bright, and a tablet next to the board in a dim room will glare. Night mode (Paper and Ink swapped; Signal fills unchanged, red text uses a lighter tint, see P9) moves into phase 1, since it is only a token swap. The tokens exist from phase 0.

**R16 · Tablet layout moves from phase 5 to phase 1 (Decided by device choice).** The tablet by the board is a main device, so it gets its landscape layout from the first playable build.

### Scope and design

**R17 · Phase 1 is too big for one step (Proposed).** It is split in two (section 6), so a usable X01 scorer reaches the tablet sooner.

**R18 · Option B still has gaps (Proposed).** Screens not yet designed:
- game setup
- Killer
- practice games
- remote
- stats dashboard
- tablet layouts
- the leg summary and the scoresheet editor

Each is designed on the canvas at the start of the phase that needs it, before it is built.

**R20 · Phase 0 review amendments (Proposed).** The detailed review of the X01 spec is in `docs/PHASE-0.md`, section 2. In short:
- A visit has a pending stage and an explicit Submit (P1); a new `submit` event kind is added to R8.
- A keypad total equal to the score left asks "Game shot?" (P2).
- "Best of N" with 3+ players means first to floor(N ÷ 2) + 1 and can run past N legs (P3).
- "No checkout" numbers depend on the finish rule (P4); the spec's list is only right for Double out.
- Night mode's Signal red needs a lighter tint for text on dark (P9). This corrects Option B's earlier note.
- As built: `truncate` takes `afterSeq`, `correction` takes a list of targets, and keypad visits store the "Game shot?" answer. See `docs/PHASE-0.md` section 10.

**R21 · Backup by automatic sync (Decided: option A).** Manual export isn't enough, so matches are backed up automatically to the DART Supabase project, opt-in, with a recovery code and no accounts. Design, protection and limits are in `docs/SYNC.md`. Manual export (JSON/CSV) is kept as a second line of defence in the rest of phase 1b. This brings part of the Supabase work forward from phase 4.

**R22 · Accounts (Decided).** Each person can have their own email-and-password account (Supabase Auth; made by hand by the owner, no sign-up in the app, as in Recipe Wrangler) that keeps their profile across devices; several people can be signed in on one device and each match is copied to every participant's account. Every member can be picked as a player on any device (where someone is signed in), and their matches reach their own account. Every member's full history and stats are on every device where someone is signed in. Guests stay local. This replaces the spec's "no user accounts in version 1" non-goal and is the base for remote play. Design, privacy and how to add a person are in `docs/ACCOUNTS.md`.

**Parked: Supabase steps for accounts.** Apply migration `supabase/migrations/20261201140000_account_read_all.sql` (`account_members` is applied). Switch *Allow new users to sign up* off, add each person under Authentication → Users → Add user (tick *Auto Confirm User*), then try a real sign-in on a phone and pick a member in *Add to game*. Steps in `docs/ACCOUNTS.md` → *Adding a person*.

**R23 · Rule versions (Decided).** After an external review of the rules document, each game records the rules version it was started under (rules 1 = before; rules 2 = now) so a rule fix never changes a game already played. See `docs/RULES-VERIFICATION.md` section 8A.

**R24 · Dart profiles (Proposed).** Not in the spec; your idea, 23 Dec. Save each set of darts (barrel, stem, flight), record who used which set in each match, and compare sets in the stats. Sets are kept on their owner's player record so they sync with no server change, and anyone can use anyone's set. The stats say "too close to call" until a gap stands clear of chance, because two improving players can easily be misled. Decided: recording darts is optional and never stops a match; one set per player per match; past matches are filled in by hand. Design and steps are in `docs/DARTS.md`.

**R19 · Small points, taken as written (No action).** These are clear enough to build as written:
- 5 people per game
- teams only in X01 and Cricket
- DartBot can't join a team
- no draws in matches
- race practice games can draw
- the score caller stays in phase 5

---

## 3. Architecture

```
┌──────────────────────────── Browser (PWA) ─────────────────────────────┐
│  UI (React screens, Option B components)                               │
│      │ commands (tap "T20", "Submit", "Undo")                          │
│      ▼                                                                 │
│  Game session controller ── appends event ──► Event store (IndexedDB)  │
│      │                         ▲                    │                  │
│      │ replay(events)          │ resume on launch   │ export / import  │
│      ▼                         │                    ▼                  │
│  Rules engine (pure TS) ───► view model ──► UI      Backup file (.json)│
│      ▲                                                                 │
│      │ same code                                                       │
│  Stats (pure TS, from events) · DartBot (pure TS, seeded random)       │
└────────────────────────────────────────────────────────────────────────┘
                 │ phase 4 only
                 ▼
   Supabase: Edge Function (same engine) → match_events table → Realtime broadcast
```

Principles:
1. **The engine knows nothing about the UI.** `src/engine` has no React, browser or database imports. It runs in Vitest, in the UI, in DartBot simulations and in the Supabase Edge Function.
2. **The event log is the only source of truth.** Game state, stats and the scoresheet are all worked out from it, so anything on screen can be rebuilt from the log.
3. **Save first, then update the screen.** Each event is written to IndexedDB in a transaction before the UI updates, so a crash loses nothing.
4. **Two layers.** A generic *match layer* handles legs, sets, starter rotation, team rotation and turns. Per-game *rule modules* (X01, Cricket, Killer, each practice game) plug into it.

### Engine interface

The spec's interface, plus two additions:

```ts
interface GameRules<S, Settings> {
  init(settings: Settings, participants: Participant[]): S;
  apply(state: S, input: DartInput | VisitInput): Result<S, RuleError>;
  view(state: S): ViewModel;              // what the scoreboard shows
  isOver(state: S): Outcome | null;       // winner / draw
  // additions:
  hints(state: S): InputHints;            // checkout route, legal targets, "ask darts at double?"
  summarise(events: ResolvedEvent[]): GameStats; // per-player, per-team stats for this game
}

resolve(log: Event[]): ResolvedEvent[]   // applies undo / correction / truncate
replay(rules, log): S                    // fold(resolve(log))
```

Replaying from the start of the match on every dart is fast enough: even a long match is under 1,000 events. A cached state at the start of each leg keeps this cheap if it is ever needed.

---

## 4. Stack

| Need | Choice | Why |
| --- | --- | --- |
| Language / build | TypeScript (strict), Vite | As the spec says; fast, simple static output |
| UI | React 19 | Best known and supported. The bundle (about 45 kB gzipped) is fine for an installed app. Svelte would be smaller but has less tooling |
| Routing | React Router with hash URLs | Deep links work on GitHub Pages without the `404.html` workaround |
| PWA | `vite-plugin-pwa` (Workbox) | Generates the service worker and manifest, and handles updates ("New version – reload") |
| Storage | Dexie (wrapper for IndexedDB) | Typed tables, transactions and schema versioning, which the backup format needs |
| UI state | Zustand (small) | Holds only UI state. Game state comes from the engine |
| Styling | Plain CSS with Option B tokens as CSS custom properties, CSS Modules per component | Three colours and a strict grid need no utility framework. Night mode is one attribute swap |
| Fonts | `@fontsource/inter-tight` (self-hosted, OFL licence) | Works offline; no Google Fonts call at run time |
| Charts / board | Hand-drawn SVG | The board needs exact mm geometry, and sparklines are trivial |
| Tests | Vitest + fast-check, Playwright | Unit and property tests for the engine; end-to-end runs at phone and tablet sizes |
| CI / deploy | GitHub Actions: lint, type-check, test, build; deploy `main` to Pages | Free for public repositories |
| Remote (phase 4) | Database functions called over REST (no SDK), three tables, polling | See R12, R13, `docs/REMOTE.md` |

## 5. Repository layout

```
DART/
├─ docs/                 PLAN.md, DESIGN.md (Option B tokens and rules), the spec
├─ src/
│  ├─ engine/            pure TS, no browser imports
│  │  ├─ core/           events, resolve(), match layer (legs/sets/teams/starter)
│  │  ├─ x01/            rules, bust logic, checkout table and ranking
│  │  ├─ cricket/  killer/  practice/<game>/
│  │  ├─ stats/          per-game summaries, X01/Cricket stat definitions
│  │  └─ bot/            board geometry (mm), scatter model, strategies
│  ├─ data/              Dexie schema, repositories, backup export/import, migrations
│  ├─ ui/
│  │  ├─ tokens.css      Option B tokens (+ night mode)
│  │  ├─ components/     PlayerPanel, WaitingRow, EntryBar, Keypad, DartGrid, Board, CheckoutStrip, RuledTable, Segmented…
│  │  ├─ layouts/        PhoneGame, TabletGame (landscape)
│  │  └─ screens/        Home, Play, Setup, Scoreboard, GameShot, LegSummary, MatchStats, History, More…
│  ├─ device/            wake lock, vibration, speech, storage.persist
│  └─ app/               routes, service-worker registration, update prompt
├─ tests/e2e/            Playwright: phone 390×844, tablet 1180×820 landscape
└─ supabase/             phase 4: migration, edge function
```

---

## 6. Phases (revised)

Each phase ends with something you can install and use, and its acceptance checks pass in CI.

### Phase 0 · Foundations (no visible app yet) · **done 29 Nov 2026**
- Scaffold: Vite, React, TypeScript, lint, Vitest, Playwright, CI workflow, and deploying a placeholder page to GitHub Pages.
- `DESIGN.md` and `tokens.css` from Option B.
- Engine core: event types, `resolve()` (undo, correction, truncate), match layer (best of / first to, sets, starter rotation across sets, team rotation).
- X01 rules and checkout ranking, with **every X01 acceptance and rules check from the spec as a unit test**, plus property tests:
  - replay is deterministic
  - undo restores the exact state from before
  - the score never goes negative
- **Exit:** CI is green; `crispy-lettuce.github.io/DART/` serves an installable placeholder.

### Phase 1a · Play X01 at the board · **done 29 Nov 2026** (see `docs/PHASE-1A.md`)
- Players (add, edit, archive), X01 setup, scoreboard with **keypad and per-dart grid**, undo, checkout strip, game-shot confirmation, leg summary, match result.
- Auto-save after every dart and every keypad digit; Resume on Home.
- **Phone portrait and tablet landscape layouts**, night mode, keeping the screen awake, vibration on Android.
- Settings drawer basics: show checkout, auto-submit, confirm game shot.
- Design first: Option B setup, leg summary and tablet scoreboard.
- **Exit:** a full best-of-5 played on the tablet, with the app closed mid-visit and resumed, matches the spec checks.

### Phase 1b · Finish phase 1
- Team setup for X01 (the engine already supports teams; moved from 1a).
- **Tap-the-board entry (board component in mm, magnifier, dot positions saved) and the match heatmap: done, see `docs/BOARD.md`.**
- Match stats screen: summary, heatmap and score bands.
- **History with the full scoresheet; editing a visit, with a warning when the outcome changes (R7): done, see `docs/HISTORY.md`.**
- **Automatic backup, manual backup file (export/import, merge), CSV export, typed DELETE reset and the 30-day reminder: done, see `docs/SYNC.md`.**
- **Exit:** every phase 1 spec check passes; a backup made on the phone restores on the tablet.

### Phase 2 · Cricket/Tactics, Killer and the 9 practice games
- Engines first, each with its spec checks as tests, then the screens.
- **Cricket and Tactics (Standard, Cut-throat, No score), with the marks grid as the entry pad, the dartboard, leg and match results, MPR stats and history: done, see `docs/CRICKET.md`.**
- **Around the Clock, Bob's 27, Doubles training, 121 Checkout, Singles training, Shanghai, Halve It, Score training and Random Checkout: done, so all nine practice games are built; see `docs/PRACTICE.md`.**
- **Killer: done, see `docs/PRACTICE.md`.** **Compare two players: done, see `docs/COMPARE.md`** (first part of the stats dashboard). **Stats dashboard (trends, filters, periods, records, head to head): done, see `docs/DASHBOARD.md`.** **Heatmaps across games: done (Stats → Heatmap).** **DartBot (phase 3): done for every game the spec names, see `docs/DARTBOT.md`.** **Team setup: done, see `docs/TEAMS.md`.** **Settings from the spec (score caller, "You require", voices, accessibility mode, left-handed, keep screen on, show average): done, see `docs/SETTINGS.md`.** **Match stats pages (Summary, Heatmap, Score bands), head to head against DartBot levels, and the dashboard's game families: done.** **Live remote match (phase 4): done for X01 and Cricket, see `docs/REMOTE.md`.**
- Practice games share one "session" screen pattern with per-game panels.
- Design first: Option B Killer, practice hub and session screens.

### Phase 3 · DartBot
- Board model in mm, scatter model and strategies for X01, Cricket, Around the Clock, Bob's 27, Random Checkout and Shanghai.
- Calibration script runs 10,000 legs per level in CI (nightly if it's slow), with a pass/fail table.
- Animation at 0.7 s per dart, tap to skip.

### Phase 4 · Live remote match
- Done: R12 decided (phones check), see `docs/REMOTE.md`.
- Anonymous sign-in, `match_events` table with row-level security, Edge Function validating with the shared engine, Realtime broadcast, offline queue, rejoin by code, correction requests, quick messages, 7-day clean-up.
- **Exit:** the two-phone test from the spec (less than 1 s on 4G; pull Wi-Fi mid-visit, nothing lost).

### Phase 5 · Stats, records, polish
- Stats dashboard with filters and periods, records, head-to-head, heatmaps across all games, score caller voice, accessibility mode.

### Phase 6 · Dart profiles · **planned** (see `docs/DARTS.md`)
- Step 0: fix remote matches being stored and counted twice when both players have accounts, everywhere matches are listed (existing bug): **done**.
- Step 1: dart sets, optionally choosing them at setup, and showing and correcting them in the match report.
- Step 2: Stats → Darts, and a Darts filter on the dashboard and heatmap.
- Step 3 (optional): a guided test that alternates two sets.
- **Exit:** any match can be played with no darts recorded; two players swap sets between matches, and each can see their own figures per set, with a clear "too close to call" when there isn't enough to go on.

---

## 7. Testing approach

- **Spec checks become tests.** Every checkbox in the spec's *Acceptance checks* and *Rules checks* becomes a named Vitest test that replays darts through the engine (e.g. `x01 › 9-darter averages 167.00`).
- **Property tests (fast-check):**
  - random legal games replay to the same state
  - undo after any event gives back the earlier state exactly
  - export, then import, gives the same database
  - checkout routes always add up to the score and end on a legal finishing dart
- **End-to-end (Playwright):** set up a game, throw a leg with each entry mode, close and reload the page mid-visit, resume. Run at phone and tablet sizes and in night mode.
- **Manual check per phase:** install on the Android phone and the tablet, play a real leg at the board, turn on airplane mode.

## 8. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Browser clears site data | All history lost | `storage.persist()`, backup reminder, export on demand |
| Event-log edits get complicated (truncate after an edit) | Wrong state after an edit | Keep `resolve()` small and heavily property-tested; build edits in 1b, after undo is solid |
| Checkout routes look "wrong" to experienced players | Trust in the app | Override table for common routes; easy to change later |
| DartBot calibration takes a long time to tune | Phase 3 slips | Build the simulator early (phase 0 board model); tune the scatter automatically by search |
| Supabase free-tier pause | Remote play fails after a quiet week | R13 keep-alive (in place); a failed run means restoring from the dashboard |
| Bright Paper background next to the board | Glare in a dim room | Night mode in phase 1a |

## 9. Smaller open questions (defaults apply unless you say otherwise)

1. Rename the app's display name "DART" to "DART." (with the red dot) on the home-screen icon? Default: the name is "DART" and the icon shows "D" with a red dot.
2. Backup import: replace all data (default) or merge by id?
3. When no finish is possible, show a setup suggestion ("leave 32")? Default: no, as per the spec.
4. Start with the keypad or the per-dart grid as the default entry mode? Default: keypad (fastest for X01).

## 10. Next step

On your go-ahead I'll start **phase 0**:
1. Scaffold the repo and CI.
2. Ask you to make `crispy-lettuce/DART` public and turn on Pages from GitHub Actions.
3. Write `DESIGN.md` and the tokens.
4. Build the engine core and X01 with the spec checks as tests.

Phase 0 has no UI beyond a placeholder, so the first thing you'll see is a green test run.
