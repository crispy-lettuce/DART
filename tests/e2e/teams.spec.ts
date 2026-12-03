import { type Page, expect, test } from '@playwright/test';

async function addGuests(page: Page, names: string[]) {
  for (const n of names) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
}

async function typeTotal(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
}

test.describe('teams', () => {
  test('X01 in two teams: members take turns, each with their own figures', async ({ page }) => {
    await page.goto('./#/play?game=x01');
    await addGuests(page, ['Ann', 'Ben', 'Cat', 'Dan']);
    await page.getByRole('group', { name: 'Single players or teams' }).getByText('Teams').click();
    // Players go into teams 1 and 2 in turn: Ann and Cat, Ben and Dan.
    await expect(page.getByLabel('Team for Ann')).toHaveValue('1');
    await expect(page.getByLabel('Team for Ben')).toHaveValue('2');
    await expect(page.getByLabel('Team for Cat')).toHaveValue('1');
    await page.getByRole('group', { name: 'First to throw' }).getByText('Team 1').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page).toHaveURL(/#\/game\//);

    await expect(page.getByLabel('Ann & Cat, throwing now')).toBeVisible();
    await expect(page.getByTestId('team-thrower')).toHaveText('Ann to throw');
    await typeTotal(page, 60);
    await expect(page.getByLabel('Ben & Dan, throwing now')).toBeVisible();
    await expect(page.getByTestId('team-thrower')).toHaveText('Ben to throw');
    await typeTotal(page, 45);
    await expect(page.getByTestId('team-thrower')).toHaveText('Cat to throw');
    await typeTotal(page, 100);

    // Team figures, then each person's own.
    await page.getByRole('button', { name: 'Match stats' }).click();
    const each = page.getByRole('table', { name: 'Each player' });
    await expect(each).toBeVisible();
    await expect(each.getByRole('row', { name: /3-dart average/ })).toContainText('60.00');
    await expect(each.getByRole('row', { name: /3-dart average/ })).toContainText('100.00');
  });

  test('teams need two teams and no DartBot; one team or a bot says why', async ({ page }) => {
    await page.goto('./#/play?game=cricket');
    await addGuests(page, ['Ann', 'Ben']);
    await page.getByRole('group', { name: 'Single players or teams' }).getByText('Teams').click();
    await page.getByLabel('Team for Ben').selectOption('1');
    await expect(page.getByRole('alert')).toContainText('at least two teams');
    await expect(page.getByRole('button', { name: /^Start/ })).toBeDisabled();
    await page.getByLabel('Team for Ben').selectOption('2');
    await expect(page.getByRole('button', { name: /^Start/ })).toBeEnabled();
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByRole('button', { name: 'DartBot', exact: true }).click();
    await page.getByRole('button', { name: 'Add DartBot 8' }).click();
    await expect(page.getByRole('alert')).toContainText("DartBot can't play in a team");
    await expect(page.getByRole('button', { name: /^Start/ })).toBeDisabled();
    await page.getByRole('group', { name: 'Single players or teams' }).getByText('Single players').click();
    await expect(page.getByRole('button', { name: /^Start/ })).toBeEnabled();
  });

  test('Cricket in teams shows who throws next', async ({ page }) => {
    await page.goto('./#/play?game=cricket');
    await addGuests(page, ['Ann', 'Ben', 'Cat']);
    await page.getByRole('group', { name: 'Single players or teams' }).getByText('Teams').click();
    await page.getByRole('group', { name: 'First to throw' }).getByText('Team 1').click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByLabel('Ann & Cat, throwing now')).toBeVisible();
    await expect(page.getByTestId('team-thrower')).toHaveText('Ann to throw');
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByLabel('Ben, throwing now')).toBeVisible();
  });
});
