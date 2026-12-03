import { describe, expect, it } from 'vitest';
import { FAKE_USERS } from '../test/fakeAuthServer';
import { USERS } from '../test/harness';
import { BACK_OFFICE_GROUPS } from './nav';
import { DASHBOARD_PERMISSION, MENU_GROUPS, firstBackOfficePage, firstPage, menuFor } from './menu';

/** What a fake person holds, as `auth.can` answers it. */
const canOf = (identifier: string) => {
  const user = FAKE_USERS[identifier];
  if (user === undefined) throw new Error(`No fake user ${identifier}`);
  return (permission: string) => user.permissions.includes(permission);
};
const DRIVER = 'kwesi.appiah@hakoremfarms.com';
const ACCOUNTANT_ENROLLED = 'esi.boateng@hakoremfarms.com';

describe('where each role starts after sign-in (the owner, 2026-12-03; ADR 0064)', () => {
  it('the Owner keeps the dashboard', () => {
    expect(firstPage(canOf(USERS.owner.identifier))).toBe('/');
  });

  it("the Cashier starts on the till's sale screen", () => {
    expect(firstPage(canOf(USERS.cashier.identifier))).toBe('/pos');
  });

  it("the Driver starts on today's run", () => {
    expect(firstPage(canOf(DRIVER))).toBe('/driver');
  });

  it.each([
    ['manager', USERS.manager.identifier, '/approvals'],
    ['accountant', ACCOUNTANT_ENROLLED, '/approvals'],
    ['sales', USERS.sales.identifier, '/orders'],
    ['storekeeper', USERS.storekeeper.identifier, '/fulfilments'],
    ['farm hand', USERS.farmHand.identifier, '/weights'],
  ])('the %s starts on the first page of their own menu, %s', (_role, identifier, start) => {
    const can = canOf(identifier);
    expect(firstPage(can)).toBe(start);
    expect(menuFor(can)[0]?.path).toBe(start);
  });

  it('nobody but the holder of the dashboard is offered it, and nobody else starts on it', () => {
    for (const [identifier, user] of Object.entries(FAKE_USERS)) {
      const can = canOf(identifier);
      const offered = menuFor(can).some((item) => item.key === 'dashboard');
      expect(offered, user.roleName).toBe(user.permissions.includes(DASHBOARD_PERMISSION));
      if (!offered) expect(firstPage(can), user.roleName).not.toBe('/');
    }
  });

  it('a person who holds nothing the menu needs still has a first page: Settings', () => {
    expect(firstPage(() => false)).toBe('/settings');
    expect(firstBackOfficePage(() => false)).toBe('/settings');
  });
});

describe('Labels beside Products in Catalogue (the owner, 2026-12-03)', () => {
  it('Labels is in Catalogue, straight after Products, and no longer in Stock', () => {
    const keys = (group: string) =>
      MENU_GROUPS.find((g) => g.key === group)?.items.map((item) => item.key) ?? [];
    expect(keys('stock')).not.toContain('labels');
    const catalogue = keys('catalogue');
    expect(catalogue.indexOf('labels')).toBe(catalogue.indexOf('products') + 1);
  });

  it("moves only the Farm hand's start page", () => {
    // Every fake person's start before the move (F13c), the Farm hand's aside.
    const before: Record<string, string> = {
      Owner: '/',
      Manager: '/approvals',
      Cashier: '/pos',
      Storekeeper: '/fulfilments',
      Driver: '/driver',
      'Farm hand': '/labels',
      Accountant: '/approvals',
      Sales: '/orders',
    };
    for (const [identifier, user] of Object.entries(FAKE_USERS)) {
      if (user.realm === 'INVESTOR') continue;
      const start = firstPage(canOf(identifier));
      if (user.roleName === 'Farm hand') expect(start).toBe('/weights');
      else expect(start, user.roleName).toBe(before[user.roleName]);
    }
  });
});

describe("the till's way back to the back office", () => {
  it('is the first back office page, never the till itself', () => {
    expect(firstBackOfficePage(canOf(USERS.cashier.identifier))).toBe('/orders');
    expect(firstBackOfficePage(canOf(USERS.owner.identifier))).toBe('/');
    expect(firstBackOfficePage(canOf(USERS.manager.identifier))).toBe('/approvals');
  });
});

describe('the sidebar and the menu are one list', () => {
  it('the sidebar shows every menu item, in the same order, each with an icon', () => {
    expect(BACK_OFFICE_GROUPS.map((group) => group.key)).toEqual(
      MENU_GROUPS.map((group) => group.key),
    );
    expect(BACK_OFFICE_GROUPS.flatMap((group) => group.items.map((item) => item.path))).toEqual(
      MENU_GROUPS.flatMap((group) => group.items.map((item) => item.path)),
    );
    for (const item of BACK_OFFICE_GROUPS.flatMap((group) => group.items)) {
      expect(item.icon, item.key).toBeDefined();
    }
  });
});
