/**
 * The investor portal calls the API on its own host (2.63.0, the owner's decision 4; ADR 0058): where the
 * API is configured with `INVESTOR_PORTAL_HOST`, it takes investor sessions only on requests to that host,
 * refuses `loginInvestor` anywhere else, and refuses `loginStaff` there, all with 401 `UNAUTHENTICATED`.
 * So the portal's `HK_API_BASE_URL` must be a path on the portal's own origin (`/api/v1` in staging and
 * production, `/mock` in the e2e build), never an address on another host: a call there would carry no
 * investor cookie and sign no investor in. The portal's build fails before building otherwise.
 */
export function assertPortalCallsItsOwnHost(apiBaseUrl: string | undefined): void {
  const base = (apiBaseUrl ?? '').trim();
  if (base.startsWith('/') && !base.startsWith('//')) return;
  throw new Error(
    `HK_API_BASE_URL is ${base === '' ? 'not set' : `"${base}"`} for the investor portal. Set it to a path on the portal's own host, /api/v1 (docs/DEPLOYMENT.md section 7): the API signs investors in only on the portal's own address.`,
  );
}
