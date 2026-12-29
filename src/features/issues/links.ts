// Pure helpers for the "call the right person" buttons. Only the landlord ever sees these links.
import type { Contact, Issue, Tenancy, Trade } from '../../lib/api';
import { URGENCY_LABEL } from '../../lib/triage';

/** `tel:` link for a stored phone number such as "+919845001234". */
export function telHref(phone: string): string {
  return `tel:+${phone.replace(/\D/g, '')}`;
}

/** The contacts of the trade an issue needs, in the order the landlord keeps them. */
export function matchingContacts(contacts: readonly Contact[], trade: Trade): Contact[] {
  return contacts.filter((c) => c.trade === trade);
}

/** What the landlord sends the tradesperson: what is wrong, where, and how urgent. */
export function issueMessage(
  issue: Pick<Issue, 'title' | 'room' | 'description' | 'triage'>,
  tenancy: Pick<Tenancy, 'address' | 'unit'>,
  contactName: string,
): string {
  const where = tenancy.unit ? `${tenancy.unit}, ${tenancy.address}` : tenancy.address;
  const detail = issue.description.trim().slice(0, 300);
  const lines = [
    `Hi ${contactName.split(' ')[0] ?? contactName}, there is a maintenance problem at ${where}.`,
    `${issue.title} (${issue.room}). Urgency: ${URGENCY_LABEL[issue.triage.urgency]}.`,
  ];
  if (detail) lines.push(detail);
  lines.push('When can you visit?');
  return lines.join('\n');
}

/** `https://wa.me/<digits>?text=<message>` for a stored phone number. */
export function whatsappHref(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

/** Example values shown in the empty contact fields, per market. */
export const CONTACT_PLACEHOLDER = {
  IN: { name: 'Suresh Kulkarni', phone: '98450 01234' },
  US: { name: 'Alex Rivera', phone: '(512) 555-0134' },
} as const;
