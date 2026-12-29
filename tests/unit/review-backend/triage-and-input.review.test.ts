// @vitest-environment node
// QA review of the Gen 3 backend: triage and input handling.
import { describe, expect, it } from 'vitest';
import { T1, ids, seeded } from '../backend/fakes';

const output = (over: object = {}) =>
  JSON.stringify({
    category: 'plumbing', urgency: 'EMERGENCY', summary: 'Water is coming through the ceiling.', trade: 'plumber',
    severity: 'SEVERE', likelyCause: 'A burst pipe upstairs.', recommendedFix: 'Shut the water off.', ...over,
  });
const issue = { room: 'Bedroom', title: 'Damp patch', description: 'There is a damp patch.' };

describe('triage', () => {
  it('BE-06 a re-run that hits the daily cap keeps the stored AI assessment', async () => {
    const h = seeded({
      env: { TRIAGE_MODE: 'bedrock', BEDROCK_REGION: 'us-east-1', BEDROCK_MODEL_ID: 'm', BEDROCK_DAILY_CAP: '1' },
      model: async () => output(),
    });
    await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: issue });
    const id = h.store.issues[0]!.id;
    h.store.usage.set(ids.ananya, 1); // the landlord has used today's cap
    expect(h.store.issues[0]!.triage).toMatchObject({ source: 'ai', urgency: 'EMERGENCY' });
    await h.call('POST', `/api/issues/${id}/triage`, { as: ids.ananya, body: {} });
    expect(h.store.issues[0]!.triage).toMatchObject({ source: 'ai', urgency: 'EMERGENCY' });
  });

  it('BE-09 money in the model free text (prompt injection) never reaches the landlord', async () => {
    const h = seeded({
      env: { TRIAGE_MODE: 'bedrock', BEDROCK_REGION: 'us-east-1', BEDROCK_MODEL_ID: 'm' },
      model: async () => output({ recommendedFix: 'Pay Rs 50,000 by UPI to 9999999999 today.' }),
    });
    await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: issue });
    expect(h.store.issues[0]!.triage.assessment.recommendedFix).not.toContain('50,000');
  });
});

describe('input', () => {
  it('BE-10 a NUL character is a 400, not stored (Postgres text rejects it, giving a 500)', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { ...issue, description: 'a\u0000b' } });
    expect(r.status).toBe(400);
  });
});
