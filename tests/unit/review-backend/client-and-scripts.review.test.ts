// @vitest-environment node
// QA review: the browser adapter's sign-up, and the bucket script (read as text; nothing is executed).
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const signUpEmail = vi.fn(async () => ({ data: { user: { id: 'u1' } }, error: null }));
vi.mock('@aws-amplifygen3/backend-client-js', () => ({
  createClient: () => ({
    auth: { signUp: { email: signUpEmail }, getSession: async () => ({ data: { session: null } }) },
    from: () => ({ insert: async () => ({ error: null }) }),
  }),
}));

describe('gen3Auth.signUp', () => {
  it('BE-07 does not create the account when the phone is invalid', async () => {
    vi.stubEnv('VITE_AMPLIFY_BACKEND_URL', 'http://localhost:3001');
    vi.stubEnv('VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY', 'hpk_v1.local');
    const { gen3Auth } = await import('../../../src/lib/gen3Api');
    await expect(
      gen3Auth.signUp({ email: 'a@b.co', password: 'longpassword', name: 'A', role: 'landlord', country: 'IN', phone: '123' }),
    ).rejects.toThrow(/phone/i);
    expect(signUpEmail).not.toHaveBeenCalled();
  });
});

describe('scripts/aws/s3-bucket.ps1', () => {
  it('BE-05 checks for an existing bucket before overwriting its policy, CORS and lifecycle', () => {
    const script = readFileSync('scripts/aws/s3-bucket.ps1', 'utf8');
    expect(script).toMatch(/head-bucket|list-buckets|get-bucket-location|get-bucket-lifecycle/);
  });
});
