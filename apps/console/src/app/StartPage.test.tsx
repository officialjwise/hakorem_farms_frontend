import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FAKE_TOTP_CODE } from '../test/fakeAuthServer';
import { newClient, renderApp, signedIn, USERS } from '../test/harness';
import { documentNavigation } from './OtherDocument';

/*
 * After sign-in every role lands on its own first useful page, never on the dashboard's refusal (the owner,
 * 2026-12-03; ADR 0064). Signed in through the sign-in screen itself, with no `next`, as a person does.
 */

const original = { ...documentNavigation };
afterEach(() => Object.assign(documentNavigation, original));

async function signInOnScreen(identifier: string, password: string) {
  const view = await renderApp('/login', newClient());
  await userEvent.type(await screen.findByLabelText(/email or phone number/i), identifier);
  await userEvent.type(screen.getByLabelText(/^password/i), password);
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  return view;
}

describe('where sign-in lands', () => {
  it('the Owner lands on the dashboard', async () => {
    const { router } = await signInOnScreen(USERS.owner.identifier, USERS.owner.password);
    await userEvent.type(await screen.findByLabelText(/^code/i), FAKE_TOTP_CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard', level: 1 })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it("the Cashier lands on the till's sale screen, handed to the till's own document", async () => {
    const replace = vi.fn();
    Object.assign(documentNavigation, { loadedAt: '/login', replace });
    const { router } = await signInOnScreen(USERS.cashier.identifier, USERS.cashier.password);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/pos'));
    expect(router.state.location.pathname).toBe('/pos');
    expect(screen.queryByText('The dashboard is for the owner')).not.toBeInTheDocument();
  });

  it("the Driver lands on today's run", async () => {
    const { router } = await signInOnScreen(
      'kwesi.appiah@hakoremfarms.com',
      USERS.cashier.password,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/driver'));
    expect(screen.queryByText('The dashboard is for the owner')).not.toBeInTheDocument();
  });

  it('the Storekeeper lands on the first page of their menu, picking', async () => {
    const { router } = await signInOnScreen(
      USERS.storekeeper.identifier,
      USERS.storekeeper.password,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/fulfilments'));
    expect(screen.queryByText('The dashboard is for the owner')).not.toBeInTheDocument();
  });

  it('a `next` the person was going to still wins', async () => {
    const view = await renderApp('/login?next=%2Fstock', newClient());
    await userEvent.type(
      await screen.findByLabelText(/email or phone number/i),
      USERS.storekeeper.identifier,
    );
    await userEvent.type(screen.getByLabelText(/^password/i), USERS.storekeeper.password);
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(view.router.state.location.pathname).toBe('/stock'));
  });
});

describe('the start page later in the day', () => {
  it('"/" takes a signed-in Sales person to the first page of their menu, and their breadcrumbs start there', async () => {
    const { router } = await renderApp('/', await signedIn('sales'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/orders'));
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(trail).not.toHaveTextContent(/dashboard/i);
  });

  it("the Owner's breadcrumbs still start at the dashboard", async () => {
    await renderApp('/stock', await signedIn('owner'));
    const trail = await screen.findByRole('navigation', { name: 'Breadcrumb' });
    expect(trail).toHaveTextContent(/dashboard/i);
  });
});
