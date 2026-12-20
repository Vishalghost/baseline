import type { Contact } from '../../lib/api';
import { TRADE_LABEL } from '../../lib/triage';
import { buildVcard, vcardFileName } from '../../lib/vcard';

/** The .vcf file for a contact, as a download-ready pair. Throws when the stored phone is not E.164. */
export function contactVcf(c: Contact): { fileName: string; text: string } {
  return {
    fileName: vcardFileName(c.name),
    text: buildVcard({ name: c.name, phone: c.phone, note: `${TRADE_LABEL[c.trade]} (saved from Baseline)` }),
  };
}

/** Downloads the contact as a vCard; a phone opens it in its Contacts app. Throws a readable Error on failure. */
export function saveToPhone(c: Contact): void {
  const { fileName, text } = contactVcf(c);
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    throw new Error('This browser cannot download contacts. Copy the number by hand instead.');
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/vcard;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke after the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
