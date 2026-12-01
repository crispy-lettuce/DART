import { type Page, expect, test } from '@playwright/test';

async function savePlayer(page: Page, name: string) {
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: '+ Add player' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

/** One Doubles training match between Alex and Sam: Alex hits D5 and Sam misses, so Alex wins. */
async function playAlexVsSam(page: Page) {
  await page.goto('./#/play/practice/doubles');
  for (const n of ['Alex', 'Sam']) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByRole('button', { name: new RegExp(`^${n}`) }).click();
  }
  await page.getByRole('group', { name: 'Doubles' }).getByText('Choose').click();
  for (let n = 1; n <= 20; n++)
    if (n !== 5) await page.getByRole('button', { name: `Double ${n}`, exact: true }).click();
  await page.getByRole('button', { name: 'Bull', exact: true }).click();
  await page.getByRole('button', { name: /^Start/ }).click();
  await page.getByRole('button', { name: 'Double', exact: true }).click();
  await page.getByRole('button', { name: 'Double 5', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();
}

test.describe('compare two players', () => {
  test('from the Stats tab: the record against each other, then each one’s figures side by side', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);

    await page.goto('./#/stats');
    await page.getByRole('navigation', { name: 'Stats pages' }).getByRole('link', { name: 'Compare' }).click();
    await expect(page.getByRole('heading', { name: 'Compare players', level: 1 })).toBeVisible();

    // Alex and Sam are picked, as Sam is who Alex last played.
    await expect(page.getByRole('combobox', { name: 'Player A' })).toHaveValue(/.+/);
    await expect(page.getByRole('combobox', { name: 'Player A' }).locator('option:checked')).toHaveText('Alex');
    await expect(page.getByRole('combobox', { name: 'Player B' }).locator('option:checked')).toHaveText('Sam');
    await expect(page.getByTestId('a-wins')).toHaveText('1');
    await expect(page.getByTestId('b-wins')).toHaveText('0');

    // Alex finished the race in one dart, Sam never did, so there is nothing to mark for Sam.
    const table = page.getByRole('table', { name: 'Doubles training comparison' });
    const fewest = table.getByRole('row', { name: /Fewest darts to finish/ });
    await expect(fewest.getByRole('cell').nth(0)).toHaveText('1 dart');
    await expect(fewest.getByRole('cell').nth(1)).toHaveText('–');
    // Nothing is marked better when one side has no figure.
    await expect(fewest.locator('[data-better="true"]')).toHaveCount(0);

    const overall = page.getByRole('table', { name: 'Overall', exact: true });
    await expect(
      overall
        .getByRole('row', { name: /Win rate/ })
        .getByRole('cell')
        .nth(0),
    ).toHaveText('100%');
    await expect(
      overall
        .getByRole('row', { name: /Win rate/ })
        .getByRole('cell')
        .nth(1),
    ).toHaveText('0%');

    // Swapping flips the sides.
    await page.getByRole('button', { name: 'Swap players' }).click();
    await expect(page.getByRole('combobox', { name: 'Player A' }).locator('option:checked')).toHaveText('Sam');
    await expect(page.getByTestId('a-wins')).toHaveText('0');
    await expect(page.getByTestId('b-wins')).toHaveText('1');

    // The choice is in the address, so it can be bookmarked or shared.
    expect(page.url()).toMatch(/stats\/compare\?a=.+&b=.+/);

    // The scope can be narrowed to matches they played against each other.
    const scope = page.getByRole('group', { name: 'Matches counted' });
    await expect(scope.getByRole('button', { name: 'All matches' })).toHaveAttribute('aria-pressed', 'true');
    await scope.getByRole('button', { name: 'Against each other' }).click();
    await expect(scope.getByRole('button', { name: 'Against each other' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(/opposite sides, so the figures are like for like/)).toBeVisible();
    // The one match they played is still counted, and their record against each other is unchanged.
    await expect(page.getByTestId('b-wins')).toHaveText('1');
    await expect(
      overall
        .getByRole('row', { name: /Matches/ })
        .getByRole('cell')
        .nth(0),
    ).toHaveText('1');
  });

  test('from a profile, starting with that player', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);
    await page.goto('./#/more/players');
    await page.getByRole('link', { name: 'Profile of Sam' }).click();
    await page.getByRole('link', { name: 'Compare Sam with…' }).click();
    await expect(page.getByRole('combobox', { name: 'Player A' }).locator('option:checked')).toHaveText('Sam');
    await expect(page.getByRole('combobox', { name: 'Player B' }).locator('option:checked')).toHaveText('Alex');
    await expect(page.getByTestId('b-wins')).toHaveText('1');
  });

  test('a player can be changed, and the same player cannot be chosen twice', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await savePlayer(page, 'Jo');
    await playAlexVsSam(page);
    await page.goto('./#/stats/compare');
    const b = page.getByRole('combobox', { name: 'Player B' });
    await expect(b.locator('option:checked')).toHaveText('Sam');
    // Sam is already player B, so can't also be player A.
    await expect(
      page.getByRole('combobox', { name: 'Player A' }).locator('option', { hasText: 'Sam' }),
    ).toHaveAttribute('disabled', '');
    await b.selectOption({ label: 'Jo' });
    await expect(page.getByText(/haven.t finished a match against each other/)).toBeVisible();
  });

  test('with fewer than two saved players it says what is needed', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await page.goto('./#/stats/compare');
    await expect(page.getByText('You need at least two saved players to compare.')).toBeVisible();
  });
});
