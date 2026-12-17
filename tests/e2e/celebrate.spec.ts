import { type Page, expect, test } from '@playwright/test';

/** Celebrations start off in a test browser (docs/CELEBRATIONS.md): turn them on in Settings. */
async function turnOn(page: Page, notable = true) {
  await page.goto('./#/more');
  await page.getByRole('switch', { name: /^Leg and match celebrations/ }).click();
  await expect(page.getByRole('switch', { name: /^Leg and match celebrations/ })).toBeChecked();
  if (notable) {
    await page.getByRole('switch', { name: /^Notable shots/ }).click();
    await expect(page.getByRole('switch', { name: /^Notable shots/ })).toBeChecked();
  }
}

async function startSolo(page: Page, legs = 1, opts: { start?: string; save?: boolean } = {}) {
  await page.goto('./#/play/x01');
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill('Alex');
  await page.getByRole('button', { name: opts.save ? 'Save player' : 'Guest, this game' }).click();
  await page
    .getByRole('group', { name: 'Start score' })
    .getByText(opts.start ?? '301', { exact: true })
    .click();
  const value = page.getByRole('group', { name: 'legs format' }).locator('..').getByText(/^\d+$/);
  while (Number(await value.innerText()) < legs) await page.getByRole('button', { name: 'More legs' }).click();
  while (Number(await value.innerText()) > legs) await page.getByRole('button', { name: 'Fewer legs' }).click();
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/game\//);
  await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
}

async function useKeypad(page: Page) {
  const toKeypad = page.getByRole('button', { name: 'Switch to visit total entry' });
  if (await toKeypad.isVisible()) await toKeypad.click();
}

async function useDarts(page: Page) {
  const toDarts = page.getByRole('button', { name: 'Switch to dart-by-dart entry' });
  if (await toDarts.isVisible()) await toDarts.click();
}

async function typeTotal(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  const ask = page.getByRole('dialog', { name: 'Darts at a double?' });
  if (await ask.isVisible().catch(() => false)) await ask.getByRole('button', { name: '0', exact: true }).click();
}

async function checkout(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await page.getByRole('dialog', { name: 'Game shot?' }).getByRole('button', { name: 'Yes, game shot' }).click();
  const sheet = page.getByRole('dialog', { name: 'Game shot' });
  await sheet.getByRole('group', { name: 'Darts used' }).getByRole('button', { name: '3' }).click();
  await sheet.getByRole('group', { name: 'Darts at a double' }).getByRole('button', { name: '1' }).click();
  await sheet.getByRole('button', { name: 'Confirm' }).click();
}

async function dart(page: Page, label: string) {
  if (label === 'M') return void (await page.getByRole('button', { name: 'Miss', exact: true }).click());
  const ring = label[0] === 'T' ? 'Treble' : label[0] === 'D' ? 'Double' : 'Single';
  const n = label.replace(/^[SDT]/, '');
  if (ring !== 'Single') await page.getByRole('button', { name: ring, exact: true }).click();
  await page.getByRole('button', { name: `${ring} ${n}`, exact: true }).click();
}

async function darts(page: Page, labels: string[], submit = true) {
  for (const d of labels) await dart(page, d);
  if (submit) await page.getByRole('button', { name: 'Submit visit' }).click();
}

const celebration = (page: Page) => page.getByTestId('celebration');

test.describe('celebrations', () => {
  test('a 180 rolls up and closes by itself; a leg and the match wait for a tap', async ({ page }) => {
    await turnOn(page);
    await startSolo(page, 3);
    await useKeypad(page);

    await typeTotal(page, 180);
    await expect(page.getByRole('status', { name: /^One hundred and eighty/ })).toBeVisible();
    await expect(celebration(page)).toContainText('Maximum');
    await expect(celebration(page)).toBeHidden({ timeout: 5000 });

    await checkout(page, 121);
    const leg = page.getByRole('dialog', { name: 'Leg won by Alex' });
    await expect(leg).toContainText('LEG WON');
    await expect(leg).toContainText('Checked out 121 in 6 darts');
    await page.waitForTimeout(2500);
    await expect(leg).toBeVisible();
    await leg.getByRole('button', { name: 'Continue' }).click();
    await expect(leg).toBeHidden();
    await page.getByRole('button', { name: /^Next leg/ }).click();

    // A tap closes a notable shot early.
    await typeTotal(page, 180);
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(celebration(page)).toBeHidden();

    await checkout(page, 121);
    const match = page.getByRole('dialog', { name: 'Alex wins the match', exact: true });
    await expect(match).toContainText('Leg 1');
    await expect(match).toContainText('Leg 2');
    await match.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible();
  });

  test('dart by dart: a bullseye, then three misses; with Reduce Motion they still show and close', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await turnOn(page);
    await startSolo(page);
    await useDarts(page);

    await page.getByRole('button', { name: 'Bull, 50' }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByRole('status', { name: 'Bullseye, Alex' })).toBeVisible();
    await expect(celebration(page)).toBeHidden({ timeout: 5000 });

    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByRole('status', { name: 'Three misses, Alex' })).toBeVisible();
    await page.keyboard.press('Space');
    await expect(celebration(page)).toBeHidden();
  });

  test('off by default in a test browser', async ({ page }) => {
    await startSolo(page);
    await useKeypad(page);
    await typeTotal(page, 180);
    await expect(celebration(page)).toHaveCount(0);
  });

  test('dart by dart: a bust stamps and closes by itself; a nine-darter has its own splash', async ({ page }) => {
    await turnOn(page);
    await startSolo(page, 1, { start: '501' });
    await useDarts(page);

    await darts(page, ['T20', 'T20', 'T20']);
    await page.getByRole('button', { name: 'Close' }).click();
    await darts(page, ['T20', 'T20', 'T20']);
    await page.getByRole('button', { name: 'Close' }).click();

    // T20 T20 T19 goes below zero from 141: a bust.
    await darts(page, ['T20', 'T20', 'T19']);
    await expect(page.getByRole('status', { name: 'Bust. Alex stays on 141' })).toBeVisible();
    await expect(celebration(page)).toContainText('BUST');
    await expect(celebration(page)).toBeHidden({ timeout: 4000 });
    // Undo the bust's three darts: back on 141 for the nine-dart finish.
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(celebration(page)).toHaveCount(0);

    await darts(page, ['T20', 'T19', 'D12'], false);
    await page.getByRole('button', { name: 'Yes, game shot' }).click();
    const nine = page.getByRole('dialog', { name: 'Nine-darter. Alex takes the leg in nine darts' });
    await expect(nine).toContainText('NINE');
    await expect(nine).toContainText('D12');
    await nine.getByRole('button', { name: 'Continue' }).click();
    // The deciding leg's own splash comes first, then the match.
    const match = page.getByRole('dialog', { name: 'Alex wins the match', exact: true });
    await match.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible();
  });

  test('a personal best gets a ribbon on the leg splash', async ({ page }) => {
    await turnOn(page, false);
    await startSolo(page, 1, { save: true });
    await useKeypad(page);
    // First match: 100, 100, then 101 out in nine darts.
    await typeTotal(page, 100);
    await typeTotal(page, 100);
    await checkout(page, 101);
    await page
      .getByRole('dialog', { name: 'Alex wins the match', exact: true })
      .getByRole('button', { name: 'Continue' })
      .click();
    await page.getByRole('button', { name: 'Rematch' }).click();

    // Rematch: 180 then 121 out in six darts beats both.
    await useKeypad(page);
    await typeTotal(page, 180);
    await checkout(page, 121);
    const leg = page.getByRole('dialog', { name: /^Leg won by Alex\. Personal best/ });
    await expect(leg).toContainText('Highest checkout');
    await expect(leg).toContainText('was 101');
    await expect(leg).toContainText('Best 301 leg');
    await expect(leg).toContainText('6 darts');
    await leg.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('dialog', { name: 'Alex wins the match', exact: true })).toBeVisible();
  });

  test('Cricket: nine marks with a white horse', async ({ page }) => {
    await turnOn(page);
    await page.goto('./#/play/cricket');
    for (const n of ['Alex', 'Sam']) {
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByLabel('New name').fill(n);
      await page.getByRole('button', { name: 'Guest, this game' }).click();
    }
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByRole('table', { name: 'Marks' })).toBeVisible();
    for (const d of ['Treble 20', 'Treble 19', 'Treble 18'])
      await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    const moment = page.getByRole('status', { name: 'Nine marks, Alex. A white horse' });
    await expect(moment).toBeVisible();
    await expect(moment).toContainText('A white horse');
    await expect(celebration(page)).toBeHidden({ timeout: 5000 });
  });

  test('Killer: a new Killer floods the screen', async ({ page }) => {
    await turnOn(page);
    await page.goto('./#/play/killer');
    for (const n of ['Alex', 'Sam']) {
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByLabel('New name').fill(n);
      await page.getByRole('button', { name: 'Guest, this game' }).click();
    }
    await page.getByRole('group', { name: 'Numbers' }).getByText('Choose').click();
    await page.getByRole('combobox', { name: 'Number for Alex' }).selectOption('14');
    await page.getByRole('combobox', { name: 'Number for Sam' }).selectOption('6');
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
    await darts(page, ['M', 'D14', 'M']);
    const moment = page.getByRole('status', { name: 'Alex is a Killer' });
    await expect(moment).toContainText('KILLER');
    await expect(moment).toContainText('Alex hits D14');
    await expect(celebration(page)).toBeHidden({ timeout: 5000 });
  });
});
