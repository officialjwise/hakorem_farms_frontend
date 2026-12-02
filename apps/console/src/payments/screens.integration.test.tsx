/**
 * The payment checks and a customer payment against the REAL Prism mock (ADR 0019): the contract's
 * examples, read as the Owner and as the Manager, then error and denied. Confirming a tender, marking one not
 * received and the 202 that follows are in the e2e spec, where the fake API can answer an unverified tender.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { queryClient } from '../data/api';
import { renderApp, signedIn } from '../test/harness';
import { holdResponses, mock } from '../test/integration-setup';

const PRISM_500_REFERENCE = '89c1 0fed';
const BREAK = '019a7aee-77f7-76ea-9c22-7776c5a6f054';
const PAYMENT = '019a7ae6-5f6a-7062-a59a-0ef1ec5387cf';

afterEach(() => {
  queryClient.clear();
});

function alertWith(text: string) {
  return screen.getAllByRole('alert').find((alert) => alert.textContent?.includes(text));
}

describe('the payment checks', () => {
  it('loading, then the open checks with each kind in words and the API’s amount', async () => {
    const release = holdResponses();
    await renderApp('/reconciliation', await signedIn('owner'));
    expect(
      (await screen.findAllByText('Loading the payment checks', {}, { timeout: 5000 })).length,
    ).toBeGreaterThan(0);
    release();
    await screen.findByText('Mobile money not yet confirmed', {}, { timeout: 5000 });
    // The page and its table are both named "Payment checks": the table's is the inner one.
    const table = screen.getAllByRole('region', { name: 'Payment checks' }).at(-1) as HTMLElement;
    const unverified = within(table)
      .getAllByRole('row')
      .find((row) => row.textContent?.includes('Mobile money not yet confirmed'));
    expect(unverified).toHaveTextContent('Mobile money tender taken offline at till T2');
    expect(unverified).toHaveTextContent('GH₵250.00');
    expect(unverified).toHaveTextContent('Open');
    expect(
      within(table).getByRole('link', { name: 'Settled, but no payment of ours' }),
    ).toHaveAttribute('href', `/reconciliation/${BREAK}`);
  });

  it('a check unmatched at settlement, its amount, the payment behind it and its waiting resolution', async () => {
    await renderApp(`/reconciliation/${BREAK}`, await signedIn('owner'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Settled, but no payment of ours' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Settled by Paystack as T7730994017 but no payment in our records'),
    ).toBeVisible();
    // The check's amount, and again in the waiting request's own.
    expect(screen.getAllByText('GH₵180.00')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Open the payment' })).toHaveAttribute(
      'href',
      '/payments/019a7aee-96e6-70cd-a606-15ae3f578e8c',
    );
    // Its resolution already waits (CR-067, 2.59.0): the check says so, read from the record itself,
    // and offers nothing more to ask until it is decided.
    const waiting = alertWith('Resolving this check waits for approval') as HTMLElement;
    expect(waiting).toHaveTextContent('Resolve settlement not found of GH₵180.00');
    expect(waiting).toHaveTextContent('Asked by Yaw Agyeman');
    expect(waiting).toHaveTextContent('A different Manager or Owner decides it');
    expect(
      within(waiting).getByRole('link', { name: 'Open the approval request' }),
    ).toHaveAttribute('href', '/approvals/019a7af3-5b21-7e08-8c6d-0f3e9a71b25c');
    expect(screen.queryByRole('button', { name: 'Hold the money in suspense' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Confirm the money arrived' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mobile money not received' })).toBeNull();
  });

  it('the Manager reads the waiting resolution and is offered nothing to ask', async () => {
    await renderApp(`/reconciliation/${BREAK}`, await signedIn('manager'));
    await screen.findByRole('heading', { level: 1, name: 'Settled, but no payment of ours' });
    expect(alertWith('Resolving this check waits for approval')).toHaveTextContent(
      'Asked by Yaw Agyeman',
    );
    expect(screen.queryByRole('button', { name: 'Mark resolved' })).toBeNull();
  });

  it('error with its reference, and denied, in words', async () => {
    mock.prefer = 'code=500';
    mock.preferPath = '/reconciliation';
    await renderApp('/reconciliation', await signedIn('owner'));
    await waitFor(
      () =>
        expect(alertWith('The payment checks could not be loaded')).toHaveTextContent(
          PRISM_500_REFERENCE,
        ),
      { timeout: 5000 },
    );
    queryClient.clear();
    mock.prefer = 'code=403';
    await renderApp('/reconciliation', await signedIn('owner'));
    await waitFor(() =>
      expect(alertWith('You do not have access to the payment checks')).toBeDefined(),
    );
  });
});

describe('a customer payment', () => {
  it('a confirmed mobile money payment, what it pays, and nothing to mark not received', async () => {
    await renderApp(`/payments/${PAYMENT}`, await signedIn('owner'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'PAY-2026-DDW-021800' }),
    ).toBeInTheDocument();
    // The badge and the field's name both read "Cleared".
    expect(screen.getAllByText('Cleared')).toHaveLength(2);
    expect(screen.getByText('Confirmed by the provider')).toBeVisible();
    expect(screen.getByText('PAYSTACK, T7731049912')).toBeVisible();
    const paid = screen.getByRole('region', { name: 'What this payment pays' });
    expect(within(paid).getByRole('link', { name: 'RCP-2026-DDW-T1-018834' })).toHaveAttribute(
      'href',
      '/billing-documents/019a7ae2-fd46-7b80-a0b9-c0e09cf739be',
    );
    expect(paid).toHaveTextContent('GH₵500.00');
    expect(screen.queryByRole('button', { name: 'Mobile money not received' })).toBeNull();
    // The contract's payment has a reversal waiting (CR-067): said from the record itself.
    expect(alertWith('Reversing this payment waits for approval')).toHaveTextContent(
      'nothing more can be asked until it is decided',
    );
  });

  it('error and denied, in words', async () => {
    mock.prefer = 'code=500';
    mock.preferPath = '/payments';
    await renderApp(`/payments/${PAYMENT}`, await signedIn('owner'));
    await waitFor(
      () =>
        expect(alertWith('The payment could not be loaded')).toHaveTextContent(PRISM_500_REFERENCE),
      { timeout: 5000 },
    );
    queryClient.clear();
    mock.prefer = 'code=403';
    await renderApp(`/payments/${PAYMENT}`, await signedIn('owner'));
    await waitFor(() => expect(alertWith('You do not have access to payments')).toBeDefined());
  });
});
