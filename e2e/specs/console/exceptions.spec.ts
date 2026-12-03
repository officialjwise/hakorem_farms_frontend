import { expect, test } from '../../support/test';
import {
  confirmStepUp,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';

/** The contract example's URGENT stock conflict: goat G-0171 sold at two tills. */
const STOCK_CONFLICT = '019a7b12-f5e9-7141-b679-1ce8547495c6';
const OWNER = { id: '019a7a86-1c4e-7b9a-9e2f-5d3c8a1b7e04', displayName: 'Ama Mensah' };

type Body = Record<string, unknown>;

/**
 * F12's gate, the part that is what went wrong: the owner opens today's exception report without asking
 * anyone, reads the urgent items first with who, when, how much and the record behind each, and marks one
 * reviewed with a note (`reviewException`, CR-059, 2.48.0).
 */
for (const scheme of ['light', 'dark'] as const) {
  test.describe(`the daily exception report, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test('the owner reads what went wrong today, urgent first, and marks one reviewed', async ({
      page,
      api,
    }) => {
      const reviews = new Map<string, Body>();
      const items = new Map<string, Body>();
      api.respond('reviewException', (request, path) => {
        const id = path.split('/')[2] ?? '';
        const review = {
          reviewedBy: OWNER,
          reviewedAt: '2026-11-19T17:05:00Z',
          note: (request as { note: string }).note,
        };
        reviews.set(id, review);
        return { ...items.get(id), review };
      });
      api.rewrite('getDailyExceptionReport', (body) => {
        const report = body as Body & { items: Body[] };
        for (const item of report.items) items.set(String(item.id), item);
        return {
          ...report,
          items: report.items.map((item) => ({
            ...item,
            review: reviews.get(String(item.id)) ?? null,
          })),
        };
      });
      await signInWithTotp(page, USERS.owner, '/');
      await page.getByRole('button', { name: /^Notifications/ }).click();
      await page.getByRole('link', { name: 'Open the daily exception report' }).click();
      await expect(
        page.getByRole('heading', { level: 1, name: 'Daily exception report' }),
      ).toBeVisible();
      const list = page.getByRole('list', { name: 'Exceptions, urgent first' });
      const cards = list.getByRole('listitem');
      await expect(cards.first()).toContainText('Urgent');
      await expect(cards.first()).toContainText('Not reviewed');
      await expect(cards.last()).toContainText('For information');
      const conflict = cards.filter({ hasText: 'Goat G-0171 sold offline at till T2' });
      await expect(conflict).toContainText('Nana Yeboah');
      await expect(conflict).toContainText('GH₵589.00');
      await expect(conflict).toContainText('stock conflict');
      const voided = cards.filter({ hasText: 'Sale voided' });
      await expect(voided.getByRole('link', { name: 'Open the sale' })).toHaveAttribute(
        'href',
        '/orders/019a7b12-5b3e-7fd0-a508-05d2f3ff7eb0',
      );
      await expectNoAxeViolations(page);
      await expectNoHorizontalScroll(page);

      await conflict.getByRole('button', { name: /^Mark reviewed/ }).click();
      const dialog = page.getByRole('dialog', { name: 'Mark this exception reviewed' });
      await dialog.getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(dialog.getByText('Required').first()).toBeVisible();
      await dialog
        .getByLabel(/What you found or did/)
        .fill('Called Nana: T2 was offline. The second sale is reversed.');
      await expectNoAxeViolations(page);
      await dialog.getByRole('button', { name: 'Mark reviewed' }).click();
      await expect(dialog).toBeHidden();
      const reviewed = cards.filter({ hasText: 'Goat G-0171 sold offline at till T2' });
      await expect(reviewed).toContainText('Reviewed by Ama Mensah');
      await expect(reviewed).toContainText('Called Nana: T2 was offline.');
      // Still urgent, so still before every REVIEW item, but after the urgent item nobody has reviewed.
      await expect(cards.nth(1)).toContainText('Goat G-0171 sold offline at till T2');
      const sent = api.log.filter((entry) => entry.operationId === 'reviewException');
      expect(sent.map((entry) => entry.path)).toEqual([`/exceptions/${STOCK_CONFLICT}/review`]);
      expect(sent[0]?.outcome).toBe('prism');
    });
  });
}

test('a day with nothing raised says so in words', async ({ page, api }) => {
  api.rewrite('getDailyExceptionReport', (body) => ({
    ...(body as Body),
    counts: [],
    countLines: [],
    items: [],
  }));
  await signInWithTotp(page, USERS.owner, '/exceptions');
  await expect(page.getByText('Nothing went wrong on this day')).toBeVisible();
  await expectNoAxeViolations(page);
});

test('an item that names the reader is not offered to them: someone else reviews it', async ({
  page,
  api,
}) => {
  api.rewrite('getDailyExceptionReport', (body) => {
    const report = body as Body & { items: Body[] };
    return {
      ...report,
      items: report.items.map((item) =>
        item['kind'] === 'PRICE_OVERRIDE' ? { ...item, actor: OWNER, review: null } : item,
      ),
    };
  });
  await signInWithTotp(page, USERS.owner, '/exceptions');
  const mine = page
    .getByRole('list', { name: 'Exceptions, urgent first' })
    .getByRole('listitem')
    .filter({ hasText: 'Price different from the list' });
  await expect(mine).toContainText(
    'This names you, so someone else who reviews exceptions marks it reviewed.',
  );
  await expect(mine.getByRole('button', { name: /^Mark reviewed/ })).toHaveCount(0);
  await expectNoAxeViolations(page);
});

test('the header shows only what nobody reviewed, each item with its source; counted controls read as a count', async ({
  page,
  api,
}) => {
  api.rewrite('listExceptions', (body) => {
    const page = body as Body & { data: Body[] };
    return { ...page, data: page.data.filter((item) => item['review'] === null) };
  });
  await signInWithTotp(page, USERS.owner, '/exceptions');
  const list = page.getByRole('list', { name: 'Exceptions, urgent first' });
  const voided = list.getByRole('listitem').filter({ hasText: 'Sale voided' });
  await expect(voided).toContainText('Void approved');
  // 2.52.0: the till sales that sent no receipt token are one count per branch, never a list of sales.
  const counted = page.getByRole('region', { name: 'Counted controls by branch' });
  await expect(counted).toContainText('5 till sales sent no receipt token');
  await expect(counted).toContainText('Threat model case 60');
  // The Owner reads the investor books, so nothing is said to be left out.
  await expect(page.getByText(/investor books .* are left out for you/)).toHaveCount(0);

  const asked = page.waitForRequest((r) => r.url().includes('/exceptions?'));
  await page.getByRole('combobox', { name: 'Show' }).click();
  await page.getByRole('option', { name: 'Not reviewed yet' }).click();
  const query = new URL((await asked).url()).searchParams;
  expect(query.get('reviewed')).toBe('false');
  expect(query.get('date')).not.toBeNull();
  await expect(page.getByText('Only the items nobody has marked reviewed yet')).toBeVisible();
  await expect(list.getByRole('listitem').filter({ hasText: 'Sale voided' })).toHaveCount(0);
  await expect(list.getByRole('listitem').first()).toContainText('Not reviewed');
  // The counted controls are not items, so the filter leaves them as they are.
  await expect(counted).toContainText('5 till sales sent no receipt token');
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
});

test('the Manager is told the investor items are left out, as the server leaves them out', async ({
  page,
}) => {
  await signInWithTotp(page, USERS.manager, '/exceptions');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Daily exception report' }),
  ).toBeVisible();
  await expect(
    page.getByText(/Items about the investor books .* are left out for you/),
  ).toBeVisible();
  await expectNoAxeViolations(page);
});

test('an item someone else reviewed first: the refusal stays in words', async ({ page, api }) => {
  api.refuse('reviewException', 409, 'ALREADY_REVIEWED', 'Already reviewed.');
  await signInWithTotp(page, USERS.owner, '/exceptions');
  const conflict = page
    .getByRole('list', { name: 'Exceptions, urgent first' })
    .getByRole('listitem')
    .filter({ hasText: 'Goat G-0171 sold offline at till T2' });
  await conflict.getByRole('button', { name: /^Mark reviewed/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Mark this exception reviewed' });
  await dialog.getByLabel(/What you found or did/).fill('Checked with Nana.');
  await dialog.getByRole('button', { name: 'Mark reviewed' }).click();
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'The review was not saved' }),
  ).toContainText('Someone has already marked this exception reviewed. Their note stands.');
  await expectNoAxeViolations(page);
});

test('the Owner changes when unpaid checkouts are raised, with an authenticator code; the Manager reads it', async ({
  page,
  api,
}) => {
  await signInWithTotp(page, USERS.owner, '/exceptions');
  const rule = page.locator('[aria-labelledby="checkout-holding-title"]');
  await expect(rule).toContainText('The default applies: it has never been changed.');
  await rule.getByRole('button', { name: 'Change the rule' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change when unpaid checkouts are raised' });
  await dialog.getByLabel(/^Unpaid checkouts/).fill('0');
  await dialog.getByRole('button', { name: 'Save the rule' }).click();
  await expect(dialog).toContainText('Enter a whole number, 1 or more.');
  await dialog.getByLabel(/^Unpaid checkouts/).fill('5');
  await expectNoAxeViolations(page);
  const sent = page.waitForRequest(
    (r) =>
      r.method() === 'PUT' &&
      r.url().endsWith('/admin/settings/rpt.checkout_holding.unpaid_checkouts'),
  );
  await dialog.getByRole('button', { name: 'Save the rule' }).click();
  await confirmStepUp(page);
  const request = await sent;
  expect(request.postDataJSON()).toEqual({ value: 5, version: 0 });
  await expect(dialog).toBeHidden();
  // A good outcome is a polite status, not an alert.
  await expect(rule.getByRole('status')).toContainText('Saved: raised at 5 unpaid checkouts');
  expect(api.log.filter((e) => e.operationId === 'updateSetting').at(-1)?.outcome).toBe('prism');
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
});

test('the Manager reads the unpaid-checkout rule and cannot change it', async ({ page }) => {
  await signInWithTotp(page, USERS.manager, '/exceptions');
  const rule = page.locator('[aria-labelledby="checkout-holding-title"]');
  await expect(rule).toContainText('Only the Owner changes it.');
  await expect(rule.getByRole('button', { name: 'Change the rule' })).toHaveCount(0);
});

test('a cashier sees the permission-denied state, not a broken page', async ({ page }) => {
  await signIn(page, USERS.cashier, '/settings');
  await page.getByRole('heading', { level: 1, name: 'Display' }).waitFor();
  await page.goto('/exceptions');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('You do not have access to this page');
  await expect(alert).toContainText('rpt.exceptions.read');
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
});
