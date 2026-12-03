import { expect, test } from '../../support/test';
import {
  confirmStepUp,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';

type Body = Record<string, unknown>;

const OWNER = { id: '019a7a86-1c4e-7b9a-9e2f-5d3c8a1b7e04', displayName: 'Ama Mensah' };

/** A report definition as `listReportDefinitions` lists one. */
const definition = (code: string, name: string, category = 'OPERATIONAL') => ({
  code,
  name,
  category,
  parameters: {},
  formats: ['SCREEN', 'PDF', 'XLSX'],
  canExport: true,
  isBulk: false,
});

/** A `ReportRun` in the contract's shape, for the code and format the console asked for. */
const reportRun = (request: unknown, path: string, result: Body | null) => {
  const { parameters, format } = request as { parameters: Body; format: string };
  const code = path.split('/')[2] ?? '';
  return {
    id: '019a7c00-0000-7000-8000-000000000001',
    reportCode: code,
    parameters,
    format,
    status: 'READY',
    rowCount: result === null ? 0 : (result.rows as unknown[]).length,
    result: format === 'SCREEN' ? result : null,
    file:
      format === 'SCREEN'
        ? null
        : {
            url: `https://files.example.com/${code}.${format.toLowerCase()}`,
            expiresAt: '2026-11-22T18:05:00Z',
          },
    dataAsOf: '2026-11-22T17:00:00Z',
    createdAt: '2026-11-22T17:00:00Z',
    createdBy: OWNER,
  };
};

/** A period report's parameters, as `listReportDefinitions` gives them. */
const PERIOD_AT_A_BRANCH = {
  type: 'object',
  properties: {
    from: { type: 'string', format: 'date' },
    to: { type: 'string', format: 'date' },
    branchId: { type: 'string', format: 'uuid' },
  },
  required: ['from', 'to', 'branchId'],
};

/** A queued file, then the same run once the worker has made it (2.54.0). */
const QUEUED_RUN = '019a7c00-0000-7000-8000-0000000000a1';
const queued = (request: unknown, path: string) => ({
  ...reportRun(request, path, null),
  id: QUEUED_RUN,
  status: 'QUEUED',
  rowCount: null,
  file: null,
});

test.describe('the reports the API answers (2.54.0 to 2.58.0)', () => {
  test.beforeEach(({ api }) => {
    // The mock lists its example's fourteen codes; the VAT return and the statement's file are added as
    // the API lists them to the Owner.
    api.rewrite('listReportDefinitions', (body) => ({
      ...(body as Body),
      data: [
        ...((body as { data: Body[] }).data ?? []),
        { ...definition('VAT_RETURN', 'VAT return', 'FINANCIAL'), parameters: PERIOD_AT_A_BRANCH },
        {
          ...definition('PROFIT_AND_LOSS', 'Profit and loss', 'FINANCIAL'),
          formats: ['PDF', 'XLSX'],
        },
      ],
    }));
  });

  test('the owner reads the margin per crate after breakage, in the contract’s own columns', async ({
    page,
    api,
  }) => {
    api.prefer('runReport', 'example=EGG_CRATE_MARGIN');
    await signInWithTotp(page, USERS.owner, '/reports');
    const eggs = page.getByRole('region', { name: 'Eggs' });
    const margin = eggs.getByRole('link', { name: /Margin per crate/ });
    await expect(margin).not.toContainText('Not open');
    await expect(page.getByText(/waits for the backend/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    const asked = page.waitForRequest(
      (r) => r.method() === 'POST' && r.url().endsWith('/reports/EGG_CRATE_MARGIN/run'),
    );
    await margin.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Margin per crate' })).toBeVisible();
    // The parameters the API's definition names: the period, and the branch chosen in the header.
    const body = (await asked).postDataJSON() as { parameters: Body; format: string };
    expect(body.format).toBe('SCREEN');
    expect(Object.keys(body.parameters).sort()).toEqual(['branchId', 'from', 'to']);
    const table = page.getByRole('table');
    await expect(table).toContainText('Dodowa farm and shop');
    await expect(table).toContainText('Cost per crate after breakage');
    await expect(table).toContainText('GH₵22.17');
    await expect(table).toContainText('38.28%');
    // The totals are the server's, never added up here.
    await expect(page.getByRole('list', { name: 'Totals for the period' })).toContainText(
      'GH₵7,309.20',
    );
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('the VAT return: each levy as the ledger states it, and what is due in words', async ({
    page,
    api,
  }) => {
    api.prefer('runReport', 'example=VAT_RETURN');
    await signInWithTotp(page, USERS.owner, '/reports/vat-return');
    await expect(page.getByRole('heading', { level: 1, name: 'VAT return' })).toBeVisible();
    const table = page.getByRole('table');
    for (const levy of ['Value Added Tax', 'National Health Insurance Levy', 'GETFund Levy'])
      await expect(table).toContainText(levy);
    await expect(table).toContainText('GH₵5,188.50');
    await expect(table).toContainText('To pay');
    await expect(page.getByRole('list', { name: 'Totals for the period' })).toContainText(
      'GH₵6,918.00',
    );
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('the customer list’s file asks for the authenticator code, then waits for the worker', async ({
    page,
    api,
  }) => {
    // Personal data: every export of the customer list is bulk, so the API asks for a fresh code.
    api.requireStepUpWhen(
      'runReport',
      (request) => (request as { format: string }).format !== 'SCREEN',
    );
    api.respond(
      'runReport',
      (request, path) =>
        (request as { format: string }).format === 'SCREEN'
          ? reportRun(request, path, {
              columns: [{ key: 'name', label: 'Customer', type: 'TEXT' }],
              rows: [{ name: 'Asantewaa Chop Bar' }],
              totals: {},
            })
          : queued(request, path),
      202,
    );
    let made = false;
    api.rewrite('getReportRun', (body) => ({
      ...(body as Body),
      id: QUEUED_RUN,
      reportCode: 'CUSTOMER_LIST',
      format: 'XLSX',
      status: made ? 'READY' : 'QUEUED',
      file: made
        ? { url: 'https://files.example.com/CUSTOMER_LIST.xlsx', expiresAt: '2026-11-22T18:05:00Z' }
        : null,
    }));
    await signInWithTotp(page, USERS.owner, '/reports/customers');
    await expect(page.getByRole('heading', { level: 1, name: 'Customer list' })).toBeVisible();
    await expect(page.getByRole('table')).toContainText('Asantewaa Chop Bar');
    await page.getByRole('button', { name: /^Export/ }).click();
    await page
      .getByRole('button', { name: 'Spreadsheet (XLSX) (asks for your authenticator code)' })
      .click();
    await confirmStepUp(page);
    await expect(page.getByText('The file is being prepared')).toBeVisible();
    await expectNoAxeViolations(page);
    made = true;
    await expect(page.getByRole('link', { name: 'Download the file' })).toHaveAttribute(
      'href',
      'https://files.example.com/CUSTOMER_LIST.xlsx',
      { timeout: 15_000 },
    );
    await expect(page.getByText('The link works for five minutes')).toBeVisible();
    const exports = api.log.filter(
      (entry) => entry.operationId === 'runReport' && entry.outcome !== 'prism',
    );
    expect(exports.map((entry) => entry.outcome)).toEqual(['step-up-403']);
  });

  test('profit and loss offers its file in the formats the API lists', async ({ page, api }) => {
    api.respond('runReport', (request, path) => reportRun(request, path, null));
    await signInWithTotp(page, USERS.owner, '/reports/profit-and-loss');
    await expect(page.getByRole('heading', { level: 1, name: 'Profit and loss' })).toBeVisible();
    await page.getByRole('button', { name: /^Export/ }).click();
    await page.getByRole('button', { name: 'Spreadsheet (XLSX)' }).click();
    await expect(page.getByRole('link', { name: 'Download the file' })).toHaveAttribute(
      'href',
      'https://files.example.com/PROFIT_AND_LOSS.xlsx',
    );
    const sent = api.log.filter((entry) => entry.operationId === 'runReport');
    expect(sent.map((entry) => entry.path)).toEqual(['/reports/PROFIT_AND_LOSS/run']);
  });
});

test.describe('the accounting export (2.62.0)', () => {
  test.beforeEach(({ api }) => {
    api.rewrite('listAccountingPeriods', (body) => ({
      ...(body as Body),
      data: ((body as { data: Body[] }).data ?? []).map((period, index) => ({
        ...period,
        status: index === 0 ? 'OPEN' : 'LOCKED',
      })),
    }));
  });

  test('the Owner exports a locked month with the authenticator code', async ({ page, api }) => {
    await signInWithTotp(page, USERS.owner, '/accounting-exports');
    await expect(page.getByRole('heading', { level: 1, name: 'Accounting export' })).toBeVisible();
    await expect(page.getByRole('table')).toContainText(/Month \d+ of \d{4}/);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    await page.getByRole('button', { name: 'Export the month' }).click();
    await expect(page.getByText('Required').first()).toBeVisible();
    await page.getByRole('combobox', { name: /^Month/ }).click();
    // Only locked and closed months are offered: the open one is not.
    const options = page.getByRole('option');
    await expect(options.first()).toContainText('locked');
    await expect(page.getByRole('option', { name: /open/i })).toHaveCount(0);
    await options.first().click();
    const sent = page
      .waitForRequest(
        (r) => r.method() === 'POST' && new URL(r.url()).pathname === '/mock/accounting-exports',
      )
      .catch(() => null);
    await page.getByRole('button', { name: 'Export the month' }).click();
    await confirmStepUp(page);
    await expect(page.getByText(/^Month \d+ of \d{4} is exported$/)).toBeVisible();
    const body = (await sent)?.postDataJSON() as Body | undefined;
    if (body !== undefined) expect(body.format).toBe('CSV_GENERIC_JOURNAL');
    const created = api.log.filter((entry) => entry.operationId === 'createAccountingExport');
    expect(created.map((entry) => entry.outcome)).toEqual(['step-up-403', 'prism']);
  });

  test('an export the API refuses stays on screen in words', async ({ page, api }) => {
    api.refuse('createAccountingExport', 422, 'ACCOUNTING_EXPORT_INVALID', 'Not locked.', [
      { field: '/periodId', code: 'PERIOD_NOT_LOCKED', message: 'Lock the period first.' },
    ]);
    await signInWithTotp(page, USERS.owner, '/accounting-exports');
    await page.getByRole('combobox', { name: /^Month/ }).click();
    await page.getByRole('option').first().click();
    await page.getByRole('button', { name: 'Export the month' }).click();
    await confirmStepUp(page);
    const refusal = page.getByRole('alert').filter({ hasText: 'was not made' });
    await expect(refusal).toContainText('Lock the month first');
    await expectNoAxeViolations(page);
  });

  test('a cashier gets the permission-denied state, not a broken page', async ({ page }) => {
    await signIn(page, USERS.cashier, '/settings');
    await page.getByRole('heading', { level: 1, name: 'Display' }).waitFor();
    await page.goto('/accounting-exports');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('You do not have access to this page');
    await expect(alert).toContainText('api.accounting_export.read');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`the ledger's statements, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const [path, heading] of [
      ['/reports/balance-sheet', 'Balance sheet'],
      ['/reports/trial-balance', 'Trial balance'],
    ] as const) {
      test(`${heading} reads from the ledger at 360 px`, async ({ page }) => {
        await signInWithTotp(page, USERS.owner, path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expect(page.getByRole('table')).toBeVisible();
        await expect(page.getByText(/balances|checks? passed/).first()).toBeVisible();
        await expectNoAxeViolations(page);
        await expectNoHorizontalScroll(page);
      });
    }
  });
}
