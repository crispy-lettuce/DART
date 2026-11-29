import { type Page, expect, test } from '@playwright/test';

/** Adds guests at setup and starts the match. */
async function startMatch(page: Page, names: string[], opts: { legs?: number; starter?: 'Random' | 'Bull-up' } = {}) {
  await page.goto('./#/play');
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
  await page.goto('./#/play');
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
