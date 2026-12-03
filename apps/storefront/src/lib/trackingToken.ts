/**
 * An order's tracking token as the API makes it (`trackOrder`, ADR-0074 in the backend): `trk_` and 43
 * base64url characters carrying 256 random bits. Anything else cannot be a live link, so a page answers it
 * as the server answers every dead one (404) without sending a request.
 */
const TRACKING_TOKEN = /^trk_[A-Za-z0-9_-]{43}$/;

export function isTrackingToken(token: string): boolean {
  return TRACKING_TOKEN.test(token);
}
