import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

/**
 * The shop on this computer against the API on this computer (docs/LOCAL_TESTING.md, ADR 0063). In
 * production the reverse proxy sends `/api` on the shop's own host to the API (DEPLOYMENT section 4), so
 * the browser's calls are same-origin and carry the guest cookie. A build for the local API has the same
 * shape: HK_API_BASE_URL is the shop's own `/api/v1`, and `next start` forwards `/api/...` to the API's
 * `/...` at the address the contract lists for local development. Only that build forwards anything.
 */
const LOCAL_SHOP_API = 'http://localhost:3100/api/v1';
const LOCAL_API = 'http://localhost:3000';

const config: NextConfig = {
  // The workspace packages ship TypeScript source (ADR 0002), so Next compiles them.
  transpilePackages: ['@hakorem/ui', '@hakorem/i18n', '@hakorem/api-client', '@hakorem/data'],
  // HK_API_BASE_URL is the one variable that decides mock or real API (ADR 0019). Next replaces the literal
  // `process.env.HK_API_BASE_URL` in @hakorem/api-client with this value, on the server and in the browser.
  env: { HK_API_BASE_URL: process.env.HK_API_BASE_URL ?? '' },
  // The workspace root, so Next traces files from the packages and not from a stray lockfile in a parent folder.
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  // Import each @hakorem/ui component from its own module rather than the package's index, so a page's
  // client bundle carries only the components it renders (ADR 0042). Without it, every client component
  // the index exports reached the listing's script.
  experimental: { optimizePackageImports: ['@hakorem/ui'] },
  poweredByHeader: false,
  // A quote's private link (/q/<token>): the token is the customer's acceptance key, so the page is never
  // indexed and the link is never sent on as a referrer to anything it opens (CR-047). A receipt's link
  // (/r/<token>, CR-033) is a customer's receipt, and an order's tracking link (/track/<token>) and the card
  // return (/checkout/return, CR-065) one customer's order, all kept the same way.
  async headers() {
    const privateLink = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ];
    return [
      { source: '/q/:token*', headers: privateLink },
      { source: '/r/:token*', headers: privateLink },
      { source: '/track/:token*', headers: privateLink },
      { source: '/checkout/return', headers: privateLink },
    ];
  },
  async rewrites() {
    if (process.env.HK_API_BASE_URL !== LOCAL_SHOP_API) return [];
    return [{ source: '/api/:path*', destination: `${LOCAL_API}/:path*` }];
  },
  reactStrictMode: true,
  // ESLint runs once, from the repository root (`pnpm lint`), with the token and a11y rules. Next's own pass would be a second, weaker copy.
  eslint: { ignoreDuringBuilds: true },
};

export default config;
