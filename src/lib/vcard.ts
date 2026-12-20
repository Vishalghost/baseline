// Pure vCard 3.0 (RFC 2426) builder, so a landlord can save a tradesperson into the phone's Contacts app.
// No DOM, no storage: strings in, string out. Lines end in CRLF and are folded at 75 octets, as the RFC requires.

export interface VcardInput {
  name: string;
  /** E.164, for example "+919845001234" or "+14155550123". Spaces, dashes and brackets are tolerated. */
  phone: string;
  /** Free text for the NOTE field, for example the trade. */
  note?: string;
}

/** Escapes a TEXT value: backslash, semicolon and comma get a backslash, and line breaks become the two characters "\n". */
export function escapeVcardText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/** "+919845001234" from "+91 98450-01234", or null when the result is not a plausible E.164 number. */
export function toE164(phone: string): string | null {
  const plus = phone.trim().startsWith('+');
  const digits = phone.replace(/\D/g, '');
  if (!plus || !/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

/** Splits a display name into the structured N parts: the last word is the family name, the rest the given names. */
function splitName(name: string): { family: string; given: string } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { family: '', given: words[0] ?? '' };
  return { family: words[words.length - 1] ?? '', given: words.slice(0, -1).join(' ') };
}

const encoder = new TextEncoder();

/** Folds one content line so no physical line exceeds 75 octets, never splitting a multi-byte character. */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let size = 0;
  // Continuation lines start with one space, which counts toward their 75.
  let limit = 75;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > limit) {
      parts.push(current);
      current = '';
      size = 1;
      limit = 75;
    }
    current += ch;
    size += n;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** The .vcf text for one contact. Throws when the phone is not E.164 or the name is empty. */
export function buildVcard({ name, phone, note }: VcardInput): string {
  const fn = name.trim();
  if (!fn) throw new Error('A contact needs a name.');
  const tel = toE164(phone);
  if (!tel) throw new Error('The phone number must include its country code, for example +91 98450 01234.');
  const { family, given } = splitName(fn);
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVcardText(fn)}`,
    `N:${escapeVcardText(family)};${escapeVcardText(given)};;;`,
    `TEL;TYPE=CELL:${tel}`,
  ];
  const text = note?.trim();
  if (text) lines.push(`NOTE:${escapeVcardText(text)}`);
  lines.push('END:VCARD');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** "Suresh Kulkarni" becomes "suresh-kulkarni.vcf". Accents are dropped, anything else unsafe becomes a dash. */
export function vcardFileName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return `${slug || 'contact'}.vcf`;
}
