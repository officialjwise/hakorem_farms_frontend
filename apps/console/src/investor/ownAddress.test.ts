// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { assertPortalCallsItsOwnHost } from './ownAddress';

describe("the portal's API is on its own host (2.63.0)", () => {
  it.each(['/api/v1', '/mock'])('builds with %s', (base) => {
    expect(() => assertPortalCallsItsOwnHost(base)).not.toThrow();
  });

  it.each([
    undefined,
    '',
    'https://api.hakoremfarms.com/v1',
    'https://app.hakoremfarms.com/api/v1',
    '//api.hakoremfarms.com/v1',
  ])('refuses %s, naming the setting', (base) => {
    expect(() => assertPortalCallsItsOwnHost(base)).toThrow(/HK_API_BASE_URL .* portal's own host/);
  });
});
