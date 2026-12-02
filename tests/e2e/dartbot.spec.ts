import { type Page, expect, test } from '@playwright/test';

/** Adds a guest, then opens the DartBot sheet. */
async function addGuestAndOpenBot(page: Page, name: string) {
  await page.goto('./#/play');
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill(name);
  await page.getByRole('button', { name: 'Guest, this game' }).click();
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByRole('button', { name: 'DartBot', exact: true }).click();
}

async function typeTotal(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
}

test.describe('DartBot', () => {
  test('pick a level, play a visit, and DartBot answers dart by dart', async ({ page }) => {
    await addGuestAndOpenBot(page, 'Alex');

    // The sheet shows what a level means.
    await expect(page.getByTestId('bot-level')).toHaveText('8');
    await expect(page.getByTestId('bot-preview')).toContainText('Averages about 53');
    await page.getByLabel('Level', { exact: true }).fill('20');
    await expect(page.getByTestId('bot-level')).toHaveText('20');
    await expect(page.getByTestId('bot-preview')).toContainText('Averages about 110');
    await page.getByRole('button', { name: 'Add DartBot 20' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'DartBot 20' })).toContainText('bot');

    await page.getByRole('group', { name: 'First to throw' }).getByText('Alex').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page).toHaveURL(/#\/game\//);

    // Alex scores 60; then the bot throws on its own, with a board and a way to skip.
    await expect(page.getByLabel('Alex, throwing now')).toBeVisible();
    await typeTotal(page, 60);
    await expect(page.getByTestId('bot-turn')).toContainText('DartBot 20 is throwing');
    await expect(page.getByTestId('bot-turn').getByLabel('This visit')).toBeVisible();
    await page.getByRole('button', { name: 'Skip' }).click();

    // Three darts later it is Alex's turn again, and the bot has scored (a level 20 bot rarely misses 60).
    await expect(page.getByLabel('Alex, throwing now')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('bot-turn')).toHaveCount(0);
    // The bot's visit is in the match: both players show in the stats with a three-dart average.
    await page.getByRole('button', { name: 'Match stats' }).click();
    const stats = page.getByRole('dialog');
    await expect(stats).toContainText('DartBot 20');
    await expect(stats.getByRole('row', { name: /average/i }).first()).not.toContainText('–');
  });

  test('a custom bot is named by its settings', async ({ page }) => {
    await addGuestAndOpenBot(page, 'Alex');
    await page.getByRole('group', { name: 'DartBot type' }).getByText('Custom').click();
    await page.getByLabel('Average', { exact: true }).fill('65');
    await page.getByRole('group', { name: 'Checkout' }).getByText('Set it').click();
    await page.getByLabel('Checkout percentage').fill('30');
    await page.getByRole('button', { name: 'Add DartBot 65 avg · 30% finish' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'DartBot 65 avg · 30% finish' })).toBeVisible();
  });

  test('DartBot is offered only for X01', async ({ page }) => {
    await addGuestAndOpenBot(page, 'Alex');
    await page.getByRole('button', { name: 'Add DartBot 8' }).click();
    await page.getByRole('group', { name: 'Game' }).getByText('Cricket').click();
    await expect(page.getByRole('alert')).toContainText('DartBot plays X01 for now');
    await expect(page.getByRole('button', { name: /^Start/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Remove DartBot 8' }).click();
    await expect(page.getByRole('button', { name: /^Start/ })).toBeEnabled();
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await expect(page.getByRole('button', { name: 'DartBot', exact: true })).toHaveCount(0);
  });
});
