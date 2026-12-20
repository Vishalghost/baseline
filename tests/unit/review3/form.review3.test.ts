import { describe, expect, it } from 'vitest';
import { parseRupeesToMinor } from '../../../src/features/tenancy/NewTenancyForm';
import { whatsappUrl } from '../../../src/features/tenancy/TenancyDetail';

describe('review3: helpers', () => {
  it('parses rupees to exact paise', () => {
    expect(parseRupeesToMinor('1,50,000.50')).toBe(15000050);
    expect(parseRupeesToMinor('1.15')).toBe(115);
    expect(parseRupeesToMinor('0')).toBeNull();
    expect(parseRupeesToMinor('-5')).toBeNull();
    expect(parseRupeesToMinor('abc')).toBeNull();
  });

  it('BUG: misplaced thousands separators are silently accepted ("1,2,3" becomes 123)', () => {
    expect(parseRupeesToMinor('1,2,3')).toBeNull();
  });

  it('WhatsApp link encodes ampersands, hashes and non-ASCII in the address', () => {
    const url = whatsappUrl('Flat #4 & Co, Bengaluru ₹', 'https://x.example/invite/t-1?a=1&b=2');
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    const text = new URL(url).searchParams.get('text')!;
    expect(text).toContain('Flat #4 & Co, Bengaluru ₹');
    expect(text).toContain('https://x.example/invite/t-1?a=1&b=2');
  });
});
