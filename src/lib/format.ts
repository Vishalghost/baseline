import type { Currency } from './api';
import type { Country } from './region';

/** Locale for a market: India writes day-first with lakh grouping, the US month-first. */
export function localeFor(market: Currency | Country | undefined): 'en-IN' | 'en-US' {
  return market === 'USD' || market === 'US' ? 'en-US' : 'en-IN';
}

/** Amounts are integer minor units (paise or cents). INR groups lakhs and crores: ₹1,25,000.00. */
export function formatMoney(minor: number, currency: Currency): string {
  return new Intl.NumberFormat(localeFor(currency), { style: 'currency', currency }).format(minor / 100);
}

/** Calendar date in the viewer's local time zone, in the format of the given market (default India). */
export function formatDate(iso: string, market?: Currency | Country): string {
  return new Intl.DateTimeFormat(localeFor(market), { dateStyle: 'medium' }).format(new Date(iso));
}

/** Local date and time with a zone label (for example "2 Dec 2026, 11:35 pm IST"). */
export function formatDateTime(iso: string, market?: Currency | Country): string {
  return new Intl.DateTimeFormat(localeFor(market), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}
