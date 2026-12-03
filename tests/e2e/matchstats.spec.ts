import { expect, test } from '@playwright/test';

test('the match stats screen has Summary, Heatmap and Score bands pages', async ({ page }) => {
  await page.goto('./#/play?game=x01');
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill('Alex');
  await page.getByRole('button', { name: 'Guest, this game' }).click();
  await page.getByRole('button', { name: /^Start/ }).click();
  for (const total of [180, 85, 140]) {
    for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
  }
  await page.getByRole('button', { name: 'Match stats' }).click();
  const sheet = page.getByRole('dialog', { name: 'Match stats' });
  await expect(sheet).toContainText('Best of 3 legs · Straight in · Double out');
  await expect(sheet.getByRole('row', { name: /3-dart average/ })).toContainText('135.00');

  await sheet.getByRole('group', { name: 'Stats page' }).getByText('Score bands').click();
  const bands = sheet.getByRole('table', { name: 'Score bands' });
  await expect(bands.getByRole('row', { name: /^180/ })).toContainText('1');
  await expect(bands.getByRole('row', { name: /^140–159/ })).toContainText('1');
  await expect(bands.getByRole('row', { name: /^80–99/ })).toContainText('1');
  await expect(bands.getByRole('row', { name: /^160–179/ })).toContainText('0');

  await sheet.getByRole('group', { name: 'Stats page' }).getByText('Heatmap').click();
  await expect(sheet.getByTestId('no-heatmap')).toBeVisible(); // typed visits have no positions
});
