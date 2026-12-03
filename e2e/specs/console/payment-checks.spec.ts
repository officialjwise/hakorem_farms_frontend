import type { Request } from '@playwright/test';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';
import { expect, test, type Page } from '../../support/test';
import type { FakeApi } from '../../support/fakeApi';

/**
 * The payment checks (F10r): an unverified offline mobile money tender, raised as a reconciliation break.
 * The Owner either confirms the money arrived (`resolveReconciliationBreak` posting `VERIFIED`, 2.22.0) with
 * the evidence, or says it never did (`reversePayment` `MOBILE_MONEY_NOT_RECEIVED`). Each confirmation
 * shows the exact amount and that a different person approves; the 202 stays on screen in words, with the
 * approval request. A refusal stays in words. Every amount is the API's.
 */

const BREAK = '019a7aee-b5d5-7ab1-bfe9-b3e5b9082cc3';
const PAYMENT = '019a7aee-d4c4-7494-89cd-521d32b9cafb';
const APPROVAL = '019a7ae7-b3af-7d28-9260-db5426ee5432';

type Body = Record<string, unknown>;

/** The contract's unverified break, read on its own, and the tender behind it, not yet confirmed. */
function unverifiedTender(
  api: FakeApi,
  status: 'PENDING' | 'FAILED' = 'PENDING',
  pending: { check?: Body | null; payment?: Body | null } = {},
) {
  api.rewrite('getReconciliationBreak', (body) => ({
    ...(body as Body),
    // Nothing waits unless the test says so (the contract's example shows one waiting, CR-067).
    pendingApproval: pending.check ?? null,
    id: BREAK,
    kind: 'UNVERIFIED_PAYMENT',
    payment: { id: PAYMENT, paymentNo: 'PAY-2026-DDW-021911' },
    sourceDocument: null,
    amountPesewas: 25000,
    summary: 'Mobile money tender taken offline at till T2 and not yet verified',
  }));
  api.rewrite('getPayment', (body) => ({
    ...(body as Body),
    pendingApproval: pending.payment ?? null,
    id: PAYMENT,
    paymentNo: 'PAY-2026-DDW-021911',
    status,
    amountPesewas: 25000,
    verification: 'UNVERIFIED',
    provider: null,
    providerReference: null,
    clearedAt: null,
  }));
}

/** Both themes and both densities at 360 px: axe-clean and no sideways scroll. */
async function checkEveryLook(page: Page) {
  await page.mouse.move(0, 0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => animation.playState !== 'running'),
    );
    await expectNoAxeViolations(page);
    for (const density of ['comfortable', 'compact'] as const) {
      await page.evaluate((d) => {
        for (const node of document.querySelectorAll('[data-density]'))
          node.setAttribute('data-density', d);
      }, density);
      await expectNoHorizontalScroll(page);
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

const bodyOf = (request: Request) => request.postDataJSON() as Body;

/** A waiting request as the record names it (CR-067, 2.59.0): roles, never people, decide it. */
function waitingRequest(
  kind: 'PAYMENT_REVERSAL' | 'RECONCILIATION_BREAK',
  action: string,
  status: 'PENDING' | 'EXPIRED' = 'PENDING',
): Body {
  return {
    approvalRequestId: APPROVAL,
    kind,
    status,
    action,
    summary: 'Mobile money tender PAY-2026-DDW-021911 for GH₵250.00',
    amountPesewas: 25000,
    currency: 'GHS',
    requestedBy: { id: '019a7ae7-0000-7000-8000-000000000001', displayName: 'Akosua Mensah' },
    requestedAt: '2026-12-01T10:15:00Z',
    expiresAt: null,
    waitsOn: {
      permission:
        kind === 'PAYMENT_REVERSAL' ? 'pay.reversal.approve' : 'pay.reconciliation.approve',
      roleCodes: ['MANAGER', 'OWNER'],
      requesterCanDecide: false,
    },
  };
}

test.describe('a request waiting on the payment, read from the record (CR-067)', () => {
  test('the check names its waiting confirmation after a reload, and asks nothing more', async ({
    page,
    api,
  }) => {
    unverifiedTender(api, 'PENDING', {
      check: waitingRequest('RECONCILIATION_BREAK', 'CONFIRM_RECEIVED'),
    });
    await signInWithTotp(page, USERS.owner, `/reconciliation/${BREAK}`);
    const notice = page
      .getByRole('alert')
      .filter({ hasText: 'Confirming the money waits for approval' });
    await expect(notice).toContainText('Asked by Akosua Mensah');
    await expect(notice).toContainText('GH₵250.00');
    await expect(notice).toContainText('A different Manager or Owner decides it');
    await expect(notice).toContainText('nothing more can be asked until it is decided');
    await expect(notice.getByRole('link', { name: 'Open the approval request' })).toHaveAttribute(
      'href',
      `/approvals/${APPROVAL}`,
    );
    await expect(page.getByRole('button', { name: 'Confirm the money arrived' })).toHaveCount(0);
    await page.reload();
    await expect(notice).toContainText('Asked by Akosua Mensah');
    await checkEveryLook(page);
  });

  test('the payment names its waiting reversal; an expired one may be asked again', async ({
    page,
    api,
  }) => {
    unverifiedTender(api, 'PENDING', {
      payment: waitingRequest('PAYMENT_REVERSAL', 'REVERSE_NOT_RECEIVED'),
    });
    await signInWithTotp(page, USERS.owner, `/payments/${PAYMENT}`);
    const notice = page
      .getByRole('alert')
      .filter({ hasText: 'Marking the mobile money not received waits for approval' });
    await expect(notice).toContainText('Asked by Akosua Mensah');
    await expect(page.getByRole('button', { name: 'Mobile money not received' })).toHaveCount(0);
    await checkEveryLook(page);

    unverifiedTender(api, 'PENDING', {
      payment: waitingRequest('PAYMENT_REVERSAL', 'REVERSE_NOT_RECEIVED', 'EXPIRED'),
    });
    await page.reload();
    await expect(
      page.getByRole('alert').filter({ hasText: 'The request expired without a decision' }),
    ).toContainText('It can be asked again');
    await expect(page.getByRole('button', { name: 'Mobile money not received' })).toBeVisible();
  });
});

test.describe('the payment checks', () => {
  test('the Owner reads the open checks and confirms an unverified tender arrived, for approval', async ({
    page,
    api,
  }) => {
    test.slow();
    unverifiedTender(api);
    await signInWithTotp(page, USERS.owner, '/reconciliation');
    await expect(page.getByRole('heading', { level: 1, name: 'Payment checks' })).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: 'Mobile money not yet confirmed' });
    await expect(row).toContainText('GH₵250.00');
    await expect(row).toContainText('Open');
    await checkEveryLook(page);

    await row.getByRole('link', { name: 'Mobile money not yet confirmed' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Mobile money not yet confirmed' }),
    ).toBeVisible();
    await expect(page.getByText('A till took this mobile money while offline')).toBeVisible();
    await expect(page.getByRole('link', { name: 'PAY-2026-DDW-021911' })).toHaveAttribute(
      'href',
      `/payments/${PAYMENT}`,
    );
    // Neither a bare close nor suspense is offered for a tender still waiting.
    await expect(page.getByRole('button', { name: 'Mark resolved' })).toHaveCount(0);
    await checkEveryLook(page);

    await page.getByRole('button', { name: 'Confirm the money arrived' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm the mobile money arrived' });
    await expect(dialog).toContainText('GH₵250.00');
    await expect(dialog).toContainText('a different Owner or Manager approves it');
    await dialog.getByRole('button', { name: 'Confirm the money arrived' }).click();
    await expect(dialog.getByText('Required').first()).toBeVisible();
    await dialog
      .getByLabel(/How you know the money arrived/)
      .fill('MTN wallet statement, 13 November, reference 7731049912');
    await expectNoAxeViolations(page);
    const sent = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith(`/reconciliation/breaks/${BREAK}/resolve`),
    );
    await dialog.getByRole('button', { name: 'Confirm the money arrived' }).click();
    expect(bodyOf(await sent)).toEqual({
      note: 'MTN wallet statement, 13 November, reference 7731049912',
      posting: 'VERIFIED',
    });
    await expect(dialog).toBeHidden();
    const waiting = page
      .getByRole('alert')
      .filter({ hasText: 'Confirming the money waits for approval' });
    await expect(waiting).toContainText('Nothing has changed yet');
    await expect(waiting.getByRole('link', { name: 'Open the approval request' })).toHaveAttribute(
      'href',
      /^\/approvals\//,
    );
    const resolved = api.log.filter((e) => e.operationId === 'resolveReconciliationBreak');
    expect(resolved.map((e) => e.outcome)).toEqual(['prism']);
    await checkEveryLook(page);
  });

  test('the Owner marks a tender that never arrived not received, for approval', async ({
    page,
    api,
  }) => {
    unverifiedTender(api);
    api.prefer('reversePayment', 'code=202');
    await signInWithTotp(page, USERS.owner, `/reconciliation/${BREAK}`);
    await page.getByRole('button', { name: 'Mobile money not received' }).click();
    const dialog = page.getByRole('dialog', { name: 'Mark PAY-2026-DDW-021911 not received' });
    await expect(dialog).toContainText('GH₵250.00');
    await expect(dialog).toContainText('the sale is owed again');
    await expect(dialog).toContainText('a different Owner or Manager approves it');
    await dialog
      .getByLabel(/How you know it never arrived/)
      .fill('Not on the MTN statement for 13 to 15 November; customer called.');
    await expectNoAxeViolations(page);
    const sent = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith(`/payments/${PAYMENT}/reverse`),
    );
    await dialog.getByRole('button', { name: 'Send for approval' }).click();
    expect(bodyOf(await sent)).toEqual({
      reasonCode: 'MOBILE_MONEY_NOT_RECEIVED',
      note: 'Not on the MTN statement for 13 to 15 November; customer called.',
    });
    await expect(dialog).toBeHidden();
    const waiting = page
      .getByRole('alert')
      .filter({ hasText: 'Marking the mobile money not received waits for approval' });
    await expect(waiting.getByRole('link', { name: 'Open the approval request' })).toHaveAttribute(
      'href',
      `/approvals/${APPROVAL}`,
    );
    await checkEveryLook(page);
  });

  test('a refusal stays in words: the tender was already confirmed', async ({ page, api }) => {
    unverifiedTender(api);
    api.refuse(
      'resolveReconciliationBreak',
      422,
      'RECONCILIATION_INVALID',
      'The tender is not pending.',
      [{ field: null, code: 'TENDER_NOT_PENDING', message: 'The tender is not pending.' }],
    );
    await signInWithTotp(page, USERS.owner, `/reconciliation/${BREAK}`);
    await page.getByRole('button', { name: 'Confirm the money arrived' }).click();
    const dialog = page.getByRole('dialog', { name: 'Confirm the mobile money arrived' });
    await dialog.getByLabel(/How you know the money arrived/).fill('MTN statement line 14');
    await dialog.getByRole('button', { name: 'Confirm the money arrived' }).click();
    const failure = dialog.getByRole('alert').filter({ hasText: 'The request was not sent' });
    await expect(failure).toContainText('The mobile money is no longer waiting');
    await expectNoAxeViolations(page);
    // Closed, the words stay on the page.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('alert').filter({ hasText: 'The mobile money is no longer waiting' }),
    ).toBeVisible();
  });

  test('once the tender is marked not received, the check closes with a note alone', async ({
    page,
    api,
  }) => {
    unverifiedTender(api, 'FAILED');
    await signInWithTotp(page, USERS.owner, `/reconciliation/${BREAK}`);
    await expect(page.getByText('The payment was marked not received')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the money arrived' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mobile money not received' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Mark resolved' }).click();
    const dialog = page.getByRole('dialog', { name: 'Mark this payment check resolved' });
    await dialog.getByLabel(/What was done/).fill('Reversed as not received; customer paid cash.');
    const sent = page.waitForRequest((r) =>
      r.url().endsWith(`/reconciliation/breaks/${BREAK}/resolve`),
    );
    await dialog.getByRole('button', { name: 'Mark resolved' }).click();
    expect(bodyOf(await sent)).toMatchObject({ posting: 'NONE' });
    await expect(
      page.getByRole('alert').filter({ hasText: 'Resolving this check waits for approval' }),
    ).toBeVisible();
  });

  test('the payment says it is not confirmed, and a refused reversal stays in words', async ({
    page,
    api,
  }) => {
    unverifiedTender(api);
    api.refuse('reversePayment', 422, 'PAYMENT_REVERSAL_INVALID', 'Not reversible.', [
      { field: null, code: 'NOT_REVERSIBLE', message: 'Not reversible.' },
    ]);
    await signInWithTotp(page, USERS.owner, `/payments/${PAYMENT}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'PAY-2026-DDW-021911' }),
    ).toBeVisible();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Mobile money not yet confirmed' }),
    ).toBeVisible();
    await expect(page.getByText('Not confirmed yet')).toBeVisible();
    await checkEveryLook(page);
    await page.getByRole('button', { name: 'Mobile money not received' }).click();
    const dialog = page.getByRole('dialog', { name: 'Mark PAY-2026-DDW-021911 not received' });
    await dialog.getByLabel(/How you know it never arrived/).fill('Not on the statement');
    await dialog.getByRole('button', { name: 'Send for approval' }).click();
    await expect(
      dialog.getByRole('alert').filter({ hasText: 'The payment was not marked not received' }),
    ).toContainText('This payment cannot be reversed');
  });

  test('the Manager approves but does not ask to settle a check, and may still say a tender never came', async ({
    page,
    api,
  }) => {
    unverifiedTender(api);
    await signInWithTotp(page, USERS.manager, `/reconciliation/${BREAK}`);
    await expect(
      page.getByText(/Only the Owner or the Accountant asks for a payment check/),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the money arrived' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mobile money not received' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('a cashier sees the permission-denied state, not a broken page', async ({ page }) => {
    await signIn(page, USERS.cashier, '/settings');
    await page.getByRole('heading', { level: 1, name: 'Display' }).waitFor();
    await page.goto('/reconciliation');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('You do not have access to this page');
    await expect(alert).toContainText('pay.reconciliation.read');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });
});
