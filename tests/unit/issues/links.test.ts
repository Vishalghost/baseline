import { describe, expect, it } from 'vitest';
import type { Contact, Issue } from '../../../src/lib/api';
import { fitWithin } from '../../../src/features/issues/photo';
import { issueMessage, matchingContacts, telHref, whatsappHref } from '../../../src/features/issues/links';

const issue: Pick<Issue, 'title' | 'room' | 'description' | 'triage'> = {
  title: 'Kitchen sink leaking',
  room: 'Kitchen',
  description: 'Water under the sink.',
  triage: {
    category: 'plumbing', urgency: 'SOON', summary: 's', trade: 'plumber', source: 'rules', assessment: null,
  },
};
const tenancy = { address: 'Prestige Lakeside, Whitefield, Bengaluru 560066', unit: 'Flat 4B' };

describe('tel and wa.me links', () => {
  it('builds a tel: link from the stored number', () => {
    expect(telHref('+919845001234')).toBe('tel:+919845001234');
    expect(telHref('+91 98450 01234')).toBe('tel:+919845001234');
  });

  it('builds a wa.me link with only digits and an encoded message', () => {
    const text = issueMessage(issue, tenancy, 'Suresh Kulkarni');
    const href = whatsappHref('+919845001234', text);
    expect(href.startsWith('https://wa.me/919845001234?text=')).toBe(true);
    expect(href).not.toMatch(/\s/);
    expect(decodeURIComponent(href.split('?text=')[1]!)).toBe(text);
  });

  it('puts the issue summary and the address in the message', () => {
    const text = issueMessage(issue, tenancy, 'Suresh Kulkarni');
    expect(text).toContain('Hi Suresh');
    expect(text).toContain('Kitchen sink leaking (Kitchen)');
    expect(text).toContain('Urgency: Soon');
    expect(text).toContain('Flat 4B, Prestige Lakeside, Whitefield, Bengaluru 560066');
    expect(text).toContain('Water under the sink.');
  });

  it('survives characters that break a URL', () => {
    const text = issueMessage({ ...issue, title: 'Tap & sink: 100% leaking? #1' }, { address: 'A/B road', unit: '' }, 'Ravi');
    const href = whatsappHref('+919845001234', text);
    expect(href.split('?text=')).toHaveLength(2);
    expect(href).not.toMatch(/[&#](?!.*$)/);
    expect(decodeURIComponent(href.split('?text=')[1]!)).toContain('Tap & sink: 100% leaking? #1');
    expect(text).not.toContain('Flat');
  });

  it('shortens a very long description', () => {
    const text = issueMessage({ ...issue, description: 'x'.repeat(2000) }, tenancy, 'Ravi');
    expect(text.length).toBeLessThan(700);
  });
});

describe('matching contacts', () => {
  const c = (id: string, trade: Contact['trade']): Contact => ({ id, name: id, trade, phone: '+919845001234', country: 'IN' });
  it('finds the contacts for a trade and none for a trade the landlord lacks', () => {
    const all = [c('a', 'plumber'), c('b', 'electrician'), c('c', 'plumber')];
    expect(matchingContacts(all, 'plumber').map((x) => x.id)).toEqual(['a', 'c']);
    expect(matchingContacts(all, 'carpenter')).toEqual([]);
  });
});

describe('photo sizing', () => {
  it('scales the longest edge to 1280 and keeps the ratio', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1280, height: 960 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 960, height: 1280 });
  });
  it('never enlarges', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
