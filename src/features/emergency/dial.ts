import { buildVcard, vcardFileName } from '../../lib/vcard';

/** `tel:` link for a number you dial as written, such as "112" or "1-800-222-1222". Not E.164, so no plus sign. */
export function dialHref(number: string): string {
  return `tel:${number.replace(/[^\d]/g, '')}`;
}

/** Downloads the landlord as a vCard; a phone opens it in its Contacts app. Throws a readable Error on failure. */
export function saveLandlordToPhone(name: string, phone: string): void {
  const text = buildVcard({ name, phone, note: 'Landlord (saved from Baseline)' });
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('This browser cannot download contacts. Copy the number by hand instead.');
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/vcard;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = vcardFileName(name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
