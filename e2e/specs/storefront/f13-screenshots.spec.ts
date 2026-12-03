import { shoot, WIDTHS, viewport } from '../../support/screenshotSet';
import { refusePhotos, withCart } from '../../support/shop';
import { SHOP_PAGES, SHOP_ROUTES } from '../../support/shopRoutes';
import { test } from '../../support/test';

/**
 * F13's full set, the shop: every page its folder declares, light theme, the phone view at 2x as a phone
 * shows it and 1280 px at 1x. A basket is remembered, so checkout shows its first step rather than an empty
 * basket. The mock's photographs are on the real media origin and are refused, so cards show their tiles.
 * Tagged `@screenshots`; see `support/screenshotSet.ts`.
 */
for (const width of WIDTHS) {
  test(`@screenshots F13 the shop at ${width}`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({
      viewport: viewport(width),
      deviceScaleFactor: width === 360 ? 2 : 1,
      colorScheme: 'light',
      baseURL: 'http://localhost:3100',
    });
    await refusePhotos(context);
    const page = await context.newPage();
    await withCart(page);
    for (const route of SHOP_ROUTES) {
      await page.goto(SHOP_PAGES[route]);
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      await page.waitForLoadState('networkidle');
      await shoot(page, 'shop', route, width, 'device');
    }
    await context.close();
  });
}
