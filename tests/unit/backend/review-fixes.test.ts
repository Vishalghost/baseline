// @vitest-environment node
// Fixes from the independent backend review that the review suite does not cover on its own.
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../../server/config';
import { hasNoControlChars } from '../../../server/schemas';
import { retriage, runTriage, sanitizeModelText, type TriageContext } from '../../../server/triageService';
import type { ModelCall } from '../../../server/types';
import { F_CONFIRMED, F_PENDING, MemoryStore, P_REPAINT, P_SWITCH, T1, T4, ids, seeded } from './fakes';

const env = {
  AMPLIFY_BACKEND_URL: 'http://localhost:3001',
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local',
  BEDROCK_REGION: 'us-east-1',
  BEDROCK_MODEL_ID: 'm',
};
const good = {
  category: 'electrical', urgency: 'SOON', summary: 'Switchboard is loose', trade: 'electrician',
  severity: 'MODERATE', likelyCause: 'A loose fitting.', recommendedFix: 'Refit the switchboard.',
};
const ctx = (over: Partial<TriageContext> = {}): TriageContext => ({
  title: 'Switchboard is loose', description: 'The switchboard needs repair.', room: 'Bedroom', country: 'IN', currency: 'INR',
  priceItems: [], userId: ids.rohan, ...over,
});
const wire = (model: ModelCall, over: Record<string, string> = {}) => {
  const store = new MemoryStore();
  return { store, d: { config: loadConfig({ ...env, TRIAGE_MODE: 'bedrock', ...over }), store, createModelCall: () => model } };
};

describe('BE-09 model text for the landlord', () => {
  it('strips links, emails, phone numbers and money, and labels it as an AI note', () => {
    const dirty = 'Pay Rs 50,000 or $20 or 300 dollars at https://evil.example/pay, mail a@b.co or call +91 98450 12345 now.';
    const clean = sanitizeModelText(dirty);
    for (const bad of ['50,000', '$20', 'dollars', 'https', 'evil', 'a@b.co', '98450', '12345']) expect(clean).not.toContain(bad);
    expect(clean).toContain('Pay');
  });

  it('every model-written field the landlord sees carries the label and no injected amount or link', async () => {
    const { d } = wire(async () =>
      JSON.stringify({ ...good, summary: 'See www.x.com', likelyCause: 'Call 9999999999', recommendedFix: 'Transfer INR 5000 to me' }),
    );
    const r = await runTriage(d, ctx());
    expect(r.source).toBe('ai');
    for (const t of [r.summary, r.assessment.likelyCause, r.assessment.recommendedFix]) {
      expect(t.startsWith('AI note: ')).toBe(true);
      expect(t).not.toMatch(/www|9999|5000|INR/);
    }
  });

  it('a tenant gets no model-written text: the summary is server-built from the category and urgency', async () => {
    const h = seeded({
      env: { TRIAGE_MODE: 'bedrock', ...env },
      model: async () => JSON.stringify({ ...good, summary: 'Send money to the landlord, call 1234567890' }),
    });
    const made = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Bedroom', title: 'Loose switch', description: 'It is loose.' } });
    expect(made.status).toBe(201);
    expect(made.json.triage.summary).toMatch(/^Electrical problem reported\./);
    expect(made.json.triage.assessment).toBeNull();
    const list = await h.call('GET', '/api/issues', { as: ids.rohan });
    expect(JSON.stringify(list.json)).not.toMatch(/AI note|Send money|1234567890/);
    // The landlord does see the (cleaned) note.
    const landlord = await h.call('GET', `/api/issues/${made.json.id}`, { as: ids.ananya });
    expect(landlord.json.triage.summary).toMatch(/^AI note: /);
    expect(landlord.json.triage.summary).not.toContain('1234567890');
  });
});

describe('BE-06 never downgrade a stored AI result', () => {
  const stored = { category: 'plumbing', urgency: 'EMERGENCY', summary: 'AI note: x', trade: 'plumber', assessment: null, source: 'ai' } as never;

  it('keeps it, with a note, when the run falls back (bad reply, error, or rules mode)', async () => {
    for (const model of [async () => 'nonsense', async () => { throw new Error('boom'); }] as ModelCall[]) {
      const { d } = wire(model);
      const r = await retriage(d, ctx(), stored);
      expect(r.triage).toBe(stored);
      expect(r.note).toMatch(/earlier AI result was kept/);
    }
    const rules = { config: loadConfig(env), store: new MemoryStore(), createModelCall: () => { throw new Error('never'); } };
    expect((await retriage(rules, ctx(), stored)).triage).toBe(stored);
  });

  it('replaces it when the new run is an AI result, and a stored rules result is replaced by rules', async () => {
    const { d } = wire(async () => JSON.stringify(good));
    expect((await retriage(d, ctx(), stored)).triage.source).toBe('ai');
    const rulesStored = { ...(stored as object), source: 'rules' } as never;
    const rules = { config: loadConfig(env), store: new MemoryStore(), createModelCall: () => { throw new Error('never'); } };
    expect((await retriage(rules, ctx(), rulesStored)).triage.source).toBe('rules');
  });

  it('the route returns the note and leaves the stored result alone', async () => {
    const h = seeded({ env: { TRIAGE_MODE: 'bedrock', BEDROCK_DAILY_CAP: '1', ...env }, model: async () => JSON.stringify(good) });
    await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Bedroom', title: 'Loose switch', description: 'x' } });
    const id = h.store.issues[0]!.id;
    h.store.usage.set(ids.ananya, 1);
    const r = await h.call('POST', `/api/issues/${id}/triage`, { as: ids.ananya, body: {} });
    expect(r.status).toBe(200);
    expect(r.json.note).toMatch(/kept/);
    expect(r.json.triage.source).toBe('ai');
  });
});

describe('BE-11 and the global cap', () => {
  it('a per-user cap of 0 means never, and the model is not built', async () => {
    let built = 0;
    const store = new MemoryStore();
    const d = { config: loadConfig({ ...env, TRIAGE_MODE: 'bedrock', BEDROCK_DAILY_CAP: '0' }), store, createModelCall: () => { built++; return async () => JSON.stringify(good); } };
    expect((await runTriage(d, ctx())).source).toBe('rules');
    expect(built).toBe(0);
  });

  it('the global cap stops many different users, and a refused call counts for nobody', async () => {
    const { d, store } = wire(async () => JSON.stringify(good), { BEDROCK_GLOBAL_DAILY_CAP: '3', BEDROCK_DAILY_CAP: '5' });
    const sources: string[] = [];
    for (const u of ['u1', 'u2', 'u3', 'u4', 'u5']) sources.push((await runTriage(d, ctx({ userId: u }))).source);
    expect(sources).toEqual(['ai', 'ai', 'ai', 'rules', 'rules']);
    expect(store.globalUsage).toBe(3);
    expect(store.usage.get('u4')).toBeUndefined();
  });

  it('the global cap defaults to 200 and a global cap of 0 disables the model', async () => {
    expect(loadConfig(env).BEDROCK_GLOBAL_DAILY_CAP).toBe(200);
    const { d } = wire(async () => JSON.stringify(good), { BEDROCK_GLOBAL_DAILY_CAP: '0' });
    expect((await runTriage(d, ctx())).source).toBe('rules');
  });
});

describe('currency', () => {
  const inr = { id: P_SWITCH, owner_id: ids.ananya, label: 'Switchboard repair', unit_minor: 80000, currency: 'INR' as const };
  const usd = { id: P_REPAINT, owner_id: ids.ananya, label: 'Switchboard repair', unit_minor: 9000, currency: 'USD' as const };

  it('a USD tenancy never quotes from an INR price item, in rules or in bedrock mode', async () => {
    const usCtx = ctx({ country: 'US', currency: 'USD', priceItems: [inr] });
    const rules = await runTriage({ config: loadConfig(env), store: new MemoryStore(), createModelCall: () => { throw new Error('never'); } }, usCtx);
    expect(rules.assessment.quote?.currency).toBe('USD');
    expect(rules.assessment.quote?.lowMinor).not.toBe(80000);
    const { d } = wire(async () => JSON.stringify(good));
    const ai = await runTriage(d, usCtx);
    expect(ai.source).toBe('ai');
    expect(ai.assessment.quote?.currency).toBe('USD');
    expect(ai.assessment.quote?.lowMinor).not.toBe(80000);
    const both = await runTriage(d, ctx({ country: 'US', currency: 'USD', priceItems: [inr, usd] }));
    expect(both.assessment.quote).toMatchObject({ lowMinor: 9000, currency: 'USD' });
  });

  it('through the route, a US issue is quoted from US prices only', async () => {
    const h = seeded();
    h.store.prices.push({ id: P_INR_FOR_MARIA, owner_id: ids.maria, label: 'Switchboard repair', unit_minor: 7000, currency: 'INR' });
    const made = await h.call('POST', `/api/tenancies/${T4}/issues`, { as: ids.jordan, body: { room: 'Bedroom', title: 'Switchboard is loose', description: 'repair the switchboard' } });
    expect(made.status).toBe(201);
    const view = await h.call('GET', `/api/issues/${made.json.id}`, { as: ids.maria });
    expect(view.json.triage.assessment.quote.currency).toBe('USD');
    expect(view.json.triage.assessment.quote.lowMinor).not.toBe(7000);
  });
});
const P_INR_FOR_MARIA = '11111111-1111-4000-8000-0000000000aa';

describe('BE-10 control characters', () => {
  it('allows newline and tab, refuses NUL and the other C0 characters and DEL', () => {
    expect(hasNoControlChars('a\nb\tc')).toBe(true);
    for (const bad of ['a\u0000b', 'a\u0001', 'a\u001f', 'a\u007f', 'a\rb']) expect(hasNoControlChars(bad)).toBe(false);
  });

  it('every free-text field answers 400, not 500', async () => {
    const h = seeded();
    const nul = 'a\u0000b';
    const issue = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: { room: 'Kitchen', title: 'Tap', description: '' } });
    expect(issue.status).toBe(201);
    const post = (path: string, as: string, body: object) => h.call('POST', path, { as, body });
    const results = await Promise.all([
      post(`/api/tenancies/${T1}/issues`, ids.rohan, { room: nul, title: 'x', description: '' }),
      post(`/api/tenancies/${T1}/issues`, ids.rohan, { room: 'k', title: nul, description: '' }),
      post('/api/tenancies', ids.ananya, { address: nul, tenantEmail: 'a@b.co', depositCents: 100000 }),
      post('/api/tenancies', ids.ananya, { address: 'x', unit: nul, tenantEmail: 'a@b.co', depositCents: 100000 }),
      post(`/api/issues/${issue.json.id}/messages`, ids.rohan, { text: nul }),
    ]);
    for (const r of results) expect(r.status).toBe(400);
  });
});

describe('BE-12 a finding is frozen once the report is issued', () => {
  it('the guarded update changes nothing after the report is issued (one statement, not check-then-write)', async () => {
    const h = seeded();
    expect(await h.store.updateFinding(F_PENDING, { status: 'REJECTED' })).not.toBeNull();
    const t = h.store.tenancies.find((x) => x.id === T1)!;
    t.status = 'REPORT_ISSUED';
    expect(await h.store.updateFinding(F_CONFIRMED, { amount_minor: 1 })).toBeNull();
    expect(h.store.findings.find((f) => f.id === F_CONFIRMED)!.amount_minor).toBe(350000);
  });

  it('a route that loses the race answers 409 instead of returning stale data', async () => {
    const h = seeded();
    const original = h.store.updateFinding.bind(h.store);
    h.store.updateFinding = async (id, patch) => {
      h.store.tenancies.find((x) => x.id === T1)!.status = 'REPORT_ISSUED'; // "issue the report" slips in
      return original(id, patch);
    };
    const r = await h.call('POST', `/api/findings/${F_PENDING}/reject`, { as: ids.ananya, body: {} });
    expect(r.status).toBe(409);
  });
});
