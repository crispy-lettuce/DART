# DART – Accounts (people on this device)

1 Dec 2026 · decided: each person has their own email-code account that keeps their profile, and several people can be signed in on one device. Answers the question "if two of us play on one tablet, how do both our stats get saved to our own profiles?"

## What it does

- **Sign in with an emailed code** (More → People and sign-in). No password. Enter an email address, get a six-digit code, type it in. The first time creates the account.
- **Who are you?** After the first sign-in a person says which player they are: one already on the device (their past matches then join the account) or a new name.
- **Several people on one device.** Sign in as many people as you like. When a match is played, each signed-in person who took part gets their own copy of it in their own account, so their profile fills in on every device they use. Guests (players with no account) stay local and are never uploaded.
- **A new device** signs in with the same email and receives the person, their matches and their profile data. Profiles are worked out on the device from the matches, so nothing else needs to be stored.
- **Sign out** stops syncing on this device; the player and matches stay and the online copy is kept. **Delete account** permanently deletes the email address and the online copy; the player and matches stay on this device, unlinked.
- Accounts are optional. Everything works with none, and the recovery-code backup (`docs/SYNC.md`) still works alongside them.

## How it works

**Server** (Supabase project `DART`, migration `account_sync`):

- Sign-in is Supabase Auth's email one-time code (`/auth/v1/otp`, `/verify`, `/token?grant_type=refresh_token`, `/logout`).
- Table `public.acct_items` holds one row per `(owner, kind, key)`, `kind` being `player`, `game` or `event`: the same item shape the backup uses. It has row-level security on and no privileges for the public roles, so it can't be read through the API directly.
- Three functions, callable only when signed in, all keyed by `auth.uid()` so a person can only ever touch their own rows: `acct_push` (events first-writer-wins, players and games last-writer-wins by timestamp; 500 items / 1 MB per call, 100,000 per account), `acct_pull` (items after a cursor), `acct_delete_account` (deletes the user; the rows are removed by `on delete cascade`).

**Client** (`src/data/accounts/`):

- `auth.ts` and `remote.ts` are thin `fetch` clients; `sync.ts` is the syncer; `fake-server.ts` is an in-memory server with the same rules, used by the unit and browser tests.
- Per account, the syncer pushes the person's player and every game they took part in (with its events), and pulls what the account holds. Pulled items are merged with the same rules as backup (`applyPulled`). Small per-account markers (`acctPushed`) remember what has already been sent, so nothing is sent twice and a change to one match sends only what is new.
- A match goes to every participant's account, not just the signed-in one that happened to start it. The two accounts are independent copies.
- Sync runs after a change (short pause), when the app comes to the front, when the device comes back online, every 5 minutes while open, and 30 s after a failure. An access token is renewed when it is close to running out, and once more if the server turns it down. If the sign-in has been revoked or has run out, that person shows as signed out; their data stays.

## What is stored, and privacy

Per person: email address; player name and preferred double; the matches they played in (settings, who played, names as typed, every dart, visit, undo and edit). Not stored: passwords (there are none), settings, other people's accounts. Stored in the DART Supabase project in Ireland (eu-west-1), used only to bring a person's history to their other devices, never shared or sold, no adverts.

Because this holds personal data (an email address) of people in the UK:

- **Say what is kept, and why** – the privacy text on the People screen.
- **Deletion** – More → People → Delete account deletes the email address and every item immediately.
- **Access to your data** – More → Export data (the manual export) gives the person everything held about them, in a readable format.
- **Minimal data and no tracking** – only what sync needs; no analytics.

A match with two accounts contains both players' names and darts. Each account holds its own copy; deleting one person's account doesn't delete the other's copy.

## Limits and caveats

- **Sign-in email setup (done in the Supabase dashboard, not in code):** the *Magic Link* and *Confirm signup* email templates must include the code with `{{ .Token }}`, otherwise the emails contain a link and no code. Check Authentication → Providers → Email: code length six, expiry up to one hour. The built-in email sender is for testing and heavily rate-limited; real use needs a custom SMTP provider (Authentication → SMTP Settings). Until then, a code may not arrive.
- Anyone who can read an inbox can sign in as that person. That is the usual trade-off of passwordless sign-in.
- The free Supabase plan has no backups of its own. The device's copy and the manual export still matter.
- Deleting an account doesn't remove copies on devices that already hold it.
- A person can only be linked to one player on a device, and a player to one account.
- Remote play (planned) will use these accounts.
