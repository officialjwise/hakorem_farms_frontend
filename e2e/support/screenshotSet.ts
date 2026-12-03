import type { Page } from '@playwright/test';

/**
 * F13's one full set of screenshots for the owner's review before deployment (CLAUDE.md, owner 2026-11-18):
 * every route of every app, from the same lists the axe sweeps use (`consoleRoutes.ts`, `shopRoutes.ts`,
 * held to the route trees by unit tests), at 360 and 1280 px, on the final production build. Written to
 * `docs/screenshots/F13/<app>/<route>-<width>.png`. The earlier phases' folders are their own record and
 * are not taken again.
 */
export const WIDTHS = [360, 1280] as const;

export type Width = (typeof WIDTHS)[number];

/** A route as a file name: `/orders/:id/lines` is `orders-id-lines`, the root is `home`. */
export function slug(route: string): string {
  const name = route
    .replace(/^\//, '')
    .replace(/\[|\]|:/g, '')
    .replace(/\//g, '-');
  return name === '' ? 'home' : name;
}

/** The viewport for a width: a phone's height at 360, a laptop's at 1280. */
export function viewport(width: Width): { width: number; height: number } {
  return { width, height: width === 360 ? 800 : 900 };
}

/** Takes the whole page, at CSS pixels unless the page's own scale is wanted. */
export async function shoot(
  page: Page,
  app: string,
  route: string,
  width: Width,
  scale: 'css' | 'device' = 'css',
): Promise<void> {
  await page.screenshot({
    path: `../docs/screenshots/F13/${app}/${slug(route)}-${width}.png`,
    fullPage: true,
    scale,
    animations: 'disabled',
  });
}
