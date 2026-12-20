import { type Page, type Route, expect, test } from '@playwright/test';

/** Adds guests at setup and starts the match. */
async function startMatch(page: Page, names: string[], opts: { legs?: number; starter?: 'Random' | 'Bull-up' } = {}) {
  await page.goto('./#/play/x01');
  for (const n of names) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
  if (opts.legs !== undefined) {
    const value = page.getByRole('group', { name: 'legs format' }).locator('..').getByText(/^\d+$/);
    while (Number(await value.innerText()) < opts.legs) await page.getByRole('button', { name: 'More legs' }).click();
  }
  if (opts.starter) await page.getByRole('group', { name: 'First to throw' }).getByText(opts.starter).click();
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/game\//);
}

/** Waits for the game screen to finish loading. */
async function ready(page: Page) {
  await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
}

async function useKeypad(page: Page) {
  await ready(page);
  const toKeypad = page.getByRole('button', { name: 'Switch to visit total entry' });
  if (await toKeypad.isVisible()) await toKeypad.click();
}

async function useDarts(page: Page) {
  await ready(page);
  const toDarts = page.getByRole('button', { name: 'Switch to dart-by-dart entry' });
  if (await toDarts.isVisible()) await toDarts.click();
}

/** Types a visit total and submits it, answering "darts at a double?" with 0 if asked. */
async function visit(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  const ask = page.getByRole('dialog', { name: 'Darts at a double?' });
  if (await ask.isVisible().catch(() => false)) await ask.getByRole('button', { name: '0', exact: true }).click();
}

/** A keypad checkout: Game shot? Yes, darts used, darts at a double, Confirm. */
async function checkout(page: Page, total: number, dartsUsed: 1 | 2 | 3 = 3, atDouble = 1) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await page.getByRole('dialog', { name: 'Game shot?' }).getByRole('button', { name: 'Yes, game shot' }).click();
  const sheet = page.getByRole('dialog', { name: 'Game shot' });
  await sheet
    .getByRole('group', { name: 'Darts used' })
    .getByRole('button', { name: String(dartsUsed) })
    .click();
  await sheet
    .getByRole('group', { name: 'Darts at a double' })
    .getByRole('button', { name: String(atDouble) })
    .click();
  await sheet.getByRole('button', { name: 'Confirm' }).click();
}

async function dart(page: Page, label: string) {
  const ring = label[0] === 'T' ? 'Treble' : label[0] === 'D' ? 'Double' : 'Single';
  if (label === 'BULL' || label === '25') {
    await page.getByRole('button', { name: label === 'BULL' ? 'Bull, 50' : 'Outer bull, 25' }).click();
    return;
  }
  const n = label.replace(/^[SDT]/, '');
  if (ring !== 'Single') await page.getByRole('button', { name: ring, exact: true }).click();
  await page.getByRole('button', { name: `${ring} ${n}`, exact: true }).click();
}

const score = (page: Page) => page.getByTestId('active-score');

/** Reads the saved keypad draft straight from IndexedDB (runs in the page). */
function readDraft(): Promise<string> {
  return new Promise((resolve) => {
    const open = indexedDB.open('dart');
    open.onsuccess = () => {
      const tx = open.result.transaction('drafts', 'readonly');
      const all = tx.objectStore('drafts').getAll();
      all.onsuccess = () => {
        const rows = all.result as { digits: string }[];
        resolve(rows[0]?.digits ?? '');
        open.result.close();
      };
    };
  });
}

test.describe('tablet by the board', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 900, 'tablet layout only');

  test('a best-of-5 match, closed mid-visit and resumed', async ({ page, context }) => {
    await startMatch(page, ['Alex', 'Sam'], { legs: 5 });
    await useKeypad(page);
    await expect(page.getByText('501 · Best of 5 legs')).toBeVisible();

    // Leg 1: Alex starts and wins 180, 180, 141.
    for (const t of [180, 0, 180, 0]) await visit(page, t);
    await checkout(page, 141);
    const summary = page.getByRole('dialog', { name: /takes the leg/ });
    await expect(summary).toContainText('Alex takes the leg');
    await expect(summary).toContainText('Checked out 141 in 9 darts');
    await summary.getByRole('button', { name: 'Next leg · Sam throws first' }).click();

    // Leg 2: Sam starts; Sam wins.
    for (const t of [180, 0, 180, 0]) await visit(page, t);
    await checkout(page, 141, 3, 2);
    await page.getByRole('button', { name: /^Next leg/ }).click();

    // Leg 3: Alex starts. Close the app partway through a dart-by-dart visit.
    await visit(page, 100);
    await visit(page, 60);
    await useDarts(page);
    await dart(page, 'T20');
    await dart(page, 'T19');
    await expect(score(page)).toHaveText('284');
    await page.close();

    const again = await context.newPage();
    await again.goto('./');
    await again.getByRole('link', { name: /Resume X01/ }).click();
    await expect(again.getByLabel('This visit')).toContainText('T20');
    await expect(again.getByLabel('This visit')).toContainText('T19');
    await expect(score(again)).toHaveText('284');
    await dart(again, 'S1');
    await again.getByRole('button', { name: 'Submit visit' }).click();
    await useKeypad(again);
    // Sam 441 → wins leg 3 from there: 180, (Alex 0), 180, (Alex 0), 81.
    await visit(again, 180);
    await visit(again, 0);
    await visit(again, 180);
    await visit(again, 0);
    await checkout(again, 81, 2, 1);
    await again.getByRole('button', { name: /^Next leg/ }).click();

    // Leg 4: Sam starts; Alex wins; leg 5: Alex starts and wins the match.
    for (const t of [0, 180, 0, 180, 0]) await visit(again, t);
    await checkout(again, 141);
    await again.getByRole('button', { name: /^Next leg/ }).click();
    for (const t of [180, 0, 180, 0]) await visit(again, t);
    await checkout(again, 141);

    const result = again.getByRole('dialog', { name: /wins the match/ });
    await expect(result).toContainText('Alex wins the match');
    await expect(result.getByRole('table')).toContainText('3-dart average');
    await result.getByRole('button', { name: 'Home' }).click();
    await expect(again.getByRole('link', { name: /Resume X01/ })).toHaveCount(0);
    await expect(again.getByText('Last results')).toBeVisible();
    await expect(again.getByText('beat Sam')).toBeVisible();
  });
});

test.describe('phone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

  test('half-typed keypad digits survive closing the app', async ({ page, context }) => {
    await startMatch(page, ['Alex', 'Sam']);
    await useKeypad(page);
    await page.getByRole('button', { name: '4', exact: true }).click();
    await page.getByRole('button', { name: '5', exact: true }).click();
    await expect(page.getByTestId('digits')).toHaveText('45');
    // The draft is written to IndexedDB on every key press.
    await expect.poll(() => page.evaluate(readDraft)).toBe('45');
    await page.close();
    const again = await context.newPage();
    await again.goto('./');
    await again.getByRole('link', { name: /Resume X01/ }).click();
    await expect(again.getByTestId('digits')).toHaveText('45');
    await again.getByRole('button', { name: 'Submit visit' }).click();
    await expect(again.getByText('Legs 0 · Avg 45.00')).toBeVisible();
  });

  test('dart by dart: bust, game shot confirmation, undo across the leg', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    // 501 → 141 in two visits, then T20 T19 D12 finishes.
    for (const d of ['T20', 'T20', 'T20']) await dart(page, d);
    await page.getByRole('button', { name: 'Submit visit' }).click();
    for (const d of ['T20', 'T20', 'T20']) await dart(page, d);
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(score(page)).toHaveText('141');
    await expect(page.getByLabel('Checkout suggestion')).toContainText('T20 T19 D12');

    // Bust: T20 T20 is 120, then T19 goes below zero.
    await dart(page, 'T20');
    await dart(page, 'T20');
    await dart(page, 'T19');
    await expect(page.getByLabel('Entry', { exact: true })).toContainText('Bust');
    await expect(score(page)).toHaveText('141');
    await page.getByRole('button', { name: 'Submit visit' }).click();

    // Undo re-opens the bust visit without its last dart (P10).
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(score(page)).toHaveText('21');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(score(page)).toHaveText('141');

    await dart(page, 'T20');
    await dart(page, 'T19');
    await dart(page, 'D12');
    const shot = page.getByRole('dialog', { name: 'Game shot?' });
    await shot.getByRole('button', { name: 'Undo' }).click();
    await expect(score(page)).toHaveText('24');
    await dart(page, 'D12');
    await shot.getByRole('button', { name: 'Yes, game shot' }).click();
    const summary = page.getByRole('dialog', { name: /takes the leg/ });
    await expect(summary).toContainText('Checked out 141 in 9 darts');
    // Undo from the leg summary goes back into the finished leg (AC6).
    await summary.getByRole('button', { name: 'Undo last dart' }).click();
    await expect(score(page)).toHaveText('24');
  });

  test('the suggested dart outlines its ring first, then its number', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    for (const d of ['T20', 'T20', 'T20']) await dart(page, d);
    await page.getByRole('button', { name: 'Submit visit' }).click();
    for (const d of ['T20', 'T20', 'T20']) await dart(page, d);
    await page.getByRole('button', { name: 'Submit visit' }).click();
    // 141: T20 T19 D12. Treble is outlined until chosen, then 20 is.
    const hinted = page.locator('[data-hint="true"]');
    await expect(hinted).toHaveText(['Treble']);
    await page.getByRole('button', { name: 'Treble', exact: true }).click();
    await expect(hinted).toHaveText(['20']);
    await page.getByRole('button', { name: 'Treble 20' }).click();
    await page.getByRole('button', { name: 'Treble', exact: true }).click();
    await page.getByRole('button', { name: 'Treble 19' }).click();
    await expect(hinted).toHaveText(['Double']);
    // 50 left: the bull is outlined. Undo T19 (81 left), then S11 and S20 leave 50.
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await page.getByRole('button', { name: 'Single 11' }).click();
    await page.getByRole('button', { name: 'Single 20' }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(score(page)).toHaveText('50');
    await expect(hinted).toHaveText(['50']);
  });

  test('a half-entered visit comes back on the dart grid, even if visit total was the last mode', async ({
    page,
    context,
  }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    await dart(page, 'D20');
    await expect(page.getByRole('button', { name: 'Switch to visit total entry' })).toBeDisabled();
    // Save "visit total" as the entry mode behind the app's back, then reopen.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const open = indexedDB.open('dart');
          open.onsuccess = () => {
            const tx = open.result.transaction('settings', 'readwrite');
            tx.objectStore('settings').put({ key: 'x01.entryMode', value: 'keypad' });
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
    );
    await page.close();
    const again = await context.newPage();
    await again.goto('./');
    await again.getByRole('link', { name: /Resume X01/ }).click();
    await expect(again.getByLabel('This visit')).toContainText('D20');
    await expect(score(again)).toHaveText('461');
    await dart(again, 'S1');
    await dart(again, 'S1');
    await again.getByRole('button', { name: 'Submit visit' }).click();
    // Visit submitted: back to the saved mode.
    await expect(again.getByTestId('digits')).toBeVisible();
  });

  test('Submit says how many misses it will add', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    const submit = page.getByRole('button', { name: 'Submit visit' });
    await dart(page, 'T20');
    await expect(submit).toContainText('+2 misses');
    await dart(page, 'S5');
    await expect(submit).toContainText('+1 miss');
    await expect(submit).not.toContainText('+1 misses');
    await dart(page, 'S1');
    await expect(submit).not.toContainText('miss');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await submit.click();
    await expect(page.getByTestId('active-score')).toHaveText('436');
  });

  test('after three darts the grid waits for Submit or Undo', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    for (const d of ['S10', 'S10', 'S3']) await dart(page, d);
    await expect(page.getByText('Visit done:')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Single 20' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Miss' })).toBeDisabled();
    await expect(page.getByLabel('This visit')).toContainText('S3');
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Single 20' })).toBeEnabled();
    await dart(page, 'S20');
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(score(page)).toHaveText('461');
  });

  test('bull-up asks who throws first', async ({ page }) => {
    await startMatch(page, ['Alex', 'Sam'], { starter: 'Bull-up' });
    const ask = page.getByRole('dialog', { name: 'Who won the bull-up?' });
    await ask.getByRole('button', { name: 'Sam' }).click();
    await expect(page.getByRole('region', { name: 'Sam, throwing now' })).toBeVisible();
  });

  test('players can be added, edited and archived', async ({ page }) => {
    await page.goto('./#/more/players');
    await page.getByRole('button', { name: '+ Add player' }).click();
    await page.getByLabel('Name').fill('Robin');
    await page.getByLabel('Preferred double').selectOption('16');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('button', { name: /Robin/ })).toContainText('Prefers D16');
    await page.getByRole('button', { name: /Robin/ }).click();
    await page.getByRole('button', { name: 'Archive player' }).click();
    await expect(page.getByRole('button', { name: /Robin/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Show archived (1)' }).click();
    await expect(page.getByRole('button', { name: /Robin/ })).toContainText('Archived');

    // Only an archived player can be deleted, after a confirmation that can be backed out of.
    await page.getByRole('button', { name: /Robin/ }).click();
    await page.getByRole('button', { name: 'Delete player…' }).click();
    await expect(page.getByRole('heading', { name: 'Delete this player?' })).toBeVisible();
    await page.getByRole('button', { name: 'Keep Robin' }).click();
    await expect(page.getByRole('button', { name: 'Restore player' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete player…' }).click();
    await page.getByRole('button', { name: 'Delete Robin' }).click();
    await expect(page.getByRole('button', { name: /Robin/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Show archived/ })).toHaveCount(0);
  });

  test('an active player has no delete button', async ({ page }) => {
    await page.goto('./#/more/players');
    await page.getByRole('button', { name: '+ Add player' }).click();
    await page.getByLabel('Name').fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: /Robin/ }).click();
    await expect(page.getByRole('button', { name: 'Archive player' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete player…' })).toHaveCount(0);
  });

  test('night mode can be chosen in More', async ({ page }) => {
    await page.goto('./#/more');
    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Night' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  });
});

test('when the browser storage hangs, the app says so instead of waiting silently', async ({ page }) => {
  test.setTimeout(30_000);
  // Make every IndexedDB open request hang, as a stuck browser database would.
  await page.addInitScript(() => {
    indexedDB.open = () => ({}) as IDBOpenDBRequest;
  });
  await page.goto('./#/play/x01');
  await expect(page.getByRole('alert')).toContainText('storage is not responding', { timeout: 15_000 });
  await expect(page.getByRole('alert')).toContainText('swipe it away');
});

test.describe('matches left unfinished', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

  test('Home lists every unfinished match; starting another asks first; matches can be abandoned', async ({ page }) => {
    // Match 1: leave after one visit.
    await startMatch(page, ['Alex']);
    await useKeypad(page);
    await visit(page, 100);
    await page.getByRole('button', { name: 'Leave game' }).click();
    await expect(page.getByRole('link', { name: /Resume X01/ })).toContainText('Alex 401');

    // Starting another match asks what to do with the first.
    await page.getByRole('link', { name: 'Play' }).click();
    await page.getByRole('link', { name: /^X01/ }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    const ask = page.getByRole('dialog', { name: 'Match in progress' });
    await expect(ask).toContainText('Alex 401 is still in progress');
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(ask).toHaveCount(0);
    await page.getByRole('button', { name: /^Start/ }).click();
    await ask.getByRole('button', { name: 'Resume' }).click();
    await expect(page.getByTestId('active-score')).toHaveText('401');
    await page.getByRole('button', { name: 'Leave game' }).click();

    // Match 2: start a new one anyway, play a visit, and leave.
    await page.getByRole('link', { name: 'Play' }).click();
    await page.getByRole('link', { name: /^X01/ }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await ask.getByRole('button', { name: 'Start new' }).click();
    await useKeypad(page);
    await visit(page, 60);
    await page.getByRole('button', { name: 'Leave game' }).click();

    // Home: the newest on the banner, the older one in the list.
    await expect(page.getByRole('link', { name: /Resume X01/ })).toContainText('Alex 441');
    const others = page.getByRole('region', { name: 'Other matches in progress' });
    await expect(others).toContainText('Alex 401');

    // Abandon the older one (after a confirming tap), then the newest.
    await others.getByRole('button', { name: /Abandon/ }).click();
    await others.getByRole('button', { name: 'Keep' }).click();
    await expect(others).toContainText('Alex 401');
    await others.getByRole('button', { name: /Abandon/ }).click();
    await others.getByRole('button', { name: 'Yes, abandon' }).click();
    await expect(others).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Resume X01/ })).toContainText('Alex 441');
    await page.getByRole('button', { name: /^Abandon/ }).click();
    await page.getByRole('button', { name: 'Yes, abandon' }).click();
    await expect(page.getByRole('link', { name: /Resume X01/ })).toHaveCount(0);
  });
});

test.describe('backup', () => {
  /** A tiny stand-in for the backup server, shared by two browser contexts. */
  function fakeServer() {
    const vaults = new Map<
      string,
      Map<string, { kind: string; key: string; data: unknown; ts: number; seq: number }>
    >();
    let seq = 0;
    const calls: string[] = [];
    const handler = async (route: Route) => {
      const url = route.request().url();
      const fn = url.split('/rpc/')[1] ?? '';
      const body = route.request().postDataJSON() as {
        p_key: string;
        p_items?: { kind: string; key: string; data: unknown; ts: number }[];
        p_since?: number;
      };
      calls.push(fn);
      const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: { ...headers, 'access-control-allow-headers': '*' } });
      let result: unknown;
      if (fn === 'sync_push') {
        const v = vaults.get(body.p_key) ?? new Map();
        vaults.set(body.p_key, v);
        for (const it of body.p_items ?? [])
          if (!v.has(`${it.kind}:${it.key}`) || it.kind !== 'event')
            v.set(`${it.kind}:${it.key}`, { ...it, seq: ++seq });
        result = { accepted: body.p_items?.length ?? 0, conflicts: [] };
      } else if (fn === 'sync_pull') {
        const v = vaults.get(body.p_key);
        const items = [...(v?.values() ?? [])].filter((i) => i.seq > (body.p_since ?? 0)).sort((a, b) => a.seq - b.seq);
        result = { exists: !!v, items, max_seq: items.at(-1)?.seq ?? body.p_since ?? 0, more: false };
      } else result = vaults.delete(body.p_key);
      return route.fulfill({ status: 200, headers, body: JSON.stringify(result) });
    };
    return { handler, vaults, calls };
  }

  test('turn on, then restore on a second device', async ({ page, browser }) => {
    const server = fakeServer();
    await page.route('**/rest/v1/rpc/*', server.handler);

    // Device 1: add a player, then turn backup on.
    await page.goto('./#/more/players');
    await page.getByRole('button', { name: '+ Add player' }).click();
    await page.getByLabel('Name').fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.goto('./#/more');
    await expect(page.getByTestId('backup-status')).toContainText('Backup is off');
    expect(server.calls).toEqual([]); // nothing leaves the device until you turn it on
    await page.getByRole('button', { name: 'Turn on automatic backup' }).click();
    await page.getByRole('button', { name: 'Turn on backup' }).click();
    const code = (await page.getByTestId('recovery-code').innerText()).trim();
    expect(code).toMatch(/^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
    await page.getByRole('button', { name: /saved it/ }).click();
    await expect(page.getByTestId('backup-status')).toContainText('Backed up', { timeout: 15_000 });
    expect(server.calls).toContain('sync_push');
    expect(JSON.stringify([...server.vaults.values()])).not.toContain(code.replaceAll('-', '').toLowerCase());

    // Device 2: a fresh browser profile restores with the code.
    const ctx2 = await browser.newContext();
    await ctx2.route('**/rest/v1/rpc/*', server.handler);
    const second = await ctx2.newPage();
    await second.goto('./#/more');
    await second.getByRole('button', { name: 'Restore from a recovery code' }).click();
    await second.getByLabel('Recovery code').fill('AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-GGGG-HHHH');
    await second.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(second.getByRole('alert')).toContainText('No backup found');
    await second.getByLabel('Recovery code').fill(code);
    await second.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(second.getByTestId('backup-status')).toContainText('Backed up', { timeout: 15_000 });
    await second.goto('./#/more/players');
    await expect(second.getByRole('button', { name: /Robin/ })).toBeVisible();

    // Turning it off with delete removes the online copy.
    await page.getByRole('button', { name: 'Turn off backup' }).click();
    await page.getByRole('button', { name: 'Turn off and delete the online copy' }).click();
    await expect(page.getByTestId('backup-status')).toContainText('Backup is off');
    expect(server.vaults.size).toBe(0);
    await ctx2.close();
  });

  test('offline: the app says so and keeps working', async ({ page, context }) => {
    await page.route('**/rest/v1/rpc/*', (route) => route.abort('internetdisconnected'));
    await page.goto('./#/more');
    await page.getByRole('button', { name: 'Turn on automatic backup' }).click();
    await page.getByRole('button', { name: 'Turn on backup' }).click();
    await page.getByRole('button', { name: /saved it/ }).click();
    await expect(page.getByTestId('backup-status')).toContainText('Offline', { timeout: 15_000 });
    void context;
  });
});

test.describe('history and the scoresheet', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

  test('view a match, correct a visit, rename and delete it', async ({ page }) => {
    await startMatch(page, ['Alex', 'Sam']);
    await useKeypad(page);
    for (const t of [100, 60, 100, 60]) await visit(page, t);
    await page.getByRole('button', { name: 'Leave game' }).click();

    await page.getByRole('link', { name: 'Stats' }).click();
    await page.getByRole('link', { name: 'Matches' }).click();
    const row = page.getByRole('link', { name: /Alex v Sam/ });
    await expect(row).toContainText('In progress');
    await row.click();

    // The scoresheet lists every visit with what was left.
    const sheet = page.getByRole('table').last();
    await expect(sheet.getByRole('row')).toHaveCount(5); // header + 4 visits
    await expect(sheet.getByRole('row').nth(1)).toContainText('401');

    // Correct Alex's first visit (100 → 140): the result stays the same, so no warning about discarding.
    await page.getByRole('button', { name: /Edit visit 1 of leg 1, Alex/ }).click();
    const edit = page.getByRole('dialog', { name: /Edit Alex's visit/ });
    await edit.getByLabel('Visit total').fill('140');
    await expect(edit.getByRole('status')).toContainText('result stays the same');
    await edit.getByRole('button', { name: 'Save change' }).click();
    await expect(sheet.getByRole('row').nth(1)).toContainText('140');
    await expect(sheet.getByRole('row').nth(1)).toContainText('361');
    await expect(sheet.getByRole('row').nth(3)).toContainText('261'); // later scores recalculated

    // An impossible total is refused with the reason.
    await page.getByRole('button', { name: /Edit visit 2 of leg 1, Sam/ }).click();
    const edit2 = page.getByRole('dialog', { name: /Edit Sam's visit/ });
    await edit2.getByLabel('Visit total').fill('179');
    await expect(edit2.getByRole('status')).toContainText("can't be scored");
    await expect(edit2.getByRole('button', { name: 'Save change' })).toBeDisabled();
    await edit2.getByRole('button', { name: 'Cancel' }).click();

    // Rename, then delete.
    await page.getByRole('button', { name: 'Rename' }).click();
    await page.getByLabel('Name', { exact: true }).fill('Friday league');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'Friday league' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete match' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.getByText('No matches yet')).toBeVisible();
    await page.getByRole('link', { name: 'Home' }).click();
    await expect(page.getByRole('link', { name: /Resume X01/ })).toHaveCount(0);
  });

  test('an edit that changes the result warns first, then discards what came after', async ({ page }) => {
    // 101, best of 1: Alex 60, Sam 40, Alex checks out 41 in 2 darts.
    await page.goto('./#/play/x01');
    for (const n of ['Alex', 'Sam']) {
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByLabel('New name').fill(n);
      await page.getByRole('button', { name: 'Guest, this game' }).click();
    }
    await page.getByRole('button', { name: 'Custom' }).click();
    await page.getByLabel(/Custom score/).fill('101');
    await page.getByRole('button', { name: 'Fewer legs' }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await useKeypad(page);
    await visit(page, 60);
    await visit(page, 40);
    await checkout(page, 41, 2, 1);
    await expect(page.getByRole('dialog', { name: /wins the match/ })).toBeVisible();
    await page.getByRole('button', { name: 'Home' }).click();

    await page.getByRole('link', { name: 'All matches' }).click();
    const row = page.getByRole('link', { name: /Alex v Sam/ });
    await expect(row).toContainText('Alex won 1–0');
    await row.click();
    await expect(page.getByText('Alex won 1–0')).toBeVisible();
    // The report says how long the match and the leg took (m:ss).
    await expect(page.getByTestId('match-time').first()).toContainText(/^Match time \d+:\d{2}/);
    await expect(page.getByRole('heading', { name: /Leg 1 · Alex started · Alex won · \d+:\d{2}$/ })).toBeVisible();

    await page.getByRole('button', { name: /Edit visit 1 of leg 1, Alex/ }).click();
    const edit = page.getByRole('dialog', { name: /Edit Alex's visit/ });
    await edit.getByLabel('Visit total').fill('30'); // 71 left: the later 41 can't be a checkout
    await expect(edit.getByRole('status')).toContainText('changes how the match went');
    await expect(edit.getByRole('status')).toContainText('discarded');
    await edit.getByRole('button', { name: 'Discard the rest and save' }).click();

    // The match is back in progress with just the corrected visit.
    await expect(page.getByText('In progress').first()).toBeVisible();
    const sheet = page.getByRole('table').last();
    await expect(sheet.getByRole('row')).toHaveCount(2);
    await expect(sheet.getByRole('row').nth(1)).toContainText('71');
    await page.getByRole('link', { name: 'Resume' }).click();
    await expect(page.getByTestId('active-score')).toHaveText('101'); // Sam to throw, nothing scored yet
  });
});

test.describe('tap the board', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

  /** The board's centre and pixels per millimetre (the drawing is 410 mm across). */
  async function boardGeometry(page: Page) {
    const bb = await page.getByTestId('board').boundingBox();
    if (!bb) throw new Error('no board');
    const size = Math.min(bb.width, bb.height);
    return { cx: bb.x + bb.width / 2, cy: bb.y + bb.height / 2, px: size / 410 };
  }
  /** A point on the board: r mm from the centre, clockwise `deg` degrees from the top. */
  async function at(page: Page, r: number, deg: number) {
    const g = await boardGeometry(page);
    const a = (deg * Math.PI) / 180;
    return { x: g.cx + r * g.px * Math.sin(a), y: g.cy - r * g.px * Math.cos(a) };
  }
  async function tap(page: Page, r: number, deg: number) {
    const p = await at(page, r, deg);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.up();
  }

  test('press, aim with the magnifier, release to place a dart; positions are saved', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    await page.getByRole('button', { name: 'Switch to the dartboard' }).click();
    await expect(page.getByTestId('board')).toBeVisible();
    const slots = page.getByLabel('This visit');

    // Aim at S1 first, slide to T20, and release there: the magnifier names what you would hit.
    const start = await at(page, 130, 18);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await expect(page.getByText('S1 · 1')).toBeVisible();
    const t20 = await at(page, 103, 0);
    await page.mouse.move(t20.x, t20.y, { steps: 4 });
    await expect(page.getByText('T20 · 60')).toBeVisible();
    // The magnifier is above the finger (over the score if need be), not under it.
    const lens = await page.getByText('T20 · 60').locator('..').boundingBox();
    expect((lens?.y ?? 0) + (lens?.height ?? 0)).toBeLessThan(t20.y - 20);
    await page.mouse.up();
    await expect(slots).toContainText('T20');
    await expect(page.getByText('T20 · 60')).toHaveCount(0); // the magnifier goes away on release
    await expect(page.getByTestId('active-score')).toHaveText('441');

    // Bull, then outside the board (a miss).
    await tap(page, 0, 0);
    await expect(slots).toContainText('BULL');
    await tap(page, 190, 90);
    await expect(slots).toContainText('M');
    await expect(page.getByText('Visit done:')).toBeVisible();
    await expect(page.getByTestId('board')).toHaveAttribute('data-locked', 'true');

    // The positions were saved with the darts.
    const saved = await page.evaluate(
      () =>
        new Promise<{ segment: number; multiplier: number; x?: number; y?: number }[]>((resolve) => {
          const open = indexedDB.open('dart');
          open.onsuccess = () => {
            const all = open.result.transaction('events', 'readonly').objectStore('events').getAll();
            all.onsuccess = () => {
              const rows = all.result as {
                event: { kind: string; dart?: { segment: number; multiplier: number; x?: number; y?: number } };
              }[];
              resolve(rows.filter((r) => r.event.kind === 'dart').map((r) => r.event.dart!));
              open.result.close();
            };
          };
        }),
    );
    expect(saved).toHaveLength(3);
    expect(saved[0]).toMatchObject({ segment: 20, multiplier: 3 });
    expect(Math.hypot(saved[0]!.x!, saved[0]!.y!)).toBeGreaterThan(99);
    expect(Math.hypot(saved[0]!.x!, saved[0]!.y!)).toBeLessThan(107);
    expect(saved[0]!.y!).toBeGreaterThan(0); // y is up, and 20 is at the top
    expect(saved[1]).toMatchObject({ segment: 25, multiplier: 2 });
    expect(saved[2]).toMatchObject({ multiplier: 0 });

    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByTestId('active-score')).toHaveText('391'); // 501 - 60 - 50
    // Back to the number grid.
    await page.getByRole('button', { name: 'Switch to the number grid' }).click();
    await expect(page.getByRole('button', { name: 'Single 20' })).toBeVisible();

    // The match report shows where the darts landed.
    await page.getByRole('button', { name: 'Leave game' }).click();
    await page.getByRole('link', { name: 'Stats' }).click();
    await page.getByRole('link', { name: 'Matches' }).click();
    await page.getByRole('link', { name: /Alex/ }).click();
    await expect(page.getByTestId('heatmap')).toBeVisible();
    await expect(page.getByTestId('heatmap-count')).toContainText('3 darts with a position');
  });

  test('the board outlines the dart the checkout route needs', async ({ page }) => {
    await startMatch(page, ['Alex']);
    await useDarts(page);
    await page.getByRole('button', { name: 'Switch to the dartboard' }).click();
    const submit = page.getByRole('button', { name: 'Submit visit' });
    for (const left of ['321', '141']) {
      for (let i = 0; i < 3; i++) {
        await tap(page, 103, 0);
        // Wait for each dart to register before the next, as a person would.
        await expect(page.locator('[aria-label="This visit"] > div').nth(i)).toContainText('T20');
      }
      await expect(page.getByText('Visit done:')).toBeVisible();
      await submit.click();
      // The total already shows while the visit waits for Submit, so wait for the next visit to be empty.
      await expect(page.locator('[aria-label="This visit"] > div').first()).toContainText('Dart 1');
      await expect(page.getByTestId('active-score')).toHaveText(left);
    }
    // 141 is T20 T19 D12: the treble 20 is outlined.
    await expect(page.locator('[data-testid="board"] path[stroke-width="3"]')).toHaveCount(1);
  });
});

test.describe('your data', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

  test('save a backup file, import it on a second device, export a CSV, delete everything', async ({
    page,
    browser,
  }) => {
    await startMatch(page, ['Alex', 'Sam']);
    await useKeypad(page);
    await visit(page, 100);
    await visit(page, 60);
    await page.getByRole('button', { name: 'Leave game' }).click();

    await page.goto('./#/more');
    const download = page.waitForEvent('download');
    await page
      .getByRole('button', { name: /backup file/ })
      .first()
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^dart-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const path = await file.path();

    const csvDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download every visit (CSV)' }).click();
    const csv = await csvDownload;
    expect(csv.suggestedFilename()).toMatch(/\.csv$/);
    const { readFile } = await import('node:fs/promises');
    const csvText = await readFile(await csv.path(), 'utf8');
    expect(csvText.split('\r\n').filter(Boolean)).toHaveLength(3);

    // A second device imports the file.
    const ctx2 = await browser.newContext();
    const second = await ctx2.newPage();
    await second.goto('./#/more');
    await second.getByLabel('Backup file to import').setInputFiles(path);
    const ask = second.getByRole('dialog', { name: 'Import this backup?' });
    await expect(ask).toContainText('1 match');
    await ask.getByRole('button', { name: 'Import' }).click();
    await expect(second.getByRole('status').filter({ hasText: 'Imported' })).toContainText('Imported 1 match');
    await second.goto('./');
    await expect(second.getByRole('link', { name: /Resume X01/ })).toContainText('Alex 401 · Sam 441');
    // Importing a non-backup file is refused.
    await second.goto('./#/more');
    await second
      .getByLabel('Backup file to import')
      .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
    await expect(second.getByRole('alert')).toContainText("isn't a DART backup");
    await ctx2.close();

    // Delete everything, only after typing DELETE.
    await page.getByRole('button', { name: 'Delete all data…' }).click();
    const del = page.getByRole('dialog', { name: 'Delete all data?' });
    await expect(del.getByRole('button', { name: 'Delete everything' })).toBeDisabled();
    await del.getByLabel('Type DELETE to confirm').fill('delete');
    await expect(del.getByRole('button', { name: 'Delete everything' })).toBeDisabled();
    await del.getByLabel('Type DELETE to confirm').fill('DELETE');
    await del.getByRole('button', { name: 'Delete everything' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'deleted' })).toBeVisible();
    await page.goto('./');
    await expect(page.getByRole('link', { name: /Resume X01/ })).toHaveCount(0);
  });

  test('Home reminds you to back up once a match is finished, until you do', async ({ page }) => {
    await page.goto('./#/play/x01');
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill('Alex');
    await page.getByRole('button', { name: 'Guest, this game' }).click();
    await page.getByRole('button', { name: 'Custom' }).click();
    await page.getByLabel(/Custom score/).fill('101');
    await page.getByRole('button', { name: 'Fewer legs' }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await useKeypad(page);
    await visit(page, 60);
    await checkout(page, 41, 2, 1);
    await page.getByRole('button', { name: 'Home' }).click();
    const reminder = page.getByRole('region', { name: 'Backup reminder' });
    await expect(reminder).toContainText('never saved a backup');
    await reminder.getByRole('button', { name: 'Remind me later' }).click();
    await expect(reminder).toHaveCount(0);
  });
});
