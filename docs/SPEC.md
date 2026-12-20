# DART – Product Spec

Nov 21, 2026 · @Chris

## Overview

DART is a free, no-subscription scorekeeper for darts thrown at a real board. Players throw, enter what they hit, and the app does the maths, enforces the rules, suggests checkouts and keeps every stat. It covers what DartCounter offers in its free and paid Ultimate tiers, with no adverts or fees. Accounts are optional (see `docs/ACCOUNTS.md`).

**Goals**

- Score X01, Cricket/Tactics, 9 practice games and Killer for 1–5 players sharing one device (pass-and-play), singles or teams.
- Live remote match: two players in different places, each at their own board, each entering scores on their own phone, synced live.
- Full stats and history kept on the device, including what DartCounter keeps behind Ultimate (first-9 average, checkout %, darts per leg, practice-game stats, full match history).
- DartBot: a simulated opponent for solo practice, 20 levels plus custom.
- Never lose a game: auto-save after every dart.

**Not in version 1:** camera auto-scoring, online lobby with strangers, ranked play, tournaments, smart-board connection, video. Pp

## Platform and architecture

An installable web app (PWA): open a link once, tap "Add to Home screen", and it runs full-screen and offline on Android, iPhone and tablets. No app store needed.

- **Front end:** single-page web app (TypeScript) with a service worker for offline use. Hosted free on a static host (GitHub Pages, Cloudflare Pages or Netlify).
- **Storage:** everything on the device in IndexedDB. Export and import a backup file.
- **Rules engine:** pure functions per game, shared by local play, DartBot and remote play. State is rebuilt from an event log of darts, and undo appends an undo event and replays the log; nothing is ever deleted (see Rules decisions).
- **Remote play:** a small free backend (Supabase Realtime, which is already connected to your Claude account) relays match events between two devices. Only remote play needs the internet.
- **Device features:** screen kept awake during a game (Wake Lock), optional score caller using the phone's built-in text-to-speech, vibration on bust and game shot.
- **Layouts:** portrait phone first; a landscape tablet layout for a tablet mounted beside the board.

## Core concepts

| Term | Meaning in the app |
| --- | --- |
| Player | A saved profile (name, colour, preferred double) or a one-off guest |
| DartBot | A simulated player with a skill level |
| Team | 2+ players sharing one score, marks or lives; members throw in a fixed rotation and keep their own personal stats |
| Dart | One throw: a number 1–20 with single, double or treble; outer bull (25); bull (50); or miss |
| Visit | Up to 3 darts by one player in one turn |
| Leg | One game to a finish (for example 501 down to zero) |
| Set | A group of legs (for example first to 3 legs wins the set) |
| Match | Best of / first to N legs or sets |
| Session | One run of a practice game |
| Game shot | The dart that wins a leg |

## App layout and screens

A dark theme with large, bold numbers that can be read from the oche (2.37 m away), and colour-coded tiles for each game family. The bottom bar has five tabs: **Home · Play · Remote · Stats · More**.

1. **Home** – "Resume game" banner when a game is unfinished, quick-start tiles (X01, Cricket, Practice, Party), last 5 results.
2. **Play** – tiles: X01 Match, Cricket/Tactics, Practice games (opens a grid of 9 games), Party games (Killer).
3. **Game setup** (one shared layout for every game)
   1. Players: add saved player, guest or DartBot; Single players / Teams toggle; drag to reorder; random starter button; up to 5.
   2. Game settings for that game (sections below), with a help (?) button explaining each option.
   3. Start button; the last-used settings are remembered per game.
4. **Scoreboard** (in game)
   1. Header: match format (for example "Best of 5 legs"), live stats button, settings cog, exit.
   2. Current player card: big remaining score, legs/sets won, 3-dart average, last score, darts thrown; swipe for a second page of stats. Other players shown as compact cards.
   3. Checkout suggestion under the card when a finish is possible.
   4. "Your turn" label, entry bar with the darts entered so far and Submit.
   5. Input pad (three modes, next section), Undo and Miss.
5. **Leg won / match won** – game-shot confirmation; between legs a short leg summary and Next leg; at match end the match stats screen with the winner marked by a trophy, plus Rematch and View details (the full scoresheet).
6. **Match report** – per-player stats and a leg-by-leg scoresheet of every visit.
7. **Stats** – dashboard with filters, charts and records.
8. **More** – players, settings, backup, rules help.

## Score entry

Three input modes, switched by the icon at the left of the entry bar, as in DartCounter. The app remembers the last mode used for each game.

| Mode | How it works | Used in |
| --- | --- | --- |
| Visit total keypad | Type the visit total (0–180) on a 0–9 keypad, then Submit. Impossible totals (above 180, or 163, 166, 169, 172, 173, 175, 176, 178, 179) are rejected | X01, Score training |
| Per-dart grid | Choose Single / Double / Treble (or Bull 50 / Outer 25), then tap 1–20 or Miss. The modifier resets to Single after each dart. The entry bar shows each dart, for example "4 S4 · 3 T1" | All games |
| Tap the board | Tap where the dart landed on a to-scale board; a magnifier appears under your finger for accuracy and a dot marks each dart. Position is stored for heatmaps | All games |

**Rules for every mode**

- Submit commits the visit. Optional setting: auto-submit after the third dart.
- A bust is detected the moment it happens; the visit ends and the score goes back to where it started.
- Game shot asks for confirmation ("Game shot? Yes / Undo") so a mis-tap can't end a leg.
- With the keypad, every visit that starts on a finishable score (170 or less, not a bogey number) asks how many darts were thrown at a double (0–3), and a finishing visit also asks how many darts were used. Asking on missed visits too keeps checkout % exact. Per-dart modes work this out themselves.
- Undo goes back one dart or visit at a time, as far as the start of the match, including into a finished leg. Any visit on the scoresheet can be edited; later scores recalculate.
- Every entered dart or visit is saved straight away, and so are half-typed keypad digits. Closing the app, a crash or a flat battery loses nothing; Home offers "Resume game".
- **Checkout suggestions:** when the remaining score can be finished with the darts left in the visit, show the best route (for example 121: T20 T11 D14). Honours the in/out rule and the player's preferred double, and shows "no checkout" for 159, 162, 163, 165, 166, 168 and 169.

## X01 match

Each player counts down from the start score; the first to reach exactly zero wins the leg.

| Setting | Options (default first) |
| --- | --- |
| Start score | 501, 301, 701, custom 101–1001 |
| Start rule | Straight in, Double in, Master in (double or treble) |
| Finish rule | Double out, Master out (double or treble), Straight out |
| Format | Legs: Best of (odd 1–99) or First to (1–99). Sets: the same for sets, plus each set's own Best of / First to legs |
| Starting player | Alternates every leg in turn across the whole match, ignoring set boundaries; first starter chosen, random or bull-up |
| Players | 1–5, singles or teams |

**Rules**

- **Bust:** the visit scores nothing and the remaining score goes back to its value before the visit. It happens if the score would go below zero, reach zero on a non-finishing dart, or be left on 1 with Double or Master out.
- Bull (50) counts as a double for Double in/out.
- **Double in:** nothing counts until a double is hit; that double and later darts in the visit count.
- Best of N: N must be odd (1, 3, 5 … 99) and the winner needs floor(N ÷ 2) + 1 (best of 5 = first to 3). First to N accepts any N from 1 to 99.
- In a bust visit, the darts actually thrown count toward averages: a bust on dart 1 counts 1 dart with per-dart entry; a keypad bust counts 3.

**Live stats on the player card:** remaining score, legs/sets won, 3-dart average, last score, darts thrown this leg.

**Match stats screen** (the chart button in the scoreboard header, also shown at match end and in history). A header shows the format and rules (for example "Best of 5 legs · Straight in · Double out") and the players. Swipe through three pages, with a player switcher when there are several:

1. **Summary:** 3-dart average, first-9 average, checkout rate, checkouts (made / attempts, for example 2/7), highest finish, highest score, best won leg and worst won leg (in darts). Players side by side.
2. **Heatmap:** the board with a heat spot wherever that player's darts landed (from tap-the-board entries).
3. **Score bands:** number of visits scoring 180, 160+, 140+, 120+, 100+, 80+, 60+ and 40+. Bands don't overlap: 180 exactly, 160–179, 140–159, 120–139, 100–119, 80–99, 60–79, 40–59.

## Cricket and Tactics

Players race to "close" a set of numbers by hitting each one 3 times, scoring points on numbers they have closed and opponents haven't. Entry is per dart (grid or board).

- **Targets:** Cricket uses 15–20 and bull; Tactics uses 10–20 and bull.
- **Marks:** single = 1, double = 2, treble = 3, outer bull = 1, bull = 2. Three marks close a number.
- **Format:** best of / first to N legs or sets, as X01. Players 1–5 or teams.

| Mode | Extra marks on a number you have closed | Who wins |
| --- | --- | --- |
| Standard | Score its value for you, while any opponent has it open | First to close everything with equal or more points than every opponent |
| Cut-throat | Add its value to every opponent who has it open | First to close everything with equal or fewer points than every opponent |
| No score | Nothing | First to close everything |

**Display:** a grid with one row per target and a column per player, marks shown as / then X then ⊗ (closed). A number closed by everyone is greyed out. Points shown under each player.

**Entry pad:** the grid itself is the pad. Each target row has three buttons for single, double and treble (bull row: outer bull and bull), shown as 1–3 dots under the number. Taps fill the entry bar (for example D18 36 · S25 25 · D25 50), with Undo, Miss and Submit. A number stays tappable until every participant has closed it, then it is struck through; the current player's marks show at the left. The player card shows points, legs won and average MPR.

**Stats:** marks per round (MPR), win %, best leg (fewest darts), and counts of 5- to 9-mark rounds.

## Practice games

Nine practice games, each playable solo or with 2–5 players taking turns, all with full stats. DartCounter limits some of these to Ultimate; here all are free.

| Game | How it works | Settings | Stats kept |
| --- | --- | --- | --- |
| 121 Checkout | Finish 121 (double out) within the dart limit. Success moves the target up 1; failure drops back to the safehouse (the last target finished within the safehouse limit), or to the start | Start score (default 121); darts per attempt 3/6/9/12/15 (default 9); safehouse limit 3/6/9 darts or off; increase after success 1–10; session length in attempts | Highest target, success %, average darts per finish, longest streak |
| Around the Clock | Hit 1 to 20 in order, then bull. You can't skip a target | Ring: any / singles / doubles / trebles; hits needed per target 1–3; doubles and trebles move you on 2 or 3 targets (on/off); include bull (on/off) | Darts to finish, hit % per number |
| Bob's 27 | Start on 27. Three darts at each double, D1 to D20, then bull. Each hit adds that double's value; missing with all three takes it away | Game ends below zero (standard; can be switched off) | Final score (max 1,437), doubles hit %, best double |
| Doubles training | Work through the chosen doubles in order, aiming at each until you hit it, then move on. Fewest darts wins | Doubles: all, random order or a custom list; include bull (on/off) | Total darts, darts and hit % per double |
| Halve It | A set list of targets, one round each. Score what you hit on the target; hit nothing and your total is halved | Preset lists (for example 20, 16, any double, 17, 18, any treble, 19, 15, bull) or custom | Final score, rounds halved |
| Random Checkout | The app deals finishes from the score brackets you chose. Take each within the dart limit to earn that bracket's points (harder brackets are worth more, for example 131+ = 10 points). Race mode: first to take a finish in the final bracket wins | Brackets to include and their points; bracket order default (easy to hard) or random; darts per attempt 3/6/9; points or race mode | Points, success % per bracket, average darts per finish |
| Score training | Enter visit totals for a set number of visits. The target is a label only; scoring uses the totals | Visits 10/20/33/custom; target 20, 19 or any | Average, best and worst visit, 100+ count |
| Shanghai | Rounds 1 to 7 (or 1 to 20): score only on the round's number, multiplied (single, double or treble). Single, double and treble of it in one visit is a "Shanghai" and wins outright | Rounds 7 or 20; Shanghai instant win (on/off) | Final score, Shanghais |
| Singles training | Three darts at each number 1 to 20, then bull. Single scores 1, double 2, treble 3, whatever the number. Highest total wins | Order 1–20 or random; include bull (on/off) | Hit % per number |

DartBot can join Around the Clock, Bob's 27, Random Checkout and Shanghai (see DartBot). Each game's setup has a (?) button with a short What is it / How to play / How to win card.

## Killer

Each player owns a number. Hit your own number to become a Killer, then hit opponents' numbers to take their lives (doubles only by default; Rules decisions has the Any ring variant). The last player with lives wins. It takes 2–5 players; entry is per dart.

1. **Assign numbers:** random, chosen by each player, or each player throws one dart with their weaker hand and enters it. Every number is unique.
2. **Become a Killer:** hit your own number's double the required number of times.
3. **Attack:** as a Killer, each hit on an opponent's double removes one life. At zero lives they are out.
4. **Win:** the last player with lives left wins.

| Setting | Options (default first) |
| --- | --- |
| Lives | 3, 5 or custom |
| Hits to become a Killer | 1, 2 or 3 |
| Target ring | Doubles only; or any ring of the number (single 1, double 2, treble 3) |
| Hitting your own number as a Killer | Costs you a life; or has no effect |
| Losing a life removes Killer status | Off; on |

**Display:** a card per player with their number, lives shown as icons and a Killer badge. Players who are out are greyed. Stats: wins, kills, darts per kill.

## DartBot

A simulated opponent you play against while throwing at your own board. Like DartCounter's, it has 20 levels plus a custom option, and plays X01, Cricket, Around the Clock, Bob's 27, Random Checkout and Shanghai.

- **How it throws:** for each dart it picks a target the way a player would (T20 for scoring, the suggested route when on a finish, the right number in Cricket). It adds random scatter around that point on a board drawn to the official sizes in millimetres, and scores wherever the dart lands. Misses therefore look realistic, such as T20 drifting to 1 or 5.
- **Board sizes used:** bull 12.7 mm across, outer bull 31.8 mm, treble ring 99–107 mm from the centre, double ring 162–170 mm.
- **Levels:** a slider from 1 to 20. Before you confirm, each level shows its expected 3-dart average, scoring average and checkout % as ranges (DartCounter's level 5: 30–40, 37–47 and 8–30%). Level 1 averages about 20 and level 20 about 110. Bot score sounds can be switched on or off.
- **Custom bot:** set a target 3-dart average (10–120) and checkout % yourself.
- **Calibration:** before release, simulate 10,000 legs per level; each level must average within ±2 of its target.
- **On screen:** the bot throws one dart about every 0.7 s, with a dot shown on the board for each. Tap to skip the animation.

## Live remote match

Two players in different places each throw at their own board and enter their own scores on their own device. Both screens show the same scoreboard, updated within 1 second. Version 1 covers X01 and Cricket/Tactics, one player per device.

1. **Host** sets up the match as usual and taps "Invite remote player". The app shows a 6-character code and a share link (WhatsApp, text and so on).
2. **Guest** opens the link or types the code and picks their name. Both see a waiting room; the host taps Start. The first starter is chosen, random, or by an honour-system bull-up.
3. **Play:** only the player whose turn it is can enter darts; the other device shows them arriving dart by dart. The checkout suggestion and live stats show on both devices.
4. **Corrections:** you can undo your own visit until your opponent has submitted theirs. After that you send a correction request, which the opponent accepts or rejects.
5. **Connection drops:** the match state is held on the server. Entries made offline are queued and sent on reconnect, and either player can rejoin with the code. A banner shows "Opponent offline".
6. **Finish:** the match is saved in both devices' history, with the opponent marked as remote. Rematch keeps the same code.

**Extras:** quick messages ("Game on", "Nice darts", "Well played", "Rematch?"). Video isn't included; use a normal video call alongside.

**Technical:** (as built, see `docs/REMOTE.md`: database functions polled about every 0.7 s, and a secret key per phone instead of anonymous sign-in) one Supabase Realtime channel per match, with anonymous sign-in (no account). Each dart is an event carrying a sequence number; both devices run the same rules engine on the same events. The server rejects an event out of turn or out of sequence. Finished matches are deleted from the server after 7 days.

## Statistics, records and history

Every dart is stored, so every stat can be worked out for any filter: game type, start score, finish rule, opponent (person, remote or bot level), and period (month, year, all time or custom dates). Nothing is locked.

**X01**

| Stat | Definition |
| --- | --- |
| 3-dart average | Points scored ÷ darts thrown × 3. A bust visit scores 0 but its darts count |
| First-9 average | Points from the player's first nine darts of each leg (all their darts if the leg ended sooner) ÷ those darts × 3 |
| Checkout % | Successful finishing darts ÷ darts thrown at a finishing target × 100. Double out: doubles and bull; Master out: trebles too. Double-in attempts never count. Not shown for Straight out |
| Darts per leg | Average darts in legs won; best won leg = fewest, worst won leg = most |
| Highest score / highest checkout | Single best visit; and the highest remaining score taken out in one visit |
| Score bands | Counts of 180, 160+, 140+, 120+, 100+, 80+, 60+ and 40+ visits; 100+ checkouts |
| Results | Wins and losses for finished matches (matches can't be drawn; abandoned matches are left out); legs won % |
| Doubles | Hits ÷ darts aimed at each double. The aim comes from the game: the active target in Doubles training and Bob's 27, or the checkout double in X01 per-dart entry when the remaining score is that double |

**Cricket:** marks per round, win %, best leg, 5- to 9-mark rounds. **Practice and Killer:** the stats in their own sections, with best and average per game.

**Screens**

- **Stats dashboard** – tabs for X01, Cricket, Practice and Party; a game-type dropdown and a filter button with removable chips (for example Start score 501, Checkout mode Double out); a wins/losses bar; one row per stat with a small trend chart, its value for the period and the previous period, and an eye toggle to show it on the main chart; a period bar (Month, Year, All time, custom dates) with back and forward arrows.
- **Records** – personal bests with date and a link to the match: highest average, best leg, highest checkout, most 180s in a match, 9-darter, best result in each practice game.
- **Head to head** – your record against each opponent and each bot level.
- **Heatmap** – where your darts land, drawn from tap-the-board entries.
- **History** – every match and session, newest first. Each opens a report with per-player stats and a leg-by-leg scoresheet of every visit. Matches can be renamed, deleted, or shared as an image or text.

## Settings, data and backup

**In-game settings drawer** (cog on the scoreboard), applied straight away: show checkout, auto submit, score caller, "You require" call, show average in match, accessibility mode (high contrast, larger text).

- **Players:** add, edit or archive profiles (name, colour, preferred double). Archived players keep their history. An archived player can be deleted for good (not one linked to an account): their profile, statistics and records go, their matches stay in History under the name they were played with, and the deletion is backed up like a deleted match.
- **Game defaults:** the last-used settings for each game, editable here too.
- **Input:** default entry mode; auto-submit after 3 darts; confirm game shot; left- or right-handed layout.
- **Sound and feel:** score caller on/off ("One hundred and eighty!", "You require 32") with a choice of the phone's voices; sound effects; vibration.
- **Display:** dark or light theme; large-text mode; keep screen awake.
- **Backup:** export everything as one file and import it on another device. A reminder appears if there has been no backup for 30 days, because clearing the browser's site data deletes the app's data.
- **Export:** matches and visits as CSV for spreadsheets.
- **Reset:** delete all data, typing "DELETE" to confirm.

## Rules decisions

Darts has many local variants, so these are DART's fixed defaults. Each one can be tested.

**Formats and teams**

- **Player limit:** 5 people per game in total, as up to 5 participants (players or teams). Teams can differ in size, for example 2 v 3.
- **Teams:** one shared score, marks or lives. Members throw in setup order, and the rotation carries on across legs without resetting. Each dart records who threw it, so personal stats come from that person's darts and team stats from all of them. A checkout counts for both the thrower and the team.
- Teams are for X01 and Cricket only. Practice games and Killer are individual, and DartBot can't join a team in version 1.
- **Sets:** the match is Best of (odd) / First to N sets, and each set is Best of (odd) / First to M legs. There's no two-clear-legs rule or tie-break.
- Archived players keep their name in history, including team history.

**X01**

- With Double in or Master in, darts before the opening dart score 0 but count as thrown and stay in the visit.
- Straight out: leaving 1 is allowed.
- Highest checkout = the remaining score at the start of the finishing visit.
- The leg ends on the game-shot dart; no later darts in that visit are entered.

**Cricket and Tactics**

- Marks beyond the three needed to close score straight away, but only against participants who still have that number open. Example: with two marks on 20, a T20 closes 20, and the 2 extra marks score 40 in Standard if an opponent has 20 open.
- Cut-throat: every open opponent gets the full points, and a team counts as one opponent.
- The win check runs after every dart, not on Submit.
- MPR = all marks hit on active targets ÷ darts thrown × 3, including extra marks that scored nothing.

* Teams share marks and points; MPR is kept for each person and for the team.
* A player who has closed everything but isn't ahead keeps scoring on numbers that opponents still have open.

**Practice games**

- **121 Checkout:** after a success, the next target is the current one plus the increase, and a success within the safehouse limit makes that target the new safehouse. After a failure, the player retries the latest safehouse score, or the start score if there is none yet. A bust ends that visit only. Each player has their own ladder, and players take one attempt each in turn.
- **Around the Clock:** you must hit the current target. With "doubles and trebles move you on" switched on, a double moves 2 targets and a treble 3; going past the end finishes the game. On the bull, outer bull moves 1 and bull moves 2. Doubles-only mode needs the inner bull; trebles-only mode accepts either bull.
- **Doubles training:** after a hit, the rest of the visit's darts go at the next target.
- **Rounds stay equal:** in all race-style games (Around the Clock, Doubles training), when one player finishes, the round is completed. Fewest darts wins, and ties are drawn.
- **Halve It:** odd totals round down when halved (37 → 18). "Any double" and "any treble" score the actual value hit. In the bull round, 25 and 50 both count. Three darts with no valid hit halve the total once.
- **Random Checkout:** only scores that can be finished within the dart limit are dealt (so no bogey numbers with 3 darts), and repeats are allowed. A bust ends the visit only. In race mode the round is completed, and two players finishing in the same round draw. Default brackets:

| Bracket | 2–40 | 41–60 | 61–80 | 81–100 | 101–120 | 121–130 | 131–170 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Points | 1 | 2 | 3 | 4 | 6 | 8 | 10 |

- **Shanghai:** a Shanghai is one single, one double and one treble of the round's number in the same visit, in any order; extra hits don't matter. With instant win on, the game ends on the completing dart; with it off, those darts just score normally.
- **Singles training:** outer bull scores 1 and bull 2. Misses and wrong numbers score 0. All three darts are always thrown at each target.

**Killer**

- **Doubles only (default):** each double on the right number is 1 hit. **Any ring:** single 1, double 2, treble 3, both for becoming a Killer and for attacking.
- Hits beyond what's needed to become a Killer are discarded.
- Lives never go below 0. A player at 0 is out at once, and the game ends as soon as one player is left.
- If hitting your own number costs lives, it costs them the same way (a treble = 3 in Any ring). Removing your own last life puts you out.
- If "losing a life removes Killer status" is on, any life lost (to yourself or an opponent) removes it, and one qualifying hit on your own number gets it back.

**Undo and edits**

- The event log is append-only. Undo adds an event that cancels the latest effective event, and an edit adds a correction event that replaces a past visit. State and stats are rebuilt by replaying the log.
- In remote matches the correction rules in "Live remote match" apply.

* If an edit changes how the match went (a leg, set or match winner, or who started a later leg), the app warns first, then discards all play after that point.
* Edits never change who threw a dart.
* Abandoned matches stay in history but are left out of win/loss stats.

## Data model

The app stores every dart as an event; game state and stats are worked out from those events.

| Record | Key fields |
| --- | --- |
| Player | id, name, colour, preferredDouble, isBot, botLevel / botAverage / botCheckoutPct, archived, createdAt |
| Game | id, type (x01, cricket, killer, 121, atc, bobs27, doubles, halveit, randomcheckout, score, shanghai, singles), settings, participants (players or teams, in throwing order), status (in progress, finished, abandoned), startedAt, endedAt, winner, remote (code, role) or none |
| Event | gameId, seq, participantId (player or team), throwerPlayerId, kind (dart, visit, undo, correction), dart or visit total, dartsAtDouble, createdAt |
| Dart | segment (miss, 1–20 or bull); multiplier (0 for a miss, 1–3 on numbers, 1 = outer bull or 2 = bull); intendedTarget, filled in by the game where it's known; x and y in mm from the centre (tap-the-board only) |
| Visit (derived) | legNo, setNo, playerId, darts, total, startScore, bust, checkout, dartsAtDouble |
| Stats cache | per game and player: the summary totals, rebuilt from events when a game is edited |

**Rules engine interface** (the same for every game): `init(settings, players)` → state; `apply(state, event)` → new state or a rule error; `view(state)` → what the scoreboard shows; `isOver(state)` → winner. Visit-total keypad entries are stored as a visit event with the total and darts used.

## Build phases and acceptance checks

Five phases, each ending in a version you can install and use.

| Phase | Delivers |
| --- | --- |
| 1 | App shell (installable, offline), players, X01 with all three entry modes, undo, checkout suggestions, auto-save, match stats screen, history, backup |
| 2 | Cricket/Tactics, Killer, the 9 practice games and their stats |
| 3 | DartBot (20 levels plus custom) |
| 4 | Live remote matches |
| 5 | Stats dashboard, records, head to head, heatmaps, caller voice, tablet layout |

**Acceptance checks**

- [ ] 501 double out, darts T20 T20 T20 / T20 T20 T20 / T20 T19 D12 → leg won in 9 darts, average 167.00.
- [ ] Remaining 32, darts S20 then S12 → bust; score back to 32.
- [ ] Remaining 2, dart S1 → bust (can't leave 1 on double out).
- [ ] Keypad rejects 179 and 181; accepts 180.
- [ ] Close the app mid-visit, reopen → "Resume game" restores the exact dart.
- [ ] Undo back across a finished leg restores the previous leg's state.
- [ ] Cricket Standard: a player who closes everything while behind on points does not win.
- [ ] Bob's 27 perfect game totals 1,437.
- [ ] DartBot: each level's simulated average is within ±2 of its target.
- [ ] Remote: a dart entered on one phone appears on the other in under 1 s on 4G; pulling Wi-Fi mid-visit and reconnecting loses nothing.

**Rules checks**

- [ ] Best of 4 is rejected at setup; First to 4 is accepted.
- [ ] Double in: S20, D20, T20 → scores 0 + 40 + 60 = 100, with 3 darts thrown.
- [ ] Master in: T20 opens and scores 60.
- [ ] Master out: 60 left, T20 → leg won; 50 left, bull → leg won; 20 left, S20 → bust.
- [ ] Straight out: 2 left, S1 → 1 left, no bust.
- [ ] Keypad: 40 left, visit of 20 with 2 darts at a double; next visit D10 to finish → checkouts 1/3.
- [ ] Cricket: 2 marks on 20, T20 while an opponent has 20 open → 20 closed, +40 points.
- [ ] Bob's 27: two hits on D1 → 31; three misses on D2 → minus 4 once; falling below zero ends the game (or carries on negative with the setting off).
- [ ] Halve It: 37 halved → 18.
- [ ] Killer, Any ring: needing 1 hit, a treble on your own number → Killer, with the surplus discarded.

* [ ] Best of 5 needs 3 wins; First to 4 needs 4 wins.
* [ ] Starter sequence across two sets of best of 3 legs: A, B, A | B, A, B.
* [ ] Per-dart bust on dart 1 ends the visit and counts 1 dart thrown.
* [ ] 170 finishes (T20 T20 bull); all seven bogey numbers show no checkout.
* [ ] Cricket Standard: closing everything level on points wins. Cut-throat: closing everything level-lowest wins.
* [ ] Cricket: a number one player has closed stays tappable until all have closed it.
* [ ] Around the Clock with multipliers on and bull included: on 20, a D20 finishes the game.
* [ ] Singles training: outer bull scores 1 and bull 2.
* [ ] Shanghai: T, S, D of the round's number in that order is a Shanghai.
* [ ] 121: succeed on 121 in 3 darts, succeed on 122 in 7, fail 123 → next attempt is 121.
* [ ] Killer: lose a life as a Killer with the status setting on, then regain it with one own-number hit; the game ends the moment one player is left.
* [ ] Teams 2 v 2 in X01: members alternate within each team; personal and team averages both update; rotation carries over into leg 2.
* [ ] Close the app with keypad digits half-typed → they're still there on resume.

## Decisions

| Question | Decision |
| --- | --- |
| App name | DART |
| Hosting | To be decided. GitHub Pages can host DART as a second project site in its own public repository, alongside Recipe Wrangler |
| Remote play backend | Supabase (connectors already in place) |
| Player limit | 5 players per game, all games |
| Score caller | Not in phase 1; stays in phase 5 |
| House rules | None; standard rules as written |

## Sources

- [DartCounter home and plan comparison](https://dartcounter.net/)
- [DartCounter statistics guide](https://dartcounter.net/darts-manual/dartcounter-statistics)
- [DartBot](https://dartcounter.net/features/dartbot)
- [121 Checkout](https://dartcounter.net/games/121-checkout), [Around the Clock](https://dartcounter.net/games/around-the-clock), [Halve It](https://dartcounter.net/games/halve-it), [Cricket/Tactics](https://dartcounter.net/games/cricket-darts)
- [Online play](https://dartcounter.net/darts-manual/online-play)
- Your DartCounter screenshots (home, Play local, match setup, practice games, party games, Cricket setup, scoring screens, statistics)
