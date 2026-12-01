import { type Page, expect, test } from '@playwright/test';

async function savePlayer(page: Page, name: string) {
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: '+ Add player' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

test.describe('heatmap across matches', () => {
  test('with no matches it explains how darts get a position', async ({ page }) => {
    await savePlayer(page, 'Alex');
    await page.goto('./#/stats/heatmap');
    await expect(page.getByTestId('no-spots')).toContainText('entered on the dartboard');
    await expect(
      page.getByRole('navigation', { name: 'Stats pages' }).getByRole('link', { name: 'Heatmap' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test.describe('with a dart placed on the board', () => {
    test.skip(({ viewport }) => (viewport?.width ?? 0) >= 900, 'phone layout only');

    /** A point on the board: r mm from the centre, clockwise `deg` degrees from the top. */
    async function tap(page: Page, r: number, deg: number) {
      const bb = await page.getByTestId('board').boundingBox();
      if (!bb) throw new Error('no board');
      const px = Math.min(bb.width, bb.height) / 410;
      const a = (deg * Math.PI) / 180;
      await page.mouse.move(bb.x + bb.width / 2 + r * px * Math.sin(a), bb.y + bb.height / 2 - r * px * Math.cos(a));
      await page.mouse.down();
      await page.mouse.up();
    }

    test('a Doubles training dart on D5 shows up, with the most-hit list and the period filter', async ({ page }) => {
      await savePlayer(page, 'Alex');
      await page.goto('./#/play/practice/doubles');
      await page.getByRole('button', { name: '+ Add player or guest' }).click();
      await page.getByRole('button', { name: /^Alex/ }).click();
      await page.getByRole('group', { name: 'Doubles' }).getByText('Choose').click();
      for (let n = 1; n <= 20; n++)
        if (n !== 5) await page.getByRole('button', { name: `Double ${n}`, exact: true }).click();
      await page.getByRole('button', { name: 'Bull', exact: true }).click();
      await page.getByRole('button', { name: /^Start/ }).click();
      await page.getByRole('button', { name: 'Switch to the dartboard' }).click();
      await tap(page, 166, 342); // the double ring at 5, the last wedge before 20
      await page.getByRole('button', { name: 'Submit visit' }).click();
      await expect(
        page.getByRole('heading', { name: 'Alex finished' }).or(page.getByRole('heading', { name: /Alex/ })),
      ).toBeVisible();

      await page.goto('./#/stats/heatmap');
      await expect(page.getByTestId('heatmap-all')).toBeVisible();
      await expect(page.getByTestId('heatmap-all-count')).toContainText('1 dart with a position, from 1 match');
      await expect(page.getByRole('region', { name: 'Most hit' })).toContainText('D5');
      // The grid darts and padded misses have no position, so the other two darts are not counted.
      await expect(page.getByRole('region', { name: 'Most hit' })).toContainText('Missed the board or scored nothing');

      // Each dart can be hidden or shown.
      await page.getByRole('button', { name: 'Hide each dart' }).click();
      await expect(page.getByRole('button', { name: 'Show each dart' })).toBeVisible();

      // A game that has nothing positioned says so; All games and Doubles training have the dart.
      await page.getByRole('combobox', { name: 'Game' }).selectOption({ label: 'Doubles training' });
      await expect(page.getByTestId('heatmap-all-count')).toContainText('1 dart');
      await page.getByRole('group', { name: 'Period' }).getByRole('button', { name: 'Dates' }).click();
      await page.getByLabel('From', { exact: true }).fill('2020-01-01');
      await page.getByLabel('To', { exact: true }).fill('2020-01-31');
      await expect(page.getByTestId('no-spots')).toBeVisible();
    });
  });
});
