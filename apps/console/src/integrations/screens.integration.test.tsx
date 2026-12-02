/**
 * The public API's screens against the REAL Prism mock (2.60.0, 2.61.0): the integrations, one with its
 * keys masked to their prefix, its webhooks and their delivery history, and adding one. A key's or a
 * signing secret's one showing, the step-up and the refusals are in the e2e spec.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { queryClient } from '../data/api';
import { renderApp, signedIn } from '../test/harness';
import { mock } from '../test/integration-setup';

afterEach(() => {
  queryClient.clear();
});

const INTEGRATION = '019a7a87-0000-7000-8000-000000000001';

function alertWith(text: string) {
  return screen.getAllByRole('alert').find((alert) => alert.textContent?.includes(text));
}

describe('the public API', () => {
  it('lists the integrations with their keys and webhooks counted by the API', async () => {
    await renderApp('/integrations', await signedIn('owner'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'The public API' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    // The loading table is replaced by the answered one: read it again once it holds the rows.
    await waitFor(() => expect(screen.getByRole('table')).toHaveTextContent('Accounting export'), {
      timeout: 5000,
    });
    expect(
      within(screen.getByRole('table')).getByRole('link', { name: 'Accounting export' }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/integrations\//) as string);
    expect(screen.getByRole('link', { name: 'Add an integration' })).toHaveAttribute(
      'href',
      '/integrations/new',
    );
  });

  it('one integration: its keys masked to their prefix, its webhooks and their deliveries', async () => {
    await renderApp(`/integrations/${INTEGRATION}`, await signedIn('owner'));
    // The section, and the table card inside it, are both named: the section is the outer one.
    const section = async (name: string) =>
      (await screen.findAllByRole('region', { name }, { timeout: 5000 }))[0] as HTMLElement;
    const keys = await section('API keys');
    await waitFor(() => expect(keys).toHaveTextContent('hk_live_7Qm2…'), { timeout: 5000 });
    // Never a secret: the list carries none.
    expect(keys).not.toHaveTextContent(/hk_live_7Qm2\.[A-Za-z0-9]/);
    expect(within(keys).getByRole('button', { name: 'Make a key' })).toBeInTheDocument();
    const hooks = await section('Webhooks');
    await waitFor(() => expect(hooks).toHaveTextContent('https://'), { timeout: 5000 });
    const deliveries = await section('Delivery history');
    await waitFor(() => expect(deliveries).toHaveTextContent('Out of tries'), { timeout: 5000 });
    expect(
      within(deliveries).getByRole('button', { name: 'Send ord.OrderPlaced again' }),
    ).toBeInTheDocument();
  });

  it('adding one offers only the roles an integration may hold', async () => {
    await renderApp('/integrations/new', await signedIn('owner'));
    const roles = await screen.findByRole(
      'group',
      { name: /Roles it acts with/ },
      { timeout: 5000 },
    );
    // The seeded Owner role signs in with an authenticator code: never offered.
    expect(within(roles).queryByRole('checkbox', { name: 'Owner' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add the integration' })).toBeInTheDocument();
  });

  it('error and denied, in words', async () => {
    mock.prefer = 'code=500';
    mock.preferPath = '/integrations';
    await renderApp('/integrations', await signedIn('owner'));
    await waitFor(() => expect(alertWith('The integrations could not be loaded')).toBeDefined(), {
      timeout: 5000,
    });
    queryClient.clear();
    mock.prefer = 'code=403';
    await renderApp('/integrations', await signedIn('owner'));
    await waitFor(() =>
      expect(alertWith('You do not have access to the public API')).toBeDefined(),
    );
  });
});
