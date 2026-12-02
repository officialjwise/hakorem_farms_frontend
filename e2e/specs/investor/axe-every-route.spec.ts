import { PORTAL_ROUTES, PUBLIC_ROUTES } from '../../support/consoleRoutes';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  submitLogin,
  TOTP_CODE,
} from '../../support/helpers';
import { expect, test } from '../../support/test';

/** The fake's investor, who has set up her authenticator (fakeAuthServer.ts, FAKE_INVESTORS). */
const INVESTOR = { identifier: 'esi.bonsu@example.com', password: 'Cocoa-Harvest-2026!' };

/**
 * F13: axe (WCAG 2.2 AA) on every route of the investor portal, in both themes, at 360 px, with no
 * sideways scroll. The list is every route the portal declares (`routeSweep.test.ts` holds it).
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`axe on every portal route, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('every route, before and after sign-in', async ({ page }) => {
      for (const route of PORTAL_ROUTES.filter((r) =>
        (PUBLIC_ROUTES as readonly string[]).includes(r),
      )) {
        await test.step(route, async () => {
          await page.goto(route);
          await page.getByRole('heading', { level: 1 }).waitFor();
          await expectNoAxeViolations(page);
          await expectNoHorizontalScroll(page);
        });
      }
      await page.goto('/login');
      await submitLogin(page, INVESTOR);
      await page.getByLabel(/^code/i).fill(TOTP_CODE);
      await page.getByRole('button', { name: 'Verify' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();
      for (const route of PORTAL_ROUTES.filter(
        (r) => !(PUBLIC_ROUTES as readonly string[]).includes(r),
      )) {
        await test.step(route, async () => {
          await page.goto(route);
          await page.getByRole('main').or(page.getByRole('alert')).first().waitFor();
          await page.waitForLoadState('networkidle');
          await expectNoAxeViolations(page);
          await expectNoHorizontalScroll(page);
        });
      }
    });
  });
}
