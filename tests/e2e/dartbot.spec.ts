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

  test('Cricket: DartBot closes numbers on its own turn', async ({ page }) => {
    await page.goto('./#/play?game=cricket');
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill('Alex');
    await page.getByRole('button', { name: 'Guest, this game' }).click();
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByRole('button', { name: 'DartBot', exact: true }).click();
    await page.getByLabel('Level', { exact: true }).fill('20');
    await page.getByRole('button', { name: 'Add DartBot 20' }).click();
    await page.getByRole('group', { name: 'First to throw' }).getByText('Alex').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByRole('table', { name: 'Marks' })).toBeVisible();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByTestId('bot-turn')).toContainText('DartBot 20 is throwing');
    await page.getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByLabel('Alex, throwing now')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('bot-turn')).toHaveCount(0);
  });

  for (const [game, title] of [
    ['atc', 'Around the Clock'],
    ['bobs27', "Bob's 27"],
    ['shanghai', 'Shanghai'],
    ['randomcheckout', 'Random Checkout'],
  ] as const) {
    test(`${title}: DartBot takes its turn`, async ({ page }) => {
      await page.goto(`./#/play/practice/${game}`);
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByLabel('New name').fill('Alex');
      await page.getByRole('button', { name: 'Guest, this game' }).click();
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByRole('button', { name: 'DartBot', exact: true }).click();
      await page.getByRole('button', { name: 'Add DartBot 8' }).click();
      await page.getByRole('button', { name: /^Start/ }).click();
      const starter = page.getByRole('dialog').getByRole('button', { name: 'Alex' });
      if (await starter.isVisible().catch(() => false)) await starter.click();
      await expect(page.getByLabel('Alex, throwing now')).toBeVisible();
      // Random Checkout attempts are six darts by default: two visits before the turn passes.
      for (let v = 0; v < (game === 'randomcheckout' ? 2 : 1); v++) {
        for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
        await page.getByRole('button', { name: 'Submit visit' }).click();
      }
      await expect(page.getByTestId('bot-turn')).toContainText('DartBot 8 is throwing');
      await page.getByRole('button', { name: 'Skip' }).click();
      await expect(page.getByTestId('bot-turn')).toHaveCount(0, { timeout: 15_000 });
    });
  }

  test('DartBot is not offered for games it does not play', async ({ page }) => {
    await page.goto('./#/play/practice/doubles');
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await expect(page.getByRole('button', { name: 'Guest, this game' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'DartBot', exact: true })).toHaveCount(0);
    await page.goto('./#/play/killer');
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await expect(page.getByRole('button', { name: 'Guest, this game' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'DartBot', exact: true })).toHaveCount(0);
  });
});
