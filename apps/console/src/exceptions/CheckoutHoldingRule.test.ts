import { describe, expect, it } from 'vitest';
import { wholeFromOne } from './CheckoutHoldingRule';

describe('the unpaid-checkout rule takes a whole number from 1 (2.49.0)', () => {
  it('reads a whole number from 1', () => {
    expect(wholeFromOne('1')).toBe(1);
    expect(wholeFromOne('3')).toBe(3);
    expect(wholeFromOne('012')).toBe(12);
  });

  it('refuses nothing, zero, a fraction and anything past a safe whole number', () => {
    expect(wholeFromOne('')).toBeNull();
    expect(wholeFromOne('0')).toBeNull();
    expect(wholeFromOne('2.5')).toBeNull();
    expect(wholeFromOne('-1')).toBeNull();
    expect(wholeFromOne('99999999999999999999')).toBeNull();
  });
});
