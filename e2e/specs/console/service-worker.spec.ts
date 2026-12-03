import type { Page } from '@playwright/test';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  USERS,
} from '../../support/helpers';
import { expect, test } from '../../support/test';
import { installTillServer, openTillShift, type SentSale } from '../../support/till';
import { PEOPLE, installTillPins } from '../../support/tillPins';

/**
 * F13: the console's service worker, one strategy per route class (ADR 0061), against the production
 * build. Every file the build made is cached at install; a page comes from the network, or from the
 * worker's copy of its document when there is none; the API is never answered by the worker; and a till
 * reloaded with no network starts, locked, for the shift's cashier. At 360 px, axe on the offline states.
 */
test.use({ serviceWorkers: 'allow' });

const serverTotal = (sale: SentSale) => sale.tenders.reduce((sum, t) => sum + t.amountPesewas, 0);

/** Waits until the worker has cached everything and is in charge of this page. */
async function workerInCharge(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller === null) {
      await new Promise((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
      );
    }
  });
}

test('the worker caches every file the build made, and never answers the API', async ({
  page,
  request,
  api,
}) => {
  await page.goto('/login');
  await workerInCharge(page);
  const worker = await (await request.get('/sw.js')).text();
  const listed = JSON.parse(/JSON\.parse\('(.*?)'\)/.exec(worker)?.[1] ?? '[]') as string[];
  expect(listed).toEqual(
    expect.arrayContaining([
      '/index.html',
      '/pos.html',
      '/manifest.webmanifest',
      '/pos.webmanifest',
    ]),
  );
  // Every on-demand till and back-office chunk (DEPLOYMENT section 2, ADR 0032).
  expect(
    listed.filter((path) => path.startsWith('/assets/') && path.endsWith('.js')).length,
  ).toBeGreaterThan(100);
  expect(listed.some((path) => path.endsWith('.map'))).toBe(false);
  const cached = await page.evaluate(async () => {
    const names = (await caches.keys()).filter((name) => name.startsWith('hk-console-'));
    const cache = await caches.open(names[0] ?? '');
    return { caches: names.length, files: (await cache.keys()).length };
  });
  expect(cached).toEqual({ caches: 1, files: listed.length });

  // With the worker in charge, sign-in still goes to the API (the test's fake sees it).
  const before = api.log.length;
  await signIn(page, USERS.cashier, '/settings');
  await expect(page.getByRole('heading', { level: 1, name: 'Display' })).toBeVisible();
  expect(api.log.length).toBeGreaterThan(before);
});

test('with no network, a page opens from the worker’s copy and says in words what it cannot do', async ({
  page,
  context,
  api,
}) => {
  await page.goto('/login');
  await workerInCharge(page);
  await api.setNetwork(context, false);

  // The back office needs the server: its own document opens and says so, with a way to try again.
  await page.goto('/');
  await expect(page.getByText('We could not check your session')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);

  // The till's document, for /pos, with no session kept on this device: the same words, not a browser error.
  await page.goto('/pos/queue');
  await expect(page.getByText('We could not check your session')).toBeVisible();

  // The network back: the same page answers from the server.
  await api.setNetwork(context, true);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page).toHaveURL(/\/login/);
});

test('a till reloaded with no network starts locked for the shift’s cashier, sells, and sends it once back', async ({
  page,
  context,
  api,
}) => {
  const server = installTillServer(api, serverTotal);
  installTillPins(api);
  await openTillShift(page);
  await workerInCharge(page);

  await api.setNetwork(context, false);
  await page.reload();
  // Started from the device's own copy of the session, and locked until the cashier's PIN (ADR 0061).
  await expect(page.getByRole('heading', { name: 'This till is locked' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'This sale' })).toBeHidden();
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await page.getByLabel(/^PIN/).first().fill(PEOPLE.cashier.pin);
  await page.getByRole('button', { name: 'Open the till' }).click();
  await expect(page.getByRole('heading', { name: 'Find an item' })).toBeVisible();

  await page.getByRole('button', { name: 'Tomatoes, crate' }).click();
  await page.getByRole('button', { name: 'Take payment' }).click();
  await page.getByRole('textbox', { name: /^Cash handed over/ }).fill('650');
  await page.getByRole('button', { name: 'Review the sale' }).click();
  await page.getByRole('button', { name: 'Complete the sale' }).click();
  await expect(page.getByText('Kept on this till as P-T1-312-0001')).toBeVisible();
  expect(server.batches).toHaveLength(0);

  await api.setNetwork(context, true);
  await expect(page.locator('[data-slot="queue-count"]')).toContainText('All sent', {
    timeout: 30_000,
  });
  expect(server.batches.flatMap((batch) => batch.sales)).toHaveLength(1);
});

test('a till with no kept session does not start offline: a cashier who signed out is not let back in', async ({
  page,
  context,
  api,
}) => {
  installTillServer(api, serverTotal);
  installTillPins(api);
  await openTillShift(page);
  await workerInCharge(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page
    .getByRole('dialog', { name: 'Sign out of the point of sale?' })
    .getByRole('button', { name: 'Sign out' })
    .click();
  await expect(page).toHaveURL(/\/login/);

  await api.setNetwork(context, false);
  await page.goto('/pos');
  await expect(page.getByText('We could not check your session')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This till is locked' })).toHaveCount(0);
});
