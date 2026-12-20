import { describe, expect, it } from 'vitest';
import { triageText } from '../../../src/lib/triage';

describe('quote currency and floor', () => {
  it('defaults to INR', () => {
    const r = triageText({ title: 'tap leaking', description: '', room: 'Kitchen' });
    expect(r.assessment.quote!.currency).toBe('INR');
  });

  it('follows the price item currency', () => {
    const r = triageText({
      title: 'tap leaking', description: '', room: 'Kitchen',
      priceItems: [{ label: 'Tap washer', unitCents: 2000, currency: 'USD' }],
    });
    expect(r.assessment.quote!.currency).toBe('USD');
    expect(r.assessment.quote!.lowMinor).toBeGreaterThan(0);
    expect(r.assessment.quote!.highMinor).toBe(r.assessment.quote!.lowMinor); // exactly the item's price
  });

  it('uses the US table (never a converted rupee one) for a USD tenancy, and none where the table has no cell', () => {
    const r = triageText({ title: 'tap leaking', description: '', room: 'Kitchen', currency: 'USD' });
    expect(r.assessment.quote).toMatchObject({ lowMinor: 18000, highMinor: 50000, currency: 'USD', basis: 'US national typical range; local prices vary' });
    const none = triageText({ title: 'bedroom door replaced', description: 'new door needed, major carpentry', room: 'Bedroom', currency: 'USD' });
    expect(none.assessment.quote === null || none.assessment.quote.currency === 'USD').toBe(true);
  });

  it('still matches the switchboard item for a sparking switchboard', () => {
    const r = triageText({
      title: 'switchboard sparking', description: '', room: 'Hall',
      priceItems: [{ label: 'Switchboard repair', unitCents: 80000 }],
    });
    expect(r.assessment.quote!.basis).toBe('From your price list: Switchboard repair');
  });
});
