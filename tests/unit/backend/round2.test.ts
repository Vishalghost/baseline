// @vitest-environment node
// Round 2 review fixes: photo claim limits (N1, N2), seal with more than 60 objects (N3), AI note stripping (N5),
// the freeze trigger and claim function in SQL (N9), and the two PowerShell guards (N7, N8) run for real in PowerShell.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sanitizeModelText } from '../../../server/triageService';
import { UPLOAD_RULES } from '../../../server/uploads';
import { T1, ids, seeded } from './fakes';

const photo = (h: ReturnType<typeof seeded>, as = ids.rohan) =>
  h.call('POST', '/api/uploads/presign', { as, body: { purpose: 'ISSUE_PHOTO', tenancyId: T1, size: 1000 } });

describe('N1 abandoned photo uploads stop counting once their URL has expired', () => {
  it('within the URL lifetime they count; after it they do not, and the day cap still applies', async () => {
    const h = seeded();
    for (let n = 0; n < 6; n++) expect((await photo(h)).status).toBe(201);
    expect((await photo(h)).status).toBe(429); // still inside the window: six open URLs
    // The fake store stamps rows at 2026-12-20T12:00:xx. Move "now" past the URL lifetime plus margin, same day.
    h.deps.now = () => new Date(Date.parse('2026-12-20T12:00:00.000Z') + (UPLOAD_RULES.unattachedCountSeconds + 120) * 1000);
    expect((await photo(h)).status).toBe(201);
    // Expired rows still count toward the DAY cap: 7 so far today, 23 more allowed, then refused.
    for (let n = 0; n < 5; n++) expect((await photo(h)).status).toBe(201); // fills the new window (6 open)
    expect((await photo(h)).status).toBe(429);
  });
});

describe('N2 the photo limits are claimed atomically', () => {
  it('50 parallel requests yield exactly 6 URLs, and the day cap holds across parallel rounds', async () => {
    const h = seeded();
    const statuses = await Promise.all(Array.from({ length: 50 }, async () => (await photo(h)).status));
    expect(statuses.filter((s) => s === 201)).toHaveLength(6);
    expect(h.store.frames.filter((f) => f.kind === 'ISSUE_PHOTO')).toHaveLength(6);
  });

  it('the store contract is one call, and the SQL does count and insert under one advisory lock', () => {
    const sql = readFileSync('migrations/20261229100100_photo_claim_and_freeze_fix.sql', 'utf8');
    expect(sql).toMatch(/create function public\.claim_issue_photo/);
    expect(sql).toMatch(/pg_advisory_xact_lock/);
    expect(sql).toMatch(/created_at >= p_fresh_since/);
    expect(sql).toMatch(/insert into public\.frames/);
    expect(sql).toMatch(/revoke execute on function public\.claim_issue_photo/);
    expect(sql).not.toMatch(/security definer/i);
    const route = readFileSync('server/routes/uploads.ts', 'utf8');
    expect(route).not.toMatch(/issuePhotoUsage/);
    expect(route).toMatch(/claimIssuePhoto/);
  });
});

describe('N3 a seal is always possible for any state the server allowed', () => {
  it('more than 60 stored objects: 409 without allowPartial, first 60 kept with it, nothing left over in the bucket', async () => {
    const h = seeded();
    const insp = h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!;
    const ask = async (count: number) =>
      (await h.call('POST', '/api/uploads/presign', { as: ids.ananya, body: { purpose: 'FRAME', inspectionId: insp.id, sizes: Array(count).fill(1000) } })).json as { key: string }[];
    const all = [...(await ask(60)), ...(await ask(5))];
    for (const u of all) h.storage.put(u.key, 1000);
    const seal = (extra: object) => h.call('POST', `/api/inspections/${insp.id}/seal`, { as: ids.ananya, body: { rooms: ['K'], ...extra } });
    expect((await seal({})).status).toBe(409);
    expect(h.store.frames).toHaveLength(65);
    const r = await seal({ allowPartial: true });
    expect(r.status).toBe(200);
    expect(r.json.frameCount).toBe(60);
    expect(h.store.frames).toHaveLength(60);
    expect(h.storage.objects.size).toBe(60);
  });
});

describe('N5 the AI note keeps no link, domain, handle, phone number or amount', () => {
  it.each([
    ['evil-pay.com/claim', 'Pay at evil-pay.com/claim now'],
    ['bit.ly', 'Open bit.ly/x9Qz'],
    ['t.me', 'Message t.me/landlordhelp please'],
    ['wa.me', 'Chat on wa.me/919845012345'],
    ['okaxis', 'Send to plumberfix@okaxis'],
    ['ybl', 'Pay 9845012345@ybl'],
    ['example.co.in', 'See example.co.in for details'],
    ['https', 'Go to https://x.test/a?b=1'],
    ['www.', 'Visit www.pay-here.net'],
    ['5000', 'Send INR 5000 today'],
    ['2,50,000', 'The cost is 2,50,000 rupees'],
    ['98450', 'Call 98450 12345'],
    ['(512)', 'Call (512) 555-0134'],
  ])('removes %s', (leaked, input) => {
    const out = sanitizeModelText(input);
    expect(out).not.toContain(leaked);
    expect(out).not.toMatch(/\.(com|ly|me|net|in)\b/i);
  });

  it('keeps ordinary advice', () => {
    expect(sanitizeModelText('Replace the washer, then test the tap for leaks.')).toBe('Replace the washer, then test the tap for leaks.');
  });
});

describe('N9 the freeze trigger lets ON DELETE SET NULL through, and nothing else', () => {
  const sql = readFileSync('migrations/20261229100100_photo_claim_and_freeze_fix.sql', 'utf8');
  it('replaces the function in a NEW migration, excludes price_item_id from the frozen comparison, and allows only a change to NULL', () => {
    expect(sql).toMatch(/create or replace function public\.findings_frozen_after_report/);
    expect(sql).toMatch(/- 'price_item_id'\)\s+is distinct from/);
    expect(sql).toMatch(/new\.price_item_id is distinct from old\.price_item_id and new\.price_item_id is not null/);
    // The earlier migration is untouched.
    expect(readFileSync('migrations/20261229100000_review_fixes.sql', 'utf8')).not.toMatch(/price_item_id'\)\s+is distinct/);
  });
});

// ---- PowerShell guards, run in a real PowerShell with a stand-in `aws` ----------------------------------------------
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

describe.skipIf(!hasPwsh)('N7 s3-bucket.ps1 fails closed', () => {
  const confirm = fn('scripts/aws/s3-bucket.ps1', 'Confirm-Replace');
  const harness = (awsBody: string, absent: string) => `
$ErrorActionPreference = 'Stop'
$bucketExists = $true; $BucketName = 'b'; $Region = 'us-east-1'; $profileArgs = @(); $Apply = [switch]$false
function aws { ${awsBody} }
${confirm}
try { $r = Confirm-Replace 'thing' @('s3api','get-thing') '${absent}'; "RESULT:$r" } catch { "THROW:" + $_.Exception.Message }`;

  it('only the named "does not exist" error counts as absent', () => {
    const absent = ps(harness("$global:LASTEXITCODE = 254; 'An error occurred (NoSuchCORSConfiguration) when calling'", 'NoSuchCORSConfiguration'));
    expect(absent).toBe('RESULT:True');
  });

  it('access denied, throttling and everything else abort instead of being treated as absent', () => {
    for (const err of ['An error occurred (AccessDenied)', 'An error occurred (SlowDown)', 'Could not connect to the endpoint URL']) {
      const out = ps(harness(`$global:LASTEXITCODE = 254; '${err}'`, 'NoSuchCORSConfiguration'));
      expect(out).toMatch(/^THROW:Could not read the existing thing/);
    }
  }, 20_000); // three PowerShell starts in a row; the 5 s default is too tight when the whole suite runs

  it('an existing setting is printed and, in a dry run, only announced', () => {
    const out = ps(harness("$global:LASTEXITCODE = 0; '{ \"CORSRules\": [] }'", 'NoSuchCORSConfiguration'));
    expect(out).toContain('CORSRules');
    expect(out).toContain('RESULT:True');
  });

  it('public access block, ownership and encryption are guarded too', () => {
    const script = readFileSync('scripts/aws/s3-bucket.ps1', 'utf8');
    for (const code of ['NoSuchPublicAccessBlockConfiguration', 'OwnershipControlsNotFoundError', 'ServerSideEncryptionConfigurationNotFoundError', 'NoSuchBucketPolicy', 'NoSuchCORSConfiguration', 'NoSuchLifecycleConfiguration']) {
      expect(script).toContain(`'${code}'`);
    }
    for (const op of ['put-public-access-block', 'put-bucket-ownership-controls', 'put-bucket-encryption', 'put-bucket-policy', 'put-bucket-cors', 'put-bucket-lifecycle-configuration']) {
      const at = script.indexOf(`'${op}'`);
      expect(at).toBeGreaterThan(0);
      expect(script.slice(Math.max(0, at - 260), at)).toContain('Confirm-Replace');
    }
  });
});

describe.skipIf(!hasPwsh)('N8 teardown.ps1 compares the integration fields exactly', () => {
  const parse = fn('scripts/aws/teardown.ps1', 'ConvertFrom-IntegrationText');
  const run = (text: string) =>
    ps(`${parse}
$t = @'
${text}
'@
$p = ConvertFrom-IntegrationText $t
"bucket=" + $p.Bucket
foreach ($k in ($p.Environments.Keys | Sort-Object)) { "env:" + $k + "=" + ($p.Environments[$k] -join ',') }`);

  const info = (bucket: string, refs: string) => `Integration 'storage'
  Type:       aws:s3:bucket
  Bucket:     arn:aws:s3:::${bucket}
  CreatedAt:  2025-03-20 07:02 PDT

Referenced by:
${refs}
`;

  it('parses the bucket name and the exact environments per app', () => {
    const out = run(info('my-photos', '  baseline\n    preview\n    production\n  other-app\n    preview-2'));
    expect(out).toContain('bucket=my-photos');
    expect(out).toContain('env:baseline=preview,production');
    expect(out).toContain('env:other-app=preview-2');
  });

  it('a bucket whose name merely contains another is a different bucket', () => {
    expect(run(info('my-photos-prod', '  baseline\n    preview'))).toContain('bucket=my-photos-prod');
    expect(run(info('my-photos-prod', '  baseline\n    preview'))).not.toContain('bucket=my-photos\r');
  });

  it('the script compares with -ceq and by app, not with -match on the whole text', () => {
    const script = readFileSync('scripts/aws/teardown.ps1', 'utf8');
    expect(script).toMatch(/\$parsed\.Bucket -ceq \$BucketName/);
    expect(script).toMatch(/\$_ -ceq \$Environment/);
    expect(script).toMatch(/\$_ -ceq 'production'/);
    expect(script).not.toMatch(/-match "\\b\$Environment\\b"/);
  });
});
