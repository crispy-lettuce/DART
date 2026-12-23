# DART – Dart profiles (which darts were used)

23 Dec 2026 · status: **planned; only step 0 (a bug fix) is built**. From the idea: "we have two different weights of darts… record who was using which darts for each game, and feed that into the stats", with a profile for each set because a dart is made of a barrel, a stem and a flight.

**The question it answers:** which darts do I throw better with, and is the difference real or just luck?

## What it will do

### 1. Dart sets

More → **Darts** lists every set, with *+ Add darts*. Only the name and barrel weight are needed. The form shows the *Main* fields; the rest sit under *More details*.

| Part | Main | More details (all optional) |
| --- | --- | --- |
| Set | Name ("Heavy ones"), whose they are | Steel or soft tip, notes, **weight ready to throw** (g: one whole dart on a 0.1 g scale), total length (mm) |
| Barrel | **Weight** (g, as printed on the pack) | Make and model, shape (straight, torpedo, bomb, other), grip (smooth, light, medium, heavy), balance (front, centre, rear), material, length and diameter (mm) |
| Stem and flight | **Separate** or **one-piece** (moulded together) | One-piece: make and model |
| Stem | Size (extra short, short, intermediate, medium, long) | Length (mm), material (nylon, aluminium, carbon, other), fixed or spinning |
| Flight | Shape (standard, slim, kite, pear, other) | Thickness (micron) |
| Point | | Length (mm), surface (smooth, grooved) |

- **One-piece systems** (Target K-Flex, Condor AXE) still have a stem size and a flight shape, so they use the same fields and only thickness and stem material are hidden. Being one-piece is recorded because it can be compared too.
- **Stem sizes vary by brand**, and one-piece lengths aren't measured the same way as separate stems. Comparisons group by size name; *total length* is the fair measure across types.
- **No separate weight for the flight or stem.** They are a small part of the total (one source lists stems at about 0.8 to 1.5 g) and awkward to weigh. *Weight ready to throw* captures the lot in one measurement.
- Flight protectors, O-rings and similar go in the notes.

- **A set belongs to one player, but anyone can pick it.** Two people can share or swap darts and each still gets their own figures.
- **Changing a part.** Editing a set that has been used asks which it is:
  - *I changed a part* (new flights, say): makes a new set copied from the old one, archives the old one and notes which set replaced it (`replacedBy`), so the next match starts on the new one. Past matches keep the old set-up.
  - *Fixing a mistake* (23 g should have said 24 g): corrects the set, past matches included.
- Sets are archived rather than deleted once they have been used.

### 2. Choosing darts for a match

**Recording darts is always optional and never stops or delays a match.**

- Start works with no darts chosen, for one player or all of them. Nothing pops up to ask, before or after.
- If the sets can't be read, or a saved choice is no longer valid, the match starts as "Not recorded".
- In a remote match, darts missing from either phone (or an older version of the app) make no difference to hosting, joining or starting.
- Scores and every existing statistic count the match the same either way. Only Stats → Darts needs darts to be recorded.

- In every setup screen (X01, Cricket, practice, Killer), each player's row shows their darts, e.g. "Heavy ones · 24 g". Tap to change.
- It starts on **what that player used last**, so normally there is nothing to do. If that set was archived because a part changed, it follows on to the set that replaced it (and on again, if that was replaced too). If it was archived with no replacement, it starts on *Not recorded*. If their last match had no darts recorded, it starts on the last set they did record. *Not recorded* is always a choice, and with no sets saved the row doesn't appear at all.
- Rematch keeps the same darts. DartBot has none. In teams each member has their own.
- In a remote match each phone picks its own player's darts.
- **One set per player per match.** To try the other set, start a new match.
- The match report shows the darts used and lets you **set or correct them afterwards**, which is also how past matches are filled in. This changes no scores.

### 3. Stats

- **Stats → Darts**, a new page: choose a player, a game and a period, and see their sets side by side: matches, darts thrown, and the same statistics as the dashboard (X01 average, checkout %, busts, misses; Cricket marks per round; hit rates in practice games).
- **Group by** set, barrel weight, stem size, flight shape, or separate/one-piece, so "23 g against 26 g" works across several sets.
- **A Darts filter** on the Dashboard and Heatmap, next to the existing filters.
- Matches with no darts recorded appear as "Not recorded", never guessed.

### 4. Keeping the answer honest

With two new players this is the part most likely to mislead, so the page has to deal with it:

- **Luck.** Every comparison is tested on its own figures; there is no fixed number of visits after which the warning goes away. For each statistic the page works out the gap between two sets and its 95% range, from that statistic's own spread and number of attempts. If the range includes zero, it says **"Too close to call"**, however many matches there are.
  - Averages (X01 average, marks per round) use the spread of the player's real visits or rounds with each set.
  - Percentages (checkout %, bust rate, hit rates) use hits and attempts, with a method that is safe for small numbers. So 2 from 5 against 1 from 6 is "too close to call", not 40% against 17%.
  - Under 30 visits or attempts with either set, it says "Not enough yet" and gives no verdict.
  - Bests and counts (best leg, highest checkout, 180s) are shown but never given a verdict: more matches alone make them better.
  - Each game has one **headline** statistic, fixed in advance (X01 average, marks per round, hit rate). With many statistics side by side, about 1 in 20 will look different by luck, so the page's summary uses only the headline.
  - As a guide only: if visits vary by 25 to 30 points (an assumption), a 5-point gap needs about 250 visits with each set, and a 1-point gap thousands.
- **Improvement.** You are both getting better, so whichever set you use *later* looks better. The page shows when each set was used and warns if the dates barely overlap. The fix is to **swap sets regularly** rather than use one for a month and then the other.
- **Several changes at once.** If two sets differ in weight *and* flight, the page lists every difference and doesn't credit the weight.

### 5. What to try first (guidance shown on the Darts page)

Common retailer advice rather than proof: the search on 23 Dec found little research on how equipment affects beginners' accuracy. One very small study (five students) found heavier darts changed only the release angle.

1. **Barrel weight and grip** – mostly about comfort and a clean release. Start here.
2. **Stem length** – moves the balance point and changes how the dart flies and lands. Intermediate or medium is the usual starting point.
3. **Flight shape** – larger (standard) flights are steadier; usually advised while learning.
4. **Everything else** – barrel material, point, thickness, one-piece or not: record it if you like, don't chase it.

Change **one thing at a time**, or the stats can't say which change mattered.

## How it will work

- **Sets are stored on their owner's player record** (`PlayerRecord.dartSets`). They then travel with everything that already carries players: account sync, recovery-code backup and the backup file. The server only accepts `player`, `game` and `event` items, so a separate record type would need three server functions and two tables changed.
  - **Merging.** Players and matches sync as whole records, newest wins. Left alone, changing Ann's preferred double on a tablet that hasn't synced would wipe a set she had just added on her phone. So each set has its own `updatedAt`, and `applyPulled` merges sets one by one, newest version of each, whichever player record is newer. If the result differs from what arrived, it is saved with a later `updatedAt` and queued to sync, so the server and other devices get the merged list.
  - Archived sets stay in the list. A set deleted before it was ever used leaves a dated marker, so merging doesn't bring it back.
- **The match records the darts** in a new optional `GameRecord.dartsUsed`: member id → set id plus a copy of its details. Stats use the live set if it is on the device (so corrections apply) and the copy if it isn't. Each member's entry has its own `updatedAt` and is merged the same way, so renaming a match on another device can't wipe its darts. Choosing *Not recorded* afterwards is saved as an entry too, so it sticks.
- **It is not in the event log.** Darts don't affect the rules, so replay, undo and scoresheet edits are untouched, and old matches need no conversion.
- **Remote:** the copy is sent with the player's name when hosting or joining; the server already stores extra fields there.
- **Stats:** `ProfileGame` gains `dartsUsed`, and a pure `src/engine/darts.ts` splits a player's matches by set and runs the existing `buildProfile` on each group, so the figures match the profile.
- **CSV:** *Dart set* and *Barrel weight (g)* columns are added at the end.
- **Naming:** `darts` already means throws throughout the code, so the code says `dartSet` and `dartsUsed`.

Checked on 23 Dec with a throwaway test against the in-memory servers: extra fields on a player reach another device and survive an edit made there, and extra fields on a remote player reach the other phone.

## Build steps

**Step 0 · Fix: remote matches are stored twice (existing bug, needed first). Done, see `docs/REMOTE.md`, *Two records of one match*.** Each phone saves a remote match under its own id. When both people have accounts, each device also receives the other's copy, so one match counts as two. Reproduced in the same throwaway test: one match played, two in the profile.

- **Same match:** two records with the same remote code *and* start time (rematches reuse the code). One shared function groups them, and everything that lists or counts matches uses it: profiles, dashboard, records, heatmap, Compare, History, Home, the "Match in progress" question, record celebrations, CSV and the backup reminder. The backup file and sync still carry both records.
- **Which copy is shown:** the one this device is playing (the one its remote link points to, or for an earlier round the one with this device's role), else a finished one, else the one with more events.
- **Darts:** taken per player from whichever copy has the latest entry for them, not from the copy shown.
- **Delete, rename and darts edits** are written to every copy on the device. A match counts as deleted if *any* copy is, so a copy that arrives later can't bring it back; a phone still playing it keeps it until it is over. Rename skips another phone's copy that may still be in play.
- **Playing on:** Resume, Undo and Abandon work only on the copy this device is playing. Any other copy in progress is view only ("Being played on another device"), including on a third device such as a shared tablet. Otherwise abandoning the spare copy could sync into the other person's live match and end it. (Since reproduced, and fixed.)
- *Done when* tests cover: one match played and one counted, everywhere listed above; a rematch still counted separately; delete, rename and darts edits with both copies present, and with the second arriving later; and Abandon refused on a copy that isn't this device's.

**Step 1 · Record.** Dart sets, the Darts page, choosing at setup in all three setup screens, rematch, remote, the match report, CSV. Includes the merging above. *Done when:* two players swap sets between matches, the choice is remembered, and both show on a second device after sync; **every kind of game, and a remote match, starts and finishes with no darts recorded**; after a part is changed, the next match starts on the new set; and a set added on one device, and darts recorded on a match, survive an unrelated edit made on another that hadn't synced.

**Step 2 · Compare.** Stats → Darts, grouping, the filters, and the "too close to call" and date warnings. *Done when:* the figures for each set add up to the profile's totals, and tests cover a small gap with many visits (still "too close to call"), a clear gap, tiny percentages (2 from 5 against 1 from 6), too few visits, sets used in separate periods, and sets differing in more than one part.

**Step 3 · Dart test (optional, decide after using step 2).** A guided session: the same short exercise with each set in turn, in alternating order. It gets to an answer faster than ordinary matches because it removes the improvement problem. It could also measure **grouping** (how tightly darts land around the target), using positions from the dartboard entry.

Step 1 is worth shipping by itself, and soon: matches played before it have no darts recorded unless you fill them in.

## Decided (23 Dec)

1. **Recording darts is optional.** It never stops a match from being played.
2. **One set per player per match.** Nobody swaps darts during a match.
3. **Past matches are filled in by hand**, from each match's report. No "use for all my earlier matches" button.

## Not included

Photos of darts, a catalogue of makes and models to pick from, tracking wear or cost, and recommendations of what to buy.
