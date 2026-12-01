import { type Page, expect, test } from '@playwright/test';

/** Adds guests, picks Cricket (or Tactics) and starts a one-leg match. */
async function startCricket(page: Page, names: string[], opts: { tactics?: boolean; scoring?: string } = {}) {
  await page.goto('./#/play?game=cricket');
  for (const n of names) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
  if (opts.tactics) await page.getByRole('group', { name: 'Numbers' }).getByText('Tactics 10–20').click();
  if (opts.scoring) await page.getByRole('group', { name: 'Scoring' }).getByText(opts.scoring).click();
  await page.getByRole('button', { name: 'Fewer legs' }).click(); // best of 3 → best of 1
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/game\//);
  await expect(page.getByRole('table', { name: 'Marks' })).toBeVisible();
}

/** Throws darts by name ("Treble 20", "Bull", "Outer bull", "Miss"), then submits unless told not to. */
async function visit(page: Page, darts: string[], submit = true) {
  for (const d of darts) {
    await page.getByRole('button', { name: d, exact: true }).click();
  }
  if (submit) {
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByLabel('This visit').getByText('Dart 1')).toBeVisible();
  }
}

const misses = ['Miss', 'Miss', 'Miss'];

test('a Cricket leg: marks, points, a dead number, and the win', async ({ page }) => {
  await startCricket(page, ['Alex', 'Sam']);
  await expect(page.getByLabel('Alex, throwing now')).toBeVisible();

  // T20 closes 20; the next T20 scores 60 while Sam still has 20 open.
  await visit(page, ['Treble 20', 'Treble 20', 'Treble 19']);
  await expect(page.getByTestId('points-0')).toHaveText('60');
  await expect(page.getByLabel('Sam, throwing now')).toBeVisible();

  // Sam closes 20 as well: it is out of play for everyone.
  await visit(page, ['Treble 20', 'Treble 20', 'Miss']);
  await expect(page.getByRole('rowheader', { name: /20 \(closed by everyone\)/ })).toBeVisible();
  // The second T20 was recorded as thrown, but it scored nothing: Sam is still on 0.
  await expect(page.getByTestId('points-1')).toHaveText('0');

  await visit(page, ['Treble 18', 'Treble 17', 'Treble 16']);
  await visit(page, misses);
  // Alex closes 15 and the bull with points ahead: the leg is won, after confirming.
  await visit(page, ['Treble 15', 'Bull', 'Outer bull'], false);
  await expect(page.getByRole('heading', { name: 'Leg won?' })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, leg won' }).click();

  await expect(page.getByRole('heading', { name: /Alex wins the match/ })).toBeVisible();
  // Alex: 9 + 9 + 6 marks (extra marks count) in 9 darts → 8.00 marks per round.
  const stats = page.getByRole('dialog').getByRole('row', { name: /Marks per round/ });
  await expect(stats).toContainText('8.00');
});

test('undo takes back the winning dart; the match is saved and can be resumed and reviewed', async ({ page }) => {
  await startCricket(page, ['Alex', 'Sam'], { scoring: 'No score' });
  await visit(page, ['Treble 20', 'Treble 19', 'Treble 18']);
  await expect(page.getByTestId('points-0')).toHaveText('3/7');
  await visit(page, misses);
  await visit(page, ['Treble 17', 'Treble 16', 'Treble 15']);
  await visit(page, ['Single 20', 'Miss'], false);

  // Leave mid-visit; Home offers to resume the Cricket match.
  await page.reload();
  await page.goto('./#/');
  await page.getByRole('link', { name: /Resume Cricket/ }).click();
  await expect(page.getByLabel('This visit').getByText('S20')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();

  await visit(page, ['Bull', 'Outer bull'], false);
  await page.getByRole('dialog').getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Leg won?' })).toHaveCount(0);
  await visit(page, ['Outer bull'], false);
  await page.getByRole('button', { name: 'Yes, leg won' }).click();
  await page.getByRole('button', { name: 'Home' }).click();

  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /Alex v Sam/ }).click();
  await expect(page.getByText('Cricket · No score · Best of 1')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'T20 T19 T18' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit visit/ })).toHaveCount(0);
});

test('Tactics has 10 to 20, and the dartboard can enter darts', async ({ page }) => {
  await startCricket(page, ['Alex'], { tactics: true });
  await expect(page.getByRole('rowheader', { name: '10' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to the dartboard' }).click();
  await expect(page.getByTestId('board')).toBeVisible();
  await page.getByRole('button', { name: 'Miss' }).click();
  await expect(page.getByLabel('This visit')).toContainText('–');
  await page.getByRole('button', { name: 'Switch to the marks grid' }).click();
  await expect(page.getByRole('button', { name: 'Treble 10' })).toBeVisible();
});
