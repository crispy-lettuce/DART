# Live remote match

Two players in different places each throw at their own board and enter their own darts on their own phone. Both phones show the same scoreboard. Version 1 covers X01 and Cricket/Tactics, one player per phone.

## How to play

1. **Host:** Play → set up X01 or Cricket with just yourself (one player, not teams, no DartBot) → **Invite remote player**. The waiting room shows a 6-character code (letters and digits, without 0, O, 1 and I so it can't be misread) and **Share the code**, which sends a link that opens the Remote tab with the code filled in.
2. **Guest:** Remote tab → type the code (or open the link) → pick who you are, or type your name → **Join**.
3. Both see the waiting room. The host taps **Start match**. First to throw is the host, random (drawn once, on the host's phone), or bull-up (honour system: either phone can say who won).
4. **Play:** only the phone whose player is throwing has a keypad or dart pad. The other phone shows "Ann is throwing…", her darts arriving one by one (with dots on the board if she uses the board), and the quick messages: Game on, Nice darts, Well played, Rematch?
5. **Undo:** you can take back your own visit until the other player enters a dart ("Undo my last visit" on the waiting screen, or Undo on your pad). After that, Undo sends a request. If they allow it, their phone takes back their entries since, then yours takes back your visit. If they say no, you're told.
6. **Connection:** darts are saved on your phone first. With no connection a banner says so and they are sent when you're back. If the other phone hasn't been heard from for 15 s, a banner says "Bob is offline". Either player can close the app and come back: the match is in their Remote tab.
7. **Finish:** the match is in both phones' History, marked "Remote". **Rematch** starts a new match with the same code; the player who threw second throws first. The other phone moves to it on its own.

A remote match can't be edited from History: both phones must keep the same scoresheet.

## Design (R12: "phones check")

The server keeps the events of each match in order and makes sure only the two phones in it can write. It does not run the rules: **each phone checks every event with the same rules engine**, so both always agree.

### Server

Supabase project `DART`. Migrations `supabase/migrations/20261203120000_remote_play.sql` and `…130000_remote_undo_allow.sql`.

| Table | Holds |
| --- | --- |
| `remote_matches` | code, sha-256 of each phone's secret key, host and guest (player id and name), the game setup, status (waiting, playing, closed), round, last sequence number, when each phone was last seen |
| `remote_events` | (code, round, seq), author (host or guest), the event as JSON |
| `remote_messages` | quick messages and undo requests and answers (1–60 characters, at most 300 a match) |

No table can be read or written directly; everything goes through these functions (security definer, callable with the publishable key):

| Function | Does |
| --- | --- |
| `remote_create(key, host, game)` | New match, new code. Also deletes matches not touched for 7 days. |
| `remote_join(code, key, guest)` | Joins as the guest. A third phone is refused ("match is full"); joining again with the same key is fine. |
| `remote_start(code, key)` | Host only, once the guest has joined. |
| `remote_append(code, key, round, seq, event)` | Accepts the event only if `seq` is the next number in the current round, else returns `ok: false` with the server's position. |
| `remote_pull(code, key, round, since, msg_since)` | The match, events after `since`, messages after `msg_since`, and seconds since the other phone was seen. |
| `remote_say`, `remote_rematch`, `remote_close` | Messages; next round (only the first caller for a round moves it on); end the match. |

Each phone makes a random 256-bit key for each match; the server keeps only its hash, so the code alone isn't enough to write to a match.

### Each phone

- The match is an ordinary local game with `remote: { code, role }`, so the scoreboard, history and stats work unchanged. Events have the same sequence numbers on both phones and the server.
- `src/data/remote/session.ts` keeps the link (code, key, round, how far it has synced) in the settings store and runs one sync: send this phone's new events in order, then fetch the others'. If the other phone wrote first (rare: both acted at the same moment), this phone's events after that point are taken back and the server's are used.
- `src/data/remote/vet.ts` is the check. A dart or visit always counts for the player of the phone that sent it, whatever the event says, and the rules then refuse it if it isn't their turn. Submit counts only from the thrower's phone; Undo only if the entry it takes back is the sender's own; scoresheet edits and a second start never count. An event that doesn't count is stored as a no-op in its place, so the numbering stays the same. A phone stores its own events in exactly the form the other phone will.
- `src/ui/remote/useRemoteGame.ts` runs the sync while the game is open: straight after every local entry, every 0.7 s while the other player is throwing and every 2.5 s otherwise.

### Two records of one match

Each phone keeps its own record of a remote match, under its own id. When both players have accounts, account sync brings each phone the other's record as well. `src/data/matches.ts` makes sure it still counts as one match:

- Records with the same code **and** start time are the same match (a rematch keeps the code but starts later). Everything that lists or counts matches reads them through `listMatches`: Home, History, profiles, all the Stats pages, Compare, record celebrations, the CSV and the backup reminder. Sync and backup files still carry every record.
- The record shown is this device's own; on a device that isn't in the match, a finished one, else the one with more events.
- Only a phone's own record can be played, undone or abandoned there (`appendInput` refuses the other with `notPlayedHere`). Abandoning the other phone's record would end its live match. A match in progress elsewhere is listed on Home under *Being played on another device*, to view only.
- Rename and delete change every record of the match, except one that may still be in play. Deleting any record deletes the match, on both players' devices, but a phone still playing it keeps it until it is over.

### Different from the spec

- **Polling instead of Realtime.** The spec names a Realtime channel. Polling a database function every 0.7 s gets a dart to the other phone in about a second, works the same on every network, and needs no second connection or sign-in. It can move to Realtime later without changing the data.
- **No anonymous sign-in.** Each phone's secret key for the match does the same job without creating users.
- **The server checks order and membership; the phones check turns** (R12, decided: "phones check"). A modified app can't change what the other phone shows, because that phone ignores anything that breaks the rules.

### Tests

- `src/data/remote/remote.test.ts`: two phones (two databases) against `FakeRemoteServer`, which has the same rules as the SQL: host, join, start, visits both ways, a phone throwing out of turn, both writing at once, offline and back, random starter, undo rules, messages, rematch, joining your own match, a third phone. Plus the check itself.
- `tests/e2e/remote.spec.ts`: two browser contexts sharing one fake server: invite, join by link, start, turns, quick message, History label, undo and undo request, and a phone going offline.
- The SQL was checked on the project with a rolled-back script (join, full match, out of sequence, stranger refused, rematch).
