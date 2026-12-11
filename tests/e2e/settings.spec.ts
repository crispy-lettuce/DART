import { type Page, expect, test } from '@playwright/test';

/** Replaces the browser's speech with a recorder, so what the caller says can be checked. */
async function recordSpeech(page: Page) {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    class Utterance {
      voice: unknown = null;
      lang = '';
      rate = 1;
      constructor(public text: string) {}
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        speak: (u: Utterance) => said.push(u.text),
        cancel: () => undefined,
        getVoices: () => [],
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      },
    });
  });
}

async function startSolo(page: Page, start = '301') {
  await page.goto('./#/play?game=x01');
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill('Alex');
  await page.getByRole('button', { name: 'Guest, this game' }).click();
  await page.getByRole('group', { name: 'Start score' }).getByText(start, { exact: true }).click();
  await page.getByRole('button', { name: /^Start/ }).click();
  await expect(page).toHaveURL(/#\/game\//);
}

async function typeTotal(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
}

const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

test.describe('settings', () => {
  test('the score caller calls each visit and what is needed on a finish', async ({ page }) => {
    await recordSpeech(page);
    await page.goto('./#/more/game');
    await page.getByRole('switch', { name: /^Score caller/ }).click();
    await expect(page.getByRole('switch', { name: /^Score caller/ })).toBeChecked();
    await page.getByRole('button', { name: 'Test the caller' }).click();
    expect(await said(page)).toEqual(['One hundred and eighty!', 'You require thirty-two.']);

    await startSolo(page);
    await typeTotal(page, 180); // 301 → 121, a finish
    await expect.poll(() => said(page)).toContain('You require one hundred and twenty-one.');
    expect((await said(page)).slice(-2)).toEqual([
      'One hundred and eighty!',
      'You require one hundred and twenty-one.',
    ]);
    await typeTotal(page, 0);
    await expect.poll(async () => (await said(page)).at(-2)).toBe('No score.');
  });

  test('left-handed puts Submit on the left; accessibility mode makes text larger', async ({ page }) => {
    await page.goto('./#/more/display');
    const before = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.getByRole('switch', { name: /^Left-handed/ }).click();
    await expect(page.getByRole('switch', { name: /^Left-handed/ })).toBeChecked();
    await page.getByRole('switch', { name: /^Large text and high contrast/ }).click();
    await expect(page.getByRole('switch', { name: /^Large text and high contrast/ })).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-hand', 'left');
    await expect(page.locator('html')).toHaveAttribute('data-access', 'on');
    const after = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(after).toBeGreaterThan(before);

    await startSolo(page);
    const submit = await page.getByRole('button', { name: 'Submit visit' }).boundingBox();
    const undo = await page.getByRole('button', { name: 'Undo' }).boundingBox();
    expect((submit?.x ?? 0) < (undo?.x ?? 0)).toBe(true);
  });

  test('the average can be left off the player cards', async ({ page }) => {
    await page.goto('./#/more/game');
    await page.getByRole('switch', { name: 'Show average in match' }).click();
    await expect(page.getByRole('switch', { name: 'Show average in match' })).not.toBeChecked();
    await startSolo(page);
    await typeTotal(page, 60);
    await expect(page.getByText('Avg', { exact: true })).toHaveCount(0);
    // And back on from the scoreboard's settings.
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('switch', { name: 'Show average in match' }).click();
    await expect(page.getByRole('switch', { name: 'Show average in match' })).toBeChecked();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Close|Done/ })
      .first()
      .click();
    await expect(page.getByText('Avg', { exact: true }).first()).toBeVisible();
  });
});
