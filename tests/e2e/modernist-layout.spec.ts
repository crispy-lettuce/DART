import { type Page, expect, test } from '@playwright/test';

// Stage 4 of docs/MODERNIST.md: the Modernist layout. Classic keeps today's layout until stage 6.

async function modernist(page: Page) {
  await page.goto('./#/more/display');
  await page.getByRole('group', { name: 'Look' }).getByRole('button', { name: 'Modernist' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'modernist');
}

async function addGuests(page: Page, names: string[]) {
  for (const n of names) {
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByLabel('New name').fill(n);
    await page.getByRole('button', { name: 'Guest, this game' }).click();
  }
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });

test('from 860px the main navigation is a numbered sidebar; narrower it stays a bottom tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await modernist(page);
  await page.goto('./#/');
  const box = await nav(page).boundingBox();
  expect(box?.x).toBe(0);
  expect(box?.width).toBe(240);
  expect(box?.height).toBe(820);
  const home = nav(page).getByRole('link', { name: /Home/ });
  await expect(home).toHaveAttribute('aria-current', 'page');
  const number = home.getByText('01', { exact: true });
  await expect(number).toBeVisible();
  await expect(home).toHaveCSS('border-left-width', '4px');

  await page.setViewportSize({ width: 600, height: 820 });
  const bar = await nav(page).boundingBox();
  expect(bar?.y).toBeGreaterThan(700);
  expect(bar?.width).toBe(600);
  await expect(number).toBeHidden();
});

test('Classic keeps the bottom tab bar on a tablet', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('./#/');
  const bar = await nav(page).boundingBox();
  expect(bar?.width).toBe(1180);
  expect(bar?.y).toBeGreaterThan(700);
});

test('the sidebar counts matches in progress', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await modernist(page);
  await page.goto('./#/play');
  await addGuests(page, ['Alex', 'Sam']);
  await page.getByRole('button', { name: /^Start/ }).click();
  await page.getByLabel('Entry', { exact: true }).waitFor();
  await page.goto('./#/');
  await expect(nav(page).getByRole('link', { name: /Home/ })).toContainText('1 in progress');
});

test('top-level screens get the big page title: 56px, or 44px on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await modernist(page);
  await page.goto('./#/remote');
  await expect(page.getByRole('heading', { level: 1, name: 'Remote' })).toHaveCSS('font-size', '56px');
  await page.setViewportSize({ width: 400, height: 820 });
  await expect(page.getByRole('heading', { level: 1, name: 'Remote' })).toHaveCSS('font-size', '44px');
  // Inner screens keep the compact header with a back arrow.
  await page.goto('./#/more/people');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '22px');
});

test('Setup folds the rules into one line that opens to change them', async ({ page }) => {
  await modernist(page);
  await page.goto('./#/play?game=x01');
  await expect(page.getByRole('heading', { level: 1, name: 'Play' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Practice games' })).toHaveCount(0);
  await addGuests(page, ['Alex', 'Sam']);
  const rules = page.getByRole('region', { name: 'Rules' });
  await expect(rules).toContainText('Straight in · Double out · Alex throws first');
  await expect(page.getByRole('group', { name: 'Start rule' })).toHaveCount(0);

  const change = rules.getByRole('button', { name: 'Change' });
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await change.click();
  await page.getByRole('group', { name: 'Start rule' }).getByRole('button', { name: 'Double in' }).click();
  await page.getByRole('group', { name: 'First to throw' }).getByRole('button', { name: 'Bull-up' }).click();
  await rules.getByRole('button', { name: 'Done' }).click();
  await expect(rules).toContainText('Double in · Double out · Bull-up for first throw');
  await expect(page.getByRole('group', { name: 'Start rule' })).toHaveCount(0);
});

test('Home: quick start is section cards, X01 across the row', async ({ page }) => {
  await modernist(page);
  await page.goto('./#/');
  const x01 = page.getByRole('link', { name: /^X01/ });
  const cricket = page.getByRole('link', { name: /^Cricket/ });
  const [a, b] = [await x01.boundingBox(), await cricket.boundingBox()];
  expect(a && b && a.width > b.width * 1.8).toBe(true);
  await expect(x01).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(x01).toHaveCSS('border-top-width', '2px');
});

test('More: Delete all data sits alone in a Danger block, in red words', async ({ page }) => {
  await modernist(page);
  await page.goto('./#/more/data');
  const danger = page.getByRole('region', { name: 'Danger' });
  const button = danger.getByRole('button', { name: 'Delete all data…' });
  await expect(button).toBeVisible();
  await expect(button).toHaveCSS('background-color', 'rgb(243, 242, 242)');
  await expect(button).toHaveCSS('color', 'rgb(174, 24, 0)');
  await expect(page.getByRole('button', { name: 'Delete all data…' })).toHaveCount(1);
  await button.click();
  await expect(page.getByRole('dialog', { name: 'Delete all data?' })).toBeVisible();
});

test('Remote fields have labels you can see', async ({ page }) => {
  await page.goto('./#/remote');
  await expect(page.getByText('Match code', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Match code')).toHaveAttribute('placeholder', '6 letters');
  await expect(page.getByText('Your name', { exact: true })).toBeVisible();
});
