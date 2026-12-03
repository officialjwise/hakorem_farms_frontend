import type { Page } from '@playwright/test';
import { expect, test } from '../../support/test';
import {
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';

type Body = Record<string, unknown>;

const OWNER_ID = '019a7a86-1c4e-7b9a-9e2f-5d3c8a1b7e04';
/** The first schedule in `listReportSchedules`' example: the sales summary, every day at 06:30. */
const SALES_SCHEDULE = '019a7b14-691d-77eb-bd23-878208c0005f';

/** The body of the next request of this method to this path under /mock. */
function nextBody(page: Page, method: string, path: string): Promise<Body | null> {
  return page
    .waitForRequest((r) => r.method() === method && new URL(r.url()).pathname === `/mock${path}`)
    .then((r) => r.postDataJSON() as Body)
    .catch(() => null);
}

/** Opens a select by its label and chooses the option by its name. */
async function choose(page: Page, label: RegExp, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

/** The schedules list, its rows read from the API. */
async function openSchedules(page: Page): Promise<void> {
  await signInWithTotp(page, USERS.owner, '/reports/schedules');
  await expect(page.getByRole('heading', { level: 1, name: 'Scheduled reports' })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('Every day at 06:30');
}

/**
 * Scheduled reports (2.56.0, FR-RPT-006): the list in words, scheduling one from choices in words that
 * become the API's cron, pausing one at the version read, changing when or who, a refusal kept on the form
 * in words, and the denied state. At 360 px, axe on every state.
 */
test.describe('scheduled reports (2.56.0)', () => {
  test('the Owner reads them in words and schedules a report for Saturdays at 18:00', async ({
    page,
  }) => {
    await openSchedules(page);
    const table = page.getByRole('table');
    await expect(table).toContainText('Every Saturday at 18:00');
    await expect(table).toContainText('On day 1 of each month at 07:00');
    await expect(table).toContainText('The day before');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    await page.getByRole('link', { name: 'Schedule a report' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Schedule a report' })).toBeVisible();
    // Nothing chosen yet: said in words on the field, and nothing sent.
    await page.getByRole('button', { name: 'Schedule it' }).click();
    await expect(page.getByText('Choose a report.')).toBeVisible();

    // Before a report is chosen, no one is asked about but the maker.
    await expect(page.getByText('Choose a report first: the people offered')).toBeVisible();

    // A bulk export (the customer list) cannot be scheduled, so it is not offered.
    await page.getByRole('combobox', { name: /^Report/ }).click();
    await expect(page.getByRole('option', { name: /customer list/i })).toHaveCount(0);
    const asked = page.waitForRequest(
      (r) => new URL(r.url()).pathname === '/mock/report-schedules/recipients',
    );
    await page.getByRole('option', { name: 'Sales by day, channel and payment method' }).click();
    // Who may receive it is the API's answer for this report (CR-068, 2.64.0).
    expect(new URL((await asked).url()).searchParams.get('reportCode')).toBe('SALES_SUMMARY');
    await expect(page.getByRole('checkbox', { name: 'Efua Sarpong' })).not.toBeChecked();
    await page.getByRole('radio', { name: 'Once a week' }).check();
    await choose(page, /^Which day/, 'Saturday');
    await choose(page, /^Hour/, '18');
    await choose(page, /^Minute/, '00');
    await page.getByRole('radio', { name: 'Spreadsheet' }).check();
    // The Owner is offered as a recipient, chosen already, and named as themself.
    await expect(page.getByRole('checkbox', { name: 'Ama Mensah (you)' })).toBeChecked();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    const sent = nextBody(page, 'POST', '/report-schedules');
    await page.getByRole('button', { name: 'Schedule it' }).click();
    const body = await sent;
    expect(body).toMatchObject({
      reportCode: 'SALES_SUMMARY',
      parameters: { relativeDate: 'YESTERDAY' },
      cron: '0 18 * * 6',
      format: 'XLSX',
    });
    expect(body?.['recipientIds']).toContain(OWNER_ID);
    await expect(page.getByRole('heading', { level: 1, name: 'Scheduled reports' })).toBeVisible();
  });

  test('pausing one sends the version read and asks the list again', async ({ page }) => {
    await openSchedules(page);
    const sent = nextBody(page, 'PATCH', `/report-schedules/${SALES_SCHEDULE}`);
    await page
      .getByRole('button', { name: 'Pause Sales by day, channel and payment method' })
      .click();
    expect(await sent).toEqual({ version: 1, isActive: false });
    await expect(page.getByText('The schedule was not changed')).toHaveCount(0);
  });

  test('changing when and who: day 15 of each month at 07:00', async ({ page }) => {
    await openSchedules(page);
    await page
      .getByRole('link', {
        name: 'Change when or who for Sales by day, channel and payment method',
      })
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Change a scheduled report' }),
    ).toBeVisible();
    // What stays is read, not offered: the report, what it covers and its file.
    await expect(page.getByText('Every day at 06:30')).toBeVisible();
    await page.getByRole('radio', { name: 'Once a month' }).check();
    await choose(page, /^Which day of the month/, '15');
    await choose(page, /^Hour/, '07');
    await choose(page, /^Minute/, '00');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    const sent = nextBody(page, 'PATCH', `/report-schedules/${SALES_SCHEDULE}`);
    await page.getByRole('button', { name: 'Save the change' }).click();
    const body = await sent;
    expect(body).toMatchObject({ version: 1, cron: '0 7 15 * *' });
    expect(body?.['recipientIds']).toEqual(
      expect.arrayContaining(['019a7a86-3046-711a-a652-1a7389f79351']),
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Scheduled reports' })).toBeVisible();
  });

  test('a schedule the API refuses stays on the form, each broken rule in words', async ({
    page,
    api,
  }) => {
    api.refuse('createReportSchedule', 422, 'REPORT_SCHEDULE_INVALID', 'Invalid schedule.', [
      { field: '/cron', code: 'CRON_UNSUPPORTED', message: 'Unsupported cron.' },
      { field: '/recipientIds/0', code: 'RECIPIENT_NOT_PERMITTED', message: 'Not permitted.' },
    ]);
    await signInWithTotp(page, USERS.owner, '/reports/schedules/new');
    await choose(page, /^Report/, 'Sales by day, channel and payment method');
    await page.getByRole('button', { name: 'Schedule it' }).click();
    const refusal = page.getByRole('alert').filter({ hasText: 'The schedule was not saved' });
    await expect(refusal).toContainText('That time cannot be scheduled.');
    await expect(refusal).toContainText('may not run or export this report');
    await expect(page.getByRole('heading', { level: 1, name: 'Schedule a report' })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('the Accountant, who cannot read staff accounts, is offered who may receive the report', async ({
    page,
    api,
  }) => {
    await signInWithTotp(page, USERS.accountantEnrolled, '/reports/schedules/new');
    await choose(page, /^Report/, 'Sales by day, channel and payment method');
    await expect(page.getByRole('checkbox', { name: 'Kwame Asante' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Kwame Asante' }).check();
    expect(api.log.filter((entry) => entry.operationId === 'listUsers')).toHaveLength(0);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('a cashier gets the permission-denied state, not a broken page', async ({ page }) => {
    await signIn(page, USERS.cashier, '/settings');
    await page.getByRole('heading', { level: 1, name: 'Display' }).waitFor();
    await page.goto('/reports/schedules');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('You do not have access to this page');
    await expect(alert).toContainText('rpt.schedule.read');
    await expectNoAxeViolations(page);
  });
});
