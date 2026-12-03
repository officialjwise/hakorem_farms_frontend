import { PORTAL_ROUTES } from '../support/consoleRoutes';
import { person, signInAs } from './people';
import { expectPageWorks, test } from './test';

/**
 * The investor portal on its own address (ADR 0058) against the API on this computer: the investor signs
 * in with a password and a code, and opens every page of the portal on real figures.
 */
test('investor: signs in on the portal and opens every page', async ({ page }) => {
  test.slow();
  await signInAs(page, person('investor'), '/');
  for (const path of PORTAL_ROUTES.filter(
    (route) => !route.includes('login') && !route.includes('password'),
  )) {
    await test.step(path, async () => {
      await page.goto(path);
      await expectPageWorks(page, `the investor on ${path}`);
    });
  }
});
