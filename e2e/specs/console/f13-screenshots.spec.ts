import type { Page } from '@playwright/test';
import { BACK_OFFICE_ROUTES, PUBLIC_ROUTES, TILL_ROUTES, fill } from '../../support/consoleRoutes';
import { signInWithTotp, USERS } from '../../support/helpers';
import { shoot, viewport, WIDTHS } from '../../support/screenshotSet';
import { test } from '../../support/test';
import { installTillServer, openTillShift, type SentSale } from '../../support/till';
import { installTillPins } from '../../support/tillPins';

/**
 * F13's full set, the console: every back-office route as the Owner (light theme), the routes before
 * sign-in, and every till route on a till with a shift open (dark theme, as the till is used). Tagged
 * `@screenshots`, so `pnpm test:e2e` leaves it out; see `support/screenshotSet.ts`.
 */
const PER_TEST = 15;
const signedIn = BACK_OFFICE_ROUTES.filter(
  (route) => !(PUBLIC_ROUTES as readonly string[]).includes(route),
);
const groups = Array.from({ length: Math.ceil(signedIn.length / PER_TEST) }, (_, i) =>
  signedIn.slice(i * PER_TEST, (i + 1) * PER_TEST),
);

/** Opens a route and waits until it has settled: its main region or its alert, and no request running. */
async function settle(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.getByRole('main').or(page.getByRole('alert')).first().waitFor();
  await page.waitForLoadState('networkidle');
  await page
    .getByText(/^Loading/)
    .first()
    .waitFor({ state: 'detached', timeout: 10_000 })
    .catch(() => undefined);
}

const serverTotal = (sale: SentSale) => sale.tenders.reduce((sum, t) => sum + t.amountPesewas, 0);

for (const width of WIDTHS) {
  test.describe(`@screenshots F13 console at ${width}`, () => {
    test.use({ viewport: viewport(width) });

    test('before sign-in', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'light' });
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route);
        await page.getByRole('heading', { level: 1 }).waitFor();
        await shoot(page, 'back-office', route, width);
      }
    });

    for (const [index, routes] of groups.entries()) {
      test(`the back office ${index + 1} of ${groups.length}`, async ({ page }) => {
        test.slow();
        await page.emulateMedia({ colorScheme: 'light' });
        await signInWithTotp(page, USERS.owner, '/');
        for (const route of routes) {
          await settle(page, fill(route));
          await shoot(page, 'back-office', route, width);
        }
      });
    }

    test('the till, set up with a shift open', async ({ page, api }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: 'dark' });
      installTillServer(api, serverTotal);
      installTillPins(api);
      await openTillShift(page);
      for (const route of TILL_ROUTES.filter((r) => r.startsWith('/pos'))) {
        await settle(page, fill(route));
        await shoot(page, 'till', route, width);
      }
    });
  });
}
