import { readFileSync } from 'node:fs';
import { type Page, expect, test } from '@playwright/test';
import { HOW_TO, QUICK_ANSWERS } from '../../src/ui/help/helpContent';

// Stage 5 of docs/MODERNIST.md: More's tabs, Help, What's new, Report a bug or an idea, the version.

const changelog = JSON.parse(readFileSync(new URL('../../public/changelog.json', import.meta.url), 'utf8')) as {
  version: string;
  changes: string[];
}[];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Is there a button, link or switch whose name starts with this label? */
async function hasControl(page: Page, label: string): Promise<boolean> {
  const name = new RegExp(`^${escape(label)}`);
  for (const role of ['button', 'link', 'switch'] as const) {
    if ((await page.getByRole(role, { name }).count()) > 0) return true;
  }
  return false;
}

async function addGuest(page: Page, name: string) {
  await page.getByRole('button', { name: '+ Add player or guest' }).click();
  await page.getByLabel('New name').fill(name);
  await page.getByRole('button', { name: 'Guest, this game' }).click();
}

test.describe('More tabs', () => {
  test('More opens at Players; each tab has its own address and opens at its top', async ({ page }) => {
    await page.goto('./#/more');
    await expect(page).toHaveURL(/#\/more\/players$/);
    const tabs = page.getByRole('navigation', { name: 'More' });
    await expect(tabs.getByRole('link', { name: 'Players' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: '+ Add player' })).toBeVisible();

    for (const [tab, shows] of [
      ['Game', 'Scoring'],
      ['Display', 'Look'],
      ['Data', 'Backup'],
      ['Help', 'How to'],
    ] as const) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await tabs.getByRole('link', { name: tab }).click();
      await expect(page).toHaveURL(new RegExp(`#/more/${tab.toLowerCase()}$`));
      await expect(tabs.getByRole('link', { name: tab })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('heading', { name: shows, exact: true })).toBeVisible();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    // People and sign-in comes back to Players.
    await page.goto('./#/more/players');
    await page.getByRole('link', { name: 'People and sign-in' }).click();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page).toHaveURL(/#\/more\/players$/);
  });

  test('an unknown tab goes to Players', async ({ page }) => {
    await page.goto('./#/more/nothing');
    await expect(page).toHaveURL(/#\/more\/players$/);
  });
});

test.describe('Help', () => {
  test('How to: every button it names still exists, with the same words', async ({ page }) => {
    test.slow();
    // The score caller's buttons only show where the browser can speak.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          speak: () => undefined,
          cancel: () => undefined,
          getVoices: () => [],
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        },
      });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {} });
    });
    const byPlace = new Map<string, string[]>();
    for (const h of HOW_TO) for (const l of h.labels) byPlace.set(l.at, [...(byPlace.get(l.at) ?? []), l.text]);

    const missing: string[] = [];
    const check = async (at: string) => {
      for (const label of byPlace.get(at) ?? []) if (!(await hasControl(page, label))) missing.push(`${label} (${at})`);
    };
    for (const at of byPlace.keys()) {
      if (at === 'game' || at === 'report') continue;
      await page.goto(`./${at}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      if (at === '#/play') await addGuest(page, 'Alex');
      await check(at);
    }
    // In a game, then that game's match report.
    await page.goto('./#/play?game=x01');
    await addGuest(page, 'Alex');
    await page.getByRole('button', { name: /^Start/ }).click();
    await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
    const toKeypad = page.getByRole('button', { name: 'Switch to visit total entry' });
    if (await toKeypad.isVisible()) await toKeypad.click();
    await check('game');
    for (const d of '60') await page.getByRole('button', { name: d, exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    // Wait until the visit is in (501 or 301 less 60) before leaving.
    await expect(page.getByText(/^(441|241)$/).first()).toBeVisible();
    await page.goto('./#/stats/matches');
    await page.getByRole('link', { name: /Alex/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Scoresheet' })).toBeVisible();
    await check('report');
    expect(missing).toEqual([]);
  });

  test('Quick answers: every link lands', async ({ page }) => {
    for (const [i, a] of QUICK_ANSWERS.entries()) {
      await page.goto('./#/more/help');
      const link = page.getByRole('link', { name: a.q });
      await expect(link).toBeVisible();
      await link.click();
      await expect(page).toHaveURL(new RegExp(`#${escape(a.to)}$`));
      await expect(page.getByText(a.lands, { exact: true }).first(), `quick answer ${i + 1}`).toBeVisible();
    }
  });

  test('Report a bug opens GitHub with the words, the prefix, the label and the facts', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { opened: string[] }).opened = [];
      window.open = (url) => {
        (window as unknown as { opened: string[] }).opened.push(String(url));
        return null;
      };
    });
    await page.goto('./#/stats');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'More' }).click();
    await page.getByRole('navigation', { name: 'More' }).getByRole('link', { name: 'Help' }).click();
    const report = page.getByRole('region', { name: 'Report a bug or an idea' });
    const send = report.getByRole('button', { name: /^Report on GitHub/ });
    await expect(send).toBeDisabled();
    await report.getByLabel('Title').fill('Checkout wrong');
    await report.getByLabel('Details').fill('It said T20 D20 for 100.');
    await send.click();
    await expect(page.getByText('GitHub is open: send it from there')).toBeVisible();
    const opened = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
    const url = new URL(opened[0] ?? '');
    expect(url.origin + url.pathname).toBe('https://github.com/crispy-lettuce/DART/issues/new');
    expect(url.searchParams.get('title')).toBe('Bug: Checkout wrong');
    expect(url.searchParams.get('labels')).toBe('bug');
    const body = url.searchParams.get('body') ?? '';
    expect(body).toContain('It said T20 D20 for 100.');
    expect(body).toContain(`- Version ${changelog[0]?.version}`);
    expect(body).toContain('- Page: #/stats, then Help');
    // The words stay, in case the new tab was blocked.
    await expect(report.getByLabel('Title')).toHaveValue('Checkout wrong');

    // An idea, and one too long for a link: refused, not cut.
    await report.getByRole('button', { name: 'Idea' }).click();
    await report.getByLabel('Details').fill('x'.repeat(8000));
    await send.click();
    await expect(report.getByRole('alert')).toContainText('Shorten it here and add the rest on the GitHub page');
    expect(await page.evaluate(() => (window as unknown as { opened: string[] }).opened.length)).toBe(1);
  });

  test("What's new and About show the changelog, and the version is its first entry", async ({ page }) => {
    await page.goto('./#/more/help');
    const latest = changelog[0];
    await expect(page.getByTestId('app-version')).toHaveText(latest?.version ?? 'missing');
    const news = page.getByRole('region', { name: 'What’s new' });
    await expect(news.getByRole('listitem')).toHaveCount(
      changelog.slice(0, 5).reduce((n, e) => n + e.changes.length, 0),
    );
    await expect(news.getByRole('link', { name: 'The whole list ↗' })).toHaveAttribute('href', /changelog\.json$/);
  });

  test('after an update, once per device: "Updated to …: see what\'s new"', async ({ page }) => {
    const v = changelog[0]?.version ?? '';
    await page.goto('./#/');
    // A first visit says nothing.
    await expect(page.getByText(/^Updated to/)).toHaveCount(0);
    await page.evaluate(() => localStorage.setItem('dart.version', '2020-01-01.1'));
    await page.reload();
    await expect(page.getByText(`Updated to ${v}: see what's new in More → Help`)).toBeVisible();
    await page.getByRole('button', { name: 'Open' }).click();
    await expect(page).toHaveURL(/#\/more\/help$/);
    await page.reload();
    await expect(page.getByText(/^Updated to/)).toHaveCount(0);
  });
});
