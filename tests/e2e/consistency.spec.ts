import { expect, test } from '@playwright/test';

// Stage 3 of docs/MODERNIST.md: the small consistencies.

test('Join on Remote stays tappable and says what is missing', async ({ page }) => {
  await page.goto('./#/remote');
  const join = page.getByRole('button', { name: 'Join', exact: true });
  await expect(join).toBeEnabled();
  await join.click();
  await expect(page.getByRole('alert')).toHaveText('Type the 6-letter code first.');
  await page.getByLabel('Match code').fill('K7QM2X');
  await join.click();
  await expect(page.getByRole('alert')).toHaveText('Type your name first.');
});

test('segmented choices are in capitals, like buttons', async ({ page }) => {
  await page.goto('./#/play');
  const segment = page.getByRole('button', { name: 'Single players' });
  await expect(segment).toHaveCSS('text-transform', 'uppercase');
  await expect(page.getByRole('button', { name: '+ Add player or guest' })).toHaveCSS('text-transform', 'uppercase');
});
