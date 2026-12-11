# DART – Moving to the Modernist design system

10 Dec 2026 · a plan for bringing DART into line with the shared **Modernist** design system used by Recipe Wrangler and Watchlist. It follows the design critique of the same day.

Status: **agreed 10 Dec 2026**. Stages 1 to 5 are built; stage 6 waits for your go-ahead. A private preview of the branch is at the claude.ai link in the chat, refreshed after each stage. Work happens on the branch `claude/fervent-goodall-9wgrn3`.

Label key, as in `PLAN.md`: **Decided** = you've agreed. **Proposed** = my default, which I'll use unless you say otherwise. **Question** = I need your answer before that stage starts.

---

## 1. How it works and how to back out

- **One stage at a time, each in its own commits.** Every stage ends with lint, type checks, unit tests and all the browser tests passing on phone and tablet, plus before-and-after screenshots for you to check.
- **Nothing reaches the live app until you merge into `main`.** GitHub Pages then publishes the app, and phones keep the old version until someone taps Reload on the "New version" bar.
- **Backing out.** Before a merge, leave the commit out. After a merge, revert its commit and the previous look comes back on the next Reload. No stage changes stored players, matches or stats.
- **The new look sits behind a switch until you're happy with it** (stages 2 to 4). More → Display gets "Look: Classic / Modernist", stored on the device only. You can try Modernist at the board; switching back is one tap, with no release. Classic is removed in stage 6, once you say so.

## 2. Decisions so far

| Topic | Decision | Source |
| --- | --- | --- |
| Approach | Phased, on this branch, each stage reversible on its own; the new look behind a device-only switch until stage 6 | You, 10 Dec |
| Stage 1 | Checkout hint, modal sheets, `?` tap targets, theme before first paint: built in commit `2711777` | You, 10 Dec |
| Q1, Q2, Q4–Q7 | The proposed defaults: join fully; CAPITALS for controls; sidebar from 860px; `YYYY-MM-DD.N` versions; Report a bug by GitHub link (the repository stays public); remove `undefined/` | You, 10 Dec |
| Q3 | The deeper Night red for fills, `#c42a12` with paper words (4.9:1), as a DART exception | You, 10 Dec |
| Q8 | No: the design system page is left alone; DART's exceptions are recorded in DART's own docs only | You, 11 Dec |
| Stage 2 | The Modernist look behind More → LOOK: built | You, 10 Dec |
| Stage 3 | Type styles, capitals, dates, toast with Undo, foot row, Join: built (11 Dec); see the notes under stage 3 | You, 10 Dec |
| Stage 4 | Layout under Modernist: built (11 Dec); see the notes under stage 4. Tried out through the preview rather than live | You, 11 Dec |
| Stage 5 | Tabs in More, Help, What's new, Report a bug or an idea, the version: built (11 Dec); see the notes under stage 5. For both looks | You, 11 Dec |

## 3. Questions to answer first

**Q1 · How far DART joins (Proposed: all the way).** Use Modernist's type, palette and shell, and keep DART's deliberate exceptions (section 9). The alternative is a partial join: only the token names, line weights, dates and Settings set, keeping Inter Tight and DART's palette.

**Q2 · Control case (Proposed: CAPITALS).** Every button, segment and tab in capitals, as on DART's buttons today and in Recipe Wrangler. Capitals read better from the oche. Sentence case (as in Watchlist) is the other choice; whichever you pick applies everywhere.

**Q3 · The red player bar at Night (Question).** Modernist's Night red fill (`#ff563c`) takes **dark** words: 5.8:1. Paper words on it would be only 3.2:1 and fail. So at Night, the active player's name, the Submit key and the primary button would be dark text on a bright orange-red. The alternative is a deeper Night red for fills only (`#c42a12`, paper words 4.9:1), recorded as a DART exception. I lean towards the exception, because a bright fill under the score is the brightest thing in a dim room.

**Q4 · The sidebar on wide screens (Proposed: Modernist look only, then everywhere at stage 6).** From 860px wide, the numbered sidebar replaces the bottom tab bar on every screen but the game screen. Phones keep the bottom bar, which suits one-handed use at the board. Modernist uses a bar across the top on narrow screens, so this is a recorded exception.

**Q5 · Version numbers (Proposed: `YYYY-MM-DD.N`, from `changelog.json`).** This replaces "0.0.0 · commit", as in the other two apps.

**Q6 · Report a bug (Proposed: a prefilled GitHub issue link).** The repository is public, so the app opens GitHub's own new-issue page with the title, label and facts filled in, and nothing from anyone's matches. No token is held anywhere. Please confirm the repository should stay public.

**Q7 · Tidy-ups (Proposed: yes).** Remove the `undefined/` folder: five screenshots committed by mistake in `b33d204`.

**Q8 · The design system page (Question).** Once DART is done, should its exceptions be written into the Modernist design system's README, so the next app knows about them? That changes your design-system page, so I'll only do it if you say so.

---

## 4. Stage 2 · The Modernist look, behind a switch

What changes: colour, type and line weight only. Layouts stay as they are.

- **A bridge stylesheet**, `src/ui/modernist.css`, applied under `html[data-look='modernist']`. It points DART's role tokens at Modernist values, the way Recipe Wrangler layers Modernist over its Classic look.
- **Four new role tokens**, with Classic values identical to before, so components can follow the look:
  - `--color-accent-line`: focus ring, hint bar, caret, the red full stop.
  - `--color-accent-bar`: sheet edge, toast edge, tab underline, chart marks.
  - `--color-scrim`.
  - `--line-control`: control borders.

  | DART token | Modernist value (Day / Night) | Notes |
  | --- | --- | --- |
  | `--color-bg` | `bg` `#f3f2f2` / `#161514` | |
  | `--color-fg`, `--color-rule` | `ink` `#201e1d` / `#f1eeec` | |
  | `--color-muted` | `ink-72` | 5.9:1 in Day |
  | `--color-surface` | `surface` `#eae9e9` / `#22201f` | |
  | `--color-rule-soft` | `ink-20` | |
  | `--color-accent` (fills) | `accent-fill` `#dd2b0f` / Night per Q3 | White words 4.7:1 in Day |
  | `--color-accent-text` | `accent` `#ae1800` / `#ff9783` | 6.4:1 and 8.7:1 |
  | `--color-on-accent` | `on-accent` (per Q3 at Night) | |
  | Focus ring, hint bar, red dot in the logo | `accent-deco` `#ec3013` / `#ff563c` | Marks only, never words under 24px |
  | `--font-sans` | Archivo 400/600/800 (`@fontsource/archivo`, self-hosted, works offline) | Inter Tight stays for Classic |
  | Board colours | Unchanged | DART exception |

- **Line weights:** under Modernist, buttons, inputs, segments, switches and chips drop to 1px. 2px stays for structure (panels, section rules, entry bar, keypad edge); 4px marks the current item.
- **The switch:** More → Display → **Look** (Classic / Modernist). It is stored in Dexie with the other settings and copied to `localStorage`, so the stage 1 script applies it before the first paint.
- **Check the score:** Archivo's tabular figures at 144px, readable from 2.37m. If Archivo's 1 and 7 read worse than Inter Tight's at that distance, I'll say so with screenshots before going further.
- **Tests:** `tokens.test.ts` gains the Modernist pairs in both themes (AA 4.5:1 for text, 3:1 for marks). A browser test checks that switching the look applies it, survives a reload and doesn't flash.

## 5. Stage 3 · Type, case and the small consistencies

These are consistency fixes, so they apply to **both** looks (they make Classic tidier too).

- **Type scale:** replace the 30 or so raw font sizes with named styles: `page-title`, `h2`, `h3`, `body`, `control`, `small`, `meta`, `label` and `big-number`, plus DART's own `score`. Modernist values apply under Modernist and DART's current values under Classic, so Classic doesn't move.
- **One control case** (per Q2) across buttons, segments, tabs and sheet actions.
- **Dates:** one `formatDate()` helper producing "9 Dec 2026", "Tue 9 Dec" and "December 2026", replacing eight `toLocaleDateString` calls (one of which shows "Sept", another "09/12/2026"). Unit-tested for every month.
- **Toast:** no red left border. Under Modernist it gets `shadow-toast`, and it can take an action button: **Undo** for about 10 seconds after deleting a match, removing a player from setup, or editing a visit, instead of asking first where the action can be undone. Delete all data still asks, because it can't be undone.
- **Spacing:** keep `--space-12` (48px) as a DART exception for tap targets. Nothing else uses spacing above 32px.
- **Dart-mode foot row:** MISS, UNDO and SUBMIT at the same size.
- **Disabled buttons:** Join on Remote stays enabled and says what is missing when tapped ("Type the 6-letter code first"), rather than fading to pink.

**Built, 11 Dec 2026. How it differs from the plan above:**

- **Type styles** are tokens (`--type-page-title`, `--type-h2`, `--type-h3`, `--type-body`, `--type-control`, `--type-control-big`, `--type-small`, `--type-meta`, `--type-label`, `--type-big-number`, `--type-sheet-title`) in `tokens.css`, with Modernist's values in `modernist.css`. They cover the shared screens: headings, body, buttons, segments, inputs, labels, table headings, list rows. The game screen's big figures (score, pad keys, board) keep their own sizes as a DART exception. Under Modernist the page title is 28px for now; it becomes 56px with the new page header in stage 4.
- **Classic moves a little:** segments are now in capitals and the same size as buttons (14px, was 15px). Everything else in Classic keeps its size.
- **Capitals** now also cover segments and the Single / Double / Treble ring keys (which shrink slightly on 320px phones so DOUBLE and TREBLE fit).
- **Dates:** `src/ui/dates.ts` has `formatDate()` and `formatAgo()` (the latter replaces two copies of the same "12 min ago" helper). Choosing Dates on the dashboard before typing any used to show "Invalid Date – Invalid Date"; it now says "All time", "From 1 Jan 2026" or "Until 31 Jan 2026".
- **Undo** is built for deleting a match (no more "Delete this match?" sheet; the undo reaches other devices through backup like any newer change) and for removing a player from setup (they go back in the same place, keeping anyone added since). **Not for editing a visit:** an edit is saved as an append-only correction, and one that changes the result also voids the visits after it, so undoing it safely needs its own design. Editing a visit keeps its current "this changes the result" warning, and a plain edit can be edited again.
- The toast lives in one place (`src/ui/components/Toast.tsx`), above the tab bar, one at a time. With an action it stays 10 seconds, and doesn't go while the pointer is on it or it has focus. The game screens' own toasts lost the red edge too.
- The dart-mode foot row: MISS was smaller than UNDO and SUBMIT on tablets; all three are now one size, and the stray red line on SUBMIT's outer edge is gone.

## 6. Stage 4 · Layout

Under the Modernist look first; Classic picks these up at stage 6.

- **Shell from 860px:** the numbered sidebar (240px, 2px rule, rows `01 Home`, `02 Play`, `03 Remote`, `04 Stats`, `05 More`, with counts where they help: unfinished matches, players). The current row gets the 4px red bar. The game screen stays full-screen. Content widens to `content-max` (1200px) on the tablet, so Stats and History use the space.
- **Page titles:** `page-title` (56px, 44px under 560px) on Home, Play, Remote, Stats and More, the same word as the nav row. Inner screens keep today's compact header with a back arrow.
- **Home:**
  - Quick start becomes section cards (a 2px rule above each, not solid tiles), with **X01** first and largest and an unfinished match ("Resume: Chris v Sam, 81 – 311") above it when there is one.
  - Night no longer turns the tiles into bright blocks.
- **Setup:**
  - Practice and Killer leave the form; the Play hub and Home already reach them.
  - Start, Finish and First to throw fold into one line under the players ("Straight in · Double out · Chris throws first · CHANGE"), which opens as today.
  - Players, Start score, Format and START stay in view.
- **Remote:** visible labels "Match code" and "Your name"; the code placeholder becomes "6 letters".
- **More:** "Delete all data…" in red words in its own **Danger** block at the foot; only one filled button per screen.
- **Visit table (tablet):** two-level headings, "Chris" over "Scored · Left".
- **Tests:** existing browser tests updated for the new layout; new ones for the sidebar from 860px, the Setup summary line, and Resume on Home.

**Built, 11 Dec 2026. How it differs from the plan above:**

- **Modernist only**, as planned, except two fixes that help everyone and now apply in Classic too: Remote's fields have visible labels ("Match code", placeholder "6 letters"; "Your name"), and the tablet visit table has two-level headings.
- **Sidebar:** from 860px, `01 Home` to `05 More`, with the number of matches in progress beside Home. The content area goes up to 1200px. The toast sits lower, as there is no tab bar.
- **Page titles:** any screen whose header has no back arrow gets the 56px title (44px under 560px): Play, Remote, Stats, More. Home keeps its "DART." mark as its title, at the same size, rather than the word "Home". Inner screens' compact header is 22px.
- **Home:** Resume was already above Quick start, as a red block; it stays, as the screen's one filled button. The four tiles become section cards; X01 spans the row.
- **Setup:** the title reads "Play". Rules summary: "Straight in · Double out · Chris throws first · CHANGE" for X01, the throw-first part alone for Cricket.
- **More:** the Danger block holds Delete all data, in red words. "Download a backup file" is an outline button, so "Turn on automatic backup" is the only filled one.

## 7. Stage 5 · Settings, Help, What's new and Report a bug

For both looks, adapted to DART: no household, and Vite builds the app rather than plain files.

- **More becomes Settings with tabs** (Modernist Tabs, each with its own address, each opening at its top):
  - **PLAYERS:** Players, People and sign-in
  - **GAME:** scoring, sound and voice
  - **DISPLAY:** look, theme, large text, left-handed, keep screen on ("Applies to this device only")
  - **DATA:** backup, files, CSV, Danger
  - **HELP**
- **Version and `changelog.json`:** `YYYY-MM-DD.N` (Q5). The first entry is the version shown in Help and the build's `__APP_VERSION__`; a test fails if they differ. The service worker stays as it is for offline play.
- **Update bar:** "UPDATE · A new version is ready. · RELOAD" at the top, as now, reading its version from `changelog.json`. After updating, once per device: "Updated to 2026-12-14.1: see what's new in Settings → Help".
- **Help tab, in order:**
  1. **How to:** short answers naming every button exactly as it reads. A test checks each quoted label still exists.
  2. **Quick answers:** numbered links into the app ("How do I play someone at their own board?" → `#/remote`). A test checks every link lands.
  3. **Report a bug or an idea** (Q6): Bug / Idea chips, Title (120 characters), Details, one button. The app adds version, page, look, screen and browser, and nothing from anyone's matches or names.
  4. **What's new:** the last five changelog entries (New:, Changed:, Fixed:, Safer:), then "The whole list ↗". Offline: "What's new needs a connection."
  5. **About:** version, licences (Archivo OFL, Inter Tight OFL), and where data lives.
- **The first changelog entry** lists stages 1 to 5 in plain words, for example "Changed: the suggested dart on the number grid is red with a bar beneath, so it can't be mistaken for where the keyboard is."

**Built, 11 Dec 2026. How it differs from the plan above:**

- **The nav row stays "More"** at `#/more`, rather than becoming "Settings": it holds Players and Help as well as settings, and every existing link keeps working. The tabs are `#/more/players`, `#/more/game`, `#/more/display`, `#/more/data` and `#/more/help`; `#/more` opens Players, and an unknown tab goes there too. The tabs are words, the open one with a 4px red bar, pinned as the page scrolls; each opens at its top. People and sign-in stays its own screen, reached from Players.
- **The version** is `2026-12-11.1`, the first entry of `public/changelog.json`. `vite.config.ts` builds it into `__APP_VERSION__` (backups carry it too); the commit is shown beside it in Help → About. Unit tests check the file's shape (YYYY-MM-DD.N, newest first, every change New:, Changed:, Fixed: or Safer:) and that the build takes its version from it.
- **What's new is built into the app**, so it works offline; "What's new needs a connection" isn't needed. "The whole list ↗" opens the file on GitHub.
- **The update bar** still comes from the service worker; it now reads "UPDATE · A new version (2026-12-14.1) is ready. · RELOAD · LATER", fetching `changelog.json` fresh to name the version. After an update, once per device, a toast: "Updated to …: see what's new in More → Help", with Open. Nothing on a first visit.
- **Report a bug or an idea** opens GitHub's new-issue page for `crispy-lettuce/DART`, filled in, for the person to send with their own GitHub account; the app sends nothing. The facts block names the page they were on before Help ("#/stats, then Help").
- **Tests:** `tests/e2e/help.spec.ts` checks the tabs' addresses and scroll, that every button How to names still exists with the same words (including Undo in a game and Edit in a match report), that every quick answer lands, the report link, What's new and the version, and the once-only update toast.

## 8. Stage 6 · Make Modernist the default, then remove Classic

- **6a, the switch flips:** Modernist becomes the default for everyone. Classic stays available in Display for one release, so anyone who prefers it can go back without a new version.
- **6b, Classic removed** (only when you say): delete the bridge and Inter Tight, rename tokens to Modernist names throughout (`--color-fg` → `--ink` and so on), and theme values `day`/`night` → `light`/`dark` with a one-off settings migration that reads both. Update `DESIGN.md` to point at the Modernist system plus DART's exceptions.
- Backing out of 6a is a one-line revert. 6b is a larger revert, which is why it waits.

## 9. DART's deliberate exceptions to Modernist

To be kept, and recorded here and in `DESIGN.md` only, not in the Modernist design system (Q8: no):

| Exception | Why |
| --- | --- |
| Tap targets 48px, not 44px | Tapped standing up, often mid-throw |
| The score at `clamp(72px, 22vw, 144px)`, line height 0.9 | Readable from the oche (2.37m) |
| Real dartboard colours on the board drawing | It is a dartboard |
| Bottom tab bar on phones | One-handed use at the board |
| Night red fill `#c42a12` with paper words (chosen at Q3) | Less glare in a dim room |
| `--space-12` (48px) | Keypad and dart-grid sizing |
| Large text and high contrast mode | Not in Modernist; worth adopting there |

## 10. Order and rough size

| Stage | What | Size | Needs first |
| --- | --- | --- | --- |
| 1 | Hint, modals, tap targets, no flash | Done (`2711777`) | – |
| 2 | Modernist look behind a switch | Done | – |
| 3 | Type scale, case, dates, toast with Undo | Medium | Q2 |
| 4 | Sidebar, Home, Setup, Remote, More layout | Large | Q4 |
| 5 | Settings tabs, Help, What's new, Report a bug | Large | Q5, Q6 |
| 6 | Modernist default, then Classic removed | Small, then medium | Your go-ahead after trying it |

Each stage ends with screenshots and a short note of what changed, and waits for your yes before the next starts. Merging can happen after any stage, or once at the end. Stages 2 to 4 change nothing for anyone who leaves the look on Classic.
