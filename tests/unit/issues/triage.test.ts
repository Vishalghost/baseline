import { describe, expect, it } from 'vitest';
import { buildQuote, callPhrase, matchPriceItem, rulesTriage, safetyTip, triageText, type TriageInput } from '../../../src/lib/triage';

const t = (title: string, description = '', room = 'Kitchen', extra: Partial<TriageInput> = {}) =>
  triageText({ title, description, room, ...extra });

describe('category', () => {
  it.each([
    ['Kitchen sink leaking', 'plumbing', 'plumber'],
    ['Tap leaking in bathroom', 'plumbing', 'plumber'],
    ['Nal se paani tapak raha hai', 'plumbing', 'plumber'],
    ['Toilet flush not working', 'plumbing', 'plumber'],
    ['Drain is blocked', 'plumbing', 'plumber'],
    ['Wall seepage near the window', 'plumbing', 'plumber'],
    ['Bijli ka switch kharab hai', 'electrical', 'electrician'],
    ['Socket loose and wire visible', 'electrical', 'electrician'],
    ['Tubelight not working', 'electrical', 'electrician'],
    ['MCB keeps tripping', 'electrical', 'electrician'],
    ['AC not cooling', 'appliance', 'appliance technician'],
    ['A/C making noise', 'appliance', 'appliance technician'],
    ['Fridge not working', 'appliance', 'appliance technician'],
    ['Geyser not heating', 'appliance', 'appliance technician'],
    ['Washing machine not draining', 'appliance', 'appliance technician'],
    ['Cockroaches in kitchen', 'pest', 'pest control'],
    ['Termite on the wardrobe', 'pest', 'pest control'],
    ['Chuha in the store room', 'pest', 'pest control'],
    ['Door hinge loose', 'carpentry', 'carpenter'],
    ['Cupboard handle broken', 'carpentry', 'carpenter'],
    ['Darwaza band nahi hota', 'carpentry', 'carpenter'],
    ['Kitchen needs deep cleaning', 'cleaning', 'cleaner'],
    ['Stain on the sofa', 'cleaning', 'cleaner'],
    ['Something strange', 'other', 'handyman'],
  ])('%s -> %s / %s', (title, category, trade) => {
    const r = t(title);
    expect(r.category).toBe(category);
    expect(r.trade).toBe(trade);
    expect(r.source).toBe('rules');
  });

  it('prefers the appliance when a water leak comes from one', () => {
    expect(t('Geyser leaking water').category).toBe('appliance');
    expect(t('Washing machine pipe leaking').category).toBe('appliance');
  });

  it('weighs the title above the description', () => {
    expect(t('Tap dripping', 'also the light bulb is old').category).toBe('plumbing');
  });

  it('copes with empty and odd input', () => {
    const r = t('', '', '');
    expect(r.category).toBe('other');
    expect(r.urgency).toBe('ROUTINE');
    expect(t('!!!???').category).toBe('other');
  });
});

describe('urgency: emergencies', () => {
  it.each([
    ['Switchboard sparking', ''],
    ['Switch', 'There was a spark and a loud noise'],
    ['Got an electric shock from the geyser', ''],
    ['Bathroom wall giving shock', ''],
    ['Burning smell from the socket', ''],
    ['Smell of burning plastic in bedroom', ''],
    ['Short circuit in kitchen', ''],
    ['Gas leak in the kitchen', ''],
    ['I can smell gas near the stove', ''],
    ['Cylinder leaking', 'LPG smell'],
    ['Gas ki badbu aa rahi hai', ''],
    ['Bathroom flooding', ''],
    ['Pipe burst in the kitchen', ''],
    ['Paani bhar gaya bathroom me', ''],
    ['Smoke coming from the AC', ''],
    ['Fire in the kitchen', ''],
    ['Chingari nikal rahi hai switch se', ''],
    ['Switch se current lag raha hai', ''],
    ['Snake in the balcony', ''],
    ['Ceiling collapsed in the hall', ''],
  ])('"%s" %s is an emergency', (title, description) => {
    expect(t(title, description).urgency).toBe('EMERGENCY');
  });

  it('routes emergencies to the matching trade', () => {
    expect(t('Switchboard sparking', 'burning smell', 'Bedroom')).toMatchObject({ category: 'electrical', trade: 'electrician' });
    expect(t('Gas leak in the kitchen')).toMatchObject({ category: 'appliance', trade: 'gas technician' });
    expect(t('Bathroom flooding')).toMatchObject({ category: 'plumbing', trade: 'plumber' });
  });

  it('is not fooled by negation or by safety equipment', () => {
    expect(t('Switch', 'it is not sparking any more, just loose').urgency).not.toBe('EMERGENCY');
    expect(t('Fire extinguisher expired').urgency).toBe('ROUTINE');
    expect(t('No sparks but the switch is loose').urgency).not.toBe('EMERGENCY');
  });

  it('puts the hazard in the landlord summary', () => {
    expect(t('Switchboard sparking', '', 'Bedroom').summary).toBe('Switchboard sparking (Bedroom). Fire and shock risk: call an electrician now.');
  });
});

describe('urgency: soon and routine', () => {
  it.each([
    'Kitchen sink leaking',
    'No water in the bathroom',
    'Geyser not working',
    'Fridge stopped working',
    'Washing machine not draining',
    'Drain blocked',
    'Power cut in bedroom only',
    'Rats in the kitchen',
    'Termite in the door frame',
    'Door lock stuck',
    'Main door will not close',
  ])('"%s" is soon', (title) => expect(t(title).urgency).toBe('SOON'));

  it.each([
    'Cockroaches in kitchen',
    'Cupboard hinge loose',
    'Window latch rattling',
    'Squeaky door',
    'Paint peeling on the wall',
    'Deep cleaning needed',
    'Tap handle is slightly loose',
  ])('"%s" is routine', (title) => expect(t(title).urgency).toBe('ROUTINE'));

  it('raises a routine issue to soon when the tenant says it is urgent', () => {
    expect(t('Cockroaches in kitchen', 'please come urgently').urgency).toBe('SOON');
  });
});

describe('summary and helpers', () => {
  it('writes one line for the landlord', () => {
    const r = t('Kitchen sink leaking', '', 'Kitchen');
    expect(r.summary).toBe('Kitchen sink leaking (Kitchen). Needs attention within a day or two: call a plumber.');
    expect(r.summary).not.toContain('\n');
  });

  it('speaks of the trade naturally', () => {
    expect(callPhrase('electrician')).toBe('an electrician');
    expect(callPhrase('plumber')).toBe('a plumber');
    expect(callPhrase('pest control')).toBe('pest control');
    expect(callPhrase('appliance technician')).toBe('an appliance technician');
  });

  it('gives a safety tip for emergencies only', () => {
    expect(safetyTip(t('Switchboard sparking'))).toMatch(/MCB/);
    expect(safetyTip(t('Gas leak'))).toMatch(/regulator/);
    expect(safetyTip(t('Tap dripping'))).toBeNull();
  });

  it('exposes the async Triage interface and ignores a photo', async () => {
    const withPhoto = await rulesTriage.classify({
      title: 'Tap dripping', description: '', room: 'Kitchen', photo: 'data:image/jpeg;base64,AAAA',
    });
    expect(withPhoto).toEqual(t('Tap dripping'));
  });
});

describe('assessment', () => {
  const items = [
    { label: 'Switchboard repair', unitCents: 80000 },
    { label: 'Deep cleaning, per room', unitCents: 250000 },
    { label: 'Repaint wall section', unitCents: 350000 },
  ];

  it('bases the estimate on a matching price-list item', () => {
    const r = t('Switchboard sparking', 'burning smell', 'Bedroom', { priceItems: items });
    expect(r.assessment.quote!.basis).toBe('From your price list: Switchboard repair');
    expect(r.assessment.quote!.currency).toBe('INR');
    // A matching item is exactly its own price, with no invented spread.
    expect(r.assessment.quote).toMatchObject({ lowMinor: 80000, highMinor: 80000 });
  });

  it('does not match an item that is only in the same category', () => {
    expect(matchPriceItem([{ label: 'Wiring and socket work', unitCents: 100000 }], 'electrical', 'Light is flickering')).toBeNull();
  });

  it('does not use an item from another category', () => {
    const r = t('Kitchen sink leaking', 'water under the cabinet in the room', 'Kitchen', { priceItems: items });
    expect(r.assessment.quote!.basis).toBe('Typical Bengaluru service charge, parts extra');
  });

  it('falls back to the typical table, per trade and severity', () => {
    const minor = t('Tap handle is slightly loose');
    expect(minor.assessment.severity).toBe('MINOR');
    expect(minor.assessment.quote).toEqual({ lowMinor: 10000, highMinor: 45000, currency: 'INR', basis: 'Typical Bengaluru service charge, parts extra' });
    const moderate = t('Kitchen sink leaking');
    expect(moderate.assessment.severity).toBe('MODERATE');
    expect(moderate.assessment.quote).toMatchObject({ lowMinor: 30000, highMinor: 170000, basis: 'Typical Bengaluru service charge, parts extra' });
    const severe = t('Bathroom flooding');
    expect(severe.assessment.severity).toBe('SEVERE');
    expect(severe.assessment.quote).toBeNull(); // no source for a burst or concealed pipe
  });

  it('never invents a range: low is below high and both are positive', () => {
    for (const title of ['Tap leaking', 'Gas leak', 'Cockroaches', 'Sofa stain', 'Wobbly chair', 'Fire in kitchen']) {
      const q = t(title, '', 'Hall', { priceItems: items }).assessment.quote;
      if (!q) continue; // a null cell in the researched table means no estimate
      expect(q.lowMinor).toBeGreaterThan(0);
      expect(q.highMinor).toBeGreaterThanOrEqual(q.lowMinor);
    }
  });

  it('ignores broken price items', () => {
    expect(matchPriceItem([{ label: 'Switchboard repair', unitCents: 0 }], 'electrical', 'switchboard')).toBeNull();
    expect(buildQuote('plumber', 'MINOR', null)!.basis).toBe('Typical Bengaluru service charge, parts extra');
  });

  it('uses the India appliance cells for an AC only, and drops pest SEVERE', () => {
    expect(buildQuote('appliance technician', 'MODERATE', null, 'INR', 'fridge not cooling')).toBeNull();
    expect(buildQuote('appliance technician', 'MODERATE', null, 'INR', 'AC not cooling')).toMatchObject({ lowMinor: 75000, highMinor: 310000 });
    expect(buildQuote('pest control', 'SEVERE', null, 'INR')).toBeNull();
    expect(buildQuote('appliance technician', 'MINOR', null, 'USD', 'fridge')).toMatchObject({ lowMinor: 13000, highMinor: 33000 });
  });

  it('says what probably happened and how to fix it', () => {
    const a = t('Kitchen sink leaking under the cabinet', 'Water drips under the sink').assessment;
    expect(a.likelyCause).toMatch(/under the sink/i);
    expect(a.recommendedFix.length).toBeGreaterThan(10);
    expect(t('Switchboard sparking').assessment.likelyCause).toMatch(/arcing/);
    expect(t('Something strange').assessment.likelyCause).toMatch(/not clear/i);
  });
});

describe('market rules', () => {
  it('gives US safety advice for a US property and keeps India as the default', () => {
    const gas = triageText({ title: 'Gas leak', description: '', room: 'Kitchen' });
    expect(safetyTip(gas)).toMatch(/112/);
    expect(safetyTip(gas, 'US')).toBe("Leave the building now. Don't use switches or flames. Once outside, call 911, then your gas utility.");
  });

  it('never quotes a price-list item from another currency', () => {
    const r = triageText({
      title: 'switchboard not working', description: '', room: 'Hall', currency: 'USD',
      priceItems: [{ label: 'Switchboard repair', unitCents: 80000, currency: 'INR' }],
    });
    expect(r.assessment.quote?.currency ?? 'USD').toBe('USD');
    expect(r.assessment.quote?.basis ?? '').not.toMatch(/price list/);
  });
});

describe('US wording in the assessment', () => {
  // One report for every cause row, plus each category's default.
  const reports = [
    'pipe burst, water everywhere', 'water leaking under the sink', 'tap dripping', 'toilet flush broken',
    'drain is blocked', 'damp seepage on the wall', 'pipe problem',
    'switch sparking', 'got an electric shock', 'breaker keeps tripping', 'light not working', 'socket is dead',
    'gas smell near the stove', 'AC not cooling', 'fridge not cooling', 'water heater not heating',
    'washing machine not draining', 'exhaust fan noisy',
    'door lock broken', 'hinge broken', 'cupboard drawer broken', 'window latch broken', 'door stuck',
    'termites in the wood', 'rats in the kitchen', 'cockroaches in the kitchen', 'snake in the bathroom',
    'deep cleaning needed', 'something strange',
  ];
  const wording = (title: string, country: 'IN' | 'US') => {
    const a = triageText({ title, description: '', room: 'Kitchen', country }).assessment;
    return `${a.likelyCause} ${a.recommendedFix}`;
  };

  it('uses no India-specific term for a US property', () => {
    const indian = /\b(MCB|regulator|LPG|cylinder|rubber tube|flat|earth|earthing|socket|tap|cistern|anti-termite|forest)\b/i;
    for (const title of reports) expect(wording(title, 'US'), title).not.toMatch(indian);
    expect(wording('breaker keeps tripping', 'US')).toMatch(/breaker.*panel/);
    expect(wording('gas smell near the stove', 'US')).toMatch(/shutoff valve.*utility/);
  });

  it('keeps the India wording, and follows the currency when no country is given', () => {
    expect(wording('breaker keeps tripping', 'IN')).toMatch(/MCB/);
    expect(wording('gas smell near the stove', 'IN')).toMatch(/regulator/);
    const usd = triageText({ title: 'MCB keeps tripping', description: '', room: 'Hall', currency: 'USD' });
    expect(usd.assessment.recommendedFix).toMatch(/breaker/);
  });
});
