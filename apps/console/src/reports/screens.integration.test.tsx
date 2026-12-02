/**
 * The reports against the REAL Prism mock (ADR 0019): the list in its groups, the ledger's statements from
 * their own operations, a report run on screen, the person's report files and the accounting export. The
 * mock lists the codes of `listReportDefinitions`' example, which leaves out the VAT return and the four
 * exports' codes: those, a bulk export's step-up and a queued file are in the e2e spec, where the fake API
 * lists them.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { queryClient } from '../data/api';
import { renderApp, signedIn } from '../test/harness';
import { mock } from '../test/integration-setup';

afterEach(() => {
  queryClient.clear();
});

describe('the reports', () => {
  it('lists every report in its group, and says which the API does not open to this person', async () => {
    await renderApp('/reports', await signedIn('owner'));
    const eggs = await screen.findByRole('region', { name: 'Eggs' }, { timeout: 5000 });
    const vat = within(screen.getByRole('region', { name: 'Tax' })).getByRole('link', {
      name: /VAT return/,
    });
    await waitFor(() => expect(vat).toHaveTextContent('Not open to your role'));
    for (const name of ['Egg sales by shop', 'Margin per crate', 'Egg breakage']) {
      expect(within(eggs).getByRole('link', { name: new RegExp(name) })).not.toHaveTextContent(
        'Not open',
      );
    }
    const farm = screen.getByRole('region', { name: 'The farm' });
    expect(within(farm).getByRole('link', { name: /Mortality rate/ })).toBeInTheDocument();
    expect(within(farm).getByRole('link', { name: /Feed conversion/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your report files' })).toHaveAttribute(
      'href',
      '/reports/runs',
    );
  });

  it('an egg report runs on screen from the API, with no "waits" left', async () => {
    await renderApp('/reports/egg-breakage', await signedIn('owner'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Egg breakage' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('table')).toBeInTheDocument(), { timeout: 5000 });
    expect(screen.queryByText(/waits for the backend/i)).toBeNull();
  });

  it('a report the API does not list to this person is the denied state in words, never run', async () => {
    await renderApp('/reports/vat-return', await signedIn('owner'));
    expect(
      await screen.findByText('This report is not open to you', {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('your report files, and one of them with its link', async () => {
    const client = await signedIn('owner');
    await renderApp('/reports/runs', client);
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Your report files' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    // Each report by the name the API lists it under, as a link to its own page.
    const first = await screen.findByRole(
      'link',
      { name: 'Mortality per 1,000 head-days' },
      { timeout: 5000 },
    );
    expect(first.getAttribute('href')).toMatch(/^\/reports\/runs\//);
    queryClient.clear();
    await renderApp(first.getAttribute('href') ?? '', client);
    expect(await screen.findByText('Format', {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('the accounting exports, and the form to export a locked month', async () => {
    await renderApp('/accounting-exports', await signedIn('owner'));
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Accounting export' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('table')).toHaveTextContent(/Month \d+ of \d{4}/), {
      timeout: 5000,
    });
    expect(screen.getByRole('heading', { level: 2, name: 'Export a month' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export the month' })).toBeInTheDocument();
  });

  it('the balance sheet at a date: its sections, their totals, and its checks in words', async () => {
    await renderApp('/reports/balance-sheet', await signedIn('owner'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Balance sheet' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    const totals = await screen.findByRole('list', { name: 'Totals for the period' });
    expect(totals).toHaveTextContent('Assets');
    expect(totals).toHaveTextContent('GH₵462,330.00');
    const table = screen.getByRole('table');
    expect(table).toHaveTextContent('Accumulated depreciation');
    expect(table).toHaveTextContent('Total Equity');
    expect(screen.getByText(/checks? passed/)).toBeInTheDocument();
    expect(screen.getByLabelText('As at')).toHaveValue();
    // The mock's listing leaves out the statement's code, so its only file is the page as CSV.
    await userEvent.setup().click(screen.getByRole('button', { name: /^Export/ }));
    expect(await screen.findByRole('button', { name: /CSV/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PDF' })).toBeNull();
  });

  it('the trial balance: each account, the API totals, and whether it balances', async () => {
    await renderApp('/reports/trial-balance', await signedIn('owner'));
    await waitFor(
      () => expect(screen.getByRole('table')).toHaveTextContent('1000 Cash on hand, tills'),
      { timeout: 5000 },
    );
    expect(screen.getByRole('table')).toHaveTextContent('GH₵2,556.00');
    expect(screen.getByText(/The trial balance balances/)).toBeInTheDocument();
  });

  it('a statement denied to the caller says so in words', async () => {
    mock.prefer = 'code=403';
    mock.preferPath = '/finance/trial-balance';
    await renderApp('/reports/trial-balance', await signedIn('owner'));
    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('alert')
            .some((alert) => alert.textContent?.includes('You do not have access to this report')),
        ).toBe(true),
      { timeout: 5000 },
    );
  });
});
