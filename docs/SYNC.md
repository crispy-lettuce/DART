# DART – Automatic backup (sync)

29 Nov 2026 · decided: option A (backup to the DART Supabase project), from the question "can we auto save data rather than rely on manual export".

> Accounts are a separate, optional way to carry a person's profile between devices: see `docs/ACCOUNTS.md`.

## What it does

Matches are always saved on the device as you play. Backup adds a second copy online, automatically, so a cleared browser, a lost phone or a new tablet doesn't lose your history. It is **opt-in**: nothing leaves the device until you turn it on (More → Backup).

- **Turn on:** shows a **recovery code** (32 letters and digits, e.g. `XE6W-OALU-…`). Everything already on the device is uploaded, and from then on changes follow within a couple of seconds when online (and are queued when offline).
- **Restore:** on another device, More → Restore from a recovery code. Players and matches from the backup are *added*; nothing on the device is removed. Both devices then keep each other up to date, so the phone and tablet share one history.
- **Turn off:** keeps everything on the device. Optionally deletes the online copy.
- **When it runs:** a pause after any change, when the app comes to the front, when the device comes back online, every 5 minutes while open, and after a failure (retry in 30 s). "Back up now" forces it.

## What is stored, and where

The `DART` Supabase project (eu-west-1, Ireland), tables `sync_vaults` and `sync_items`: players (name, preferred double), games (settings, players, status, summary) and every event of every game (darts, visits, submits, undos). Not synced: settings (theme and so on), half-typed keypad digits, and the recovery code itself.

## How it is protected

- The **recovery code never leaves the device.** The app sends a key derived from it (SHA-256 of `dart-vault-v1:` + code); the server stores only a hash of that key.
- The tables have row-level security on, no policies, and no privileges for the public roles, so they **cannot be read or written through the API directly**. The only way in is three functions (`sync_push`, `sync_pull`, `sync_delete`), each of which needs the key. Without a valid key, nothing can be listed, read or deleted; with 160 bits of randomness the key can't be guessed.
- Limits: 500 items and 1 MB per call, 100,000 items per vault.
- The Supabase security advisor reports "anon can execute SECURITY DEFINER function" for the three functions. That is intentional: the key is the gate.
- **Whoever has the recovery code can read and change the backup.** There is no account for this and no way to recover a lost code (the device keeps its copy and can show the code again from More → Backup while backup is on).
- The publishable key in `src/data/sync/config.ts` is public by design (it is also in the keep-alive workflow).

## How merging works

- **Events** never change once written: first writer wins on the server, and a device only ever adds events it doesn't have.
- **Players and games** are last-writer-wins by their `updatedAt`.
- If two devices enter *different* darts at the same place in the same match, each device keeps its own and the server keeps the first. The More screen says so. Rule of thumb: **play each match on one device at a time**; carrying on a match on another device after it has synced is fine.
- If a match's record says it is in progress but its events show it is over, the events win (a device that renamed the match before hearing the end would otherwise reopen it).
- Undo, edits and truncate are events too, so they sync like everything else.

## Limits and caveats

- The free Supabase plan has **no backups of its own** and pauses an idle project (the keep-alive job prevents that). The phone's copy still matters; a manual export (JSON/CSV) is planned in the rest of phase 1b as a second line of defence.
- Deleting the online copy deletes it for every device that shares the code.
- No rate limiting beyond the size limits; the project is private to you but its public key is visible, so a stranger could create junk vaults. Quotas bound the damage; add limits if it ever matters.

## Where things are

- `supabase/migrations/20261129190000_backup_sync.sql`: tables and functions (applied to the project as `backup_sync`).
- `src/data/sync/`: `vault.ts` (code and key), `remote.ts` (calls), `outbox.ts` (what needs uploading), `engine.ts` (push, pull, merge, triggers), `fake-remote.ts` (test stand-in).
- `src/ui/screens/BackupSection.tsx`: the Backup section of More.
- Tests: `src/data/sync/sync.test.ts` (two devices, offline, conflicts, batches) and `tests/e2e/x01.spec.ts` ("backup"). The SQL functions were also exercised against the real project as the public role, with everything rolled back.

## Manual backup file, CSV and deleting everything (More → Your data)

- **Save a backup file**: a JSON file (`dart-backup-YYYY-MM-DD.json`) with every player, match and event (settings and the recovery code are left out). On a phone that can, it opens the share sheet so you can save it to Google Drive or similar; otherwise it downloads.
- **Download every visit (CSV)**: one row per visit of every match (date, match, format, rules, set, leg, player, thrower, entry, darts, scored, bust, checkout, left), for spreadsheets.
- **Import a backup file**: shows what is in it, then adds it to the device with the same rules as automatic backup (nothing is removed; newer local changes are kept; importing twice changes nothing). Imported records are queued for the online backup too. Files from a newer version of DART are refused with a message.
- **Delete all data**: needs DELETE typed to confirm. Deletes every player and match on the device; settings stay. If automatic backup is on, it is turned off first (or the device would download everything again), optionally deleting the online copy too. Everyone signed in is signed out (their online copies stay), so signing in again brings their matches back.
- **Reminder**: when automatic backup is off and there is a finished match, Home suggests backing up if no backup file has been saved for 30 days ("Remind me later" waits a week).
