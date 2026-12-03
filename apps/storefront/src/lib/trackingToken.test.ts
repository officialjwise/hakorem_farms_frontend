import { describe, expect, it } from 'vitest';
import { isTrackingToken } from './trackingToken';

describe('isTrackingToken', () => {
  it('takes trk_ and 43 base64url characters', () => {
    expect(isTrackingToken('trk_EXAMPLE-tracking-link-not-a-real-token-0001')).toBe(true);
    expect(isTrackingToken(`trk_${'a'.repeat(43)}`)).toBe(true);
    expect(isTrackingToken(`trk_${'Z_-9'.repeat(10)}abc`)).toBe(true);
  });

  it('refuses another prefix, another length, padding or another alphabet', () => {
    expect(isTrackingToken('')).toBe(false);
    expect(isTrackingToken('a'.repeat(47))).toBe(false);
    expect(isTrackingToken(`TRK_${'a'.repeat(43)}`)).toBe(false);
    expect(isTrackingToken(`trk_${'a'.repeat(42)}`)).toBe(false);
    expect(isTrackingToken(`trk_${'a'.repeat(44)}`)).toBe(false);
    expect(isTrackingToken(`trk_${'a'.repeat(42)}=`)).toBe(false);
    expect(isTrackingToken(`trk_${'a'.repeat(42)}/`)).toBe(false);
    expect(isTrackingToken(`trk_${'a'.repeat(42)}\n`)).toBe(false);
    expect(isTrackingToken('019a7b1c-62bb-748f-99c8-51cf6862caad')).toBe(false);
  });
});
