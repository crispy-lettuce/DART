import { type BrowserContext, type BrowserContextOptions, type Page, type Route, expect, test } from '@playwright/test';
import { FakeRemoteServer } from '../../src/data/remote/fake';

/** Sends the app's remote-play calls to an in-memory server shared by both phones. */
async function wire(target: BrowserContext, server: FakeRemoteServer) {
  await target.route('**/rest/v1/rpc/remote_*', async (route: Route) => {
    const req = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'content-type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!server.online) return route.abort('internetdisconnected');
    const fn = new URL(req.url()).pathname.split('/rpc/')[1] ?? '';
    const r = server.handle(fn, req.postDataJSON() as Record<string, unknown>);
    return route.fulfill({ status: r.status, headers, body: JSON.stringify(r.body) });
  });
}

/** A waiting player's row (phone) or panel (tablet), with their score. */
const row = (page: Page, name: string) =>
  page
    .getByRole('listitem')
    .filter({ hasText: name })
    .or(page.getByLabel(name, { exact: true }));

async function useKeypad(page: Page) {
  await expect(page.getByLabel('Entry', { exact: true })).toBeVisible();
  const toKeypad = page.getByRole('button', { name: 'Switch to visit total entry' });
  if (await toKeypad.isVisible()) await toKeypad.click();
}

async function visit(page: Page, total: number) {
  for (const d of String(total)) await page.getByRole('button', { name: d, exact: true }).click();
  await page.getByRole('button', { name: 'Submit visit' }).click();
}

/** Ann hosts 501 on her phone; Bob joins with the code on his. Both end up on the game screen. */
async function startMatch(ann: Page, bob: Page): Promise<string> {
  await ann.goto('./#/play/x01');
  await ann.getByRole('button', { name: '+ Add player or guest' }).click();
  await ann.getByLabel('New name').fill('Ann');
  await ann.getByRole('button', { name: 'Guest, this game' }).click();
  await ann.getByRole('button', { name: 'Invite remote player' }).click();
  await expect(ann).toHaveURL(/#\/remote\/[A-Z2-9]{6}$/);
  const code = (await ann.getByTestId('match-code').innerText()).trim();
  await expect(ann.getByRole('status').filter({ hasText: 'Waiting for the other player' })).toBeVisible();

  // Bob opens the share link: the code is filled in. He has no players yet, so he types his name.
  await bob.goto(`./#/remote?join=${code}`);
  await expect(bob.getByLabel('Match code')).toHaveValue(code);
  await bob.getByLabel('Your name').fill('Bob');
  await bob.getByRole('button', { name: 'Join' }).click();
  await expect(bob.getByRole('status').filter({ hasText: 'Waiting for Ann to start' })).toBeVisible();

  await expect(ann.getByRole('status').filter({ hasText: 'Bob is here' })).toBeVisible();
  await ann.getByRole('button', { name: 'Start match' }).click();
  await expect(ann).toHaveURL(/#\/game\//);
  await expect(bob).toHaveURL(/#\/game\//);
  return code;
}

test.describe('Remote play', () => {
  let server: FakeRemoteServer;
  let annCtx: BrowserContext;
  let bobCtx: BrowserContext;
  let ann: Page;
  let bob: Page;

  test.beforeEach(async ({ browser }, info) => {
    server = new FakeRemoteServer();
    // The project's device (phone or tablet size) for both phones' contexts.
    const opts = info.project.use as BrowserContextOptions;
    annCtx = await browser.newContext(opts);
    bobCtx = await browser.newContext(opts);
    await wire(annCtx, server);
    await wire(bobCtx, server);
    ann = await annCtx.newPage();
    bob = await bobCtx.newPage();
  });
  test.afterEach(async () => {
    await annCtx.close();
    await bobCtx.close();
  });

  test('invite, join, start, and each phone enters only its own player’s darts', async () => {
    await startMatch(ann, bob);

    // Ann throws first. Bob's phone shows her turn instead of a keypad.
    await useKeypad(ann);
    await expect(bob.getByTestId('remote-turn')).toContainText('Ann is throwing');
    await expect(bob.getByRole('button', { name: 'Submit visit' })).toHaveCount(0);
    await visit(ann, 60);

    // Her 60 reaches Bob within a moment, and it's his turn.
    await expect(bob.getByLabel('Bob, throwing now')).toBeVisible();
    await expect(row(bob, 'Ann')).toContainText('441');
    await expect(ann.getByTestId('remote-turn')).toContainText('Bob is throwing');
    await useKeypad(bob);
    await visit(bob, 45);
    await expect(ann.getByLabel('Ann, throwing now')).toBeVisible();
    await expect(row(ann, 'Bob')).toContainText('456');

    // A quick message from the phone that's waiting.
    await bob.getByRole('button', { name: 'Nice darts' }).click();
    await expect(ann.getByTestId('remote-toast')).toHaveText('Bob: Nice darts');

    // The history marks the match as remote.
    await ann.goto('./#/stats/matches');
    await expect(ann.getByRole('link', { name: /Ann v Bob|Ann vs Bob|Ann/ }).first()).toContainText('Remote');
  });

  test('the other phone’s record of the match, brought by account sync, can only be viewed', async () => {
    await startMatch(ann, bob);
    await useKeypad(ann);
    // What account sync does: Bob's record of the same match arrives on Ann's phone, under its own id.
    await ann.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('dart');
          open.onerror = () => reject(new Error(String(open.error)));
          open.onsuccess = () => {
            const tx = open.result.transaction(['games', 'events'], 'readwrite');
            const games = tx.objectStore('games');
            const all = games.getAll();
            all.onsuccess = () => {
              const g = all.result[0];
              games.add({ ...g, id: 'bobs-record', remote: { ...g.remote, role: 'guest' } });
              const events = tx.objectStore('events');
              const log = events.getAll();
              log.onsuccess = () => {
                for (const e of log.result) if (e.gameId === g.id) events.add({ ...e, gameId: 'bobs-record' });
              };
            };
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
            tx.onerror = () => reject(new Error(String(tx.error)));
          };
        }),
    );
    await ann.goto('./#/');
    await ann.reload();
    await expect(ann.getByText('Game in progress')).toBeVisible();
    await expect(ann.getByText('Other matches in progress')).toHaveCount(0);
    await expect(ann.getByRole('button', { name: /^Abandon/ })).toHaveCount(1);

    await ann.goto('./#/game/bobs-record');
    await expect(ann.getByText('This remote match is played on another device.')).toBeVisible();
    await ann.getByRole('link', { name: 'View the match' }).click();
    await expect(ann.getByText('This remote match is being played on another device.')).toBeVisible();
    await expect(ann.getByRole('link', { name: 'Resume' })).toHaveCount(0);
    await expect(ann.getByRole('button', { name: 'Rename' })).toHaveCount(0);
  });

  test('undo: your own visit straight away, theirs only if they allow it', async () => {
    await startMatch(ann, bob);
    await useKeypad(ann);
    await visit(ann, 60);

    // Ann can take her own visit back while Bob hasn't thrown.
    await ann.getByRole('button', { name: 'Undo my last visit' }).click();
    await expect(ann.getByLabel('Ann, throwing now')).toBeVisible();
    await expect(bob.getByTestId('remote-turn')).toContainText('Ann is throwing');
    await visit(ann, 100);

    await expect(bob.getByLabel('Bob, throwing now')).toBeVisible();
    await useKeypad(bob);
    await visit(bob, 41);

    // Now Bob's visit is the latest: Ann's Undo asks him.
    await expect(ann.getByLabel('Ann, throwing now')).toBeVisible();
    await ann.getByRole('button', { name: 'Undo', exact: true }).click();
    const ask = bob.getByRole('dialog', { name: 'Ann asks to undo' });
    await expect(ask).toBeVisible();
    await ask.getByRole('button', { name: 'Allow' }).click();

    // Bob's 41 and then Ann's 100 are taken back on both phones: Ann throws again from 501.
    await expect(ann.getByLabel('Ann, throwing now')).toContainText('501');
    await expect(bob.getByTestId('remote-turn')).toContainText('Ann is throwing');
    await expect(row(bob, 'Bob')).toContainText('501');
  });

  test('a phone without a connection keeps its darts and sends them later', async () => {
    await startMatch(ann, bob);
    await useKeypad(ann);
    server.online = false;
    await visit(ann, 81);
    await expect(ann.getByTestId('remote-banner')).toContainText('No connection');
    server.online = true;
    await expect(ann.getByTestId('remote-banner')).toHaveCount(0, { timeout: 10_000 });
    await expect(bob.getByLabel('Bob, throwing now')).toBeVisible();
    await expect(row(bob, 'Ann')).toContainText('420');
  });
});
