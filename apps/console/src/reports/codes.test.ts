// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REPORTS } from './ReportScreens';

const contract = readFileSync(
  fileURLToPath(new URL('../../../../contract/openapi.yaml', import.meta.url)),
  'utf8',
);

/** The codes `runReport` answers, as its description and `listReportDefinitions`' example name them. */
function answered(code: string): boolean {
  return new RegExp(`(code: ${code}$|\`${code}\`)`, 'm').test(contract);
}

/**
 * Every report the console runs or exports is a code the contract answers (2.54.0 to 2.58.0). F10r's
 * nine waiting codes (CR-060 to CR-062) all landed by 2.58.0, so nothing waits; a code the contract
 * stops answering fails here at the sync that drops it.
 */
describe('the report codes the console asks for', () => {
  const named: string[] = Object.values(REPORTS).flatMap((entry) => [
    ...(entry.code === null ? [] : [entry.code]),
    ...('exportCode' in entry ? [entry.exportCode] : []),
  ]);

  it.each([...named, 'DAILY_EXCEPTIONS'])('%s is answered by the contract', (code) => {
    expect(answered(code)).toBe(true);
  });

  it('names every code listReportDefinitions lists in its example', () => {
    const listing = contract.slice(
      contract.indexOf('operationId: listReportDefinitions'),
      contract.indexOf('operationId: runReport'),
    );
    const listed = [...listing.matchAll(/^\s+- code: ([A-Z_]+)$/gm)].map((match) => match[1]);
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.filter((code) => !named.includes(code ?? ''))).toEqual([]);
  });
});
