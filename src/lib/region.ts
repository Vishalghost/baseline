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
  /** What you dial, for example "112" or "1-800-222-1222". */
  number: string;
  /** One short line on when to use it. */
  note?: string;
}

// Only numbers confirmed in docs/research/agreements.md section 3 (checked 2026-12-20). Lead with the single
// national number. Not shown because not verified: 102, 1098, 1930, 1070/1078.
export const EMERGENCY_NUMBERS: Record<Country, readonly EmergencyNumber[]> = {
  IN: [
    { label: 'All emergencies (police, fire, ambulance)', number: '112', note: 'The single national emergency number. Start here.' },
    { label: 'Police', number: '100' },
    { label: 'Fire', number: '101' },
    { label: 'Ambulance', number: '108', note: 'Run by each state, so the operator differs.' },
    { label: "Women's helpline", number: '1091' },
    { label: "Women's helpline (second number)", number: '181' },
    { label: 'LPG gas leak', number: '1906', note: 'For LPG cylinders. Piped gas customers should call their city gas company.' },
  ],
  US: [
    { label: 'All emergencies (police, fire, ambulance)', number: '911', note: 'Call if you can. Text-to-911 is not available everywhere.' },
    { label: 'Suicide and crisis lifeline', number: '988', note: 'Call or text, 24 hours a day.' },
    { label: 'Poison Help', number: '1-800-222-1222', note: 'For collapse, seizure, trouble breathing or unconsciousness, call 911 first.' },
  ],
};

/** Safety text shown beside the numbers. Advice, not a number: there is no national gas-leak number in the US. */
export const EMERGENCY_ADVICE: Record<Country, readonly string[]> = {
  IN: ['Suspected LPG leak: switch off the regulator, open doors and windows, do not use a naked flame, then call your distributor or 1906.'],
  US: ['Gas leak: leave the building, call 911, then call your gas utility. There is no national gas-leak number.'],
};

/** The list was last checked against its sources on this date. */
export const EMERGENCY_CHECKED_ON = '2026-12-20';
