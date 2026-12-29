// @vitest-environment node
// Configuration parsing, and the real S3 helper signing URLs offline (fake credentials, nothing is sent).
import { S3Client } from '@aws-sdk/client-s3';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../server/config';
import { createS3Storage } from '../../../server/s3';

const base = { AMPLIFY_BACKEND_URL: 'http://localhost:3001', AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local' };

describe('loadConfig', () => {
  it('defaults to free rules mode, a 20 call cap and a 15 s timeout', () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({ TRIAGE_MODE: 'rules', BEDROCK_DAILY_CAP: 20, BEDROCK_GLOBAL_DAILY_CAP: 200, BEDROCK_TIMEOUT_MS: 15000 });
    expect(c.BUCKET_NAME).toBeUndefined();
  });

  it('reports every problem in one readable error, without echoing the key', () => {
    expect(() => loadConfig({})).toThrow(/Invalid server configuration/);
    expect(() => loadConfig({ AMPLIFY_BACKEND_URL: 'nope', AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'secret-key-value' })).toThrow(/AMPLIFY_BACKEND_URL/);
    try {
      loadConfig({ AMPLIFY_BACKEND_URL: 'nope', AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'secret-key-value' });
    } catch (e) {
      expect(String(e)).not.toContain('secret-key-value');
    }
  });

  it('bedrock mode without the integration variables fails closed to rules', () => {
    expect(loadConfig({ ...base, TRIAGE_MODE: 'bedrock' }).TRIAGE_MODE).toBe('rules');
    expect(loadConfig({ ...base, TRIAGE_MODE: 'bedrock', BEDROCK_REGION: 'us-east-1' }).TRIAGE_MODE).toBe('rules');
    expect(loadConfig({ ...base, TRIAGE_MODE: 'bedrock', BEDROCK_REGION: 'us-east-1', BEDROCK_MODEL_ID: 'm' }).TRIAGE_MODE).toBe('bedrock');
  });

  it('rejects a mode that is not rules or bedrock, and a cap or timeout out of range', () => {
    expect(() => loadConfig({ ...base, TRIAGE_MODE: 'gpt' })).toThrow();
    expect(() => loadConfig({ ...base, BEDROCK_DAILY_CAP: '100000' })).toThrow();
    expect(() => loadConfig({ ...base, BEDROCK_DAILY_CAP: '-1' })).toThrow();
    expect(() => loadConfig({ ...base, BEDROCK_TIMEOUT_MS: '10' })).toThrow();
  });
});

describe('createS3Storage (offline signing)', () => {
  const client = new S3Client({ region: 'us-east-1', credentials: { accessKeyId: 'AKIAFAKEFAKEFAKEFAKE', secretAccessKey: 'fake-secret' } });
  const now = () => new Date('2026-12-20T12:00:00.000Z');
  const storage = createS3Storage({ bucket: 'baseline-test-bucket', region: 'us-east-1', client, now });
  const key = 't/33333333-1111-4000-8000-000000000001/issues/99999999-0000-4000-8000-000000000001.jpg';

  it('presigns a PUT to the one key with a short expiry; type, exact length and write-once are all signed', async () => {
    const out = await storage.presignPut({ key, contentType: 'image/jpeg', contentLength: 4321, expiresInSeconds: 300 });
    const url = new URL(out.url);
    expect(url.hostname).toContain('baseline-test-bucket');
    expect(url.pathname).toBe(`/${key}`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    const signed = url.searchParams.get('X-Amz-SignedHeaders') ?? '';
    for (const h of ['content-type', 'content-length', 'if-none-match']) expect(signed).toContain(h);
    expect(out.headers).toEqual({ 'Content-Type': 'image/jpeg', 'Content-Length': '4321', 'If-None-Match': '*' });
    expect(out.expiresAt).toBe('2026-12-20T12:05:00.000Z');
  });

  it('presigns a GET for one key, and the URL carries no secret key', async () => {
    const out = await storage.presignGet({ key, expiresInSeconds: 120 });
    const url = new URL(out.url);
    expect(url.pathname).toBe(`/${key}`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('120');
    expect(out.url).not.toContain('fake-secret');
  });
});
