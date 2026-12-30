// @vitest-environment node
// budget.ps1 -Apply run a second time: an existing budget is reported and the script stops before "Type YES".
// Only the named NotFoundException counts as "does not exist"; any other error from describe-budget must throw.
// The check runs in a real PowerShell with a stand-in `aws` function. No real AWS command is ever run.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// ---- PowerShell harness, same pattern as round2.test.ts (N7) ---------------------------------------------------------
const hasPwsh = (() => {
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', '1'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const ps = (script: string): string =>
  execFileSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { encoding: 'utf8' }).trim();
const fn = (file: string, name: string): string => {
  const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const start = text.indexOf(`function ${name}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = text.indexOf('\n}\n', start);
  return text.slice(start, end + 3);
};

describe.skipIf(!hasPwsh)('budget.ps1 re-run: an existing budget is detected, unknown errors fail closed', () => {
  const check = fn('scripts/aws/budget.ps1', 'Test-BudgetExists');
  const harness = (awsBody: string) => `
$ErrorActionPreference = 'Stop'
function aws { ${awsBody} }
${check}
try { $r = Test-BudgetExists '123456789012' 'baseline-monthly-1-usd' ''; "RESULT:$r" } catch { "THROW:" + $_.Exception.Message }`;

  it('an existing budget (describe-budget exits 0) is reported as existing', () => {
    const out = ps(harness(`$global:LASTEXITCODE = 0; '{ "Budget": { "BudgetName": "baseline-monthly-1-usd" } }'`));
    expect(out).toBe('RESULT:True');
  }, 20_000);

  it('NotFoundException means the budget does not exist yet, so the script carries on', () => {
    const out = ps(harness(`$global:LASTEXITCODE = 254; 'An error occurred (NotFoundException) when calling the DescribeBudget operation: Unable to get budget'`));
    expect(out).toBe('RESULT:False');
  }, 20_000);

  it('AccessDenied (and any other unknown error) throws instead of being treated as "does not exist"', () => {
    const out = ps(harness(`$global:LASTEXITCODE = 254; 'An error occurred (AccessDeniedException) when calling the DescribeBudget operation: User is not authorized'`));
    expect(out).toMatch(/^THROW:Could not check whether budget 'baseline-monthly-1-usd' exists/);
    expect(out).not.toContain('RESULT:');
  }, 20_000);
});

describe('budget.ps1 wiring', () => {
  const script = readFileSync('scripts/aws/budget.ps1', 'utf8');
  it('the existence check runs before the YES prompt and create-budget, and only with -Apply', () => {
    const applyAt = script.indexOf('if ($Apply) {\n    if (Test-BudgetExists');
    const checkAt = script.indexOf('if (Test-BudgetExists');
    const yesAt = script.indexOf('Confirm-Yes "Create budget');
    const createAt = script.indexOf("'create-budget'");
    expect(applyAt).toBeGreaterThan(0);
    expect(checkAt).toBeGreaterThan(applyAt);
    expect(yesAt).toBeGreaterThan(checkAt);
    expect(createAt).toBeGreaterThan(yesAt);
    expect(script.indexOf("'describe-budget'")).toBeLessThan(applyAt);
  });
});
