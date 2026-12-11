import { type Page, expect, test } from '@playwright/test';

// Stage 3 of docs/MODERNIST.md: reversible actions happen at once and offer Undo in a toast.

test.beforeEach(async ({ page }) => {
  await page.goto('./#/play');
  for (const n of ['Alex', 'Sam', 'Jo']) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
});

const seatNames = (page: Page) =>
  page
    .getByRole('list')
    .filter({ has: page.getByRole('button', { name: /^Remove / }) })
    .getByRole('listitem');

test('removing a player from setup can be undone, back in the same place', async ({ page }) => {
  await page.getByRole('button', { name: 'Remove Sam' }).click();
  await expect(seatNames(page)).toHaveCount(2);
  const toast = page.getByRole('status').filter({ hasText: 'Sam removed' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(seatNames(page)).toHaveCount(3);
  await expect(seatNames(page).nth(1)).toContainText('Sam');
  await expect(toast).toHaveCount(0);
});

test('Undo keeps players added after the removal', async ({ page }) => {
  await page.getByRole('button', { name: 'Remove Alex' }).click();
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill('Kim');
  await page.getByRole('button', { name: 'Guest, this game' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(seatNames(page)).toHaveText([/Alex/, /Sam/, /Jo/, /Kim/]);
});

test('the toast goes after about ten seconds, but not while focus is on it', async ({ page }) => {
  await page.clock.install();
  await page.getByRole('button', { name: 'Remove Jo' }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.focus();
  await page.clock.runFor(15_000);
  await expect(undo).toBeVisible();
  await undo.blur();
  await page.clock.runFor(11_000);
  await expect(undo).toHaveCount(0);
});
