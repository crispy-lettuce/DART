# DART – Design (Option B, modernist)

29 Nov 2026 · the rules behind `src/ui/tokens.css`. The tokens file is the source of truth for values; this page says how to use them.

## Principles

1. **Three colours.** Paper, Ink and Signal. Nothing else on screen is coloured except the dartboard.
2. **Readable from the oche.** The score left is the biggest thing on the screen, in heavy type, with tabular numbers. It must be readable from 2.37 m.
3. **Square and ruled.** No rounded corners, no shadows, no gradients. Structure comes from rules (lines) and a 4 px / 8 px spacing grid.
4. **Red means something.** Signal red is used only for things that need attention: the active player, bust, game shot, the checkout route, destructive actions and focus. It is never decoration.
5. **Big targets.** Every tap target is at least 48 × 48 px. Keypad and dart-grid keys are larger.

## Colour

| Token | Day | Night | Use |
| --- | --- | --- | --- |
| `--color-bg` | Paper `#F2F0EB` | Ink `#141414` | Page background |
| `--color-fg` | Ink `#141414` | Paper `#F2F0EB` | Text, heavy rules, icons |
| `--color-muted` | `#5C5A55` | `#9A968E` | Labels, secondary text |
| `--color-surface` | `#E8E5DE` | `#242424` | Pressed keys, panels set back from the page |
| `--color-rule` | Ink | Paper | Heavy (2 px) rules |
| `--color-rule-soft` | `#C9C5BC` | `#3A3936` | Hairline (1 px) table rules |
| `--color-accent` | Signal `#D3201A` | Signal `#D3201A` | Red fills (active player bar, Bust, primary action) |
| `--color-on-accent` | Paper | Paper | Text on a red fill |
| `--color-accent-text` | Signal `#D3201A` | `#EF4A40` | Red text and thin red lines on the background |

**Night mode** swaps Paper and Ink. It is applied by `data-theme="night"` on `<html>`, or by the system's dark setting unless the user has chosen `data-theme="day"`.

**Correction to the earlier Option B note (P9).** Signal red does *not* stay the same in night mode for text: Signal on Ink is only 3.5:1. Red fills keep Signal with Paper text (4.6:1), but red text and thin red lines on the dark background use the lighter `#EF4A40` (5.0:1).

**Contrast.** `tests/unit/tokens.test.ts` checks every text/background pair in both modes against WCAG AA (4.5:1). Current values:

| Pair | Day | Night |
| --- | --- | --- |
| fg on bg | 16.2 | 16.2 |
| muted on bg | 6.1 | 6.3 |
| fg on surface | 14.6 | 13.6 |
| accent text on bg | 4.6 | 5.0 |
| on-accent on accent | 4.6 | 4.6 |

### The dartboard: the one exception

The board drawing uses real board colours, muted so they sit with the three-colour UI: black `#1E1D1B`, cream `#E9DFC8`, red `#B5322A`, green `#2F6B46`, wires `#8A8780`. These are only for the board; never use them for text or controls. Dots marking darts on the board use Signal with a Paper outline so they show on every segment.

## Type

- **Family:** Inter Tight (self-hosted from `@fontsource/inter-tight`, so it works offline), weights 400, 700 and 800.
- **Numbers:** always `font-variant-numeric: tabular-nums` where they change (scores, averages, darts), so they don't jump.
- **Scale:** 12, 14, 16, 20, 28, 40 px, plus the score size `clamp(72px, 22vw, 144px)`.
- **Labels:** 12 px, bold, uppercase, tracked out (`--tracking-caps`), in the muted colour.
- **Big numbers:** weight 800, tight tracking (`--tracking-tight`), line height 0.9.
- **Named styles:** use the `--type-*` tokens (`page-title`, `h2`, `h3`, `body`, `control`, `small`, `meta`, `label`, `big-number`) rather than raw sizes; each look sets its own values. Only the game screen's big figures have their own sizes.
- **Case:** every control (button, segment, tab, sheet action, pad key with words) is in CAPITALS with `--tracking-control`; headings and body text are in sentence case.
- **Dates:** always through `formatDate()` / `formatAgo()` in `src/ui/dates.ts`: "9 Dec 2026", "Tue 9 Dec", "December 2026", "today 14:05".

## Toasts and Undo

Do the reversible thing at once and offer **Undo** in a toast (`showToast(text, { label: 'Undo', run })` from `src/ui/components/toast.ts`) rather than asking "Are you sure?". Keep a confirming sheet only for what can't be undone, such as Delete all data. Toast words say what happened: "Match deleted", "Sam removed".

## More and Help

More has five tabs, each with its own address: Players, Game, Display, Data and Help (`#/more/help`). Help names every button exactly as it reads, written `**like this**` in `src/ui/help/helpContent.ts`; a browser test checks each still exists. Add a line to `public/changelog.json` for any change someone will notice (New:, Changed:, Fixed: or Safer:); its first entry is the app's version.

## Layout

- **Grid:** 4 px base, 8 px rhythm. Page gutter 16 px on phones. Nothing scrolls sideways.
- **Rules:** 2 px Ink rules separate major regions (player panels, entry bar, keypad); 1 px soft rules separate table rows.
- **Corners:** `--radius: 0` everywhere.
- **Phone portrait** (390 × 844) and **tablet landscape** (1180 × 820) are the two layouts that must work from phase 1a.

## Two looks while Modernist is tried out

More → LOOK switches a device between **Classic** (this page) and **Modernist**, the shared design system used by Recipe Wrangler and Watchlist (`src/ui/modernist.css`; the plan and exceptions are in `docs/MODERNIST.md`).

Components use role tokens only, so they follow either look:
- `--color-accent-line` for the focus ring, hint bar and caret.
- `--color-accent-bar` for bars and chart marks.
- `--line-control` for control borders.
- `--color-scrim` behind sheets.

`tests/unit/modernist-tokens.test.ts` checks the Modernist pairs in Day, Night and accessibility mode.

Layout differences (stage 4) are written as `:global(:root[data-look='modernist'])` rules in each CSS module, or with `useLook()` from `src/app/useTheme.ts` where the markup differs (Setup's rules summary, the Danger block on More). Classic's layout is unchanged until stage 6.

## Hints, focus and dialogs

- **Focus** is the only thing drawn as a red box: a 2 px outline, 2 px out. A focused key is lifted above its neighbours so the whole ring shows.
- **The checkout hint** (the ring or number the route says to tap next) is red words over a 4 px red bar along the bottom of the key, never an outline, so it can't be mistaken for focus.
- **Sheets and result screens are modal** (`useModal`): focus moves in, the rest of the page is `inert`, and focus goes back to the button that opened it on closing. Escape and the backdrop close a sheet that can be closed.
- **Small controls** keep the 48 px target with an invisible reach: the `?` buttons are drawn at 32 px with a `::before` that takes them to 50 px.
- **Theme on launch:** the Day/Night choice, Large text and Left-handed are copied to `localStorage` and applied by a small script in `index.html` before the first paint, so Night never flashes Day.

## Components (to be built in phase 1a)

PlayerPanel, WaitingRow, EntryBar, Keypad, DartGrid, CheckoutStrip, RuledTable, Segmented, GameShot dialog. Each gets its design on the canvas before it is built (PLAN R18).

## App icon

`public/icon.svg`: a Paper "D" and a Signal full stop on Ink, drawn as paths (no font needed). The artwork sits inside the maskable safe zone, so one image serves as both the normal and the maskable icon. `npm run icons` regenerates the PNGs.
