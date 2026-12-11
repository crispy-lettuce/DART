import { expect, test } from '@playwright/test';

test('a sheet takes focus, makes the page behind inert, and gives focus back when it closes', async ({ page }) => {
  await page.goto('./#/play');
  const about = page.getByRole('button', { name: 'About start score' });
  await about.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator(':focus')).toHaveCount(1);
  // The tab bar and the rest of the screen can't be reached while it is open.
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveAttribute('inert', '');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(about).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Main' })).not.toHaveAttribute('inert');
});

test('the ? buttons answer a tap just outside their drawn edge, for a 48 px target', async ({ page }) => {
  await page.goto('./#/play');
  const about = page.getByRole('button', { name: 'About start score' });
  const box = await about.boundingBox();
  if (!box) throw new Error('No ? button');
  expect(box.width).toBeLessThan(40);
  await page.mouse.click(box.x - 7, box.y + box.height + 7);
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('Night is on the page before the app starts, so it never flashes Day', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./#/more/display');
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Night' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const w = window as unknown as { themeAtLoad?: string };
      w.themeAtLoad = document.documentElement.dataset.theme ?? 'none';
    });
  });
  await page.reload();
  const atLoad = await page.evaluate(() => (window as unknown as { themeAtLoad?: string }).themeAtLoad);
  expect(atLoad).toBe('night');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#141414');
  // Back to Auto: the copy is cleared, so the next launch follows the phone again.
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Auto' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
  expect(await page.evaluate(() => localStorage.getItem('dart.theme'))).toBeNull();
});
