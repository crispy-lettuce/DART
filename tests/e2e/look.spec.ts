import { expect, test } from '@playwright/test';

const font = (page: import('@playwright/test').Page) => page.evaluate(() => getComputedStyle(document.body).fontFamily);

test('Classic is the look until Modernist is chosen in More', async ({ page }) => {
  await page.goto('./#/more');
  await expect(page.locator('html')).not.toHaveAttribute('data-look');
  expect(await font(page)).toMatch(/^"?Inter Tight/);
  await expect(page.getByRole('group', { name: 'Look' }).getByRole('button', { name: 'Classic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('Modernist changes the typeface, colours and control borders, and is there from the first paint', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./#/more');
  await page.getByRole('group', { name: 'Look' }).getByRole('button', { name: 'Modernist' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'modernist');
  expect(await font(page)).toMatch(/^"?Archivo/);
  const players = page.getByRole('link', { name: 'Players' });
  await expect(players).toHaveCSS('border-top-width', '1px');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(243, 242, 242)');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#F3F2F2');

  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      (window as unknown as { lookAtLoad?: string }).lookAtLoad = document.documentElement.dataset.look ?? 'none';
    });
  });
  await page.reload();
  expect(await page.evaluate(() => (window as unknown as { lookAtLoad?: string }).lookAtLoad)).toBe('modernist');

  // Night takes the deeper red behind paper words (a DART exception).
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Night' }).click();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(22, 21, 20)');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-accent'))).toBe(
    '#c42a12',
  );

  // Back to Classic, and the copy for the first paint is cleared.
  await page.getByRole('group', { name: 'Look' }).getByRole('button', { name: 'Classic' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-look');
  await expect(players).toHaveCSS('border-top-width', '2px');
  expect(await page.evaluate(() => localStorage.getItem('dart.look'))).toBeNull();
});
