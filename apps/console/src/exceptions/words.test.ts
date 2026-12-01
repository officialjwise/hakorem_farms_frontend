// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import words from '../../../../packages/i18n/locales/en/exceptions.json';

const contract = readFileSync(
  fileURLToPath(new URL('../../../../contract/openapi.yaml', import.meta.url)),
  'utf8',
);

/** The values of the first `enum:` under a schema or property, read from the contract as written. */
function enumOf(anchor: string): string[] {
  const at = contract.indexOf(anchor);
  expect(at, `${anchor.trim()} is in the contract`).toBeGreaterThan(-1);
  const block = /enum:\n((?:\s+- [A-Z_]+\n)+)/.exec(contract.slice(at));
  return [...(block?.[1] ?? '').matchAll(/- ([A-Z_]+)/g)].map((m) => m[1] ?? '');
}

describe('the exception report says every kind in words', () => {
  it('has a name for every ExceptionKind the contract lists', () => {
    const kinds = enumOf('\n    ExceptionKind:\n');
    expect(kinds.length).toBeGreaterThanOrEqual(66);
    const named = words.kind as Record<string, string>;
    expect(kinds.filter((kind) => named[kind] === undefined)).toEqual([]);
  });

  it('names every reconciliation break kind as a source, and the sources the contract names', () => {
    const breaks = enumOf('\n    ReconciliationBreak:\n');
    expect(breaks).toContain('UNVERIFIED_PAYMENT');
    const named = words.source as Record<string, string>;
    expect(breaks.filter((kind) => named[kind] === undefined)).toEqual([]);
    const described = [
      ...contract.matchAll(/sourceKind: ([A-Z_]+)/g),
      ...['TILL_PIN_LOCKED', 'LOCKED_CASHIER_SIGNED_OUT', 'OFFLINE_LATE_CASH'].map((k) => [k, k]),
      ...['UNWITNESSED_CASH_DROP', 'WITNESSED_CASH_DROP', 'SHIFT_FORCE_CLOSED'].map((k) => [k, k]),
      ...['VOID_REQUESTED', 'VOIDED'].map((k) => [k, k]),
    ].map((m) => m[1] ?? '');
    expect(described.filter((kind) => named[kind] === undefined)).toEqual([]);
  });

  it('counts every count line in words, one and many', () => {
    const codes = enumOf('\n    ExceptionCountLine:\n');
    expect(codes).toEqual(['TILL_SALES_WITHOUT_RECEIPT_TOKEN']);
    const counted = words.countLines.counted as Record<string, string>;
    for (const code of codes) {
      expect(counted[`${code}_one`]).toBeDefined();
      expect(counted[`${code}_other`]).toBeDefined();
    }
  });
});
