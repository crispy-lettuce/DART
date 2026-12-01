import { type BrowserContext, type Page, type Route, expect, test } from '@playwright/test';
import { FakeAccountServer } from '../../src/data/accounts/fake-server';

/** Sends the app's sign-in and account calls to an in-memory server. */
async function wire(target: Page | BrowserContext, server: FakeAccountServer) {
  const handler = async (route: Route) => {
    const req = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'content-type': 'application/json',
    };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (!server.online) return route.abort('internetdisconnected');
    const u = new URL(req.url());
    const r = server.handle(u.pathname + u.search, req.headers(), req.postDataJSON());
    return route.fulfill({ status: r.status, headers, body: r.body === null ? '' : JSON.stringify(r.body) });
  };
  await target.route('**/auth/v1/**', handler);
  await target.route('**/rest/v1/rpc/acct_*', handler);
}

async function savePlayer(page: Page, name: string) {
  await page.goto('./#/more/players');
  await page.getByRole('button', { name: '+ Add player' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

const PASSWORD = 'correct horse';

/** Signs in on the People screen. The account must already exist on the server (`server.addUser`). */
async function signIn(page: Page, email: string) {
  await page.goto('./#/more/people');
  await page.getByRole('button', { name: '+ Sign in a person' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test.describe('people and sign-in', () => {
  test('sign in with a password, then sign in on a second device', async ({ page, browser }) => {
    const server = new FakeAccountServer();
    server.addUser('robin@example.com', PASSWORD);
    await wire(page, server);

    await page.goto('./#/more/people');
    await expect(page.getByText('What is stored')).toBeVisible();
    expect(server.calls).toEqual([]); // nothing leaves the device until someone signs in

    // There is no way to make an account here, and a wrong password is refused with a plain message.
    await page.getByRole('button', { name: '+ Sign in a person' }).click();
    await expect(page.getByRole('button', { name: /create/i })).toHaveCount(0);
    await page.getByLabel('Email').fill('robin@example.com');
    await page.getByLabel('Password', { exact: true }).fill('not my password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText("don't match");

    // The right one signs in, then asks who this is.
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toBeVisible();
    await page.getByLabel('Your name').fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    const row = page.getByRole('list', { name: 'People on this device' }).getByRole('listitem');
    await expect(row).toContainText('Robin');
    await expect(row).toContainText('robin@example.com');
    await expect(row.getByRole('status')).toContainText('Synced', { timeout: 15_000 });

    // A second device: the same email brings the person back.
    const ctx2 = await browser.newContext();
    await wire(ctx2, server);
    const second = await ctx2.newPage();
    await signIn(second, 'robin@example.com');
    const row2 = second.getByRole('list', { name: 'People on this device' }).getByRole('listitem');
    await expect(row2).toContainText('Robin');
    await second.goto('./#/more/players');
    await expect(second.getByRole('button', { name: /Robin/ })).toBeVisible();
    await ctx2.close();
  });

  test('two people on one device both get the match', async ({ page }) => {
    const server = new FakeAccountServer();
    await wire(page, server);
    await savePlayer(page, 'Alex');
    await savePlayer(page, 'Sam');

    for (const [email, who] of [
      ['alex@example.com', 'Alex'],
      ['sam@example.com', 'Sam'],
    ] as const) {
      server.addUser(email, PASSWORD);
      await signIn(page, email);
      await page.getByRole('button', { name: `I’m ${who}` }).click();
      await expect(page.getByRole('list', { name: 'People on this device' })).toContainText(email);
    }
    const list = page.getByRole('list', { name: 'People on this device' }).getByRole('listitem');
    await expect(list).toHaveCount(2);

    // A one-double Doubles training game between them (as in the profile test).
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
    await page.getByRole('button', { name: 'Double', exact: true }).click();
    await page.getByRole('button', { name: 'Double 5', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();

    // Each account ends up with its own copy of the match.
    const keysFor = (email: string) => [...(server.items.get(server.userIdFor(email) ?? '')?.keys() ?? [])];
    await expect
      .poll(() => keysFor('alex@example.com').filter((k) => k.startsWith('game:')).length, { timeout: 20_000 })
      .toBe(1);
    await expect
      .poll(() => keysFor('sam@example.com').filter((k) => k.startsWith('game:')).length, { timeout: 20_000 })
      .toBe(1);
    expect(keysFor('alex@example.com').filter((k) => k.startsWith('event:')).length).toBeGreaterThan(0);
    // ...and neither holds the other's player.
    expect(keysFor('alex@example.com').filter((k) => k.startsWith('player:'))).toHaveLength(1);
  });

  test('sign out, sign in again, and delete the account', async ({ page }) => {
    const server = new FakeAccountServer();
    await wire(page, server);
    server.addUser('robin@example.com', PASSWORD);
    await signIn(page, 'robin@example.com');
    await page.getByLabel('Your name').fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    const row = page.getByRole('list', { name: 'People on this device' }).getByRole('listitem');
    await expect(row.getByRole('status')).toContainText('Synced', { timeout: 15_000 });

    await row.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
    await expect(row.getByRole('status')).toContainText('Signed out');
    await expect(row).toContainText('Robin'); // the person stays on this device

    await signIn(page, 'robin@example.com');
    await expect(row.getByRole('status')).toContainText('Synced', { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Who are you?' })).toHaveCount(0);

    await row.getByRole('button', { name: 'Delete account' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete the account' }).click();
    await expect(page.getByRole('list', { name: 'People on this device' })).toHaveCount(0);
    expect(server.userIdFor('robin@example.com')).toBeUndefined();
    await page.goto('./#/more/players');
    await expect(page.getByRole('button', { name: /Robin/ })).toBeVisible(); // still on this device
  });

  test('offline: the app says so and keeps working', async ({ page }) => {
    const server = new FakeAccountServer();
    await wire(page, server);
    server.addUser('robin@example.com', PASSWORD);
    await signIn(page, 'robin@example.com');
    await page.getByLabel('Your name').fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    const row = page.getByRole('list', { name: 'People on this device' }).getByRole('listitem');
    await expect(row.getByRole('status')).toContainText('Synced', { timeout: 15_000 });
    server.online = false;
    await row.getByRole('button', { name: 'Sync now' }).click();
    await expect(row.getByRole('status')).toContainText('Offline');
    server.online = true;
    await row.getByRole('button', { name: 'Sync now' }).click();
    await expect(row.getByRole('status')).toContainText('Synced');
  });

  test('members with accounts can be picked when adding players, and the match reaches their account', async ({
    page,
  }) => {
    const server = new FakeAccountServer();
    await wire(page, server);
    // Sam set up their player on their own phone; Chris has an account but never opened DART.
    const sam = server.addUser('sam@example.com', PASSWORD);
    const tok = (
      server.handle('/auth/v1/token?grant_type=password', {}, { email: 'sam@example.com', password: PASSWORD })
        .body as { access_token: string }
    ).access_token;
    const samPlayer = { id: 'sam-player', name: 'Sam', archived: false, createdAt: 1, updatedAt: 1, userId: sam };
    server.handle(
      '/rest/v1/rpc/acct_push',
      { authorization: `Bearer ${tok}` },
      { p_items: [{ kind: 'player', key: samPlayer.id, data: samPlayer, ts: 1 }] },
    );
    const chris = server.addUser('chris@example.com', PASSWORD);

    // Only Alex signs in on this device.
    server.addUser('alex@example.com', PASSWORD);
    await signIn(page, 'alex@example.com');
    await page.getByLabel('Your name').fill('Alex');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('list', { name: 'People on this device' })).toContainText('Alex');

    // Sam's player arrives from their account without being picked: everyone's stats are on every device.
    await page.goto('./#/more/players');
    await expect(page.getByRole('button', { name: /^Sam/ })).toBeVisible({ timeout: 20_000 });

    await page.goto('./#/play/practice/doubles');
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    const others = page.getByRole('list', { name: 'Other members' });
    await expect(others.getByRole('button', { name: /chris@example\.com/ })).toContainText('not set up yet');

    // A member never set up is named here.
    await others.getByRole('button', { name: /chris@example\.com/ }).click();
    await expect(page.getByRole('heading', { name: 'Who is this?' })).toBeVisible();
    await page.getByLabel('Their name').fill('Chris');
    await page.getByRole('button', { name: 'Save player' }).click();
    await expect(page.getByRole('heading', { name: 'Who is this?' })).toHaveCount(0);
    await expect.poll(() => server.playerOf(chris)?.name, { timeout: 20_000 }).toBe('Chris');
    await page.getByRole('button', { name: 'Remove Chris' }).click();

    // Alex (signed in here) and Sam (a member) play a match.
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByRole('list', { name: 'Players' }).getByRole('button', { name: /^Alex/ }).click();
    await page.getByRole('button', { name: '+ Add player or guest' }).click();
    await page.getByRole('list', { name: 'Players' }).getByRole('button', { name: /^Sam/ }).click();
    await page.getByRole('group', { name: 'Doubles' }).getByText('Choose').click();
    for (let n = 1; n <= 20; n++)
      if (n !== 5) await page.getByRole('button', { name: `Double ${n}`, exact: true }).click();
    await page.getByRole('button', { name: 'Bull', exact: true }).click();
    await page.getByRole('button', { name: /^Start/ }).click();
    await page.getByRole('button', { name: 'Double', exact: true }).click();
    await page.getByRole('button', { name: 'Double 5', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Miss', exact: true }).click();
    await page.getByRole('button', { name: 'Submit visit' }).click();
    await expect(page.getByRole('heading', { name: 'Alex wins' })).toBeVisible();

    const samGames = () => [...(server.items.get(sam)?.keys() ?? [])].filter((k) => k.startsWith('game:')).length;
    await expect.poll(samGames, { timeout: 20_000 }).toBe(1);
  });
});
