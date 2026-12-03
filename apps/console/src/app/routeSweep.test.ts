import { describe, expect, it } from 'vitest';
import {
  BACK_OFFICE_ROUTES,
  PORTAL_ROUTES,
  TILL_ROUTES,
} from '../../../../e2e/support/consoleRoutes';
import { investorRoutes } from '../investor/routes';
import { posRoutes } from '../pos/routes';
import { routePaths } from './routeList';
import { routes } from './routes';

/**
 * axe on every route (F13): the e2e sweeps visit the routes in `e2e/support/consoleRoutes.ts`. This holds
 * that list to the route trees the documents really serve, so a new screen cannot go unswept.
 */
describe('the axe sweep covers every route', () => {
  it('in the back office', () => {
    expect(routePaths(routes).filter((path) => path !== '/pos/*')).toEqual([...BACK_OFFICE_ROUTES]);
  });

  it('in the till', () => {
    expect(routePaths(posRoutes)).toEqual([...TILL_ROUTES]);
  });

  it('in the investor portal', () => {
    expect(routePaths(investorRoutes)).toEqual([...PORTAL_ROUTES]);
  });
});
