# DART – History, scoresheet and editing

29 Nov 2026 · part of phase 1b.

## Where things are

- **Stats tab → Matches:** every match, newest first (in progress, finished and abandoned), with its date, format and result. Home's "Last results" rows open the same report, and "All matches" goes to the list. The Dashboard, Records and Compare pages sit beside it (see `docs/DASHBOARD.md`).
- **Match report:** the result, a stats table (3-dart average, first 9, checkouts, highest score and finish, best and worst leg, 180s, 140+, 100+), and the **scoresheet**: every leg, and in each leg every visit with the player, the darts (or "total" for a keypad visit), the score (or Bust), what was left, and a tick on the checkout.
- **Actions:** Resume (for a match in progress), Share as text (the share sheet, or the clipboard), Rename, Delete.

## Editing a visit

Tap **Edit** on any visit.

- A visit entered **dart by dart** is edited as its darts (up to three; Single/Double/Treble and a number, outer bull, bull or miss). Darts not listed count as misses, as when submitting early.
- A visit entered as a **keypad total** is edited as its total (plus "game shot", darts used and darts at a double where they apply).
- The sheet **previews the result as you type**: a refusal with the reason (for example "That can't be scored with three darts"), "Later scores will be recalculated. The result stays the same.", or a warning.
- Later visits are recalculated from the corrected one (for example, a later 180 that was a bust is a 180 if the edit leaves enough to score it).
- **If the edit changes how the match went** (who started or won a leg or set, who won the match, or later visits would no longer fit the rules), the sheet says so, and the button changes to "Discard the rest and save". Nothing is saved without that confirmation. Everything after the edited visit is then voided.
- Edits never change who threw a dart (the corrected visit keeps its thrower, so team rotation and personal stats are unaffected).

How it is stored (spec: "the event log is append-only"): an edit adds a **correction** event, and if the result changes, a **truncate** event that makes replay skip everything after the visit. The voided events stay in the log. An edited visit can be edited again. Editing a finished match keeps its original finish time; if the edit means it is no longer finished, it goes back to in progress.

## Delete and rename

- **Rename** gives a match a name shown in the list and report (empty clears it).
- **Delete** hides the match everywhere. The record is kept (with the date it was deleted) so that, with backup on, the deletion reaches the other devices.

## Leg and match times

Every entry is saved with the time it was made, so a match report can say how long things took (`src/engine/x01/timing.ts`):

- **Match time** is playing time: every gap between entries counts as at most 5 minutes, so a break, a phone put down or a match left open overnight doesn't make it look hours long. If the clock time is a minute or more longer, the report adds "(… on the clock)".
- **Leg time** (in each leg's heading) runs from the leg's first dart to its checkout. A leg typed on the keypad has no dart times, so it starts when the previous leg ended (the first leg: when the match was set up).
- **Time per visit** is from a visit's first dart to its Submit, for visits entered dart by dart.
- **Edited scores** keep the time of the throw they replace, so correcting a visit later doesn't change how long the leg took. An undone dart leaves no trace; its time stays inside the visit.
- **Profile and dashboard (X01):** "Fastest leg won" (a personal record) and "Average leg time". Filter by start score for like-for-like times: a 301 leg is quicker than a 501 one. Matches saved before times were kept show nothing.

## Not done yet

- Undoing an edit ("undo the edit") and a history of edits; for now an edit is corrected by editing again.
- Sharing the report as an image.
- Filters, periods and the stats dashboard (phase 5).
