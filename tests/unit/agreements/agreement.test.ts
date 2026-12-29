import { describe, expect, it } from 'vitest';
import {
  buildAgreement, fillTemplate, formatLongDate, includedClauses, initialInput, parseAmount, placeholdersIn, requiredFields, supportStatus,
  suggestedDeposit, depositAboveSuggestion, termMonths, wholeMonths, formatAmount, toLicenceWording, validateAgreement, type AgreementInput, type AgreementDraft,
} from '../../../src/lib/agreement';
import {
  DRAFT_SHORT, FEDERAL_LEAD_NOTE, STATE_NOTES_RULE, FORBIDDEN_CLAIMS, INDIA_CLAUSES, MTA_TAG, US_CLAUSES, indiaChecklist, US_CHECKLIST, STATE_NOTES,
} from '../../../src/lib/agreementClauses';
import type { Tenancy } from '../../../src/lib/api';

const base = {
  agreement_date: '2027-01-02', city: 'Bengaluru', landlord_name: 'Ananya Rao', landlord_address: '12 Lake Road, Bengaluru',
  tenant_name: 'Rohan Mehta', tenant_address: '4 Park Street, Pune', property_address: 'Flat 4B, Prestige Lakeside, Bengaluru',
  start_date: '2027-01-01', end_date: '2027-11-30', rent_amount: '50000', rent_due_day: '5', payment_mode: 'bank transfer',
  deposit_amount: '100000', escalation_percent: '5', other_tenant_charges: 'society maintenance', landlord_charges: 'building insurance',
  occupant_names: 'two family members', landlord_repairs: 'plumbing', tenant_repairs: 'bulbs', entry_notice_hours: '24', notice_days: '30',
  cost_bearer: 'the Tenant', inspection_date: '2026-12-01', inspection_report_id: 'i-1',
  tenant_utilities: 'electricity and internet', landlord_utilities: 'water', pet_policy: 'no pets', smoking_policy: 'no smoking indoors',
};

const india = (over: Partial<AgreementInput> = {}): AgreementInput => ({
  country: 'IN', state: 'Karnataka', indiaKind: 'RENT_AGREEMENT', builtBefore1978: 'no', optional: {}, values: { ...base }, ...over,
});
const us = (state = 'TX', over: Partial<AgreementInput> = {}): AgreementInput => ({
  country: 'US', state, indiaKind: 'RENT_AGREEMENT', builtBefore1978: 'yes', optional: {}, values: { ...base, landlord_address: '9 Elm St, Austin, TX' }, ...over,
});
const draftOf = (i: AgreementInput): AgreementDraft => {
  const r = buildAgreement(i);
  if (!r.ok) throw new Error(`build failed: ${r.message} ${JSON.stringify(r.errors)}`);
  return r.draft;
};

describe('support', () => {
  it.each(['Karnataka', 'Maharashtra', 'Delhi'])('supports India: %s', (s) => expect(supportStatus('IN', s)).toBe('supported'));
  it('does not support other Indian states', () => expect(supportStatus('IN', 'Kerala')).toBe('unsupported'));
  it.each(['CA', 'FL', 'NY', 'GA', 'TX'])('supports US: %s', (s) => expect(supportStatus('US', s)).toBe('supported'));
  it.each(['PA', 'IL', 'OH', 'MI', 'WA', ''])('shows Not supported yet for %s', (s) => {
    expect(supportStatus('US', s)).toBe('unsupported');
    const r = buildAgreement(us(s));
    expect(r).toMatchObject({ ok: false, reason: 'NOT_SUPPORTED', message: 'Not supported yet' });
  });
  it('never generates for North Carolina, in any spelling', () => {
    for (const s of ['NC', 'nc', ' NC ']) {
      expect(supportStatus('US', s)).toBe('blocked');
      expect(buildAgreement(us(s))).toMatchObject({ ok: false, reason: 'NC_BLOCKED' });
    }
    expect(STATE_NOTES.NC.blocked).toBe(true);
  });
});

describe('dates and numbers', () => {
  it('counts whole months, rounding part months up', () => {
    expect(termMonths('2027-01-01', '2027-11-30')).toBe(11);
    expect(termMonths('2027-01-01', '2027-12-31')).toBe(12);
    expect(termMonths('2027-01-01', '2027-12-15')).toBe(12);
    expect(termMonths('2027-01-01', '2027-01-15')).toBe(1);
    expect(termMonths('2027-05-10', '2027-05-09')).toBeNull();
    expect(termMonths('nope', '2027-05-09')).toBeNull();
  });
  it('formats dates and parses amounts', () => {
    expect(formatLongDate('2026-12-20', 'IN')).toBe('20 December 2026');
    expect(formatLongDate('2026-12-20', 'US')).toBe('December 20, 2026');
    expect(parseAmount('1,25,000')).toBe(125000);
    expect(parseAmount('12.5')).toBe(12.5);
    expect(parseAmount('abc')).toBeNull();
    expect(parseAmount('-5')).toBeNull();
  });
});

describe('filling templates', () => {
  it('fills placeholders and reports missing ones', () => {
    expect(fillTemplate('Hi {{a}} and {{b}}.', { a: 'x', b: 'y' })).toEqual({ text: 'Hi x and y.', missing: [] });
    expect(fillTemplate('Hi {{a}} and {{b}}.', { a: 'x' }).missing).toEqual(['b']);
    expect(fillTemplate('Hi {{a}}.', { a: '  ' }).missing).toEqual(['a']);
  });
  it('allows an empty value only where asked', () => {
    expect(fillTemplate('A. {{r}} B.', { r: '' }, new Set(['r']))).toEqual({ text: 'A. B.', missing: [] });
  });
});

describe('India draft', () => {
  it('leaves no placeholder unfilled and keeps every source tag', () => {
    const d = draftOf(india());
    expect(d.text).not.toMatch(/\{\{|\}\}/);
    expect(d.text).not.toMatch(/undefined|NaN/);
    for (const c of d.clauses) {
      expect(c.text).not.toMatch(/\{\{/);
      expect(c.source.length).toBeGreaterThan(0);
      expect(['V', 'S', 'P']).toContain(c.tag);
      expect(d.text).toContain(c.source);
    }
    expect(d.clauses[0]?.text).toContain('Ananya Rao');
    expect(d.clauses[0]?.text).toContain('2 January 2027');
    expect(d.clauses.find((c) => c.id === 'A3')?.text).toContain('11 months, from 1 January 2027 to 30 November 2027');
    expect(d.clauses.find((c) => c.id === 'A4')?.text).toContain('₹50,000 a month');
    expect(d.clauses.find((c) => c.id === 'A6')?.text).toContain('₹1,00,000');
  });
  it('numbers clauses 1..n in order', () => {
    const d = draftOf(india());
    expect(d.clauses.map((c) => c.n)).toEqual(d.clauses.map((_, i) => i + 1));
  });
  it('has the MTA tag on the deposit and entry clauses, 24 hours', () => {
    const d = draftOf(india());
    const tagged = d.clauses.filter((c) => c.mtaTag).map((c) => c.id);
    expect(tagged).toEqual(['A6', 'A12']);
    expect(d.text).toContain(MTA_TAG);
    expect(d.clauses.find((c) => c.id === 'A12')?.text).toContain('at least 24 hours');
  });
  it('does not block a deposit above two months or a different notice', () => {
    const d = draftOf(india({ values: { ...base, deposit_amount: '500000', entry_notice_hours: '48' } }));
    expect(d.clauses.find((c) => c.id === 'A6')?.text).toContain('₹5,00,000');
    expect(d.clauses.find((c) => c.id === 'A12')?.text).toContain('48 hours');
    expect(depositAboveSuggestion('50000', '500000')).toBe(true);
    expect(depositAboveSuggestion('50000', '100000')).toBe(false);
    expect(suggestedDeposit('50000')).toBe('100000');
    expect(suggestedDeposit('')).toBeNull();
  });
  it('keeps optional clauses off by default and turns them on with their fields', () => {
    const off = draftOf(india());
    expect(off.clauses.some((c) => c.optional)).toBe(false);
    expect(off.text).not.toMatch(/lock-in|Lock-in/);
    expect(validateAgreement(india({ optional: { A16: true } }))).toMatchObject({ ok: false });
    const on = draftOf(india({ optional: { A16: true }, values: { ...base, lock_in_months: '6' } }));
    const lock = on.clauses.find((c) => c.id === 'A16');
    expect(lock?.text).toContain('first 6 months');
    expect(lock?.optional).toBe(true);
    expect(lock?.note).toMatch(/Ask your lawyer/);
  });
  it('uses Licensor and Licensee wording for a leave and licence', () => {
    const d = draftOf(india({ state: 'Maharashtra', indiaKind: 'LEAVE_AND_LICENCE', values: { ...base, cost_bearer: 'the Licensor' } }));
    expect(d.title).toMatch(/Leave and Licence/);
    expect(d.text).toMatch(/Licensor/);
    expect(d.text).toMatch(/Licensee/);
    expect(d.text).toMatch(/licence fee of ₹50,000/);
    const body = d.clauses.map((c) => c.text).join('\n');
    expect(body).not.toMatch(/\bLandlord\b|\bTenant\b|\brent\b(?! authorit)|tenancy/);
    // The rent authorities named in the disputes clause are a statutory body, not the rent.
    expect(body).toContain('rent authorities');
    // What the user typed is not rewritten.
    expect(d.clauses[0]?.text).toContain('Ananya Rao');
    expect(toLicenceWording('The Tenant pays rent under {{rent_amount}}.')).toBe('The Licensee pays licence fee under {{rent_amount}}.');
  });
  it('adds the registration sentence by state and term', () => {
    const a19 = (d: AgreementDraft) => d.clauses.find((c) => c.id === 'A19')?.text ?? '';
    expect(a19(draftOf(india()))).toBe('This agreement will be stamped as required by the law of Karnataka. Registration is optional because the term is not more than one year. The cost of stamp duty and registration will be paid by the Tenant.');
    expect(a19(draftOf(india({ values: { ...base, end_date: '2028-01-02' } })))).toContain('The parties will register it under the Registration Act 1908.');
    expect(a19(draftOf(india({ state: 'Maharashtra' })))).toContain('The Landlord will register it under the Registration Act 1908.');
    expect(a19(draftOf(india({ state: 'Maharashtra', indiaKind: 'LEAVE_AND_LICENCE' })))).toContain('The Licensor will register it');
  });
  it('shows Check with your Sub-Registrar for Delhi and no figure', () => {
    const d = draftOf(india({ state: 'Delhi' }));
    expect(d.feesNote).toContain('Check with your Sub-Registrar');
    expect(d.text).toContain('Check with your Sub-Registrar');
    const stamp = d.checklist[0]!;
    expect(stamp.step).toContain('Check with your Sub-Registrar');
    expect(stamp.step).not.toMatch(/\d\s*percent|₹\d|%/);
  });
  it('gives Karnataka and Maharashtra stamp text with a last-checked date, and IN-4 only for Maharashtra', () => {
    const ka = indiaChecklist('Karnataka');
    expect(ka[0]?.step).toMatch(/0\.5 percent .* ₹500/);
    expect(ka[0]?.step).toContain('Last checked 2026-12-20');
    expect(ka.some((s) => s.id === 'IN-4')).toBe(false);
    const mh = indiaChecklist('Maharashtra');
    expect(mh[0]?.step).toMatch(/0\.25 percent/);
    expect(mh.some((s) => s.id === 'IN-4')).toBe(true);
    expect(ka.map((s) => s.id)).toEqual(['IN-1', 'IN-2', 'IN-3', 'IN-5', 'IN-6', 'IN-7', 'IN-8', 'IN-9', 'IN-10']);
  });
  it('refers to the Baseline inspection in Annexure B and falls back honestly when it is not recorded', () => {
    const d = draftOf(india());
    expect(d.moveInAnnex.title).toMatch(/Annexure B/);
    expect(d.moveInAnnex.text).toMatch(/Baseline move-in inspection/);
    expect(d.clauses.find((c) => c.id === 'A14')?.text).toContain('1 December 2026');
    const pending = draftOf(india({ values: { ...base, inspection_date: '', inspection_report_id: '' } }));
    expect(pending.warnings.join(' ')).toMatch(/not recorded/);
    expect(pending.text).not.toMatch(/\{\{/);
  });
});

describe('US draft', () => {
  it.each(['CA', 'FL', 'NY', 'GA', 'TX'])('builds a lease for %s with its state notes', (s) => {
    const d = draftOf(us(s));
    expect(d.text).not.toMatch(/\{\{|\}\}/);
    expect(d.stateNote?.code).toBe(s);
    expect(d.checklist).toEqual(US_CHECKLIST);
    expect(d.moveInAnnex.title).toMatch(/Exhibit A/);
    expect(d.clauses.find((c) => c.id === 'B20')?.text).toContain(STATE_NOTES[s as 'TX'].name);
    expect(d.clauses.find((c) => c.id === 'B4')?.text).toContain('$50,000 a month');
  });
  it('has no Model Tenancy Act tag and no entry default', () => {
    const d = draftOf(us());
    expect(d.text).not.toContain(MTA_TAG);
    expect(initialInput({ country: 'US', state: 'TX', address: 'a', unit: '', tenantName: 't', depositCents: 1, currency: 'USD', id: 'x', status: 'ACTIVE', inspections: [] } as Tenancy, 'L').values.entry_notice_hours).toBeUndefined();
  });
  it('includes the lead clause unless the home is newer, and treats "don\'t know" as yes', () => {
    expect(draftOf(us('TX', { builtBefore1978: 'yes' })).clauses.some((c) => c.id === 'B18')).toBe(true);
    const unknown = draftOf(us('TX', { builtBefore1978: 'unknown' }));
    expect(unknown.clauses.some((c) => c.id === 'B18')).toBe(true);
    expect(unknown.warnings.join(' ')).toMatch(/lead/);
    expect(draftOf(us('TX', { builtBefore1978: 'no' })).clauses.some((c) => c.id === 'B18')).toBe(false);
  });
  it('falls back to the landlord for owner and manager', () => {
    const d = draftOf(us());
    expect(d.clauses.find((c) => c.id === 'B19')?.text).toContain('The owner of the Premises is Ananya Rao, 9 Elm St, Austin, TX; the person authorized to manage them is Ananya Rao');
  });
  it('keeps late fee and early termination off unless chosen', () => {
    expect(draftOf(us()).clauses.some((c) => c.optional)).toBe(false);
    const d = draftOf(us('NY', { optional: { B5: true, B16: true }, values: { ...base, grace_days: '5', late_fee: '50', early_termination_fee: '1000' } }));
    expect(d.clauses.find((c) => c.id === 'B5')?.text).toContain('within 5 days');
    expect(d.clauses.find((c) => c.id === 'B16')?.text).toContain('$1,000');
  });
});

describe('validation', () => {
  it('lists each missing or bad field', () => {
    const r = validateAgreement(india({ values: { ...base, rent_amount: 'abc', notice_days: '', landlord_name: '' } }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(['landlord_name', 'notice_days', 'rent_amount']);
    }
  });
  it('rejects an end date before the start date', () => {
    const r = validateAgreement(india({ values: { ...base, end_date: '2026-12-31' } }));
    expect(r).toMatchObject({ ok: false, errors: { dates: expect.any(String) } });
  });
  it('rejects curly brackets so nothing can read as an unfilled placeholder', () => {
    const r = buildAgreement(india({ values: { ...base, city: '{{city}}' } }));
    expect(r.ok).toBe(false);
  });
  it('does not guess a notice period', () => {
    expect(requiredFields(india())).toContain('notice_days');
    expect(initialInput({ country: 'IN', state: null, address: 'x, Bengaluru', unit: '', tenantName: 't', depositCents: 1, currency: 'INR', id: 'x', status: 'ACTIVE', inspections: [] } as Tenancy, 'L').values.notice_days).toBeUndefined();
  });
  it('every placeholder in every clause has a field or is computed', () => {
    const computed = new Set(['term_months', 'state', 'registration_sentence']);
    for (const c of [...INDIA_CLAUSES, ...US_CLAUSES]) {
      for (const k of placeholdersIn(c.text)) {
        expect(computed.has(k) || requiredFields({ country: 'IN', optional: { A16: true, A18: true, B5: true, B16: true }, builtBefore1978: 'yes' }).includes(k as never) || requiredFields({ country: 'US', optional: { A16: true, A18: true, B5: true, B16: true }, builtBefore1978: 'yes' }).includes(k as never)).toBe(true);
      }
    }
  });
});

describe('disclaimer and forbidden claims', () => {
  const drafts: [string, AgreementDraft][] = [
    ['India rent', draftOf(india())],
    ['India licence MH', draftOf(india({ state: 'Maharashtra', indiaKind: 'LEAVE_AND_LICENCE', optional: { A16: true, A18: true }, values: { ...base, lock_in_months: '6', overstay_daily_charge: '500' } }))],
    ['India Delhi', draftOf(india({ state: 'Delhi' }))],
    ['US TX', draftOf(us('TX', { optional: { B5: true, B16: true }, values: { ...base, grace_days: '5', late_fee: '50', early_termination_fee: '900' } }))],
    ['US CA', draftOf(us('CA'))],
    ['US NY', draftOf(us('NY'))],
    ['US FL', draftOf(us('FL'))],
    ['US GA', draftOf(us('GA'))],
  ];
  it.each(drafts)('%s: has the short header at top and end, and the long disclaimer', (_n, d) => {
    expect(d.text.startsWith(DRAFT_SHORT)).toBe(true);
    expect(d.text.trimEnd().endsWith(DRAFT_SHORT)).toBe(true);
    expect(d.text).toContain('Baseline is not a law firm and does not give legal advice.');
    expect(d.text).toContain('Have a lawyer review it before signing.');
    expect(d.disclaimer).toContain(d.country === 'IN' ? 'advice of an advocate' : 'advice of an attorney');
    expect(d.text).toContain('Baseline does not do e-signature');
  });
  it.each(drafts)('%s: contains none of the forbidden claims', (_n, d) => {
    for (const re of FORBIDDEN_CLAIMS) expect(d.text).not.toMatch(re);
    expect(d.text).not.toMatch(/squatter/i);
    expect(d.text).not.toMatch(/\b(mandatory|compulsory)\b/i);
  });
  it('the forbidden list catches what section 8 names', () => {
    for (const bad of ['squatter-proof lease', 'This protects you from squatters', 'a legally binding contract', 'guarantees eviction', 'court-approved', 'conclusive evidence']) {
      expect(FORBIDDEN_CLAIMS.some((re) => re.test(bad))).toBe(true);
    }
  });
  it('the static clause data and checklists are clean too', () => {
    const all = [...INDIA_CLAUSES, ...US_CLAUSES].map((c) => `${c.text} ${c.note ?? ''}`).join('\n') + US_CHECKLIST.map((s) => s.step).join('\n');
    for (const re of FORBIDDEN_CLAIMS) expect(all).not.toMatch(re);
  });
  it('never offers every clause without a source', () => {
    expect(includedClauses({ country: 'IN', optional: { A16: true, A18: true }, builtBefore1978: 'no' }).every((c) => c.source)).toBe(true);
  });
});

describe('condition report clause: recorded versus pending', () => {
  const clause = (d: AgreementDraft, id: string) => d.clauses.find((c) => c.id === id)?.text ?? '';
  it.each([
    ['A14', india(), 'Annexure B'],
    ['A14', india({ state: 'Maharashtra', indiaKind: 'LEAVE_AND_LICENCE' }), 'Annexure B'],
    ['B14', us(), 'Exhibit A'],
  ] as const)('%s says both parties have seen it only when the report is recorded', (id, input, annex) => {
    expect(clause(draftOf(input), id)).toMatch(/(Both|Each) parties? (have seen|has received)|have seen it|has received a copy/);
    const pending = draftOf({ ...input, values: { ...input.values, inspection_date: '', inspection_report_id: '' } });
    const text = clause(pending, id);
    expect(text).not.toMatch(/have seen|has received|recorded the condition|reference to be added/i);
    expect(text).toMatch(/will be attached/);
    expect(text).toMatch(/will review it before signing/);
    expect(text).toContain(annex);
    expect(text).not.toMatch(/\{\{/);
  });
  it('uses licence wording in the pending variant', () => {
    const i = india({ state: 'Maharashtra', indiaKind: 'LEAVE_AND_LICENCE' });
    const t = clause(draftOf({ ...i, values: { ...i.values, inspection_date: '', inspection_report_id: '' } }), 'A14');
    expect(t).not.toMatch(/\bTenant\b|\bLandlord\b|tenancy/);
  });
});

describe('forbidden-claims scan covers the rest of the content', () => {
  const noClaims = (text: string) => {
    for (const re of FORBIDDEN_CLAIMS) expect(text).not.toMatch(re);
    expect(text).not.toMatch(/squatter/i);
  };
  it('India checklists, every state', () => {
    for (const s of ['Karnataka', 'Maharashtra', 'Delhi'] as const) {
      noClaims(indiaChecklist(s).map((x) => `${x.step} ${x.source}`).join('\n'));
    }
  });
  it('India drafts, every state and both types', () => {
    for (const state of ['Karnataka', 'Maharashtra', 'Delhi']) {
      for (const indiaKind of ['RENT_AGREEMENT', 'LEAVE_AND_LICENCE'] as const) noClaims(draftOf(india({ state, indiaKind })).text);
    }
  });
  it('every state note, including NC', () => {
    for (const n of Object.values(STATE_NOTES)) noClaims(`${n.notes} ${n.attach} ${n.check}`);
  });
  it('state notes rules text', () => noClaims(`${FEDERAL_LEAD_NOTE} ${STATE_NOTES_RULE}`));
});

describe('amounts, terms and pre-fills', () => {
  it.each(['125000', '125,000', '1,25,000', '12,50,000.75'])('accepts %s', (s) => expect(parseAmount(s)).not.toBeNull());
  it.each(['12,50', '1,2,000', '1,0000', '25,00', ',500', '0,500'])('rejects %s', (s) => expect(parseAmount(s)).toBeNull());
  it('prints two decimals only when there are some', () => {
    expect(formatAmount(125000.5, 'IN')).toBe('1,25,000.50');
    expect(formatAmount(125000, 'IN')).toBe('1,25,000');
  });
  it('counts a month term only when it is whole', () => {
    expect(wholeMonths('2027-01-01', '2027-11-30')).toBe(11);
    expect(wholeMonths('2027-01-31', '2027-02-27')).toBe(1);
    expect(wholeMonths('2028-02-29', '2029-02-27')).toBe(12);
    expect(wholeMonths('2027-01-01', '2027-12-01')).toBeNull();
    const a3 = (end: string) => draftOf(india({ values: { ...base, end_date: end } })).clauses.find((c) => c.id === 'A3')!.text;
    expect(a3('2027-12-01')).toContain('runs from 1 January 2027 to 1 December 2027');
    expect(a3('2027-01-31')).toContain('runs for 1 month, from');
  });
  it('rejects an end date on the start date', () => {
    expect(validateAgreement(india({ values: { ...base, end_date: base.start_date } }))).toMatchObject({ ok: false, errors: { dates: expect.any(String) } });
  });
  it('never takes an email address as a legal name', () => {
    expect(validateAgreement(india({ values: { ...base, tenant_name: 'a@b.co' } }))).toMatchObject({ ok: false, errors: { tenant_name: expect.any(String) } });
  });
  it('tags only Model Tenancy Act figures, not the tenancy\'s own deposit', () => {
    const d = draftOf(india({ depositIsOwn: true, values: { ...base, entry_notice_hours: '48' } }));
    expect(d.clauses.filter((c) => c.mtaTag)).toEqual([]);
    expect(d.clauses.find((c) => c.id === 'A6')).toMatchObject({ source: 'MTA s. 11(2) [V].', tag: 'V' });
    expect(d.clauses.find((c) => c.id === 'A12')).toMatchObject({ source: '[P].', tag: 'P' });
    expect(d.text).not.toContain('MTA s. 17');
  });
  it('dates the annex by the local day of the move-in inspection', () => {
    const capturedAt = new Date(2027, 0, 1, 0, 30).toISOString();
    const t = { country: 'IN', state: null, address: 'x', unit: '', tenantName: 't', depositCents: 0, currency: 'INR', id: 'x', status: 'ACTIVE', inspections: [{ id: 'i-1', kind: 'MOVE_IN', capturedAt, frameCount: 1, rooms: [] }] } as Tenancy;
    const input = initialInput(t, 'L');
    expect(input.values.inspection_date).toBe('2027-01-01');
    expect(input.values.deposit_amount).toBe('');
  });
});

describe('registration: Maharashtra always, elsewhere only over one year', () => {
  const run = (state: string, end: string) => {
    const d = draftOf(india({ state, values: { ...base, end_date: end } }));
    return { clause: d.clauses.find((c) => c.id === 'A19')!.text, step: d.checklist.find((c) => c.id === 'IN-3')!.step };
  };
  it.each(['Karnataka', 'Delhi'])('%s: optional up to one year, in clause and checklist', (state) => {
    for (const end of ['2027-11-30', '2027-12-01', '2027-12-31', '2028-01-01']) {
      const r = run(state, end);
      expect(r.clause).toContain('Registration is optional');
      expect(r.clause).not.toContain('will register');
      expect(r.step).toContain('Registration is optional');
    }
  });
  it.each(['Karnataka', 'Delhi'])('%s: required over one year, in clause and checklist', (state) => {
    const r = run(state, '2028-01-02');
    expect(r.clause).toContain('The parties will register it');
    expect(r.step).toMatch(/^Register the agreement/);
    expect(r.step).not.toContain('optional');
  });
  it('Maharashtra: required whatever the term', () => {
    for (const end of ['2027-01-31', '2027-11-30', '2028-06-30']) {
      const r = run('Maharashtra', end);
      expect(r.clause).toContain('will register it');
      expect(r.step).toMatch(/^Register the agreement.*whatever the term/);
      expect(r.step).not.toContain('optional');
    }
  });
});
