# DART

A free darts scorekeeper for a real board: X01, Cricket, practice games and Killer, with full stats, on your phone or a tablet by the board. No accounts, no adverts, works offline.

Live at <https://crispy-lettuce.github.io/DART/> once deployed.

## Documents

- [`docs/SPEC.md`](docs/SPEC.md): the product spec
- [`docs/PLAN.md`](docs/PLAN.md): the implementation plan and phases
- [`docs/PHASE-0.md`](docs/PHASE-0.md): phase 0 detail and progress
- [`docs/DESIGN.md`](docs/DESIGN.md): Option B design rules and tokens
- [`docs/CHECKOUTS.md`](docs/CHECKOUTS.md): the checkout suggestions, for review

## Working on it

Needs Node 22 (`.nvmrc`).

```bash
npm ci
```

```bash
npm run dev
```

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

```bash
npm run e2e
```

`npm test` runs the unit and property tests with coverage; the rules engine must stay at 95% line coverage or more. `npm run e2e` runs the Playwright smoke test against the built app, so run `npm run build` first.

## Layout

- `src/engine/`: the rules engine, pure TypeScript with no browser or UI imports (enforced by `tsconfig.engine.json`, ESLint and a test). Games are rebuilt by replaying an event log.
- `src/ui/`: design tokens and, from phase 1, components and screens.
- `src/app/`: app entry, service worker registration and update prompt.
- `tests/unit/`: tests that need Node (engine isolation, token contrast, the checkout table); `tests/e2e/`: Playwright.
- `supabase/`: the database keep-alive (remote play arrives in phase 4).
