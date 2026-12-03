import { person, signInAs, type Role } from './people';
import { expect, expectPageWorks, test } from './test';

/**
 * Every staff role against the API on this computer (docs/LOCAL_TESTING.md): the role signs in and opens
 * every page in its own menu. The menu offers only what the role's permissions open, so this is each
 * role's day as the console offers it, read from real demo data: a page the API refuses, a screen that
 * breaks on a real record, an axe finding or a sideways scroll at 360 px fails it. One sign-in per role, to
 * stay well inside the API's sign-in limit.
 */

/** What the dashboard says to every role but the Owner, by design (its figures are the Owner's). */
const DASHBOARD_IS_THE_OWNERS = 'The dashboard is for the owner';

const STAFF: Role[] = [
  'owner',
  'manager',
  'accountant',
  'cashier',
  'sales',
  'storekeeper',
  'farmHand',
  'driver',
];

for (const role of STAFF) {
  test(`${role}: signs in and opens every page in their menu`, async ({ page }) => {
    test.slow();
    const who = person(role);
    await signInAs(page, who, '/');
    await expectPageWorks(page, `${role} on the dashboard`, { refusal: DASHBOARD_IS_THE_OWNERS });

    await page.getByRole('button', { name: 'Menu' }).click();
    const menu = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(menu).toBeVisible();
    const pages = [
      ...new Set(
        await menu
          .getByRole('link', { includeHidden: true })
          .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? '')),
      ),
    ].filter((href) => href.startsWith('/') && !href.startsWith('/pos'));
    expect(pages.length, `${role}'s menu offers no page`).toBeGreaterThan(0);
    await page.keyboard.press('Escape');

    for (const path of pages) {
      await test.step(path, async () => {
        await page.goto(path);
        await expectPageWorks(page, `${role} on ${path}`, {
          ...(path === '/' ? { refusal: DASHBOARD_IS_THE_OWNERS } : {}),
        });
      });
    }
  });
}
