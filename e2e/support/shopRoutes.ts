import { RECEIPT_TOKENS, TOKENS } from './shopApi';

/**
 * Every page the storefront serves, as its folder declares it (F13). `apps/storefront/src/app/routes.test.ts`
 * reads the app folder and fails when a page is added, removed or renamed without this list, so the axe
 * sweep in `specs/storefront/storefront.spec.ts` cannot miss one.
 */
export const SHOP_ROUTES = [
  '/',
  '/c/[slug]',
  '/checkout',
  '/checkout/return',
  '/p/[slug]',
  '/q/[token]',
  '/quote',
  '/r/[token]',
  '/search',
  '/track/[token]',
] as const;

/** The contract's example tracking token, which Prism answers for (2.63.0). */
export const TRACKING_TOKEN = 'trk_EXAMPLE-tracking-link-not-a-real-token-0001';

/** Each page at an address the test servers answer with content. */
export const SHOP_PAGES: Record<(typeof SHOP_ROUTES)[number], string> = {
  '/': '/',
  '/c/[slug]': '/c/meat',
  '/checkout': '/checkout',
  '/checkout/return': '/checkout/return',
  '/p/[slug]': '/p/goat-meat-15-kg-pack',
  '/q/[token]': `/q/${TOKENS.issued}`,
  '/quote': '/quote',
  '/r/[token]': `/r/${RECEIPT_TOKENS.recorded}`,
  '/search': '/search?q=goat',
  '/track/[token]': `/track/${TRACKING_TOKEN}`,
};
