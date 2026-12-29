// @vitest-environment node
// Route handlers with the database, S3 and sign-in replaced by fakes: authentication, role gates, membership,
// validation, state rules, and what each role is allowed to see.
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../../../server/routes/tenancies';
import { F_CONFIRMED, F_OTHER, F_PENDING, MISSING, P_REPAINT, P_SWITCH, P_USD, P_VIKRAM, T1, T2, T3, T4, C_PLUMBER, C_VIKRAM, ids, seeded } from './fakes';

const newIssue = { room: 'Bedroom', title: 'Switchboard sparking', description: 'It sparked and there is a burning smell.' };

describe('every route requires a signed-in user with a profile', () => {
  const routes: [string, string, unknown?][] = [
    ['GET', '/api/issues'],
    ['GET', '/api/issues/unread-count'],
    ['GET', `/api/issues/${MISSING}`],
    ['POST', `/api/issues/${MISSING}/status`, { status: 'ACKNOWLEDGED' }],
    ['POST', `/api/tenancies`, {}],
    ['GET', `/api/tenancies/${T1}/report`],
    ['GET', `/api/tenancies/${T1}/home-contacts`],
    ['POST', `/api/tenancies/${T1}/invites`, {}],
    ['POST', `/api/invites/accept`, { token: 'x'.repeat(30) }],
    ['POST', `/api/uploads/presign`, {}],
    ['GET', `/api/photos/${MISSING}`],
    ['POST', `/api/findings/${F_PENDING}/confirm`, {}],
    ['GET', `/api/does-not-exist`],
  ];
  it.each(routes)('%s %s is 401 when signed out', async (method, path, body) => {
    const h = seeded();
    const r = await h.call(method, path, { body });
    expect(r.status).toBe(401);
    expect(r.json.error.code).toBe('UNAUTHORIZED');
  });

  it('is 403 NO_PROFILE for a signed-in user who has not finished sign-up', async () => {
    const h = seeded();
    const r = await h.call('GET', '/api/issues', { as: ids.nobody });
    expect(r.status).toBe(403);
    expect(r.json.error.code).toBe('NO_PROFILE');
  });

  it('never touches the store for a signed-out request', async () => {
    const h = seeded();
    h.store.getProfile = async () => {
      throw new Error('store must not be read before the session is verified');
    };
    expect((await h.call('GET', '/api/issues')).status).toBe(401);
  });
});

describe('cross-site and body rules', () => {
  it('refuses a state-changing request from another origin', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/issues/${MISSING}/read`, { as: ids.ananya, body: {}, headers: { origin: 'https://evil.example', host: 'app.example' } });
    expect(r.status).toBe(403);
  });

  it('accepts the same origin', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/issues/${MISSING}/read`, { as: ids.ananya, body: {}, headers: { origin: 'https://app.example', host: 'app.example' } });
    expect(r.status).toBe(404); // got past the origin check; the issue does not exist
  });

  it('refuses a form or text/plain post (the classic CSRF shapes)', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/issues/${MISSING}/read`, { as: ids.ananya, raw: 'a=b', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    expect(r.status).toBe(400);
  });

  it('refuses a body over 64 kB with 413', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/issues/${MISSING}/messages`, { as: ids.ananya, body: { text: 'x'.repeat(70_000) } });
    expect(r.status).toBe(413);
  });

  it('answers a body that is not JSON with 400', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, raw: '{not json', headers: { 'content-type': 'application/json' } });
    expect(r.status).toBe(400);
    expect(r.json.error.code).toBe('VALIDATION');
  });
});

describe('role is checked before any id is looked up', () => {
  it('a tenant calling a landlord route gets 403 even for an id that does not exist', async () => {
    const h = seeded();
    for (const [m, p, b] of [
      ['POST', `/api/issues/${MISSING}/status`, { status: 'ACKNOWLEDGED' }],
      ['POST', `/api/findings/${MISSING}/confirm`, {}],
      ['POST', `/api/findings/${MISSING}/reject`, {}],
      ['POST', `/api/findings/${MISSING}/price-item`, { priceItemId: null }],
      ['POST', `/api/tenancies/${MISSING}/report/issue`, {}],
      ['POST', `/api/tenancies/${MISSING}/invites`, {}],
      ['POST', `/api/tenancies/${MISSING}/inspections`, { kind: 'MOVE_IN' }],
      ['POST', `/api/inspections/${MISSING}/seal`, { rooms: ['Kitchen'] }],
      ['POST', `/api/issues/${MISSING}/triage`, {}],
      ['GET', `/api/tenancies/${MISSING}/findings`],
      ['POST', '/api/tenancies', { address: 'x', tenantEmail: 'a@b.co', depositCents: 100 }],
    ] as [string, string, unknown?][]) {
      const r = await h.call(m, p, { as: ids.rohan, body: b });
      expect([m, p, r.status]).toEqual([m, p, 403]);
    }
  });

  it('a landlord calling a tenant route gets 403', async () => {
    const h = seeded();
    for (const [m, p, b] of [
      ['POST', `/api/tenancies/${T1}/issues`, newIssue],
      ['POST', `/api/findings/${F_CONFIRMED}/dispute`, { reason: 'no' }],
      ['POST', '/api/invites/accept', { token: 'x'.repeat(30) }],
    ] as [string, string, unknown?][]) {
      const r = await h.call(m, p, { as: ids.ananya, body: b });
      expect([m, p, r.status]).toEqual([m, p, 403]);
    }
  });
});

describe('membership: a foreign id looks like a missing one (404)', () => {
  it('another landlord cannot reach a tenancy, its report, findings, issues or invites', async () => {
    const h = seeded();
    for (const [m, p, b] of [
      ['GET', `/api/tenancies/${T1}/report`],
      ['GET', `/api/tenancies/${T1}/home-contacts`],
      ['GET', `/api/tenancies/${T1}/findings`],
      ['POST', `/api/tenancies/${T1}/invites`, {}],
      ['POST', `/api/tenancies/${T1}/report/issue`, {}],
      ['POST', `/api/findings/${F_PENDING}/confirm`, {}],
      ['GET', `/api/issues?tenancyId=${T1}`],
    ] as [string, string, unknown?][]) {
      const r = await h.call(m, p, { as: ids.vikram, body: b });
      expect([m, p, r.status]).toEqual([m, p, 404]);
    }
  });

  it('a non-uuid id is a 404, not a database error', async () => {
    const h = seeded();
    expect((await h.call('GET', '/api/tenancies/not-a-uuid/report', { as: ids.ananya })).status).toBe(404);
    expect((await h.call('GET', '/api/issues/12345', { as: ids.ananya })).status).toBe(404);
  });

  it('another tenant cannot reach a tenancy they are not in', async () => {
    const h = seeded();
    expect((await h.call('GET', `/api/tenancies/${T1}/report`, { as: ids.priya })).status).toBe(404);
    expect((await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.priya, body: newIssue })).status).toBe(404);
  });
});

describe('issues: what a tenant sees and what a landlord sees', () => {
  async function report(h: ReturnType<typeof seeded>) {
    const r = await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body: newIssue });
    expect(r.status).toBe(201);
    return r.json;
  }

  it('a tenant reports a problem and gets it back WITHOUT the assessment', async () => {
    const h = seeded();
    const issue = await report(h);
    expect(issue.status).toBe('NEW');
    expect(issue.triage.category).toBe('electrical');
    expect(issue.triage.urgency).toBe('EMERGENCY');
    expect(issue.triage.assessment).toBeNull();
    expect(JSON.stringify(issue)).not.toMatch(/likelyCause|recommendedFix|quote|lowMinor/);
    expect(issue.events.map((e: { kind: string }) => e.kind)).toEqual(['REPORTED']);
    expect(issue.readByTenant).toBe(true);
    expect(issue.readByLandlord).toBe(false);
  });

  it('the landlord gets the full assessment, with a quote from their own price list', async () => {
    const h = seeded();
    const issue = await report(h);
    const r = await h.call('GET', `/api/issues/${issue.id}`, { as: ids.ananya });
    expect(r.status).toBe(200);
    expect(r.json.triage.assessment.likelyCause).toBeTruthy();
    expect(r.json.triage.assessment.quote).toMatchObject({ lowMinor: 80000, highMinor: 80000, currency: 'INR' });
    expect(r.json.triage.assessment.quote.basis).toContain('Switchboard repair');
  });

  it('a US tenancy quotes in USD from the landlord\'s own prices or the US table, never converted', async () => {
    const h = seeded();
    const r = await h.call('POST', `/api/tenancies/${T4}/issues`, { as: ids.jordan, body: { room: 'Kitchen', title: 'Faucet leaking', description: 'The kitchen faucet leaks under the sink.' } });
    expect(r.status).toBe(201);
    const landlordView = await h.call('GET', `/api/issues/${r.json.id}`, { as: ids.maria });
    const q = landlordView.json.triage.assessment.quote;
    if (q) expect(q.currency).toBe('USD');
  });

  it('the issue lists are scoped: a tenant sees only their own, a landlord only their tenancies', async () => {
    const h = seeded();
    await report(h);
    await h.call('POST', `/api/tenancies/${T2}/issues`, { as: ids.priya, body: { ...newIssue, title: 'Rats in the kitchen', description: 'Rats behind the cabinets.' } });
    expect((await h.call('GET', '/api/issues', { as: ids.rohan })).json).toHaveLength(1);
    expect((await h.call('GET', '/api/issues', { as: ids.priya })).json).toHaveLength(1);
    expect((await h.call('GET', '/api/issues', { as: ids.ananya })).json).toHaveLength(2);
    expect((await h.call('GET', '/api/issues', { as: ids.vikram })).json).toHaveLength(0);
    expect((await h.call('GET', '/api/issues', { as: ids.maria })).json).toHaveLength(0);
  });

  it('a tenant cannot read another tenant\'s issue, nor a landlord another landlord\'s', async () => {
    const h = seeded();
    const issue = await report(h);
    expect((await h.call('GET', `/api/issues/${issue.id}`, { as: ids.priya })).status).toBe(404);
    expect((await h.call('GET', `/api/issues/${issue.id}`, { as: ids.vikram })).status).toBe(404);
    expect((await h.call('POST', `/api/issues/${issue.id}/messages`, { as: ids.priya, body: { text: 'hi' } })).status).toBe(404);
    expect((await h.call('POST', `/api/issues/${issue.id}/read`, { as: ids.vikram, body: {} })).status).toBe(404);
  });

  it('validates the report', async () => {
    const h = seeded();
    const bad = async (body: object) => (await h.call('POST', `/api/tenancies/${T1}/issues`, { as: ids.rohan, body })).status;
    expect(await bad({ ...newIssue, title: '   ' })).toBe(400);
    expect(await bad({ ...newIssue, room: '' })).toBe(400);
    expect(await bad({ ...newIssue, title: 'x'.repeat(121) })).toBe(400);
    expect(await bad({ ...newIssue, description: 'x'.repeat(2001) })).toBe(400);
    expect(await bad({ ...newIssue, photoId: 'not-a-uuid' })).toBe(400);
    expect(await bad({ ...newIssue, photoId: MISSING })).toBe(400);
  });

  it('status moves forward only, names a fixer by name and trade, and never exposes the phone', async () => {
    const h = seeded();
    const issue = await report(h);
    const ack = await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'ACKNOWLEDGED', note: '  On it.  ' } });
    expect(ack.status).toBe(200);
    expect(ack.json.status).toBe('ACKNOWLEDGED');
    expect(ack.json.readByLandlord).toBe(true);
    expect(ack.json.readByTenant).toBe(false);

    const called = await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'FIXER_CALLED', contactId: C_PLUMBER, note: 'Suresh comes at 10.' } });
    expect(called.status).toBe(200);
    const ev = called.json.events.at(-1);
    expect(ev).toMatchObject({ kind: 'STATUS', status: 'FIXER_CALLED', note: 'Suresh comes at 10.', fixer: { name: 'Suresh Kulkarni', trade: 'plumber' } });

    // What the tenant sees on the same issue: the fixer's name and trade, nothing else about them.
    const tenantView = await h.call('GET', `/api/issues/${issue.id}`, { as: ids.rohan });
    expect(tenantView.json.events.at(-1).fixer).toEqual({ name: 'Suresh Kulkarni', trade: 'plumber' });
    expect(JSON.stringify(tenantView.json)).not.toContain('9845001234');
    expect(JSON.stringify(tenantView.json)).not.toContain('phone');
    expect(tenantView.json.triage.assessment).toBeNull();
    expect(tenantView.json.readByTenant).toBe(false);

    // Backwards, and the same status again, are conflicts.
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'NEW' } })).status).toBe(409);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'FIXER_CALLED' } })).status).toBe(409);
  });

  it('a fixer can only be named with FIXER_CALLED, and only from the landlord\'s own contacts', async () => {
    const h = seeded();
    const issue = await report(h);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'ACKNOWLEDGED', contactId: C_PLUMBER } })).status).toBe(400);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'FIXER_CALLED', contactId: C_VIKRAM } })).status).toBe(404);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'FIXER_CALLED', contactId: MISSING } })).status).toBe(404);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'FIXER_CALLED', note: 'x'.repeat(501) } })).status).toBe(400);
    expect((await h.call('POST', `/api/issues/${issue.id}/status`, { as: ids.ananya, body: { status: 'BOGUS' } })).status).toBe(400);
    expect(h.store.issues[0]!.status).toBe('NEW'); // nothing above changed anything
  });

  it('messages go both ways and flip the unread flags and the unread count', async () => {
    const h = seeded();
    const issue = await report(h);
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.ananya })).json).toEqual({ count: 1 });
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.rohan })).json).toEqual({ count: 0 });

    const reply = await h.call('POST', `/api/issues/${issue.id}/messages`, { as: ids.ananya, body: { text: '  Sorry, a plumber is coming.  ' } });
    expect(reply.status).toBe(200);
    expect(reply.json.events.at(-1)).toMatchObject({ kind: 'MESSAGE', by: 'landlord', byName: 'Ananya Rao', text: 'Sorry, a plumber is coming.' });
    expect(reply.json.readByTenant).toBe(false);
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.rohan })).json).toEqual({ count: 1 });
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.ananya })).json).toEqual({ count: 0 });

    const read = await h.call('POST', `/api/issues/${issue.id}/read`, { as: ids.rohan, body: {} });
    expect(read.json.readByTenant).toBe(true);
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.rohan })).json).toEqual({ count: 0 });

    const back = await h.call('POST', `/api/issues/${issue.id}/messages`, { as: ids.rohan, body: { text: 'Thank you.' } });
    expect(back.json.readByLandlord).toBe(false);
    expect((await h.call('GET', '/api/issues/unread-count', { as: ids.ananya })).json).toEqual({ count: 1 });

    expect((await h.call('POST', `/api/issues/${issue.id}/messages`, { as: ids.rohan, body: { text: '   ' } })).status).toBe(400);
    expect((await h.call('POST', `/api/issues/${issue.id}/messages`, { as: ids.rohan, body: { text: 'x'.repeat(1001) } })).status).toBe(400);
  });
});

describe('invites', () => {
  it('a landlord makes a link, the stored value is only a hash, and a tenant joins once', async () => {
    const h = seeded();
    const made = await h.call('POST', `/api/tenancies/${T3}/invites`, { as: ids.vikram, body: {}, headers: { origin: 'https://app.example', host: 'app.example' } });
    expect(made.status).toBe(201);
    const token = made.json.url.split('/invite/')[1] as string;
    expect(made.json.url.startsWith('https://app.example/invite/')).toBe(true);
    expect(h.store.invites).toHaveLength(1);
    expect(h.store.invites[0]!.token_hash).toBe(sha256Hex(token));
    expect(JSON.stringify(h.store.invites)).not.toContain(token);

    const joined = await h.call('POST', '/api/invites/accept', { as: ids.priya, body: { token } });
    expect(joined.status).toBe(200);
    expect(joined.json.id).toBe(T3);
    expect(joined.json.tenantName).toBe('Priya Raman');
    expect(h.store.tenancies.find((t) => t.id === T3)!.tenant_id).toBe(ids.priya);

    // Single use: the same link, for the same or another tenant, is now dead.
    expect((await h.call('POST', '/api/invites/accept', { as: ids.priya, body: { token } })).status).toBe(404);
    expect((await h.call('POST', '/api/invites/accept', { as: ids.rohan, body: { token } })).status).toBe(404);
  });

  it('an unknown or malformed token is a 404 or 400, and an expired one looks like an unknown one', async () => {
    const h = seeded();
    expect((await h.call('POST', '/api/invites/accept', { as: ids.rohan, body: { token: 'z'.repeat(40) } })).status).toBe(404);
    expect((await h.call('POST', '/api/invites/accept', { as: ids.rohan, body: { token: 'short' } })).status).toBe(400);
    const made = await h.call('POST', `/api/tenancies/${T3}/invites`, { as: ids.vikram, body: {} });
    const token = made.json.url.split('/invite/')[1] as string;
    h.store.invites[0]!.expires_at = '2026-12-01T00:00:00.000Z';
    expect((await h.call('POST', '/api/invites/accept', { as: ids.rohan, body: { token } })).status).toBe(404);
    expect(h.store.tenancies.find((t) => t.id === T3)!.tenant_id).toBeNull();
  });

  it('no invite for a tenancy that already has a tenant, and a joined-meanwhile tenancy releases the token', async () => {
    const h = seeded();
    expect((await h.call('POST', `/api/tenancies/${T1}/invites`, { as: ids.ananya, body: {} })).status).toBe(409);
    const made = await h.call('POST', `/api/tenancies/${T3}/invites`, { as: ids.vikram, body: {} });
    const token = made.json.url.split('/invite/')[1] as string;
    h.store.tenancies.find((t) => t.id === T3)!.tenant_id = ids.priya; // someone else got there first
    expect((await h.call('POST', '/api/invites/accept', { as: ids.rohan, body: { token } })).status).toBe(409);
    expect(h.store.invites[0]!.accepted_by).toBeNull();
  });
});

describe('tenancies', () => {
  const ok = { address: '  12 MG Road, Bengaluru  ', tenantEmail: 'tenant@example.com', depositCents: 15000000 };

  it('creates an Indian tenancy in INR with both open inspections', async () => {
    const h = seeded();
    const r = await h.call('POST', '/api/tenancies', { as: ids.ananya, body: ok });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ address: '12 MG Road, Bengaluru', currency: 'INR', country: 'IN', state: null, status: 'ACTIVE', tenantName: 'tenant@example.com', depositCents: 15000000 });
    expect(r.json.inspections.map((i: { kind: string }) => i.kind).sort()).toEqual(['MOVE_IN', 'MOVE_OUT']);
    expect(h.store.tenancies.at(-1)!.landlord_id).toBe(ids.ananya);
  });

  it('creates a US tenancy in USD with a state, and rejects mismatches', async () => {
    const h = seeded();
    const us = await h.call('POST', '/api/tenancies', { as: ids.maria, body: { ...ok, country: 'US', state: 'tx', depositCents: 180000 } });
    expect(us.status).toBe(201);
    expect(us.json).toMatchObject({ currency: 'USD', country: 'US', state: 'TX' });
    const bad = (body: object) => h.call('POST', '/api/tenancies', { as: ids.maria, body: { ...ok, ...body } });
    expect((await bad({ country: 'US' })).status).toBe(400); // no state
    expect((await bad({ country: 'US', state: 'ZZ' })).status).toBe(400);
    expect((await bad({ country: 'US', state: 'TX', currency: 'INR' })).status).toBe(400);
    expect((await bad({ country: 'IN', state: 'TX' })).status).toBe(400);
    expect((await bad({ country: 'IN', currency: 'USD' })).status).toBe(400);
    expect((await bad({ country: 'FR' })).status).toBe(400);
  });

  it('validates the rest of the input', async () => {
    const h = seeded();
    const bad = async (body: object) => (await h.call('POST', '/api/tenancies', { as: ids.ananya, body: { ...ok, ...body } })).status;
    expect(await bad({ address: '' })).toBe(400);
    expect(await bad({ tenantEmail: 'not-an-email' })).toBe(400);
    expect(await bad({ depositCents: 0 })).toBe(400);
    expect(await bad({ depositCents: 1.5 })).toBe(400);
    expect(await bad({ depositCents: 10_000_000_001 })).toBe(400);
    expect(await bad({ unit: 'x'.repeat(61) })).toBe(400);
  });

  it('home contacts: the landlord\'s own phone and the national emergency number, never a fixer', async () => {
    const h = seeded();
    const r = await h.call('GET', `/api/tenancies/${T1}/home-contacts`, { as: ids.rohan });
    expect(r.json).toEqual({
      landlord: { name: 'Ananya Rao', phone: '+919845012345' },
      country: 'IN',
      emergency: [{ label: 'National emergency number', number: '112' }],
    });
    expect(JSON.stringify(r.json)).not.toContain('Suresh');
    const us = await h.call('GET', `/api/tenancies/${T4}/home-contacts`, { as: ids.jordan });
    expect(us.json.emergency[0].number).toBe('911');
  });
});

describe('findings and the report', () => {
  it('the report is null until issued, then holds confirmed items only, with the AI original only on a disputed one', async () => {
    const h = seeded();
    expect((await h.call('GET', `/api/tenancies/${T1}/report`, { as: ids.rohan })).json).toBeNull();
    // Rohan can neither list findings nor read a pending one.
    expect((await h.call('GET', `/api/tenancies/${T1}/findings`, { as: ids.rohan })).status).toBe(403);
    expect((await h.call('POST', `/api/findings/${F_PENDING}/dispute`, { as: ids.rohan, body: { reason: 'no' } })).status).toBe(404);

    // The landlord must resolve the pending one first.
    expect((await h.call('POST', `/api/tenancies/${T1}/report/issue`, { as: ids.ananya, body: {} })).status).toBe(400);
    h.store.inspections.find((i) => i.tenancy_id === T1 && i.kind === 'MOVE_OUT')!.captured_at = '2026-12-02T18:05:00Z';
    expect((await h.call('POST', `/api/tenancies/${T1}/report/issue`, { as: ids.ananya, body: {} })).status).toBe(400);
    expect((await h.call('POST', `/api/findings/${F_PENDING}/reject`, { as: ids.ananya, body: {} })).status).toBe(200);
    const issued = await h.call('POST', `/api/tenancies/${T1}/report/issue`, { as: ids.ananya, body: {} });
    expect(issued.status).toBe(200);
    expect(issued.json.status).toBe('REPORT_ISSUED');
    expect((await h.call('POST', `/api/tenancies/${T1}/report/issue`, { as: ids.ananya, body: {} })).status).toBe(409);

    const report = await h.call('GET', `/api/tenancies/${T1}/report`, { as: ids.rohan });
    expect(report.status).toBe(200);
    expect(report.json.items).toHaveLength(1);
    expect(report.json.items[0]).toMatchObject({ id: F_CONFIRMED, priceLabel: 'Repaint wall section', amountCents: 350000, disputed: false, aiOriginal: null });

    const disputed = await h.call('POST', `/api/findings/${F_CONFIRMED}/dispute`, { as: ids.rohan, body: { reason: '  It was there at move-in.  ' } });
    expect(disputed.status).toBe(200);
    expect(disputed.json).toMatchObject({ disputed: true, disputeReason: 'It was there at move-in.', aiOriginal: { verdict: 'DAMAGE' } });
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/dispute`, { as: ids.rohan, body: { reason: 'again' } })).status).toBe(409);
    // A rejected finding is invisible to the tenant.
    expect((await h.call('POST', `/api/findings/${F_PENDING}/dispute`, { as: ids.rohan, body: { reason: 'x' } })).status).toBe(404);
  });

  it('disputing before the report is issued is a conflict, and an empty reason is invalid', async () => {
    const h = seeded();
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/dispute`, { as: ids.rohan, body: { reason: 'x' } })).status).toBe(409);
    h.store.tenancies.find((t) => t.id === T1)!.status = 'REPORT_ISSUED';
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/dispute`, { as: ids.rohan, body: { reason: '   ' } })).status).toBe(400);
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/dispute`, { as: ids.rohan, body: { reason: 'x'.repeat(1001) } })).status).toBe(400);
  });

  it('the amount always comes from the landlord\'s own price item, in the tenancy\'s currency', async () => {
    const h = seeded();
    const set = await h.call('POST', `/api/findings/${F_PENDING}/price-item`, { as: ids.ananya, body: { priceItemId: P_REPAINT } });
    expect(set.status).toBe(200);
    expect(set.json).toMatchObject({ priceItemId: P_REPAINT, amountCents: 350000 });
    // Someone else's price item, a USD item on an INR tenancy, a missing one and a garbage id are all refused.
    for (const priceItemId of [P_VIKRAM, P_USD, MISSING, 'nope']) {
      const r = await h.call('POST', `/api/findings/${F_PENDING}/price-item`, { as: ids.ananya, body: { priceItemId } });
      expect([priceItemId, r.status]).toEqual([priceItemId, 400]);
    }
    expect(h.store.findings.find((f) => f.id === F_PENDING)!.amount_minor).toBe(350000);
  });

  it('confirm needs a price, a confirmed item cannot lose it, a disputed one cannot change', async () => {
    const h = seeded();
    expect((await h.call('POST', `/api/findings/${F_PENDING}/confirm`, { as: ids.ananya, body: {} })).status).toBe(400);
    await h.call('POST', `/api/findings/${F_PENDING}/price-item`, { as: ids.ananya, body: { priceItemId: P_REPAINT } });
    expect((await h.call('POST', `/api/findings/${F_PENDING}/confirm`, { as: ids.ananya, body: {} })).json.status).toBe('CONFIRMED');
    expect((await h.call('POST', `/api/findings/${F_PENDING}/price-item`, { as: ids.ananya, body: { priceItemId: null } })).status).toBe(400);
    h.store.findings.find((f) => f.id === F_CONFIRMED)!.dispute_reason = 'x';
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/price-item`, { as: ids.ananya, body: { priceItemId: P_SWITCH } })).status).toBe(409);
    expect((await h.call('POST', `/api/findings/${F_CONFIRMED}/reject`, { as: ids.ananya, body: {} })).status).toBe(409);
  });

  it('nothing changes after the report is issued', async () => {
    const h = seeded();
    h.store.tenancies.find((t) => t.id === T1)!.status = 'REPORT_ISSUED';
    for (const [p, b] of [
      [`/api/findings/${F_PENDING}/confirm`, {}],
      [`/api/findings/${F_PENDING}/reject`, {}],
      [`/api/findings/${F_PENDING}/price-item`, { priceItemId: null }],
      [`/api/tenancies/${T1}/inspections`, { kind: 'MOVE_OUT' }],
    ] as [string, object][]) {
      expect([p, (await h.call('POST', p, { as: ids.ananya, body: b })).status]).toEqual([p, 409]);
    }
  });

  it('a landlord lists findings of their own tenancy only', async () => {
    const h = seeded();
    const own = await h.call('GET', `/api/tenancies/${T1}/findings`, { as: ids.ananya });
    expect(own.status).toBe(200);
    expect(own.json).toHaveLength(2);
    expect(own.json.some((f: { id: string }) => f.id === F_OTHER)).toBe(false);
    expect(JSON.stringify(own.json)).not.toContain('ai_original');
  });
});

describe('inspections', () => {
  it('returns the open inspection, refuses a sealed one, and refuses after the report', async () => {
    const h = seeded();
    const out = await h.call('POST', `/api/tenancies/${T1}/inspections`, { as: ids.ananya, body: { kind: 'MOVE_OUT' } });
    expect(out.status).toBe(200);
    expect(out.json.capturedAt).toBeNull();
    expect((await h.call('POST', `/api/tenancies/${T1}/inspections`, { as: ids.ananya, body: { kind: 'MOVE_IN' } })).status).toBe(409);
    expect((await h.call('POST', `/api/tenancies/${T1}/inspections`, { as: ids.ananya, body: { kind: 'BOGUS' } })).status).toBe(400);
  });
});
