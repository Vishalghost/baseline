// Markets the app supports. Currency follows country and is never converted.
import type { Currency } from './api';

export type Country = 'IN' | 'US';
export const COUNTRIES: readonly Country[] = ['IN', 'US'] as const;

export const COUNTRY_LABEL: Record<Country, string> = { IN: 'India', US: 'United States' };

export const CURRENCY_FOR_COUNTRY: Record<Country, Currency> = { IN: 'INR', US: 'USD' };

export const COUNTRY_FOR_CURRENCY: Record<Currency, Country> = { INR: 'IN', USD: 'US' };

export function isCountry(x: unknown): x is Country {
  return x === 'IN' || x === 'US';
}

/** The 50 states and DC: two-letter code and name. */
export const US_STATES: readonly { code: string; name: string }[] = [
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'],
  ['CO', 'Colorado'], ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'],
  ['GA', 'Georgia'], ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'],
  ['IA', 'Iowa'], ['KS', 'Kansas'], ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'],
  ['MD', 'Maryland'], ['MA', 'Massachusetts'], ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'],
  ['MO', 'Missouri'], ['MT', 'Montana'], ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'], ['NM', 'New Mexico'], ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'],
  ['OH', 'Ohio'], ['OK', 'Oklahoma'], ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'], ['SD', 'South Dakota'], ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'],
  ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'], ['WV', 'West Virginia'], ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
].map(([code, name]) => ({ code: code!, name: name! }));

export const US_STATE_CODES: ReadonlySet<string> = new Set(US_STATES.map((s) => s.code));

export interface EmergencyNumber {
  label: string;
  number: string;
}

// Only numbers that are certain. TODO: add the other national lines (police/fire/ambulance split, women's
// helpline, poison control, utility emergency) once docs/research/agreements.md is cited and reviewed.
export const EMERGENCY_NUMBERS: Record<Country, readonly EmergencyNumber[]> = {
  IN: [{ label: 'National emergency number', number: '112' }],
  US: [{ label: 'Emergency (police, fire, ambulance)', number: '911' }],
};
