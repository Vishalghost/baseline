import { describe, expect, it } from 'vitest';
import { buildVcard, escapeVcardText, foldLine, toE164, vcardFileName } from '../../../src/lib/vcard';

describe('escapeVcardText', () => {
  it('escapes backslash first, then semicolon, comma and newlines', () => {
    expect(escapeVcardText('a\\b')).toBe('a\\\\b');
    expect(escapeVcardText('a;b,c')).toBe('a\\;b\\,c');
    expect(escapeVcardText('line1\nline2\r\nline3\rend')).toBe('line1\\nline2\\nline3\\nend');
    // A literal backslash followed by a comma must not be read back as an escaped comma.
    expect(escapeVcardText('\\,')).toBe('\\\\\\,');
  });
});

describe('toE164', () => {
  it('accepts a plus and 8 to 15 digits and strips formatting', () => {
    expect(toE164('+91 98450-01234')).toBe('+919845001234');
    expect(toE164('+1 (415) 555-0123')).toBe('+14155550123');
  });
  it('rejects numbers without a country code or with the wrong length', () => {
    expect(toE164('9845001234')).toBeNull();
    expect(toE164('+123')).toBeNull();
    expect(toE164('+0123456789')).toBeNull();
  });
});

describe('buildVcard', () => {
  const card = buildVcard({ name: 'Suresh Kulkarni', phone: '+919845001234', note: 'Plumber' });
  const lines = card.split('\r\n');

  it('is a 3.0 card with FN, N, a CELL phone in E.164 and a NOTE', () => {
    expect(lines[0]).toBe('BEGIN:VCARD');
    expect(lines[1]).toBe('VERSION:3.0');
    expect(lines).toContain('FN:Suresh Kulkarni');
    expect(lines).toContain('N:Kulkarni;Suresh;;;');
    expect(lines).toContain('TEL;TYPE=CELL:+919845001234');
    expect(lines).toContain('NOTE:Plumber');
    expect(lines[lines.length - 2]).toBe('END:VCARD');
  });

  it('ends every line with CRLF and never uses a bare LF', () => {
    expect(card.endsWith('\r\n')).toBe(true);
    expect(card.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
  });

  it('escapes special characters in the name and note', () => {
    const c = buildVcard({ name: 'Rao, Suresh; Sons', phone: '+919845001234', note: 'Plumber\nCall after 6, not before; ok' });
    expect(c).toContain('FN:Rao\\, Suresh\\; Sons\r\n');
    expect(c).toContain('NOTE:Plumber\\nCall after 6\\, not before\\; ok\r\n');
  });

  it('puts a single-word name in the given-name slot and omits an empty NOTE', () => {
    const c = buildVcard({ name: 'Ramesh', phone: '+919741005678' });
    expect(c).toContain('N:;Ramesh;;;\r\n');
    expect(c).not.toContain('NOTE');
  });

  it('refuses a missing name or a phone that is not E.164', () => {
    expect(() => buildVcard({ name: '  ', phone: '+919845001234' })).toThrow(/name/);
    expect(() => buildVcard({ name: 'A B', phone: '98450 01234' })).toThrow(/country code/);
  });
});

describe('foldLine', () => {
  it('keeps short lines whole and folds long ones at 75 octets with a leading space', () => {
    expect(foldLine('NOTE:short')).toBe('NOTE:short');
    const long = `NOTE:${'x'.repeat(200)}`;
    const parts = foldLine(long).split('\r\n');
    expect(parts.length).toBeGreaterThan(2);
    expect(parts.every((p) => new TextEncoder().encode(p).length <= 75)).toBe(true);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    // Unfolding gives the original back.
    expect(parts.map((p, n) => (n === 0 ? p : p.slice(1))).join('')).toBe(long);
  });

  it('never splits a multi-byte character', () => {
    const long = `NOTE:${'₹'.repeat(60)}`;
    const folded = foldLine(long);
    expect(folded.split('\r\n').map((p, n) => (n === 0 ? p : p.slice(1))).join('')).toBe(long);
    expect(folded).not.toContain('\ufffd');
  });
});

describe('vcardFileName', () => {
  it('makes a lowercase dashed slug with .vcf', () => {
    expect(vcardFileName('Suresh Kulkarni')).toBe('suresh-kulkarni.vcf');
    expect(vcardFileName("  José O'Neil / Sons!! ")).toBe('jose-o-neil-sons.vcf');
  });
  it('falls back to "contact" and stays short', () => {
    expect(vcardFileName('???')).toBe('contact.vcf');
    expect(vcardFileName('a'.repeat(200)).length).toBeLessThanOrEqual(44);
  });
});
