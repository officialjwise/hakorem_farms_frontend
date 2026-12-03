import { refusePhotos } from '../support/shop';
import { REHEARSAL } from './people';
import { expect, expectPageWorks, test } from './test';

/**
 * The shop against the API on this computer, as a visitor: the home page, a category, a product, an item
 * added to the basket (a real cart on the API, the one write) and the checkout page. Nothing is ordered.
 */
test('a visitor finds a product, puts it in the basket and reaches checkout', async ({
  page,
  context,
}) => {
  test.slow();
  // The photographs come from the media host, which a computer offline from it cannot reach.
  await refusePhotos(context);
  await page.goto('/');
  await expectPageWorks(page, 'the shop home page');

  const category = page.locator('a[href^="/c/"]').first();
  await expect(category, 'the home page links to no category').toBeVisible();
  await category.click();
  await expect(page).toHaveURL(/\/c\//);
  await expectPageWorks(page, 'a category');

  const product = page.locator('main a[href^="/p/"]').first();
  await expect(product, 'the category lists no product').toBeVisible();
  await product.click();
  await expect(page).toHaveURL(/\/p\//);
  await expectPageWorks(page, 'a product');

  await page.getByRole('button', { name: 'Add to basket' }).click();
  await expect(page.getByText('Added to your basket.')).toBeVisible();
  await page.getByRole('button', { name: /^Basket \d+ items?$/ }).click();
  const drawer = page.getByRole('dialog', { name: 'Your basket' });
  await drawer.getByRole('link', { name: 'Go to checkout' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Checkout' })).toBeVisible();
  await expectPageWorks(page, 'checkout');
  // On the real API the basket is the API's own cart, on the shop's own address.
  if (!REHEARSAL) {
    const cookies = await context.cookies('http://localhost:3100');
    expect(cookies.map((cookie) => cookie.name)).toContain('__Host-hk_guest');
  }
});
