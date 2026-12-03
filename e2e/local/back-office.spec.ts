import { person, signInAs, type Role } from './people';
import { expect, expectPageWorks, test } from './test';

/**
 * Every staff role against the API on this computer (docs/LOCAL_TESTING.md): the role signs in, lands on
 * its own first page, and opens every page in its own menu. The menu offers only what the role's
 * permissions open, so this is each role's day as the console offers it, read from real demo data: a page
 * the API refuses, a screen that breaks on a real record, an axe finding or a sideways scroll at 360 px
 * fails it. One sign-in per role, to stay well inside the API's sign-in limit.
 *
 * Where sign-in lands (the owner, 2026-12-03; ADR 0064): the Owner on the dashboard, the Cashier on the
 * till's sale screen, the Driver on today's run, and every other role on the first page of its own menu.
 * No role lands on, or is offered, the dashboard's refusal.
 */

/** What the dashboard says to a role that may not see it. No role may meet it now. */
const DASHBOARD_REFUSAL = 'The dashboard is for the owner';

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

/** The start pages the owner named. Every other role's is read from its own menu. */
const NAMED_START: Partial<Record<Role, string>> = {
  owner: '/',
  cashier: '/pos',
  driver: '/driver',
};

for (const role of STAFF) {
  test(`${role}: signs in to their own first page and opens every page in their menu`, async ({
    page,
  }) => {
    test.slow();
    const who = person(role);
    // No `next`: where sign-in itself takes this person.
    await signInAs(page, who);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
    const named = NAMED_START[role];
    if (named !== undefined) await expect(page, `${role}'s start page`).toHaveURL(named);
    const start = new URL(page.url()).pathname;
    await expect(page.getByText(DASHBOARD_REFUSAL), `${role} landed on a refusal`).toHaveCount(0);
    if (start.startsWith('/pos')) {
      // The till is its own document; the till spec takes it through a sale.
      await expect(page.getByRole('heading', { level: 1, name: 'Point of sale' })).toBeVisible();
    } else {
      await expectPageWorks(page, `${role} on their start page, ${start}`);
    }

    // The menu, from a back office page every role may open.
    await page.goto('/settings');
    await expectPageWorks(page, `${role} on /settings`);
    await page.getByRole('button', { name: 'Menu' }).click();
    const menu = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(menu).toBeVisible();
    const offered = [
      ...new Set(
        await menu
          .getByRole('link', { includeHidden: true })
          .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? '')),
      ),
    ].filter((href) => href.startsWith('/'));
    expect(start, `${role} did not land on the first page of their menu`).toBe(offered[0]);
    if (role !== 'owner') expect(offered, `${role} is offered the dashboard`).not.toContain('/');
    const pages = offered.filter((href) => !href.startsWith('/pos'));
    expect(pages.length, `${role}'s menu offers no page`).toBeGreaterThan(0);
    await page.keyboard.press('Escape');

    for (const path of pages) {
      await test.step(path, async () => {
        await page.goto(path);
        await expectPageWorks(page, `${role} on ${path}`);
      });
    }
  });
}
