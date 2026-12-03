import type { Page } from '@playwright/test';
import { BACK_OFFICE_ROUTES, PUBLIC_ROUTES, TILL_ROUTES, fill } from '../../support/consoleRoutes';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';
import { test } from '../../support/test';
import { installTillServer, openTillShift, type SentSale } from '../../support/till';
import { installTillPins } from '../../support/tillPins';

/**
 * F13: axe (WCAG 2.2 AA) on every console route, in both themes, at 360 px, with no sideways scroll. The
 * list is every route the documents declare (`routeSweep.test.ts` holds it to the route trees). The back
 * office is visited as the Owner, so each screen is met with its data, or in the state the Owner meets it
 * (a screen for a driver says it is a driver's). The till is visited set up and not.
 */
const PER_TEST = 10;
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
}

async function sweep(page: Page, routes: readonly string[]): Promise<void> {
  for (const route of routes) {
    await test.step(route, async () => {
      await settle(page, fill(route));
      await expectNoAxeViolations(page);
      await expectNoHorizontalScroll(page);
    });
  }
}

const serverTotal = (sale: SentSale) => sale.tenders.reduce((sum, t) => sum + t.amountPesewas, 0);

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`axe on every route, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('the routes before sign-in', async ({ page }) => {
      for (const route of PUBLIC_ROUTES) {
        await test.step(route, async () => {
          await page.goto(route);
          await page.getByRole('heading', { level: 1 }).waitFor();
          await expectNoAxeViolations(page);
          await expectNoHorizontalScroll(page);
        });
      }
    });

    for (const [index, routes] of groups.entries()) {
      test(`the back office ${index + 1} of ${groups.length}: ${routes[0]} to ${routes.at(-1)}`, async ({
        page,
      }) => {
        test.slow();
        await signInWithTotp(page, USERS.owner, '/');
        await sweep(page, routes);
      });
    }

    test('the till, on a device that is not a till', async ({ page }) => {
      await signIn(page, USERS.cashier, '/pos');
      // Sign-in hands over to the till's own document (ADR 0030), a full load: wait until that document
      // has drawn, or the sweep's first visit to /pos aborts it.
      await page.getByText('This till is not set up').waitFor();
      await sweep(
        page,
        TILL_ROUTES.filter((route) => route.startsWith('/pos')),
      );
    });

    test('the till, set up with a shift open', async ({ page, api }) => {
      test.slow();
      installTillServer(api, serverTotal);
      installTillPins(api);
      await openTillShift(page);
      await sweep(
        page,
        TILL_ROUTES.filter((route) => route.startsWith('/pos')),
      );
    });
  });
}
