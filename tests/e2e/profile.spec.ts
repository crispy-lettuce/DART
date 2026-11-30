import { type Page, expect, test } from '@playwright/test';

async function savePlayer(page: Page, name: string) {
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: '+ Add player' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

test('a profile adds up finished matches for each saved player', async ({ page }) => {
  await savePlayer(page, 'Alex');
  await savePlayer(page, 'Sam');

  // A one-double Doubles training game between the two saved players.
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
  await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();

  // Alex hits D5; Sam misses three; the round is complete, so Alex wins.
  await page.getByRole('button', { name: 'Double', exact: true }).click();
  await page.getByRole('button', { name: 'Double 5', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByLabel('Sam, throwing now')).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();

  // Alex's profile.
  await page.goto('./#/more/players');
  await page.getByRole('link', { name: 'Profile of Alex' }).click();
  await expect(page.getByRole('heading', { name: 'Alex', level: 1 })).toBeVisible();
  await expect(page.getByTestId('matches')).toHaveText('1');
  await expect(page.getByTestId('wins')).toHaveText('1');
  await expect(page.getByTestId('losses')).toHaveText('0');
  await expect(page.getByTestId('winrate')).toHaveText('100%');
  const doubles = page.getByRole('table', { name: 'Doubles training statistics' });
  await expect(doubles.getByRole('row', { name: /Fewest darts to finish/ })).toContainText('1 dart');
  await expect(page.getByRole('row', { name: /Sam/ })).toContainText('1');
  await expect(page.getByRole('link', { name: /Alex v Sam/ })).toContainText('Won');

  // Sam's profile shows the loss.
  await page.goto('./#/more/players');
  await page.getByRole('link', { name: 'Profile of Sam' }).click();
  await expect(page.getByTestId('losses')).toHaveText('1');
  await expect(page.getByTestId('winrate')).toHaveText('0%');
  // Sam never finished, so there is no fewest-darts figure.
  await expect(
    page.getByRole('table', { name: 'Doubles training statistics' }).getByRole('row', { name: /Fewest/ }),
  ).toContainText('–');

  // The match was just played, so it is inside the shortest period too.
  await page.getByRole('group', { name: 'Period' }).getByText('Past 30 days').click();
  await expect(page.getByTestId('matches')).toHaveText('1');
});

test('a player with no finished matches has an empty profile', async ({ page }) => {
  await savePlayer(page, 'Robin');
  await page.getByRole('link', { name: 'Profile of Robin' }).click();
  await expect(page.getByText('No finished matches yet.')).toBeVisible();
  await expect(page.getByText(/Guests don.t get a profile/)).toBeVisible();
  await page.goto('./#/more/players/not-a-player');
  await expect(page.getByText(/isn.t on this device/)).toBeVisible();
});
