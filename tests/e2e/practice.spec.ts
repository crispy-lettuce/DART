import { type Page, expect, test } from '@playwright/test';

async function addGuests(page: Page, names: string[]) {
  for (const n of names) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
}

async function start(page: Page) {
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/game\//);
  await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
}

/** One dart by its label: "D1", "T20", "S5", "BULL", "25" or "M". */
async function dart(page: Page, label: string) {
  if (label === 'M') return void (await page.getByRole('button', { name: 'Miss', exact: true }).click());
  if (label === 'BULL' || label === '25') {
    return void (await page.getByRole('button', { name: label === 'BULL' ? 'Bull, 50' : 'Outer bull, 25' }).click());
  }
  const ring = label[0] === 'T' ? 'Treble' : label[0] === 'D' ? 'Double' : 'Single';
  const n = label.replace(/^[SDT]/, '');
  if (ring !== 'Single') await page.getByRole('button', { name: ring, exact: true }).click();
  await page.getByRole('button', { name: `${ring} ${n}`, exact: true }).click();
}

/** Throws darts, then submits unless told not to. */
async function visit(page: Page, darts: string[], submit = true) {
  for (const d of darts) await dart(page, d);
  if (submit) {
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByLabel('This visit').getByText('Dart 1')).toBeVisible();
  }
}

test('the practice hub lists the games; Home and Play link to it', async ({ page }) => {
  await page.goto('./#/');
  await page
    .getByRole('link', { name: /Practice/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'Practice games' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Around the Clock/ })).toBeVisible();
  // All nine practice games are playable.
  for (const n of [
    /Bob's 27/,
    /Doubles training/,
    /121 Checkout/,
    /Singles training/,
    /Shanghai/,
    /Halve It/,
    /Score training/,
    /Random Checkout/,
  ]) {
    await expect(page.getByRole('link', { name: n })).toBeVisible();
  }
  await expect(page.getByText('Coming soon')).toHaveCount(0);
  await page.goto('./#/play');
  await expect(page.getByRole('link', { name: 'Practice games' })).toBeVisible();
});

test("Bob's 27: a perfect-looking start, a miss, resume mid-visit, and the result", async ({ page }) => {
  await page.goto('./#/play/practice/bobs27');
  await addGuests(page, ['Alex']);
  await expect(page.getByText('Game ends below zero')).toBeVisible();
  await start(page);
  await expect(page.getByTestId('figure-0')).toHaveText('27');
  await expect(page.getByTestId('target')).toHaveText('D1');

  // Two hits on D1: +4.
  await dart(page, 'D1');
  await expect(page.getByText('This visit +2')).toBeVisible();
  await dart(page, 'D1');
  await visit(page, ['M'], false);
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByTestId('figure-0')).toHaveText('31');
  await expect(page.getByTestId('target')).toHaveText('D2');

  // Three misses on D2: −4.
  await visit(page, ['M', 'M', 'M']);
  await expect(page.getByTestId('figure-0')).toHaveText('27');

  // Close the app mid-visit; the dart is still there.
  await dart(page, 'D3');
  await expect(page.getByLabel('This visit').getByText('D3')).toBeVisible(); // saved
  await page.reload();
  await expect(page.getByLabel('This visit').getByText('D3')).toBeVisible();
  await expect(page.getByText('This visit +6')).toBeVisible();
});

test("Bob's 27 ends when the total goes below zero, then shows the result and the report", async ({ page }) => {
  await page.goto('./#/play/practice/bobs27');
  await addGuests(page, ['Alex']);
  await start(page);
  // D1 −2, D2 −4, D3 −6, D4 −8, D5 −10: 27 → 25 → 21 → 15 → 7 → −3.
  for (let i = 0; i < 5; i++) await visit(page, ['M', 'M', 'M']);
  await expect(page.getByRole('heading', { name: /Alex finishes/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Final score/ })).toContainText('-3');
  await page.getByRole('button', { name: 'Home' }).click();
  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /Bob's 27/ }).click();
  await expect(page.getByRole('heading', { name: 'Scoresheet' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit visit/ })).toHaveCount(0);
});

test('Around the Clock: ring, order, move on and the target panel', async ({ page }) => {
  await page.goto('./#/play/practice/atc');
  await addGuests(page, ['Alex', 'Sam']);
  await page.getByRole('group', { name: 'Ring' }).getByText('Doubles').click();
  await page.getByLabel('Doubles and trebles move you on').check();
  await start(page);
  await expect(page.getByTestId('target')).toHaveText('1');
  await expect(page.getByText('Double 1', { exact: true })).toBeVisible();

  // Alex: a single doesn't count; D1 moves on 2 targets (a double is 2 marks), so the next dart is at 3.
  await visit(page, ['S1', 'D1', 'S3'], false);
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByTestId('figure-0')).toHaveText('3');
  await expect(page.getByLabel('Sam, throwing now')).toBeVisible();
  await expect(page.getByTestId('target')).toHaveText('1');
});

test('Doubles training: the rest of the visit goes at the next double; a custom list; a draw', async ({ page }) => {
  await page.goto('./#/play/practice/doubles');
  await addGuests(page, ['Alex', 'Sam']);
  await page.getByRole('group', { name: 'Doubles' }).getByText('Choose').click();
  // Start with everything chosen: untick all but D1 and D2.
  for (let n = 3; n <= 20; n++) await page.getByRole('button', { name: `Double ${n}`, exact: true }).click();
  await page.getByRole('button', { name: 'Bull', exact: true }).click();
  await start(page);
  await expect(page.getByTestId('target')).toHaveText('D1');
  await visit(page, ['D1', 'D2'], false);
  await expect(page.getByLabel('This visit')).toContainText('D1');
  await expect(page.getByLabel('This visit')).toContainText('D2');
  // Finishing locks the visit and says so.
  await expect(page.getByText('Submit to confirm, or Undo')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByLabel('Sam, throwing now')).toBeVisible();
  // Sam finishes in the same number of darts: a draw.
  await visit(page, ['D1', 'D2'], false);
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: 'A draw' })).toBeVisible();
});

test('the dartboard works for practice games, and settings offer it', async ({ page }) => {
  await page.goto('./#/play/practice/doubles');
  await addGuests(page, ['Alex']);
  await start(page);
  await page.getByRole('button', { name: 'Switch to the dartboard' }).click();
  await expect(page.getByTestId('board')).toBeVisible();
  await dart(page, 'M');
  await expect(page.getByLabel('This visit')).toContainText('–');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByText('Dartboard', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Show checkout')).toHaveCount(0);
});

test('121 Checkout: finish and the target goes up, a bust, a failed attempt, the result and the report', async ({
  page,
}) => {
  await page.goto('./#/play/practice/checkout121');
  await addGuests(page, ['Alex']);
  await expect(page.getByRole('spinbutton', { name: 'Start score' })).toHaveValue('121');
  // A short game: 3 darts an attempt, 2 attempts, no safehouse.
  await page.getByRole('group', { name: 'Darts per attempt' }).getByText('3', { exact: true }).click();
  await page.getByRole('group', { name: 'Safehouse' }).getByText('Off').click();
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Fewer attempts' }).click(); // 10 → 2
  await start(page);
  await expect(page.getByTestId('remaining')).toHaveText('121');
  await expect(page.getByLabel('Checkout suggestion')).toContainText('T20');

  // Attempt 1: finish 121 with T20 T11 D14. The visit locks until Submit.
  await visit(page, ['T20', 'T11', 'D14'], false);
  await expect(page.getByText('Finished: Submit')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByTestId('figure-0')).toHaveText('122');
  await expect(page.getByTestId('remaining')).toHaveText('122');

  // Attempt 2 (122): 60 + 60 leaves 2, and the third T20 goes below zero: a bust, which uses the attempt up.
  await visit(page, ['T20', 'T20', 'T20'], false);
  await expect(page.getByLabel('Entry', { exact: true }).getByText('Bust')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: /Alex finishes/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Highest target/ })).toContainText('121');
  await page.getByRole('button', { name: 'Home' }).click();

  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /121 Checkout/ }).click();
  await expect(page.getByRole('heading', { name: 'Attempts' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'T20 T11 D14' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit visit/ })).toHaveCount(0);
});

test('121 Checkout shows on the hub and survives closing the app mid-visit', async ({ page }) => {
  await page.goto('./#/play/practice');
  await expect(page.getByRole('link', { name: /121 Checkout/ })).toBeVisible();
  await page.getByRole('link', { name: /121 Checkout/ }).click();
  await addGuests(page, ['Alex']);
  await start(page);
  await dart(page, 'T20');
  await expect(page.getByTestId('remaining')).toHaveText('61');
  await page.reload();
  await expect(page.getByTestId('remaining')).toHaveText('61');
  await expect(page.getByLabel('This visit').getByText('T20')).toBeVisible();
});

test('Singles training: the multiplier scores, other numbers do not, and the total carries on', async ({ page }) => {
  await page.goto('./#/play/practice/singles');
  await addGuests(page, ['Alex']);
  await start(page);
  await expect(page.getByTestId('target')).toHaveText('1');
  await visit(page, ['S1', 'D1', 'T1'], false);
  await expect(page.getByText('This visit +6')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByTestId('figure-0')).toHaveText('6');
  await expect(page.getByTestId('target')).toHaveText('2');
  await visit(page, ['T5', 'M', 'M']); // the wrong number: nothing
  await expect(page.getByTestId('figure-0')).toHaveText('6');
  await expect(page.getByTestId('target')).toHaveText('3');
});

test('Shanghai: a single, double and treble of the round wins outright', async ({ page }) => {
  await page.goto('./#/play/practice/shanghai');
  await addGuests(page, ['Alex']);
  await start(page);
  await expect(page.getByTestId('target')).toHaveText('1');
  await visit(page, ['T1', 'S1', 'D1'], false);
  await expect(page.getByTestId('target')).toHaveText('Shanghai!');
  await expect(page.getByText('Submit to confirm, or Undo')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: /wins with a Shanghai/ })).toBeVisible();
});

test('Halve It: the standard list, a miss halves the total, and you can make your own list', async ({ page }) => {
  await page.goto('./#/play/practice/halveit');
  await addGuests(page, ['Alex']);
  await expect(page.getByRole('list', { name: 'Target list' }).getByRole('listitem')).toHaveCount(9);
  await page.getByRole('spinbutton', { name: 'Start total' }).fill('37');
  await page.getByRole('group', { name: 'Targets' }).getByText('Make your own').click();
  // The custom list starts as a copy of the standard list: clear it and build a short one.
  for (let left = 9; left > 0; left--) {
    await page.getByRole('list', { name: 'Target list' }).getByRole('button').first().click();
    await expect(page.getByRole('list', { name: 'Target list' }).getByRole('listitem')).toHaveCount(left - 1);
  }
  await expect(page.getByRole('button', { name: 'Choose at least one target' })).toBeDisabled();
  await page.getByRole('button', { name: 'Add number 20' }).click();
  await page.getByRole('button', { name: 'Add any double' }).click();
  await page.getByRole('button', { name: 'Add the bull' }).click();
  await expect(page.getByRole('list', { name: 'Target list' }).getByRole('listitem')).toHaveCount(3);
  await start(page);
  await expect(page.getByTestId('figure-0')).toHaveText('37');
  await expect(page.getByTestId('target')).toHaveText('20');
  await visit(page, ['M', 'M', 'M']);
  await expect(page.getByTestId('figure-0')).toHaveText('18');
  await expect(page.getByTestId('target')).toHaveText('Any D');
  await visit(page, ['D16', 'S5', 'BULL'], false);
  await expect(page.getByText('This visit +82')).toBeVisible();
});

test('the hub lists Singles training, Shanghai and Halve It', async ({ page }) => {
  await page.goto('./#/play/practice');
  for (const n of [/Singles training/, /Shanghai/, /Halve It/]) {
    await expect(page.getByRole('link', { name: n })).toBeVisible();
  }
});

test('Score training: type visit totals, impossible totals are refused, the draft survives, then the result', async ({
  page,
}) => {
  await page.goto('./#/play/practice/score');
  await addGuests(page, ['Alex']);
  await page.getByRole('group', { name: 'Visits' }).getByText('Custom').click();
  await page.getByRole('spinbutton', { name: 'Custom visits' }).fill('2');
  await start(page);
  await expect(page.getByTestId('figure-0')).toHaveText('0');
  const key = (d: string) => page.getByRole('button', { name: d, exact: true }).click();

  await key('1');
  await key('7');
  await key('9');
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByText("179 can't be scored with three darts")).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click(); // deletes a digit
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await key('6');
  await key('0');
  // The draft is saved a moment after the digit shows: wait for it, as a player closing the app would.
  await expect.poll(() => page.evaluate(readDraft)).toBe('60');
  await page.reload();
  await expect(page.getByTestId('digits')).toHaveText('60');
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByTestId('figure-0')).toHaveText('60');
  await expect(page.getByText('visit 2 of 2')).toBeVisible();

  await key('1');
  await key('0');
  await key('0');
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: /Alex finishes/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Average/ })).toContainText('80.0');
  await page.getByRole('button', { name: 'Home' }).click();
  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /Score training/ }).click();
  await expect(page.getByRole('heading', { name: 'Visits' })).toBeVisible();
  await expect(page.getByRole('table').last().getByRole('cell', { name: '100' })).toBeVisible();
});

/** Reads the saved keypad draft straight from IndexedDB (runs in the page). */
function readDraft(): Promise<string> {
  return new Promise((resolve) => {
    const open = indexedDB.open('dart');
    open.onsuccess = () => {
      const all = open.result.transaction('drafts', 'readonly').objectStore('drafts').getAll();
      all.onsuccess = () => {
        resolve((all.result as { digits: string }[])[0]?.digits ?? '');
        open.result.close();
      };
    };
  });
}

test('Random Checkout: a dealt finish is taken for points; the bracket and route show', async ({ page }) => {
  await page.goto('./#/play/practice/randomcheckout');
  await addGuests(page, ['Alex']);
  for (let i = 0; i < 9; i++) await page.getByRole('button', { name: 'Fewer attempts' }).click(); // 10 → 1
  await start(page);
  await expect(page.getByText('attempt 1 of 1')).toBeVisible();
  await expect(page.getByText('2–40 · 1 pts')).toBeVisible();
  // Take the suggested finish.
  const route = (await page.getByLabel('Checkout suggestion').innerText()).trim().split(/\s+/);
  expect(route.length).toBeGreaterThan(0);
  for (const d of route) await dart(page, d);
  await expect(page.getByText('Finished: Submit')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: /Alex finishes/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Points/ })).toContainText('1');
  await page.getByRole('button', { name: 'Home' }).click();
  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /Random Checkout/ }).click();
  await expect(page.getByRole('heading', { name: 'Attempts', exact: true })).toBeVisible();
});

test('Random Checkout setup: race mode hides the points, and a bracket can be left out', async ({ page }) => {
  await page.goto('./#/play/practice/randomcheckout');
  await addGuests(page, ['Alex']);
  await expect(page.getByRole('button', { name: 'More points 2–40' })).toBeVisible();
  await page.getByRole('group', { name: 'Mode' }).getByText('Race').click();
  await expect(page.getByRole('button', { name: 'More points 2–40' })).toHaveCount(0);
  for (const b of ['2–40', '41–60', '61–80', '81–100', '101–120', '121–130', '131–170'])
    await page.getByRole('checkbox', { name: `Include ${b}` }).uncheck();
  await expect(page.getByRole('button', { name: 'Choose at least one bracket' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Include 131–170' }).check();
  await start(page);
  await expect(page.getByText('bracket 1 of 1')).toBeVisible();
});

test('Killer: choose numbers, become a Killer, take lives, and win', async ({ page }) => {
  await page.goto('./#/play/killer');
  await addGuests(page, ['Alex', 'Sam', 'Jo']);
  await expect(page.getByRole('button', { name: 'Give everyone a number' })).toHaveCount(0); // random numbers are drawn
  await page.getByRole('group', { name: 'Numbers' }).getByText('Choose').click();
  await expect(page.getByRole('button', { name: 'Give everyone a number' })).toBeDisabled();
  await page.getByRole('combobox', { name: 'Number for Alex' }).selectOption('20');
  await page.getByRole('combobox', { name: 'Number for Sam' }).selectOption('19');
  // A number already taken can't be picked again.
  await expect(page.getByRole('combobox', { name: 'Number for Jo' }).locator('option[value="20"]')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Number for Jo' }).selectOption('18');
  await page.getByRole('group', { name: 'Lives' }).getByText('Custom').click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer lives' }).click(); // 3 → 1
  await start(page);
  await expect(page.getByTestId('number-0')).toHaveText('20');
  await expect(page.getByTestId('lives-1')).toHaveAttribute('aria-label', '1 lives');

  // Before being a Killer, hits on others do nothing. Then D20 makes Alex a Killer.
  await visit(page, ['D19', 'S20', 'D20'], false);
  await expect(page.getByLabel('This visit')).toContainText('KILLER');
  await expect(page.getByTestId('lives-1')).toHaveAttribute('aria-label', '1 lives');
  await page.getByRole('button', { name: 'Submit visit' }).click();
  // Sam and Jo become Killers.
  await visit(page, ['D19', 'M', 'M']);
  await visit(page, ['D18', 'M', 'M']);
  // Alex takes both lives: the visit locks and the game is over.
  await visit(page, ['D19', 'D18'], false);
  await expect(page.getByText('One player left')).toBeVisible();
  await page.getByRole('button', { name: 'Submit visit' }).click();
  await expect(page.getByRole('heading', { name: /Alex wins/ })).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('row', { name: /Kills/ })).toContainText('2');
  await page.getByRole('button', { name: 'Home' }).click();
  await page.goto('./#/stats/matches');
  await page.getByRole('link', { name: /Alex v Sam v Jo/ }).click();
  await expect(page.getByRole('heading', { name: 'Scoresheet' })).toBeVisible();
});

test('Killer shows on Home and on Play', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByRole('link', { name: /Killer/ })).toBeVisible();
  await page.getByRole('link', { name: /Killer/ }).click();
  await expect(page.getByRole('heading', { name: 'Killer', exact: true })).toBeVisible();
  await page.goto('./#/play');
  await expect(page.getByRole('link', { name: /Killer/ })).toBeVisible();
});

test('Play lists the games; X01 and Cricket each have their own setup with an About', async ({ page }) => {
  await page.goto('./#/play');
  for (const n of [/^X01/, /^Cricket/, /Practice games/, /Killer/]) {
    await expect(page.getByRole('link', { name: n })).toBeVisible();
  }
  await page.getByRole('link', { name: /^Cricket/ }).click();
  await expect(page).toHaveURL(/#\/play\/cricket$/);
  await expect(page.getByRole('heading', { name: 'Cricket', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Game' })).toHaveCount(0);
  await page.getByRole('button', { name: 'About about' }).click();
  await expect(page.getByText('Three marks close a number', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.goto('./#/play?game=x01');
  await expect(page).toHaveURL(/#\/play\/x01$/);
  await expect(page.getByRole('heading', { name: 'X01', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'About' })).toBeVisible();
});
