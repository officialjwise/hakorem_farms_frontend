import type { Page, Request } from '@playwright/test';
import {
  confirmStepUp,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  signIn,
  signInWithTotp,
  USERS,
} from '../../support/helpers';
import { expect, test } from '../../support/test';

/**
 * The public API (2.60.0, 2.61.0): the Owner makes, rotates and revokes an integration's API keys and
 * manages its webhooks: the endpoint, its events, its delivery history, and sending a dead delivery again.
 * Every change asks for the authenticator code (step-up). A key's whole value and a webhook's signing
 * secret are shown once, with a copy button, in words that say so, and are gone when the dialog closes.
 * Refusals stay on screen in words. The suite runs at 360 px.
 */

// The contract's example integration: `getIntegration` answers it whatever the address names.
const INTEGRATION = '019a7a9a-9c0d-7844-bd7c-8d12dfd005f0';
const SECRET = 'hk_live_R8xT.EXAMPLE-NOT-A-REAL-KEY';
const SIGNING = 'whsec_EXAMPLE-NOT-A-REAL-SECRET';

type Body = Record<string, unknown>;
const bodyOf = (request: Request) => request.postDataJSON() as Body;
const posted = (suffix: RegExp) => (r: Request) =>
  r.method() === 'POST' && suffix.test(new URL(r.url()).pathname);

/** The section, not the table card inside it, which carries the same name. */
const section = (page: Page, name: string) =>
  page.getByRole('region', { name, exact: true }).first();

test.describe('the public API', () => {
  test('the Owner makes a key: its whole value is shown once, with a copy button, then gone', async ({
    page,
    api,
  }) => {
    test.slow();
    await signInWithTotp(page, USERS.owner, `/integrations/${INTEGRATION}`);
    const keys = section(page, 'API keys');
    await expect(keys).toContainText('hk_live_7Qm2…');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    await keys.getByRole('button', { name: 'Make a key' }).click();
    const dialog = page.getByRole('dialog', { name: /^Make a key for/ });
    await dialog.getByLabel(/^Calls a minute/).fill('700');
    await dialog.getByRole('button', { name: 'Make the key' }).click();
    await expect(dialog.getByText('Type a whole number from 1 to 600.')).toBeVisible();
    await dialog.getByLabel(/^Calls a minute/).fill('120');
    const sent = page.waitForRequest(posted(/\/api-credentials$/));
    await dialog.getByRole('button', { name: 'Make the key' }).click();
    await confirmStepUp(page);
    expect(bodyOf(await sent)).toEqual({ integrationId: INTEGRATION, rateLimitPerMinute: 120 });

    const once = page.getByRole('dialog', { name: 'The new API key' });
    await expect(once).toContainText(SECRET);
    await expect(once).toContainText('This is the only time it is shown');
    await expect(once.getByRole('button', { name: 'Copy the API key' })).toBeVisible();
    await expect(once.getByRole('button', { name: 'Done' })).toBeDisabled();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    await once
      .getByRole('checkbox', { name: 'I have copied it and kept it somewhere safe' })
      .check();
    await once.getByRole('button', { name: 'Done' }).click();
    await expect(once).toBeHidden();
    // Gone from the page: nothing keeps it once the dialog closes.
    await expect(page.getByText(SECRET)).toHaveCount(0);
    const made = api.log.filter((e) => e.operationId === 'createApiCredential');
    expect(made.map((e) => e.outcome)).toEqual(['step-up-403', 'prism']);
  });

  test('a key whose one showing was lost is refused in words, and says what to do', async ({
    page,
    api,
  }) => {
    api.refuse('createApiCredential', 422, 'API_KEY_SHOWN_ONCE', 'Shown once.');
    await signInWithTotp(page, USERS.owner, `/integrations/${INTEGRATION}`);
    await section(page, 'API keys').getByRole('button', { name: 'Make a key' }).click();
    const dialog = page.getByRole('dialog', { name: /^Make a key for/ });
    await dialog.getByRole('button', { name: 'Make the key' }).click();
    await confirmStepUp(page);
    await expect(dialog.getByRole('alert')).toContainText('Revoke this key and make a new one');
    await expectNoAxeViolations(page);
  });

  test('rotating shows the replacement once; revoking asks why', async ({ page }) => {
    await signInWithTotp(page, USERS.owner, `/integrations/${INTEGRATION}`);
    const keys = section(page, 'API keys');
    await keys.getByRole('button', { name: 'Rotate key hk_live_7Qm2' }).click();
    const rotate = page.getByRole('dialog', { name: 'Rotate key hk_live_7Qm2?' });
    await expect(rotate).toContainText('keeps working for 24 hours');
    await rotate.getByRole('button', { name: 'Rotate the key' }).click();
    await confirmStepUp(page);
    const once = page.getByRole('dialog', { name: 'The replacement API key' });
    await expect(once).toContainText(SECRET);
    await once
      .getByRole('checkbox', { name: 'I have copied it and kept it somewhere safe' })
      .check();
    await once.getByRole('button', { name: 'Done' }).click();

    await keys.getByRole('button', { name: 'Revoke key hk_live_7Qm2' }).click();
    const revoke = page.getByRole('dialog', { name: 'Revoke key hk_live_7Qm2?' });
    await revoke.getByRole('textbox').fill('The partner left');
    const sent = page.waitForRequest(posted(/\/revoke$/));
    await revoke.getByRole('button', { name: 'Revoke the key' }).click();
    expect(bodyOf(await sent)).toEqual({ reason: 'The partner left' });
    await expect(revoke).toBeHidden();
  });

  test('a webhook: its events, its signing secret once, and an address refused in words', async ({
    page,
    api,
  }) => {
    await signInWithTotp(page, USERS.owner, `/integrations/${INTEGRATION}`);
    const hooks = section(page, 'Webhooks');
    await hooks.getByRole('button', { name: 'Add an endpoint' }).click();
    const dialog = page.getByRole('dialog', { name: /^Add an endpoint for/ });
    await dialog.getByRole('button', { name: 'Add the endpoint' }).click();
    await expect(dialog.getByText('Choose at least one event.')).toBeVisible();
    await dialog.getByLabel(/^Endpoint address/).fill('https://erp.example.com/hooks/orders');
    await dialog.getByRole('checkbox', { name: /^ord\.OrderPlaced/ }).check();
    await expectNoAxeViolations(page);
    const sent = page.waitForRequest(posted(/\/webhook-endpoints$/));
    await dialog.getByRole('button', { name: 'Add the endpoint' }).click();
    await confirmStepUp(page);
    expect(bodyOf(await sent)).toEqual({
      url: 'https://erp.example.com/hooks/orders',
      eventTypes: ['ord.OrderPlaced'],
    });
    const once = page.getByRole('dialog', { name: "The endpoint's signing secret" });
    await expect(once).toContainText(SIGNING);
    await expect(once.getByRole('button', { name: 'Copy the signing secret' })).toBeVisible();
    await once
      .getByRole('checkbox', { name: 'I have copied it and kept it somewhere safe' })
      .check();
    await once.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText(SIGNING)).toHaveCount(0);

    api.refuse('createWebhookEndpoint', 422, 'WEBHOOK_URL_NOT_ALLOWED', 'Not allowed.', [
      { field: null, code: 'PRIVATE', message: 'Private address.' },
    ]);
    await hooks.getByRole('button', { name: 'Add an endpoint' }).click();
    await dialog.getByLabel(/^Endpoint address/).fill('https://10.0.0.5/hooks');
    await dialog.getByRole('checkbox', { name: /^ord\.OrderPlaced/ }).check();
    await dialog.getByRole('button', { name: 'Add the endpoint' }).click();
    const refusal = dialog.getByRole('alert');
    await expect(refusal).toContainText('That address cannot receive webhooks');
    await expect(refusal).toContainText('private network range');
  });

  test('a delivery out of tries is sent again with the code', async ({ page, api }) => {
    await signInWithTotp(page, USERS.owner, `/integrations/${INTEGRATION}`);
    const history = section(page, 'Delivery history');
    await expect(history).toContainText('Out of tries');
    await expectNoHorizontalScroll(page);
    await history.getByRole('button', { name: 'Send ord.OrderPlaced again' }).click();
    await confirmStepUp(page);
    await expect(history.getByText('Sent again', { exact: true })).toBeVisible();
    const resent = api.log.filter((e) => e.operationId === 'redeliverWebhook');
    expect(resent.map((e) => e.outcome)).toEqual(['step-up-403', 'prism']);
  });

  test('a scope too wide is refused in words, every rule named', async ({ page, api }) => {
    api.refuse('createIntegration', 422, 'INTEGRATION_SCOPE_TOO_WIDE', 'Too wide.', [
      { field: '/roleIds', code: 'NOT_HELD_BY_MAKER', message: 'Not held.' },
      { field: '/roleIds', code: 'COUNTER', message: 'Till.' },
    ]);
    await signInWithTotp(page, USERS.owner, '/integrations/new');
    await page.getByRole('button', { name: 'Add the integration' }).click();
    await expect(page.getByText('Choose at least one role.')).toBeVisible();
    await page.getByLabel(/^Name/).fill('Hotel ordering portal');
    await page.getByLabel(/^Who answers for it/).fill('it@royalpalm.example');
    await page.getByLabel(/^What it is for/).fill('Places the hotel’s weekly orders');
    const roles = page.getByRole('group', { name: /Roles it acts with/ });
    await roles.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: 'Add the integration' }).click();
    await confirmStepUp(page);
    const refusal = page.getByRole('alert').filter({ hasText: 'may not reach that far' });
    await expect(refusal).toContainText('only what you hold yourself');
    await expect(refusal).toContainText('The till cannot be given');
    // Asked once: the code's own submit does not send the form a second time.
    const asked = api.log.filter((e) => e.operationId === 'createIntegration');
    expect(asked.map((e) => e.outcome)).toEqual(['step-up-403', 'prism']);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('a cashier gets the permission-denied state, not a broken page', async ({ page }) => {
    await signIn(page, USERS.cashier, '/settings');
    await page.getByRole('heading', { level: 1, name: 'Display' }).waitFor();
    await page.goto('/integrations');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('You do not have access to this page');
    await expect(alert).toContainText('api.integration.read');
    await expectNoAxeViolations(page);
  });
});
