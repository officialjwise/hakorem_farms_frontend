import { PORTAL_ROUTES, PUBLIC_ROUTES } from '../../support/consoleRoutes';
import { submitLogin, TOTP_CODE } from '../../support/helpers';
import { shoot, viewport, WIDTHS } from '../../support/screenshotSet';
import { expect, test } from '../../support/test';

/** The fake's investor, who has set up her authenticator (fakeAuthServer.ts, FAKE_INVESTORS). */
const INVESTOR = { identifier: 'esi.bonsu@example.com', password: 'Cocoa-Harvest-2026!' };

/**
 * F13's full set, the investor portal: every route, before and after sign-in, light theme. Tagged
 * `@screenshots`; see `support/screenshotSet.ts`.
 */
for (const width of WIDTHS) {
  test(`@screenshots F13 the investor portal at ${width}`, async ({ page }) => {
    test.slow();
    await page.setViewportSize(viewport(width));
    await page.emulateMedia({ colorScheme: 'light' });
    const before = PORTAL_ROUTES.filter((r) => (PUBLIC_ROUTES as readonly string[]).includes(r));
    for (const route of before) {
      await page.goto(route);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await shoot(page, 'portal', route, width);
    }
    await page.goto('/login');
    await submitLogin(page, INVESTOR);
    await page.getByLabel(/^code/i).fill(TOTP_CODE);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Your investment' })).toBeVisible();
    for (const route of PORTAL_ROUTES.filter((r) => !before.includes(r))) {
      await page.goto(route);
      await page.getByRole('main').or(page.getByRole('alert')).first().waitFor();
      await page.waitForLoadState('networkidle');
      await shoot(page, 'portal', route, width);
    }
  });
}
