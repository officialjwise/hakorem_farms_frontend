import type { RouteObject } from 'react-router';

/**
 * Every address a route tree answers, written as it is declared (`/stock-takes/:id`), in order. The
 * catch-all `*` is left out. `routeSweep.test.ts` holds the e2e axe sweep to this list (F13).
 */
export function routePaths(routes: RouteObject[], base = ''): string[] {
  const out: string[] = [];
  for (const route of routes) {
    const full =
      route.index === true || route.path === undefined
        ? base
        : `${base.replace(/\/$/, '')}/${route.path.replace(/^\//, '')}`;
    if ((route.index === true || route.path !== undefined) && route.path !== '*') {
      out.push(full === '' ? '/' : full);
    }
    if (route.children) out.push(...routePaths(route.children, full));
  }
  return [...new Set(out)];
}
