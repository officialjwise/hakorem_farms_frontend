// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPORTS } from './ReportScreens';

const contract = readFileSync(
  fileURLToPath(new URL('../../../../contract/openapi.yaml', import.meta.url)),
  'utf8',
);

/**
 * The report codes the contract does not list yet, checked at each sync (F10r: none in 2.52.0). Each screen
 * runs on its own as soon as `listReportDefinitions` answers its code, and says "waits for the backend"
 * until then, so nothing in the console changes when one lands. This only makes the sync that brings one
 * say so: when a code appears in the contract, its line fails. Check its columns and parameters against
 * the request, delete the line, and record it in the session report.
 */
const WAITING: Readonly<Record<string, string>> = {
  EGG_SALES_BY_SHOP: 'CR-060',
  EGG_CRATE_MARGIN: 'CR-060',
  EGG_BREAKAGE: 'CR-060',
  EGG_STOCK_VALUATION: 'CR-060',
  VAT_RETURN: 'CR-061',
  PROFIT_AND_LOSS: 'CR-062',
  BALANCE_SHEET: 'CR-062',
  TRIAL_BALANCE: 'CR-062',
  DAILY_EXCEPTIONS: 'CR-062',
};

/** A code as `listReportDefinitions` or `runReport` would name it: a definition, an example or a path. */
function listed(code: string): boolean {
  return new RegExp(
    `(code: ${code}\\b|reportCode: ${code}\\b|\`${code}\`|^\\s+${code}:$)`,
    'm',
  ).test(contract);
}

describe('the report codes still waiting for the backend', () => {
  it.each(Object.entries(WAITING))('%s (%s) is not listed by the contract yet', (code) => {
    expect(listed(code)).toBe(false);
  });

  it('names every code a report screen waits for or exports under', () => {
    const named = Object.values(REPORTS).flatMap((entry) => [
      ...('request' in entry ? [entry.code] : []),
      ...('exportCode' in entry ? [entry.exportCode] : []),
    ]);
    expect(named.filter((code) => !(code in WAITING))).toEqual([]);
  });
});
