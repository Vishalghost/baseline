import { describe, expect, it } from 'vitest';
import { formatMoney } from '../../../src/lib/format';

describe('formatMoney', () => {
  it('groups INR in lakhs and crores with paise', () => {
    expect(formatMoney(12500000, 'INR')).toBe('₹1,25,000.00');
    expect(formatMoney(15000000, 'INR')).toBe('₹1,50,000.00');
    expect(formatMoney(350000, 'INR')).toBe('₹3,500.00');
    expect(formatMoney(1000000000, 'INR')).toBe('₹1,00,00,000.00');
    expect(formatMoney(5, 'INR')).toBe('₹0.05');
  });

  it('formats USD with en-US grouping', () => {
    expect(formatMoney(180000, 'USD')).toBe('$1,800.00');
    expect(formatMoney(12500000, 'USD')).toBe('$125,000.00');
  });
});
