import { expect, test } from '../../support/test';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';

/**
 * Where each role lands after sign-in (the owner, 2026-12-03; ADR 0064): its own first useful page, never
 * "The dashboard is for the owner". The Owner keeps the dashboard, the Cashier goes to the till's sale
 * screen, the Driver to today's run, and every other role to the first page of its own menu. Signed in as
 * a person does, with no `next`, at 360 px; each landing passes axe with no sideways scroll.
 *
 * Labels sits in Catalogue beside Products (the owner, 2026-12-03), so the Farm hand starts on Weights;
 * every other role's start is the one it had before the move, which this table proves.
 */

const REFUSAL = 'The dashboard is for the owner';

const LANDINGS = [
  { role: 'owner', user: USERS.owner, totp: true, path: '/', heading: 'Dashboard' },
  { role: 'manager', user: USERS.manager, totp: true, path: '/approvals', heading: 'Approvals' },
  {
    role: 'accountant',
    user: USERS.accountantEnrolled,
    totp: true,
    path: '/approvals',
    heading: 'Approvals',
  },
  { role: 'cashier', user: USERS.cashier, totp: false, path: '/pos', heading: 'Point of sale' },
  { role: 'sales', user: USERS.sales, totp: false, path: '/orders', heading: 'Orders' },
  {
    role: 'storekeeper',
    user: USERS.storekeeper,
    totp: false,
    path: '/fulfilments',
    heading: 'Picking',
  },
  { role: 'farm hand', user: USERS.farmHand, totp: false, path: '/weights', heading: 'Weights' },
  { role: 'driver', user: USERS.driver, totp: false, path: '/driver', heading: "Today's run" },
] as const;

for (const { role, user, totp, path, heading } of LANDINGS) {
  test(`the ${role} signs in and lands on ${path}`, async ({ page }) => {
    if (totp) await signInWithTotp(page, user);
    else await signIn(page, user);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page).toHaveURL(path);
    await expect(page.getByText(REFUSAL)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });
}

test('later in the day, the start page still leads a role to its own first page', async ({
  page,
}) => {
  await signIn(page, USERS.sales, '/quotes');
  await expect(page.getByRole('heading', { level: 1, name: 'Quotes' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();
  await expect(page).toHaveURL('/orders');
  await expect(page.getByText(REFUSAL)).toHaveCount(0);
  // Not offered in the menu either: the dashboard is the Owner's.
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog').getByRole('navigation', { name: 'Main navigation' });
  await expect(menu.getByRole('link', { name: 'Orders' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveCount(0);
});
