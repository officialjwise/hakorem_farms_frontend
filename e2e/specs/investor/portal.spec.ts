import { expect, test, type Page } from '../../support/test';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  submitLogin,
  TOTP_CODE,
  USERS,
} from '../../support/helpers';
import { CONSOLE_URL, INVESTOR_URL } from '../../support/hosts';

/** An address on one host, with or without a query: `at(INVESTOR_URL, '/login')`. */
const at = (origin: string, path: string) =>
  new RegExp(`^${origin.replace(/[.]/g, '\\.')}${path}(\\?.*)?$`);

/** The fake's investor, who has set up her authenticator (fakeAuthServer.ts, FAKE_INVESTORS). */
const INVESTOR = { identifier: 'esi.bonsu@example.com', password: 'Cocoa-Harvest-2026!' };
/** The fake's investor signing in for the first time: the portal sets up his authenticator. */
const NEW_INVESTOR = { identifier: 'kofi.asare@example.com', password: 'Shea-Butter-Hills-2026!' };

/** The code step every investor sign-in ends with (2.63.0): never a password alone. */
async function enterCode(page: Page) {
  await expect(page.getByRole('heading', { level: 1, name: 'Enter your code' })).toBeVisible();
  await page.getByLabel(/^code/i).fill(TOTP_CODE);
  await page.getByRole('button', { name: 'Verify' }).click();
}

/** Signs the investor in on the portal's own host, from `path` there: password, then code. */
async function signInAsInvestor(page: Page, path = '/') {
  await page.goto(path);
  await expect(page).toHaveURL(at(INVESTOR_URL, '/login'));
  await submitLogin(page, INVESTOR);
  await enterCode(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();
}

/** Signs the owner in on the console's host, a different host from the portal's. */
async function signInOnTheConsole(page: Page) {
  await page.goto(`${CONSOLE_URL}/login`);
  await submitLogin(page, USERS.owner);
  await page.getByLabel(/^code/i).fill(TOTP_CODE);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page).toHaveURL(`${CONSOLE_URL}/`);
  await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible();
}

/**
 * The investor portal (ADR 0058, the owner on 2026-11-23): its own build, served on its own host with its
 * own host-only session cookie, never under the console's address. An investor signs in at `/login` there
 * with `loginInvestor` and reads only their own capital, share, distributions, statement and documents.
 * Their browser calls nothing but the investor operations and the sign-in, and loads nothing from the
 * console's host.
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`the investor portal, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('an investor signs in and reads their own figures, page by page, at 360 px', async ({
      page,
      api,
    }) => {
      const requested: URL[] = [];
      page.on('request', (request) => requested.push(new URL(request.url())));
      await signInAsInvestor(page);
      await expect(page.getByText('Signed in as Esi Bonsu')).toBeVisible();
      const tiles = page.getByRole('list', { name: 'Your investment' });
      await expect(tiles).toContainText('Your share');
      await expect(tiles).toContainText('Allocated, not yet paid');
      await expectNoAxeViolations(page);
      await expectNoHorizontalScroll(page);

      const nav = page.getByRole('navigation', { name: 'Investor portal' });
      for (const [link, heading, path] of [
        ['Contributions', 'Your contributions and withdrawals', '/capital'],
        ['Distributions', 'Your share of each distribution', '/distributions'],
        ['Statement', 'Your capital statement', '/statement'],
        ['Documents', 'Your documents', '/documents'],
      ] as const) {
        await nav.getByRole('link', { name: link }).click();
        await expect(page).toHaveURL(`${INVESTOR_URL}${path}`);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expect(page.getByRole('table')).toBeVisible();
        await expectNoAxeViolations(page);
        await expectNoHorizontalScroll(page);
      }
      await page
        .getByRole('button', { name: 'Get the file: Investment agreement, June 2025' })
        .click();
      await expect(
        page.getByRole('link', { name: 'Open Investment agreement, June 2025' }),
      ).toBeVisible();

      // Only the sign-in and the investor's own operations were called: no operational read at all.
      const called = api.log.filter((entry) => entry.operationId !== null);
      expect(called.length).toBeGreaterThan(0);
      for (const entry of called) expect(entry.path, entry.path).toMatch(/^\/investor\//);
      // Everything the browser fetched came from the portal's own host; none of it is the console's.
      const portalHost = new URL(INVESTOR_URL).host;
      for (const url of requested) expect(url.host, url.href).toBe(portalHost);
      const scripts = requested.map((url) => url.pathname).filter((path) => path.endsWith('.js'));
      expect(scripts.some((path) => /\/assets\/(main|pos)-/.test(path))).toBe(false);
      // The portal registers no service worker: the console's is the till's and the back office's.
      expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations())).toHaveLength(0);
    });
  });
}

test.describe('an investor signs in with an authenticator code, on the portal only (2.63.0)', () => {
  test('a first sign-in sets up the authenticator; every later one asks for a code', async ({
    page,
    api,
  }) => {
    await page.goto('/login');
    await expect(page.getByText('HaKorem Farms investors')).toBeVisible();
    await expect(page.getByText(/six-digit code from your authenticator app/)).toBeVisible();
    await submitLogin(page, NEW_INVESTOR);
    // The password alone opens nothing: the portal sets up the authenticator first.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Set up two-step sign-in' }),
    ).toBeVisible();
    await expect(page.getByText(/^Investors sign in with a code/)).toBeVisible();
    await expect(page.getByRole('img', { name: /QR code that adds HaKorem Farms/ })).toBeVisible();
    await expect(page.getByText('JBSW Y3DP EHPK 3PXP')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    // A wrong first code stays on screen in words; the key stays too.
    await page.getByLabel(/^code/i).fill('000000');
    await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
    await expect(page.getByRole('alert')).toContainText('That code is wrong');
    await expect(page.getByText('JBSW Y3DP EHPK 3PXP')).toBeVisible();

    await page.getByLabel(/^code/i).fill(TOTP_CODE);
    await page.getByRole('button', { name: 'Turn on two-step sign-in' }).click();
    await expect(
      page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem'),
    ).toHaveCount(8);
    await expectNoAxeViolations(page);
    await page.getByRole('checkbox', { name: 'I have kept these codes somewhere safe' }).check();
    await page.getByRole('button', { name: 'Continue to HaKorem Farms' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();
    await expect(page.getByText('Signed in as Kofi Asare')).toBeVisible();

    // Signed out, the next sign-in asks for the code from the app.
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(at(INVESTOR_URL, '/login'));
    await submitLogin(page, NEW_INVESTOR);
    await expect(page.getByRole('heading', { level: 1, name: 'Enter your code' })).toBeVisible();
    await page.getByLabel(/^code/i).fill('000000');
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('alert')).toContainText('That code is wrong');
    await expectNoAxeViolations(page);
    await page.getByLabel(/^code/i).fill(TOTP_CODE);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();

    // Every request went to the portal's own host, the sign-in steps included.
    const sent = api.log.map((e) => `${e.method} ${e.path}`);
    expect(sent).toContain('POST /auth/investor/login');
    expect(sent).toContain('POST /auth/totp/enrol');
    expect(sent).toContain('POST /auth/totp/confirm');
    expect(sent).toContain('POST /auth/totp/verify');
  });

  test('the API takes an investor sign-in only on the portal’s host, and a staff one only off it', async ({
    page,
  }) => {
    const signIn = (path: string, body: Record<string, string>) =>
      page.evaluate(
        async ([url, payload]) => {
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
          return {
            status: response.status,
            code: ((await response.json()) as { error?: { code?: string } }).error?.code,
          };
        },
        [path, body] as const,
      );
    // On the console's host: the investor's sign-in is refused before any password is checked.
    await page.goto(`${CONSOLE_URL}/login`);
    expect(await signIn('/mock/auth/investor/login', INVESTOR)).toEqual({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    // On the portal's host: the staff sign-in is refused the same way.
    await page.goto(`${INVESTOR_URL}/login`);
    expect(await signIn('/mock/auth/staff/login', USERS.cashier)).toEqual({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    // And each on its own host goes on to the next step.
    const own = await signIn('/mock/auth/investor/login', INVESTOR);
    expect(own.status).toBe(200);
  });
});

test('each host answers only its own document', async ({ request }) => {
  const title = async (url: string) => {
    const response = await request.get(url);
    expect(response.ok(), url).toBe(true);
    return /<title>([^<]*)<\/title>/.exec(await response.text())?.[1];
  };
  for (const path of ['/', '/login', '/capital', '/documents', '/pos', '/users']) {
    expect(await title(`${INVESTOR_URL}${path}`), path).toBe('HaKorem Farms investor portal');
  }
  // The console's address never serves the portal, at `/investor` or at its file's name.
  for (const path of ['/investor', '/investor/login', '/investor.html']) {
    expect(await title(`${CONSOLE_URL}${path}`), path).toBe('HaKorem Farms console');
  }
});

test('a session is its own host’s: neither sign-in reaches the other host', async ({ page }) => {
  // Staff signed in on the console: the portal's host has no session, and asks an investor to sign in.
  await signInOnTheConsole(page);
  await page.goto(`${INVESTOR_URL}/`);
  await expect(page).toHaveURL(at(INVESTOR_URL, '/login'));
  await expect(page.getByText('You are signed in as staff')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expectNoAxeViolations(page);

  // The investor signs in on the portal: the console still holds only the owner's session.
  await submitLogin(page, INVESTOR);
  await enterCode(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();
  await page.goto(`${CONSOLE_URL}/`);
  await expect(page).toHaveURL(`${CONSOLE_URL}/`);
  await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible();
  await expect(page.getByText('You are signed in as an investor')).toHaveCount(0);

  // And the portal still holds the investor's.
  await page.goto(`${INVESTOR_URL}/`);
  await expect(page.getByText('Signed in as Esi Bonsu')).toBeVisible();
});

test('an investor opening the console meets the staff sign-in, which refuses them', async ({
  page,
}) => {
  await signInAsInvestor(page);
  await page.goto(`${CONSOLE_URL}/`);
  await expect(page).toHaveURL(at(CONSOLE_URL, '/login'));
  await submitLogin(page, INVESTOR);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(at(CONSOLE_URL, '/login'));
  await expectNoAxeViolations(page);
});

test('the portal’s sign-in refuses staff', async ({ page }) => {
  await page.goto('/login');
  await submitLogin(page, USERS.cashier);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(at(INVESTOR_URL, '/login'));
  await expectNoAxeViolations(page);
});
