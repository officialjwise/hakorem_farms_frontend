/**
 * `pnpm lighthouse` (F13, docs/PERFORMANCE_BUDGET.md, ADR 0062): Lighthouse CI against the storefront's
 * production build on the 3G profile in `lighthouserc.json`, at 360 px, three runs per page, the median
 * asserted: the largest paint under 2.5 s, accessibility at 100, and `budget.json`'s sizes (a page under
 * 300 KB; script under 120 KB on a listing and 160 KB on a product page).
 *
 * It starts what the e2e run starts for the shop (Prism on 4010, the shop's API on 4011, `next start` on
 * 3100), reusing any already running, then stops what it started. Build the shop first, against the shop's
 * API: `HK_API_BASE_URL=http://127.0.0.1:4011 pnpm build:storefront`. Set `CHROME_PATH` to a Chrome or
 * Chromium where none is installed (a cloud session: /opt/pw-browsers/chromium).
 *
 * Staging is part two: `pnpm lighthouse --base https://<staging shop>` measures it with nothing started.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHOP = 'http://127.0.0.1:3100';

/** The pages measured: the home, a listing (the budget's page) and a product. */
const PAGES = ['/', '/c/meat', '/p/goat-meat-15-kg-pack'];

const baseArg = process.argv.indexOf('--base');
const base = baseArg === -1 ? null : (process.argv[baseArg + 1] ?? null);

const started: ChildProcess[] = [];

interface Budget {
  /** A path pattern in Lighthouse's budget format: `/*` every page, `/p/*` the product pages. */
  path: string;
  timings: { metric: string; budget: number }[];
  resourceSizes: { resourceType: string; budget: number }[];
}

/** A budget's path as a pattern over the whole URL: `*` is anything, the rest is literal. */
function urlPattern(path: string): string {
  const literal = path
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\/]/g, '\\$&'))
    .join('.*');
  return `[a-z]+://[^/]+${literal}$`;
}

/**
 * The config Lighthouse CI runs: `lighthouserc.json` with `budget.json`'s numbers as assertions. Lighthouse
 * CI refuses a budgets file beside assertions, and `budget.json` stays the one place the numbers live (the
 * drift test in packages/ui reads it). Sizes are in KB of transfer, as Lighthouse's budgets count them.
 *
 * Each budget in the file becomes one entry of an assertion matrix, and a page takes the last budget whose
 * path matches it, as Lighthouse's own budgets do: a product page (`/p/*`) its own, every other page the
 * listing's (`/*`).
 */
function config(): string {
  const rc = JSON.parse(readFileSync(`${ROOT}lighthouse/lighthouserc.json`, 'utf8')) as {
    ci: { assert: { assertions?: Record<string, unknown>; assertMatrix?: unknown[] } };
  };
  const budgets = JSON.parse(readFileSync(`${ROOT}lighthouse/budget.json`, 'utf8')) as Budget[];
  const common = rc.ci.assert.assertions ?? {};
  const matrix = budgets.map((budget, index) => {
    const later = budgets.slice(index + 1).map((b) => urlPattern(b.path));
    const assertions: Record<string, unknown> = { ...common };
    for (const timing of budget.timings) {
      assertions[timing.metric] = ['error', { maxNumericValue: timing.budget }];
    }
    for (const size of budget.resourceSizes) {
      // The brief's numbers fail the run: the largest paint and the page's total. So does the script, set
      // by the owner (2026-12-03): 120 KB on the listings, 160 KB on a product page. The font and
      // stylesheet sizes are still F0's provisional guesses (A-F0-06), so they warn.
      assertions[`resource-summary:${size.resourceType}:size`] = [
        size.resourceType === 'total' || size.resourceType === 'script' ? 'error' : 'warn',
        { maxNumericValue: size.budget * 1024 },
      ];
    }
    const unless = later.length === 0 ? '' : `(?!${later.join('|')})`;
    return { matchingUrlPattern: `^${unless}${urlPattern(budget.path)}`, assertions };
  });
  rc.ci.assert = { assertMatrix: matrix };
  mkdirSync(`${ROOT}.lighthouseci`, { recursive: true });
  const path = `${ROOT}.lighthouseci/lighthouserc.json`;
  writeFileSync(path, JSON.stringify(rc, null, 2));
  return path;
}

async function answers(url: string): Promise<boolean> {
  try {
    const response = await fetch(url);
    return response.status < 500;
  } catch {
    return false;
  }
}

/** Starts a server unless one already answers at its URL, and waits until it does. */
async function server(name: string, url: string, command: string, cwd: string): Promise<void> {
  if (await answers(url)) return;
  const child = spawn(command, { cwd, shell: true, stdio: 'ignore', detached: true });
  started.push(child);
  for (let waited = 0; waited < 90_000; waited += 500) {
    if (await answers(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${name} did not answer at ${url} within 90 s.`);
}

function stopAll() {
  for (const child of started) {
    if (child.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // Already gone.
      }
    }
  }
}

async function main(): Promise<number> {
  const origin = base ?? SHOP;
  if (base === null) {
    await server('Prism', 'http://127.0.0.1:4010/health', 'pnpm dev:mock', ROOT);
    await server(
      'The shop API',
      'http://127.0.0.1:4011/health',
      'node support/shopApi.ts',
      `${ROOT}e2e`,
    );
    await server(
      'The storefront',
      SHOP,
      'pnpm exec next start --port 3100',
      `${ROOT}apps/storefront`,
    );
  }
  const urls = PAGES.map((path) => `--collect.url=${origin}${path}`);
  const lhci = spawn(
    'pnpm',
    [
      'exec',
      'lhci',
      'autorun',
      `--config=${config()}`,
      ...urls,
      // Headless, and without the sandbox a container's root user cannot have.
      '--collect.settings.chromeFlags=--headless=new --no-sandbox',
      '--upload.target=filesystem',
      '--upload.outputDir=lighthouse/.reports',
    ],
    { cwd: ROOT, stdio: 'inherit' },
  );
  return new Promise((resolve) => lhci.on('exit', (code) => resolve(code ?? 1)));
}

main()
  .then((code) => {
    stopAll();
    process.exit(code);
  })
  .catch((error: unknown) => {
    console.error(error);
    stopAll();
    process.exit(1);
  });
