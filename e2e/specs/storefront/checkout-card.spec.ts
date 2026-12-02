import type { BrowserContext, Page, Route } from '@playwright/test';
import { expect, test } from '../../support/test';
import { expectNoAxeViolations, expectNoHorizontalScroll } from '../../support/helpers';
import { EXAMPLE_CART, fillDetails, refusePhotos, throttle3G, withCart } from '../../support/shop';

/**
 * Paying by card at the shop's checkout (contract 2.30.0, `placeOrder`). The order is placed and the API
 * answers the card provider's hosted page in `payment.redirectUrl`, always on
 * `https://checkout.paystack.com/`; the shop sends the browser there and nowhere else. A page that cannot
 * be opened is a 503 `PAYMENT_PROVIDER_UNAVAILABLE` with the order placed, and a replay with the same
 * idempotency key opens it.
 *
 * The placement goes from the browser to the shop API (ADR 0054), so it is routed here: the 201 is Prism's
 * own example, fetched through the shop API, with its payment as a card's. The provider's page is answered
 * here too, so nothing reaches the internet. On the 3G profile the checkout specs use, at 360 px.
 */

const PLACE = '**/shop/checkouts/*/place';
const CARD_PAGE = 'https://checkout.paystack.com/0peioxfhpn2f4h1';
const WRONG_PAGE = 'https://checkout.paystack.com.evil.example/0peioxfhpn2f4h1';
const ORIGIN = 'http://localhost:3100';
/** Prism's `placeOrder` example: the order placed and its tracking token, as the 503 names them too. */
const ORDER_NO = 'SO-2026-DDW-004216';
const TRACKING_TOKEN = 'trk_EXAMPLE-tracking-link-not-a-real-token-0001';
const TRACK = '**/shop/orders/track/*';

type Placement = { key: string | undefined; body: unknown };

/**
 * No sideways scroll at 360 px with the lettering 5 percent wider too: a font a little wider than this
 * machine's (CI's renders these labels about 11 px wider) must still fit. Then the page's own lettering.
 */
async function expectRoomForWiderText(page: Page): Promise<void> {
  await expectNoHorizontalScroll(page);
  const style = await page.addStyleTag({ content: 'body { letter-spacing: 0.05em; }' });
  await expectNoHorizontalScroll(page);
  await style.evaluate((node) => (node as HTMLElement).remove());
}

/** No request leaves the machine: anything not local is refused, unless a test answers it itself. */
async function stayLocal(context: BrowserContext): Promise<void> {
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
}

/**
 * Answers `placeOrder` and records each attempt's idempotency key and body. While `unavailable()` is true
 * the answer is the 503 with the order placed, which names it in `details` (2.53.0, CR-065); after it,
 * Prism's 201 with a card payment on `redirectUrl`.
 */
async function answerPlacement(
  page: Page,
  redirectUrl: string,
  unavailable: () => boolean = () => false,
): Promise<Placement[]> {
  const sent: Placement[] = [];
  await page.route(PLACE, async (route: Route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.continue();
    sent.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
    if (unavailable()) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        headers: {
          'access-control-allow-origin': ORIGIN,
          'access-control-allow-credentials': 'true',
        },
        body: JSON.stringify({
          error: {
            code: 'PAYMENT_PROVIDER_UNAVAILABLE',
            message: 'The card page could not be opened. Try again with the same key.',
            correlationId: '019a7b42-6d3e-7f40-9b5c-0d1e2f3a4b5c',
            details: [
              { field: null, code: 'ORDER_NO', message: 'The order you placed.', value: ORDER_NO },
              {
                field: null,
                code: 'TRACKING_TOKEN',
                message: 'Track the order you placed with this.',
                value: TRACKING_TOKEN,
              },
            ],
          },
        }),
      });
      return;
    }
    const response = await route.fetch();
    const placed = (await response.json()) as { payment: Record<string, unknown> };
    placed.payment = { ...placed.payment, redirectUrl, instructions: null };
    await route.fulfill({ response, json: placed });
  });
  return sent;
}

/**
 * Answers the card provider's page, recording each address the browser asked for. The first visit is
 * cancelled (ERR_ABORTED, which shows no error page), so the browser sets off and then stays on the shop's
 * page: what that page said
 * as the customer left can be read, checked with axe, and its own link to the page followed. Every later
 * visit is the provider's page.
 */
async function answerCardPage(page: Page): Promise<{ asked: () => string[] }> {
  const asked: string[] = [];
  await page.route('https://checkout.paystack.com/**', async (route) => {
    asked.push(route.request().url());
    if (asked.length === 1) {
      await route.abort('aborted');
      return;
    }
    await route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="en"><title>Card page</title><h1>The card provider’s page</h1></html>',
    });
  });
  return { asked: () => [...asked] };
}

/** From an empty checkout to the review, with card chosen in words and the total the API's. */
async function reviewByCard(page: Page): Promise<void> {
  await withCart(page);
  await page.goto('/checkout');
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible({
    timeout: 30_000,
  });
  await fillDetails(page);
  const card = page.getByRole('radio', { name: 'Card', exact: true });
  await card.check();
  await expect(card).toBeChecked();
  await expect(card).toHaveAccessibleDescription(
    "You pay on our card provider's page, Paystack. You type your card there, never on this site.",
  );
  await page.getByRole('button', { name: 'Hold my items and show the total' }).click();
  await expect(page.getByRole('heading', { name: 'Pay by card' })).toBeVisible({ timeout: 30_000 });
}

test.beforeEach(async ({ context }) => {
  await refusePhotos(context);
  await stayLocal(context);
});

test.describe('paying by card', () => {
  test('card chosen by its label, the order placed, said in words, then the card provider’s page', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await throttle3G(page);
    const sent = await answerPlacement(page, CARD_PAGE);
    const cardPage = await answerCardPage(page);
    await reviewByCard(page);
    await expectNoAxeViolations(page);
    await expectRoomForWiderText(page);

    await page.getByRole('button', { name: 'Pay GH₵450.00 by card' }).click();
    // The browser set off for the provider's page on its own; what the shop's page said as it left.
    await expect.poll(cardPage.asked, { timeout: 30_000 }).toEqual([CARD_PAGE]);
    await expect(
      page.getByRole('heading', { name: /Your order SO-2026-DDW-004216 is placed/ }),
    ).toBeVisible();
    const leaving = page.getByRole('status').filter({ hasText: 'Taking you to the card page' });
    await expect(leaving).toContainText(
      "You are going to our card provider's page, Paystack, to pay GH₵450.00",
    );
    await expect(page.getByText(/Keep this reference .*SO-2026-DDW-004216/)).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    // Its own link, for a browser that did not go: the same page, and only that one.
    const link = leaving.getByRole('link', {
      name: 'If the card page does not open, continue to it here',
    });
    await expect(link).toHaveAttribute('href', CARD_PAGE);
    await link.click();
    await page.waitForURL(CARD_PAGE, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'The card provider’s page' })).toBeVisible();
    // Only the method: no card number, expiry or code ever goes to the API.
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ paymentMethod: 'CARD' });
  });

  test('the card page did not open: the order is placed, said in words; a replay with the same key opens it', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await throttle3G(page);
    let opens = false;
    const sent = await answerPlacement(page, CARD_PAGE, () => !opens);
    const cardPage = await answerCardPage(page);
    await reviewByCard(page);

    await page.getByRole('button', { name: 'Pay GH₵450.00 by card' }).click();
    // The data layer tries a 503 again twice with the same key before it says so.
    const notOpened = page
      .getByRole('alert')
      .filter({ hasText: 'Your order is placed, but the card page did not open' });
    await expect(notOpened).toBeVisible({ timeout: 60_000 });
    await expect(notOpened).toContainText('You have not paid yet.');
    // The order the 503 placed, named (2.53.0, CR-065).
    await expect(notOpened).toContainText(`Your order number is ${ORDER_NO}.`);
    // The refusal's reference, as the shop shows one: its last eight characters.
    await expect(notOpened).toContainText('quote this reference: 2f3a 4b5c');
    await expect(page.getByRole('button', { name: /^Pay GH₵/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Change these details' })).toBeDisabled();
    await expect(page.getByText('Your order was not placed')).toHaveCount(0);
    expect(cardPage.asked()).toEqual([]);
    await expectNoAxeViolations(page);
    await expectRoomForWiderText(page);

    const attempts = sent.length;
    opens = true;
    await notOpened.getByRole('button', { name: 'Open the card page' }).click();
    await expect.poll(cardPage.asked, { timeout: 30_000 }).toEqual([CARD_PAGE]);
    await expect(
      page.getByRole('status').filter({ hasText: 'Taking you to the card page' }),
    ).toBeVisible();
    await page.getByRole('link', { name: /continue to it here/ }).click();
    await page.waitForURL(CARD_PAGE, { timeout: 30_000 });

    // Every attempt, the replay included, is the same request with the same key: one order, one page.
    expect(attempts).toBeGreaterThanOrEqual(1);
    expect(sent).toHaveLength(attempts + 1);
    const keys = new Set(sent.map((attempt) => attempt.key));
    expect(keys.size).toBe(1);
    expect([...keys][0]).toMatch(/^[0-9a-f-]{36}$/);
    for (const attempt of sent) expect(attempt.body).toEqual({ paymentMethod: 'CARD' });
  });

  test('a reload while the card page did not open: the same request is kept for this checkout and replayed', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    let opens = false;
    const sent = await answerPlacement(page, CARD_PAGE, () => !opens);
    const cardPage = await answerCardPage(page);
    await reviewByCard(page);
    const placeUrl = page.waitForRequest((request) =>
      /\/shop\/checkouts\/[^/]+\/place$/.test(request.url()),
    );
    await page.getByRole('button', { name: 'Pay GH₵450.00 by card' }).click();
    const checkoutId = new URL((await placeUrl).url()).pathname.split('/').at(-2) ?? '';
    const notOpened = page
      .getByRole('alert')
      .filter({ hasText: 'Your order is placed, but the card page did not open' });
    await expect(notOpened).toBeVisible({ timeout: 60_000 });
    const key = sent[0]?.key ?? '';
    // Kept in this tab's session storage for this checkout only: never in local storage or the address.
    const kept = await page.evaluate(() => ({
      session: window.sessionStorage.getItem('hk_card_request'),
      local: Object.keys(window.localStorage),
    }));
    expect(JSON.parse(kept.session ?? 'null')).toEqual({
      checkoutId,
      said: JSON.stringify({ paymentMethod: 'CARD' }),
      key,
      notOpened: true,
    });
    expect(kept.local).toEqual(['hk_cart']);

    // After the reload the server still says the cart is at this checkout, waiting for its payment.
    const holdEnds = new Date(Date.now() + 10 * 60_000).toISOString();
    await page.route(`**/shop/carts/${EXAMPLE_CART}`, async (route) => {
      const response = await route.fetch();
      const cart = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...cart, status: 'CHECKOUT', checkoutId } });
    });
    await page.route(`**/shop/checkouts/${checkoutId}`, async (route) => {
      const response = await route.fetch();
      const checkout = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...checkout,
          id: checkoutId,
          cartId: EXAMPLE_CART,
          status: 'AWAITING_PAYMENT',
          reservedUntil: holdEnds,
        },
      });
    });
    await page.reload();
    await expect(notOpened).toBeVisible({ timeout: 60_000 });
    await expect(notOpened).toContainText(`Your order number is ${ORDER_NO}.`);
    expect(page.url()).not.toContain(key);
    await expect(page.getByRole('button', { name: /^Pay GH₵/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Change these details' })).toBeDisabled();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);

    const attempts = sent.length;
    opens = true;
    await notOpened.getByRole('button', { name: 'Open the card page' }).click();
    await expect.poll(cardPage.asked, { timeout: 30_000 }).toEqual([CARD_PAGE]);
    // The same request with the same key: one order, one page. Then the kept request is gone.
    expect(sent).toHaveLength(attempts + 1);
    expect(sent.at(-1)).toEqual({ key, body: { paymentMethod: 'CARD' } });
    expect(new Set(sent.map((attempt) => attempt.key))).toEqual(new Set([key]));
    expect(await page.evaluate(() => window.sessionStorage.getItem('hk_card_request'))).toBeNull();
  });

  test('a card page on any other host is refused in words and never opened', async ({ page }) => {
    test.setTimeout(180_000);
    await throttle3G(page);
    await answerPlacement(page, WRONG_PAGE);
    let visited = false;
    await page.route('https://checkout.paystack.com.evil.example/**', async (route) => {
      visited = true;
      await route.abort();
    });
    await reviewByCard(page);

    await page.getByRole('button', { name: 'Pay GH₵450.00 by card' }).click();
    const refused = page.getByRole('alert').filter({ hasText: 'We did not open the card page' });
    await expect(refused).toBeVisible({ timeout: 30_000 });
    await expect(refused).toContainText('Do not pay on any other page.');
    await expect(refused).toContainText('SO-2026-DDW-004216');
    await expect(page.getByText('Taking you to the card page')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /continue to it here/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check my payment' })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    expect(new URL(page.url()).pathname).toBe('/checkout');
    expect(visited).toBe(false);
  });
});

/**
 * Back from the card provider's page (contract 2.53.0, CR-065): Paystack returns the browser to the shop's
 * fixed `/checkout/return`, carrying only its own `reference` and `trxref`. The shop reads the order this
 * tab kept with `trackOrder` and its tracking token, and says from the order's status whether the card was
 * paid. The tracking read goes from the browser to the shop API (ADR 0054); Prism's example is an order on
 * its way, so a test that needs one still waiting routes it here.
 */
test.describe('back from the card page', () => {
  test('the order kept in this tab is read by its token: waiting in words, then paid on checking again', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await throttle3G(page);
    await answerPlacement(page, CARD_PAGE);
    const cardPage = await answerCardPage(page);
    await reviewByCard(page);
    await page.getByRole('button', { name: 'Pay GH₵450.00 by card' }).click();
    await expect.poll(cardPage.asked, { timeout: 30_000 }).toEqual([CARD_PAGE]);
    // Kept in this tab's session storage only: the order's number and its token, nothing else.
    const kept = await page.evaluate(() => ({
      session: window.sessionStorage.getItem('hk_card_order'),
      local: Object.keys(window.localStorage),
    }));
    expect(JSON.parse(kept.session ?? 'null')).toEqual({
      orderNo: ORDER_NO,
      trackingToken: TRACKING_TOKEN,
    });
    expect(kept.local).not.toContain('hk_card_order');

    // The payment has not cleared yet: the order is still PLACED.
    let cleared = false;
    const asked: string[] = [];
    await page.route(TRACK, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.continue();
      asked.push(new URL(route.request().url()).pathname);
      const response = await route.fetch();
      const tracking = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: cleared ? tracking : { ...tracking, status: 'PLACED', paidPesewas: 0 },
      });
    });
    await page.goto('/checkout/return?reference=T123456&trxref=T123456');
    await expect(page.getByRole('heading', { level: 1, name: 'Your card payment' })).toBeVisible();
    const waiting = page
      .getByRole('status')
      .filter({ hasText: 'We have not received your card payment yet' });
    await expect(waiting).toBeVisible({ timeout: 60_000 });
    await expect(waiting).toContainText(`your order ${ORDER_NO} waits for payment`);
    await expect(page.getByRole('heading', { name: `Order ${ORDER_NO}` })).toBeVisible();
    await expectNoAxeViolations(page);
    await expectRoomForWiderText(page);

    cleared = true;
    await waiting.getByRole('button', { name: 'Check my payment again' }).click();
    const paid = page.getByRole('status').filter({ hasText: 'Card payment received' });
    await expect(paid).toBeVisible({ timeout: 60_000 });
    await expect(paid).toContainText(`Your order ${ORDER_NO} is paid and confirmed.`);
    // Only the order's token went to the API: never Paystack's reference.
    expect(new Set(asked)).toEqual(new Set([`/shop/orders/track/${TRACKING_TOKEN}`]));
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('an order not paid in time reads as cancelled, in words', async ({ page }) => {
    await page.addInitScript(
      ([orderNo, trackingToken]) =>
        window.sessionStorage.setItem('hk_card_order', JSON.stringify({ orderNo, trackingToken })),
      [ORDER_NO, TRACKING_TOKEN],
    );
    await page.route(TRACK, async (route) => {
      if (route.request().method() === 'OPTIONS') return route.continue();
      const response = await route.fetch();
      const tracking = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...tracking, status: 'CANCELLED', paidPesewas: 0 } });
    });
    await page.goto('/checkout/return');
    const cancelled = page.getByRole('alert').filter({ hasText: 'This order was cancelled' });
    await expect(cancelled).toBeVisible({ timeout: 60_000 });
    await expect(cancelled).toContainText(`Order ${ORDER_NO} was not paid in time`);
    await expectNoAxeViolations(page);
  });

  test('a browser that kept nothing says to open the tracking link, and asks the API nothing', async ({
    page,
  }) => {
    let tracked = false;
    await page.route(TRACK, async (route) => {
      tracked = true;
      await route.abort();
    });
    await page.goto('/checkout/return?reference=T123456&trxref=T123456');
    const unknown = page
      .getByRole('status')
      .filter({ hasText: 'We cannot tell which order this was on this phone' });
    await expect(unknown).toBeVisible({ timeout: 30_000 });
    await expect(unknown).toContainText('Open the link in the text message');
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    expect(tracked).toBe(false);
  });
});

/** The tracking link the SMS sends (`<shop address>/track/<token>`, contract 2.41.0): read on the server. */
test.describe('the tracking link', () => {
  test('reads the order: its steps in words, the delivery and the money as the API states them', async ({
    page,
  }) => {
    await throttle3G(page);
    const response = await page.goto(`/track/${TRACKING_TOKEN}`);
    expect(response?.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(response?.headers()['referrer-policy']).toBe('no-referrer');
    await expect(page.getByRole('heading', { level: 1, name: `Order ${ORDER_NO}` })).toBeVisible();
    const progress = page.getByRole('list').filter({ hasText: 'Order placed' });
    await expect(progress.getByRole('listitem')).toHaveCount(5);
    await expect(progress.getByRole('listitem').last()).toContainText('Not yet');
    await expect(page.getByText('Your driver is Kwesi.')).toBeVisible();
    await expect(page.getByText('About 25 minutes away.')).toBeVisible();
    await expect(page.getByText('GH₵443.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('a link without the API’s shape is not found, with no request', async ({ page }) => {
    await page.goto('/track/not-a-token');
    await expect(
      page.getByRole('heading', { level: 1, name: 'We cannot find this order' }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
