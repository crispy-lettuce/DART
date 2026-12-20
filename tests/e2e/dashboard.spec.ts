import { type Page, expect, test } from '@playwright/test';

async function savePlayer(page: Page, name: string) {
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: '+ Add player' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

/** One Doubles training match between Alex and Sam: Alex hits D5 and Sam misses, so Alex wins. */
async function playAlexVsSam(page: Page, again = false) {
  await page.goto('./#/play/practice/doubles');
  // The second match remembers the players and the single double (D5) chosen for the first.
  if (!again) {
    for (const n of ['Alex', 'Sam']) {
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByRole('button', { name: new RegExp(`^${n}`) }).click();
    }
    await page.getByRole('group', { name: 'Doubles' }).getByText('Choose').click();
    for (let n = 1; n <= 20; n++)
      if (n !== 5) await page.getByRole('button', { name: `Double ${n}`, exact: true }).click();
    await page.getByRole('button', { name: 'Bull', exact: true }).click();
  }
  await page.getByRole('button', { name: /^Start/ }).click();
  await page.getByRole('button', { name: 'Double', exact: true }).click();
  await page.getByRole('button', { name: 'Double 5', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();
}

const pages = (page: Page) => page.getByRole('navigation', { name: 'Stats pages' });

test.describe('stats dashboard', () => {
  test('with no matches it says so, and the four pages are linked', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await page.goto('./#/stats');
    await expect(page.getByText('No finished matches yet')).toBeVisible();
    for (const name of ['Dashboard', 'Records', 'Matches', 'Compare']) {
      await expect(pages(page).getByRole('link', { name })).toBeVisible();
    }
    await expect(pages(page).getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page');
    await pages(page).getByRole('link', { name: 'Records' }).click();
    await expect(page.getByTestId('no-records')).toBeVisible();
    await pages(page).getByRole('link', { name: 'Matches' }).click();
    await expect(page.getByText('No matches yet')).toBeVisible();
  });

  test('two matches: results, a trend chart you can read as a table, statistics and records', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);
    await playAlexVsSam(page, true);

    await page.goto('./#/stats');
    await expect(page.getByRole('combobox', { name: 'Player' }).locator('option:checked')).toHaveText('Alex');
    await expect(page.getByRole('combobox', { name: 'Game' }).locator('option:checked')).toHaveText('Doubles training');
    await expect(page.getByTestId('record')).toContainText('Won 2');
    await expect(page.getByTestId('record')).toContainText('Lost 0');
    await expect(page.getByTestId('period-label')).toContainText(/\d{4}/);
    // Nothing before the first match, so the earlier-month arrow is off and the later one too.
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled();

    // The chart starts on the first statistic; the eye switches it.
    const stats = page.getByRole('region', { name: 'Statistics' });
    await expect(stats.getByText('Fewest darts to finish')).toBeVisible();
    await expect(page.getByTestId('chart-readout')).toContainText('Open match');
    await stats.getByRole('button', { name: 'Show Hit rate (doubles) on the chart' }).click();
    await expect(
      page.getByRole('region', { name: 'Trend' }).getByRole('heading', { name: 'Hit rate (doubles)' }),
    ).toBeVisible();
    await expect(stats.getByRole('button', { name: 'Show Hit rate (doubles) on the chart' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // The same figures as a table, one row per match.
    await page.getByRole('button', { name: 'Show as table' }).click();
    await expect(page.getByRole('region', { name: 'Trend' }).getByRole('table').getByRole('row')).toHaveCount(3); // header + 2 matches
    await page.getByRole('button', { name: 'Hide table' }).click();

    // Head to head links to the comparison.
    await page.getByRole('link', { name: /Sam: won 2, lost 0/ }).click();
    await expect(page.getByRole('heading', { name: 'Compare players', level: 1 })).toBeVisible();

    // Records link to the match.
    await page.goto('./#/stats/records');
    await expect(page.getByRole('region', { name: 'Doubles training' })).toContainText('Fewest darts to finish');
    await page.getByRole('region', { name: 'Doubles training' }).getByRole('link').first().click();
    await expect(page.getByRole('heading', { name: /Alex/ }).first()).toBeVisible();
    // The match report gives hits, darts and the percentage for each double (Alex hit D5 with their one dart).
    await expect(page.getByRole('row', { name: /^D5/ })).toContainText('1/1 · 100%');
    await expect(page.getByRole('row', { name: /^D5/ })).toContainText('0/3 · 0%');
  });

  test('periods: all time, a custom range with nothing in it, and another player', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);

    await page.goto('./#/stats');
    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All time' }).click();
    await expect(page.getByTestId('record')).toContainText('Won 1');

    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'Dates' }).click();
    await page.getByLabel('From', { exact: true }).fill('2020-01-01');
    await page.getByLabel('To', { exact: true }).fill('2020-01-31');
    await expect(page.getByTestId('empty-period')).toBeVisible();

    await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All time' }).click();
    await expect(page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'All time' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('combobox', { name: 'Player' }).selectOption({ label: 'Sam' });
    await expect(page.getByTestId('record')).toContainText('Lost 1');
  });
});

// The ticks change the address, so the box settles a moment after the click: click, then wait for it.
async function tick(page: Page, name: string) {
  await page.getByRole('checkbox', { name }).click();
  await expect(page.getByRole('checkbox', { name })).toBeChecked();
}
async function untick(page: Page, name: string) {
  await page.getByRole('checkbox', { name }).click();
  await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
}

test.describe('stats dashboard: more than one player', () => {
  test('other players can be drawn on the chart, each with a key, and shown in the table', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);
    await playAlexVsSam(page, true);

    await page.goto('./#/stats');
    // One player: the readout is a single line and there is no key.
    await expect(page.getByRole('list', { name: 'Players on the chart' })).toHaveCount(0);
    // Hit rate by double: Alex hit D5 with their one dart (100%).
    const rates = page.getByRole('region', { name: 'Hit rate by number' });
    await expect(rates).toContainText('D5');
    await expect(rates).toContainText('100%');
    await tick(page, 'Sam');
    await expect(page).toHaveURL(/c=/);
    // Side by side: Sam missed D5 with every dart (0%).
    await expect(rates.getByTestId('number-rate')).toHaveCount(2);
    await expect(rates).toContainText('0%');

    const key = page.getByRole('list', { name: 'Players on the chart' });
    await expect(key).toContainText('Alex');
    await expect(key).toContainText('Sam');
    // Each player has their own readout line, and the figures sit side by side in the table.
    await expect(page.getByTestId('chart-readout').getByRole('listitem')).toHaveCount(2);
    await page.getByRole('button', { name: 'Show as table' }).click();
    const header = page.getByRole('region', { name: 'Trend' }).getByRole('table').getByRole('row').first();
    await expect(header).toContainText('Alex');
    await expect(header).toContainText('Sam');
    await expect(page.getByRole('region', { name: 'Trend' }).getByRole('table').getByRole('row')).toHaveCount(3); // header + 2 shared matches

    await untick(page, 'Sam');
    await expect(page.getByRole('list', { name: 'Players on the chart' })).toHaveCount(0);
  });

  test('records can be shown for two more players beside the first, the best marked', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');
    await playAlexVsSam(page);

    await page.goto('./#/stats/records');
    await expect(page.getByTestId('record-line')).toHaveCount(0);
    await tick(page, 'Sam');
    const line = page.getByRole('region', { name: 'Doubles training' }).getByTestId('record-line').first();
    await expect(line).toContainText('Alex');
    await expect(line).toContainText('Sam');
    // Sam missed every dart, so has no finish yet; Alex's is the only figure and so no "best" is claimed.
    await expect(line).toContainText('none yet');
    await untick(page, 'Sam');
    await expect(page.getByTestId('record-line')).toHaveCount(0);
  });
});

test('archived players are hidden from every Stats page, until restored', async ({ page }) => {
  await savePlayer(page, 'Alex');
  await savePlayer(page, 'Sam');
  await savePlayer(page, 'Jo');
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: /Jo/ }).click();
  await page.getByRole('button', { name: 'Archive player' }).click();

  for (const path of ['stats', 'stats/records', 'stats/heatmap']) {
    await page.goto(`./#/${path}`);
    await expect(page.getByRole('combobox', { name: 'Player' }).locator('option')).toHaveText(['Alex', 'Sam']);
    await expect(page.getByRole('combobox', { name: 'Player' })).not.toContainText('Jo');
  }
  await page.goto('./#/stats/records');
  await expect(page.getByRole('checkbox', { name: 'Sam' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /Jo/ })).toHaveCount(0);
  await page.goto('./#/stats/compare');
  await expect(page.getByRole('combobox', { name: 'Player A' })).not.toContainText('Jo');
  await expect(page.getByRole('combobox', { name: 'Player B' })).not.toContainText('Jo');

  // Restoring brings them back.
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: 'Show archived (1)' }).click();
  await page.getByRole('button', { name: /Jo/ }).click();
  await page.getByRole('button', { name: 'Restore player' }).click();
  await page.goto('./#/stats/records');
  await expect(page.getByRole('combobox', { name: 'Player' })).toContainText('Jo');
});
