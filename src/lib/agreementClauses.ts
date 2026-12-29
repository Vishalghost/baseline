// Clause text, checklists, state notes and disclaimers for the draft agreement builder.
// Every string here comes from docs/research/agreements.md (sections 3 to 5, 8); nothing else is allowed in.
// Each clause keeps its source tag: [V] read in an official or primary text, [S] read in a secondary copy
// (re-check before quoting numbers), [P] a term the parties choose, not a rule of law.
// Facts were last checked on CHECKED_ON. Re-check before each release.

export const CHECKED_ON = '2026-12-20';

export type SourceTag = 'V' | 'S' | 'P';

/** Every placeholder a clause may use. Values come from what the landlord typed, never from a legal rule. */
export type PlaceholderKey =
  | 'landlord_name' | 'landlord_address' | 'tenant_name' | 'tenant_address' | 'property_address'
  | 'start_date' | 'end_date' | 'term_months' | 'rent_amount' | 'rent_due_day' | 'payment_mode'
  | 'deposit_amount' | 'notice_days' | 'lock_in_months' | 'inspection_report_id' | 'inspection_date'
  | 'agreement_date' | 'city' | 'state' | 'escalation_percent' | 'other_tenant_charges' | 'landlord_charges'
  | 'occupant_names' | 'landlord_repairs' | 'tenant_repairs' | 'overstay_daily_charge' | 'registration_sentence'
  | 'cost_bearer' | 'grace_days' | 'late_fee' | 'tenant_utilities' | 'landlord_utilities' | 'entry_notice_hours'
  | 'pet_policy' | 'smoking_policy' | 'early_termination_fee' | 'owner_name' | 'owner_address' | 'agent_name'
  | 'agent_address';

/** Clauses a landlord switches on. They are off unless chosen. */
export type OptionalClauseId = 'A16' | 'A18' | 'B5' | 'B16';

export interface ClauseDef {
  /** The research id (A1 to A21, B1 to B21). Printed numbers run 1, 2, 3 in the draft; this id stays as the source key. */
  id: string;
  heading: string;
  /** Text with {{placeholders}}. */
  text: string;
  /** Verbatim "Source:" line from the research. */
  source: string;
  tag: SourceTag;
  optional?: boolean;
  /** Shown in the builder, not in the draft. */
  note?: string;
  /** Carries the Model Tenancy Act visible tag (India only). */
  mta?: boolean;
  /** Used instead of `text` when the term is not a whole number of months, so no month count is printed. */
  partMonthText?: string;
  /** Used instead of `text` while the move-in walkthrough is not recorded yet. Has no placeholders. */
  pendingText?: string;
  /** Only when the home may be pre-1978 (US lead-paint clause). */
  onlyIfPre1978?: boolean;
}

/** The visible tag on every pre-filled Model Tenancy Act value. Never blocks anything. */
export const MTA_TAG = 'Model Tenancy Act 2021 suggestion; may not apply in your state. Edit freely.';

/** Default entry notice for India, from MTA s. 17. */
export const MTA_ENTRY_NOTICE_HOURS = '24';
/** The Model Tenancy Act suggests a deposit of at most this many months' rent for homes (s. 11). A suggestion, never a limit. */
export const MTA_DEPOSIT_MONTHS = 2;

export const DRAFT_SHORT = 'Draft. Not legal advice. Have a lawyer review it before signing.';
/** The top-of-page line the manager asked for, shown above the builder and the draft. */
export const DRAFT_BANNER = 'Draft. Have a lawyer review it before signing.';

export const DISCLAIMER_LONG_US =
  'Baseline is not a law firm and does not give legal advice. This draft is a general template filled in with the details you entered. It is not a substitute for the advice of an attorney. Rental law differs by state and city and changes often, and this template may not meet the requirements where your property is. A lawyer licensed where the property is located should review it before anyone signs. Baseline does not review your answers for legal sufficiency and makes no promise that this document is valid or enforceable. The checklist shows general information with its sources and the date we last checked them. Confirm each step with the official source before you rely on it.';

export const DISCLAIMER_LONG_IN = DISCLAIMER_LONG_US.replace('advice of an attorney', 'advice of an advocate');

/** The words each source tag stands for, printed once at the end of the draft. */
export const TAG_LEGEND =
  'Source tags: [V] read in an official or primary text; [S] read in a secondary copy, re-check before relying on it; [P] a term the parties choose, not a rule of law.';

export const SIGNING_NOTE =
  'Baseline does not do e-signature. Print the draft and sign it on paper. In India, print it on stamp paper or e-stamp paper as your state requires.';

// ---------------------------------------------------------------------------------------------------------
// 4(a) India
// ---------------------------------------------------------------------------------------------------------

export const INDIA_CLAUSES: readonly ClauseDef[] = [
  {
    id: 'A1', heading: 'Parties', tag: 'V',
    text: 'This agreement is made on {{agreement_date}} at {{city}} between {{landlord_name}}, residing at {{landlord_address}} ("the Landlord"), and {{tenant_name}}, residing at {{tenant_address}} ("the Tenant").',
    source: 'Model Tenancy Act 2021 (MTA) s. 4 and First Schedule [V].',
  },
  {
    id: 'A2', heading: 'Premises', tag: 'V',
    text: 'The Landlord lets, and the Tenant takes, the residential premises at {{property_address}} ("the Premises"), with the fixtures and fittings listed in Annexure A.',
    source: 'MTA First Schedule [V].',
  },
  {
    id: 'A3', heading: 'Term', tag: 'V',
    text: 'The tenancy runs for {{term_months}}, from {{start_date}} to {{end_date}}. It ends on that date unless both parties sign a renewal in writing.',
    partMonthText: 'The tenancy runs from {{start_date}} to {{end_date}}. It ends on that date unless both parties sign a renewal in writing.',
    source: 'MTA s. 5 [V].',
  },
  {
    id: 'A4', heading: 'Rent', tag: 'V',
    text: 'The Tenant will pay rent of ₹{{rent_amount}} a month, in advance, on or before day {{rent_due_day}} of each month, by {{payment_mode}}.',
    source: 'MTA s. 13(1) [V].',
  },
  {
    id: 'A5', heading: 'Receipts', tag: 'V',
    text: 'The Landlord will give a signed or electronic receipt for every payment of rent or deposit.',
    source: 'MTA s. 13(2) [V].',
  },
  {
    id: 'A6', heading: 'Security deposit', tag: 'V', mta: true,
    text: 'The Tenant has paid a refundable, interest-free security deposit of ₹{{deposit_amount}}. The Landlord will refund it when the Tenant hands back vacant possession, after deducting only unpaid rent, unpaid charges and the cost of repairing damage beyond normal wear and tear. The Landlord will give a written list of any deductions.',
    source: 'MTA s. 11(2) [V].',
    note: "The Model Tenancy Act suggests no more than two months' rent for homes. It is not the law in most states.",
  },
  {
    id: 'A7', heading: 'Rent revision', tag: 'P',
    text: 'If the tenancy is renewed, the rent will increase by {{escalation_percent}} percent from the renewal date. There is no increase during the term.',
    source: 'MTA s. 9(1) (revision follows the agreement) [V]; the percentage is [P].',
  },
  {
    id: 'A8', heading: 'Utilities and charges', tag: 'P',
    text: 'The Tenant pays for electricity, water, gas, internet and {{other_tenant_charges}} from the start date. The Landlord pays property tax and {{landlord_charges}}.',
    source: 'MTA First Schedule [V]; the split is [P].',
  },
  {
    id: 'A9', heading: 'Use', tag: 'V',
    text: 'The Tenant will use the Premises only as a private residence for {{occupant_names}}, and will not use them for any business or unlawful purpose.',
    source: 'MTA s. 21(2)(d) (misuse is an eviction ground) [V].',
  },
  {
    id: 'A10', heading: 'No sub-letting', tag: 'V',
    text: "The Tenant will not sub-let, assign or part with possession of all or part of the Premises without the Landlord's written consent.",
    source: 'MTA s. 7 and s. 21(2)(c) [V].',
  },
  {
    id: 'A11', heading: 'Repairs', tag: 'V',
    text: 'Each party will keep the Premises in as good a condition as at the start of the tenancy, except for normal wear and tear. The Landlord is responsible for structural repairs and for {{landlord_repairs}}. The Tenant is responsible for day-to-day upkeep and for {{tenant_repairs}}.',
    source: 'MTA s. 15 and Second Schedule [V]. The detailed Second Schedule split was not extracted; the two lists are user-entered.',
  },
  {
    id: 'A12', heading: "Landlord's entry", tag: 'V', mta: true,
    // The research text says "24 hours"; the number is a placeholder so the landlord can edit it.
    text: "The Landlord may enter the Premises to inspect or to carry out repairs after giving the Tenant at least {{entry_notice_hours}} hours' notice in writing or by message, and only during daylight hours, except in an emergency.",
    source: 'MTA s. 17 [V].',
  },
  {
    id: 'A13', heading: 'Essential services', tag: 'V',
    text: 'The Landlord will not cut off or withhold water, electricity or any other essential service.',
    source: 'MTA s. 20 [V].',
  },
  {
    id: 'A14', heading: 'Move-in condition report (Annexure B)', tag: 'V',
    pendingText: 'The move-in condition report will be attached as Annexure B when the walkthrough is recorded, and both parties will review it before signing. Any deduction from the deposit for damage will be judged against it.',
    text: 'The parties recorded the condition of the Premises on {{inspection_date}} in the Baseline move-in report, reference {{inspection_report_id}}, attached as Annexure B. Both parties have seen it. It is the agreed record of the condition of the Premises at the start of the tenancy. Any deduction from the deposit for damage will be judged against it.',
    source: 'MTA s. 15(1) ("as good a condition as at the commencement of the tenancy, except for normal wear and tear") [V].',
  },
  {
    id: 'A15', heading: 'Ending the tenancy', tag: 'S',
    text: "Either party may end this tenancy by giving the other {{notice_days}} days' written notice.",
    source: 'TPA s. 106 lets the contract set the notice period [S]; MTA s. 29 [V].',
  },
  {
    id: 'A16', heading: 'Lock-in (optional)', tag: 'P', optional: true,
    text: "Neither party may end this tenancy during the first {{lock_in_months}} months, except for the other party's serious breach.",
    source: '[P]. Enforceability of lock-in clauses in home tenancies was not verified.',
    note: 'Unverified. Ask your lawyer how a lock-in works in your state.',
  },
  {
    id: 'A17', heading: 'Handing back', tag: 'V',
    text: 'On the last day of the tenancy the Tenant will hand back vacant possession and all keys, with the Premises in the condition recorded in Annexure B, except for normal wear and tear.',
    source: 'MTA s. 11(2) and s. 15 [V].',
  },
  {
    id: 'A18', heading: 'Staying on after the end (optional)', tag: 'P', optional: true,
    text: 'If the Tenant does not hand back the Premises when the tenancy ends, the Tenant will pay ₹{{overstay_daily_charge}} for each day until vacant possession is given. This does not extend the tenancy.',
    source: '[P], modelled on MTA s. 23 [V].',
    note: 'This is a figure you choose. Baseline does not fill in a statutory amount. For a Maharashtra leave and licence, the law already sets the damages; ask your lawyer whether to refer to "damages as provided by law" instead.',
  },
  {
    id: 'A19', heading: 'Stamp duty and registration', tag: 'S',
    text: 'This agreement will be stamped as required by the law of {{state}}. {{registration_sentence}} The cost of stamp duty and registration will be paid by {{cost_bearer}}.',
    source: 'Registration Act s. 17(1)(d) [S]; Karnataka Stamp Act Art. 30 [V]; Maharashtra Stamp Act Art. 36A [V]; Maharashtra Rent Control Act s. 55 [S].',
  },
  {
    id: 'A20', heading: 'Law and disputes', tag: 'P',
    text: 'This agreement is governed by the laws of India. Disputes will be decided by the courts or rent authorities at {{city}} that have jurisdiction.',
    source: '[P].',
  },
  {
    id: 'A21', heading: 'Signatures', tag: 'V',
    text: 'Signed by the Landlord and the Tenant, each in the presence of two witnesses (name, address, signature).',
    source: 'MTA s. 12 (signed in duplicate) [V]; witnesses [P].',
  },
];

// ---------------------------------------------------------------------------------------------------------
// 4(b) USA
// ---------------------------------------------------------------------------------------------------------

export const US_CLAUSES: readonly ClauseDef[] = [
  {
    id: 'B1', heading: 'Parties and occupants', tag: 'P',
    text: 'This lease is made on {{agreement_date}} between {{landlord_name}} ("Landlord") and {{tenant_name}} ("Tenant"). Only the Tenant and {{occupant_names}} may live in the home.',
    source: '[P]; standard lease content per the California DRE guide [V].',
  },
  {
    id: 'B2', heading: 'Premises', tag: 'P',
    text: 'The Landlord rents to the Tenant the home at {{property_address}} (the "Premises").',
    source: '[P].',
  },
  { id: 'B3', heading: 'Term', tag: 'P', text: 'The lease begins on {{start_date}} and ends on {{end_date}}.', source: '[P].' },
  {
    id: 'B4', heading: 'Rent', tag: 'P',
    text: 'Rent is ${{rent_amount}} a month, due on day {{rent_due_day}} of each month, paid by {{payment_mode}}.',
    source: '[P].',
  },
  {
    id: 'B5', heading: 'Late fee (optional)', tag: 'P', optional: true,
    text: 'If rent is not received within {{grace_days}} days after it is due, the Tenant will pay a late fee of ${{late_fee}}.',
    source: '[P].',
    note: "States limit late fees. Check your state's limit (see the state note; New York: the lesser of $50 or 5 percent, after five days).",
  },
  {
    id: 'B6', heading: 'Security deposit', tag: 'S',
    text: "The Tenant has paid a security deposit of ${{deposit_amount}}. The Landlord will hold it and return it, with an itemized list of any deductions, within the time required by {{state}} law after the Tenant moves out. Deductions are limited to unpaid rent and the cost of repairing damage beyond ordinary wear and tear, or as {{state}} law allows.",
    source: 'State deposit statutes in 2.5 [V/S].',
  },
  {
    id: 'B7', heading: 'Utilities', tag: 'P',
    text: 'The Tenant pays for {{tenant_utilities}}. The Landlord pays for {{landlord_utilities}}.',
    source: '[P].',
  },
  {
    id: 'B8', heading: 'Use', tag: 'P',
    text: 'The Premises are to be used only as a private home. The Tenant will obey the law and will not disturb neighbours.',
    source: '[P].',
  },
  {
    id: 'B9', heading: 'Maintenance', tag: 'P',
    text: 'The Landlord will keep the Premises fit to live in and make repairs required by law. The Tenant will keep the Premises clean, report problems promptly in writing, and pay for damage the Tenant or guests cause beyond ordinary wear and tear.',
    source: '[P]; habitability duty confirmed for Georgia (44-7-13 as amended by HB 404) [V] and described in the California guide [V].',
  },
  {
    id: 'B10', heading: 'Alterations', tag: 'P',
    text: "The Tenant will not paint, change locks or make alterations without the Landlord's written consent.",
    source: '[P].',
  },
  {
    id: 'B11', heading: "Landlord's entry", tag: 'P',
    text: "The Landlord may enter to inspect, repair or show the Premises after giving {{entry_notice_hours}} hours' notice, or the notice {{state}} law requires if longer, and at reasonable times. No notice is needed in an emergency.",
    source: '[P]. State entry-notice periods were not verified; the builder supplies no default.',
  },
  {
    id: 'B12', heading: 'Pets and smoking', tag: 'P',
    text: 'Pets: {{pet_policy}}. Smoking: {{smoking_policy}}.',
    source: '[P]; California requires the lease to say where smoking is prohibited if the landlord restricts it [V].',
  },
  {
    id: 'B13', heading: 'Subletting', tag: 'P',
    text: "The Tenant will not sublet or assign this lease without the Landlord's written consent.",
    source: '[P].',
  },
  {
    id: 'B14', heading: 'Move-in condition report (Exhibit A)', tag: 'S',
    pendingText: 'The move-in condition report will be attached as Exhibit A when the walkthrough is recorded, and both parties will review it before signing. Any deduction from the security deposit for damage will be measured against it.',
    text: 'The parties recorded the condition of the Premises on {{inspection_date}} in the Baseline move-in report, reference {{inspection_report_id}}, attached as Exhibit A. Each party has received a copy. Any deduction from the security deposit for damage will be measured against it.',
    source: 'Georgia O.C.G.A. 44-7-33 [S], Michigan MCL 554.608 [S], New York GOL 7-108 [V], California Civ. Code 1950.5(g) photographs [V].',
    note: 'Where a state prescribes its own form or signing step (Georgia), Exhibit A supplements it and does not replace it.',
  },
  {
    id: 'B15', heading: 'End of the lease and holding over', tag: 'V',
    text: "If the Tenant stays after {{end_date}} with the Landlord's consent, the lease continues month to month on the same terms, and either party may end it with {{notice_days}} days' written notice or the notice {{state}} law requires if longer. If the Tenant stays without the Landlord's consent, the Tenant is a holdover tenant and the Landlord may use the remedies the law provides.",
    source: 'Cornell LII, holdover tenant [V].',
  },
  {
    id: 'B16', heading: 'Early termination (optional)', tag: 'P', optional: true,
    text: "The Tenant may end the lease early by giving {{notice_days}} days' written notice and paying ${{early_termination_fee}}.",
    source: '[P].',
  },
  {
    id: 'B17', heading: 'Default', tag: 'P',
    text: 'If the Tenant does not pay rent or breaks this lease, the Landlord may give the notices and use the court process that {{state}} law provides.',
    source: '[P]; Florida 83.56 [V], New York 14-day demand [V] as examples of why no notice period is printed.',
  },
  {
    id: 'B18', heading: 'Lead-based paint (homes built before 1978)', tag: 'V', onlyIfPre1978: true,
    text: 'Housing built before 1978 may contain lead-based paint. The Landlord has attached the Lead-Based Paint Disclosure and has given the Tenant the EPA pamphlet "Protect Your Family From Lead In Your Home".',
    source: '42 U.S.C. 4852d; EPA [V].',
    note: 'The Lead Warning Statement has fixed federal wording. Attach the EPA sample disclosure form; Baseline does not generate its own version.',
  },
  {
    id: 'B19', heading: 'Notices', tag: 'S',
    text: 'Notices to the Landlord go to {{landlord_address}}. Notices to the Tenant go to the Premises. The owner of the Premises is {{owner_name}}, {{owner_address}}; the person authorized to manage them is {{agent_name}}, {{agent_address}}.',
    source: 'Ohio Rev. Code 5321.18 [S]; Fla. Stat. 83.50 [V]; Tex. Prop. Code 92.201 [S]; MCL 554.634 [S].',
  },
  {
    id: 'B20', heading: 'Governing law', tag: 'P',
    text: 'This lease is governed by the law of {{state}}. If any term conflicts with that law, the law controls and the rest of the lease stays in force.',
    source: '[P].',
  },
  {
    id: 'B21', heading: 'Entire agreement and signatures', tag: 'P',
    text: 'This lease and its exhibits are the whole agreement. Changes must be in writing and signed by both. Signed: Landlord, Tenant, date.',
    source: '[P].',
  },
];

export const OPTIONAL_CLAUSE_IDS: readonly OptionalClauseId[] = ['A16', 'A18', 'B5', 'B16'];

// ---------------------------------------------------------------------------------------------------------
// Supported jurisdictions (manager decisions 2026-12-20)
// ---------------------------------------------------------------------------------------------------------

export const INDIA_STATES = ['Karnataka', 'Maharashtra', 'Delhi'] as const;
export type IndiaState = (typeof INDIA_STATES)[number];

/** California, Florida, New York, Georgia, Texas. */
export const SUPPORTED_US_STATES = ['CA', 'FL', 'NY', 'GA', 'TX'] as const;
export type SupportedUsState = (typeof SUPPORTED_US_STATES)[number];

/** North Carolina never generates a lease until G.S. 84-2.2 is addressed (research 2.6). Its notes may be shown. */
export const BLOCKED_US_STATE = 'NC';

export const SUB_REGISTRAR_NOTE = 'Check with your Sub-Registrar';

// ---------------------------------------------------------------------------------------------------------
// Checklists (research section 5)
// ---------------------------------------------------------------------------------------------------------

export interface ChecklistItem {
  id: string;
  step: string;
  source: string;
  /** Official page to confirm the step on, where the research gives one. */
  url?: string;
}

const KA_STAMP = 'Karnataka homes, up to one year: 0.5 percent of annual rent plus deposit, maximum ₹500.';
const MH_STAMP = 'Maharashtra leave and licence up to 60 months: 0.25 percent of total licence fee, plus non-refundable deposit, plus 10 percent a year notional interest on the refundable deposit.';
const CONFIRM_RATE = "Confirm the current rate on your state's portal.";
const STAMP_PREFIX = 'Print the agreement on stamp paper or e-stamp of the value your state requires.';

/** IN-1 changes with the state. Delhi never shows a figure. */
export function stampStepFor(state: IndiaState): ChecklistItem {
  if (state === 'Karnataka') {
    return {
      id: 'IN-1', step: `${STAMP_PREFIX} ${KA_STAMP} ${CONFIRM_RATE} Last checked ${CHECKED_ON}.`,
      source: 'Karnataka Stamp Act Art. 30(1)(i) and 32-A [V]',
      url: 'https://prsindia.org/files/bills_acts/acts_states/karnataka/1957/1957KR34.pdf',
    };
  }
  if (state === 'Maharashtra') {
    return {
      id: 'IN-1', step: `${STAMP_PREFIX} ${MH_STAMP} ${CONFIRM_RATE} Last checked ${CHECKED_ON}.`,
      source: 'Maharashtra Stamp Act Art. 36A [V]',
      url: 'https://itatonline.org/digest/wp-content/uploads/2025/02/The_Maharashtra_stamp_Act.pdf',
    };
  }
  return {
    id: 'IN-1', step: `${STAMP_PREFIX} Stamp duty and registration fees for Delhi: ${SUB_REGISTRAR_NOTE}.`,
    source: 'Delhi figures were not verified, so none are shown (research 1.3)',
  };
}

const IN_COMMON: readonly ChecklistItem[] = [
  { id: 'IN-2', step: 'Both parties sign every page, with two witnesses. Each party keeps an original.', source: 'MTA s. 12 [V]; witnesses [P]' },
  {
    id: 'IN-3', step: "Register the agreement at the Sub-Registrar's office if the term is more than one year. In Maharashtra, register it whatever the term; this is the landlord's duty.",
    source: 'Registration Act s. 17(1)(d) [S]; Maharashtra Rent Control Act s. 55 [S]',
  },
  {
    id: 'IN-5', step: 'If your state has adopted the Model Tenancy Act, report the agreement to the Rent Authority within two months. Ask locally whether this applies to you.',
    source: 'MTA s. 4 [V]; adoption status uncertain (1.4)',
  },
  {
    id: 'IN-6', step: 'Ask your local police station whether tenant verification is required in your area, and keep the acknowledgement.',
    source: 'Delhi: BNSS s. 163 orders [S]; elsewhere unverified, hence "ask"',
  },
  { id: 'IN-7', step: 'Complete the move-in inspection in Baseline with the tenant present and attach the report as Annexure B.', source: 'MTA s. 15(1) [V]' },
  {
    id: 'IN-8', step: 'Give a receipt for every rent and deposit payment, and prefer bank transfer or UPI so there is a record.',
    source: 'MTA s. 13(2) [V]',
  },
  {
    id: 'IN-9', step: 'Diarise the end date. If the tenant is staying, sign a new agreement before it ends; if not, give written notice as the agreement says.',
    source: 'MTA s. 5 [V]; TPA s. 106 [S]',
  },
  {
    id: 'IN-10', step: 'Keep the agreement, receipts and inspection report for as long as the tenant is in the home and afterwards. They show the tenant is there by your permission.',
    source: 'Limitation Act Arts. 65 and 67 [S]',
  },
];

const IN_MH_ONLY: ChecklistItem = {
  id: 'IN-4', step: 'Maharashtra: you can register a leave and licence agreement online on the IGR Maharashtra portal with Aadhaar verification.',
  source: 'https://igrmaharashtra.gov.in/Home/eregistration_about [S]', url: 'https://igrmaharashtra.gov.in/Home/eregistration_about',
};

/** IN-3 for one agreement, so the checklist says the same as the registration line in clause A19. */
function registrationStep(general: ChecklistItem, state: IndiaState, overOneYear: boolean): ChecklistItem {
  const at = "at the Sub-Registrar's office";
  if (state === 'Maharashtra') return { ...general, step: `Register the agreement ${at}. In Maharashtra, register it whatever the term; this is the landlord's duty.` };
  if (overOneYear) return { ...general, step: `Register the agreement ${at}: the term is more than one year.` };
  return { ...general, step: `Registration is optional because the term is not more than one year. You may still register the agreement ${at}.` };
}

/** The India after-signing checklist, in research order. IN-4 is Maharashtra only. Without a term, IN-3 states the general rule. */
export function indiaChecklist(state: IndiaState, overOneYear?: boolean): ChecklistItem[] {
  const [two, three, ...rest] = IN_COMMON;
  const list: ChecklistItem[] = [stampStepFor(state), two!, overOneYear === undefined ? three! : registrationStep(three!, state, overOneYear)];
  if (state === 'Maharashtra') list.push(IN_MH_ONLY);
  list.push(...rest);
  return list;
}

export const US_CHECKLIST: readonly ChecklistItem[] = [
  {
    id: 'US-1', step: 'Home built before 1978: give the EPA lead pamphlet and the signed lead disclosure before signing, and keep the signed copy for three years.',
    source: 'EPA; 42 U.S.C. 4852d [V]', url: 'https://www.epa.gov/lead/real-estate-disclosures-about-potential-lead-hazards',
  },
  { id: 'US-2', step: 'Attach the disclosures your state requires (see the state note). Copy the wording from the official source.', source: 'Section 2.5, per state [V/S]' },
  { id: 'US-3', step: 'Both parties sign and date the lease. Give the tenant a complete copy, with every exhibit.', source: '[P]' },
  {
    id: 'US-4', step: "Complete the move-in inspection in Baseline with the tenant, both confirm it, and attach it as Exhibit A. Also complete your state's own checklist or damage list where the law prescribes one (Georgia, Michigan; New York must offer an inspection; California requires photos).",
    source: 'O.C.G.A. 44-7-33 [S]; MCL 554.608 [S]; N.Y. GOL 7-108 [V]; Cal. Civ. Code 1950.5(g) [V]',
  },
  {
    id: 'US-5', step: 'Hold the deposit the way your state requires and send any required notice of where it is held (Florida: within 30 days if you have five or more units; North Carolina: within 30 days).',
    source: 'Fla. Stat. 83.49 [V]; N.C.G.S. 42-50 [S]',
  },
  {
    id: 'US-6', step: 'Give the tenant, in writing, the name and address for notices and of the owner or manager.',
    source: 'Fla. Stat. 83.50 [V]; Ohio Rev. Code 5321.18 [S]; Tex. Prop. Code 92.201 [S]; MCL 554.634 [S]',
  },
  {
    id: 'US-7', step: 'Keep the signed lease, the rent ledger and the inspection report. If someone you never rented to occupies the home, these show who is authorized and who is not.',
    source: 'Fla. Stat. 82.036(2) [V]; O.C.G.A. 16-7-21.1(a)(2) [V]',
  },
  {
    id: 'US-8', step: 'If a tenant stays after the lease ends, do not change the locks or remove belongings. Give the notice your state requires and use the court eviction process. Ask a lawyer before accepting rent after the end date.',
    source: 'Cornell LII, holdover tenant [V]',
  },
  {
    id: 'US-9', step: "At move-out, inspect, compare with Exhibit A, and send the itemized statement and refund within your state's deadline.",
    source: 'State deposit statutes, 2.5 [V/S]',
  },
];

// ---------------------------------------------------------------------------------------------------------
// 4(c) Per-state notes. Notes and attachments, not generated legal text.
// ---------------------------------------------------------------------------------------------------------

export interface StateNote {
  code: string;
  name: string;
  /** Verified notes to show. */
  notes: string;
  /** Notices to attach or copy word for word from the official source. */
  attach: string;
  /** Not verified: shown as "check". */
  check: string;
  /** True for a state that never generates. */
  blocked?: boolean;
}

export const FEDERAL_LEAD_NOTE = 'For every state: the federal lead rule (clause on lead-based paint) applies to homes built before 1978.';
export const STATE_NOTES_RULE = 'Statutory notices must be copied word for word from the statute or the official form. Baseline does not write them for you. These notes list only what was verified on 2026-12-20 and are not complete.';

export const STATE_NOTES: Record<SupportedUsState | 'NC', StateNote> = {
  CA: {
    code: 'CA', name: 'California',
    notes: 'Deposit cap one month (two for qualifying small landlords). Return within 21 calendar days. Photos required at move-in (tenancies from 1 Jul 2025) and at move-out. [V]',
    attach: "Megan's Law notice (Civ. Code 2079.10a wording); bed bug notice; flood hazard, pest control, demolition, ordnance, death, meth, asbestos, smoking notices where they apply",
    check: 'Just-cause / rent-cap notice text; local rent control',
  },
  TX: {
    code: 'TX', name: 'Texas',
    notes: 'Deposit refund by the 30th day after surrender. Owner and manager details on request within 7 days. [S]',
    attach: 'Bold or underlined statement of tenant remedies (Prop. Code 92.056(g)); floodplain notice (92.0135, TREC form 54-1)',
    check: 'Deposit cap; lockout and parking provisions',
  },
  FL: {
    code: 'FL', name: 'Florida',
    notes: 'Deposit: 15 days to return, 30 days to give notice of a claim; landlords with 5+ units must give the statutory deposit notice within 30 days. Give the notice address in writing. [V]',
    attach: 'Radon notice (404.056(5) wording); flood disclosure for leases of a year or more (83.512); deposit disclosure text (83.49)',
    check: 'Effective date of 83.512',
  },
  NY: {
    code: 'NY', name: 'New York',
    notes: 'Deposit cap one month; 14 days to itemize and return; offer a move-in inspection. Late fee cap: lesser of $50 or 5 percent, after 5 days. [V]',
    attach: 'Flood history and risk notice (RPL 231-b)',
    check: 'Sprinkler, bed bug (NYC), Good Cause Eviction notices; rent stabilization',
  },
  GA: {
    code: 'GA', name: 'Georgia',
    notes: 'Deposit cap two months. Give a signed list of existing damage before taking a deposit; inspect within 3 business days of move-out. Flood notice if flooded 3 times in 5 years. [V/S]',
    attach: 'Move-in damage list (44-7-33); our report can serve as it if both sign',
    check: 'Escrow account disclosure; small-landlord exemptions',
  },
  NC: {
    code: 'NC', name: 'North Carolina', blocked: true,
    notes: 'Deposit in a trust account or bonded; tell the tenant the bank\'s name and address within 30 days. Caps: 2 weeks / 1.5 months / 2 months by tenancy type. [S]',
    attach: 'None',
    check: 'Baseline does not generate a lease for North Carolina yet (G.S. 84-2.2). These notes are information only.',
  },
};

/** Research 2.5 and 4(c): the stamp-duty sources, shown beside the India checklist with the date they were checked. */
export const INDIA_STAMP_SOURCES: Record<'Karnataka' | 'Maharashtra', { label: string; url: string }> = {
  Karnataka: { label: 'Karnataka Stamp Act 1957, Schedule (PRS copy)', url: 'https://prsindia.org/files/bills_acts/acts_states/karnataka/1957/1957KR34.pdf' },
  Maharashtra: { label: 'Maharashtra Stamp Act, Schedule I (as modified up to 1 June 2022)', url: 'https://itatonline.org/digest/wp-content/uploads/2025/02/The_Maharashtra_stamp_Act.pdf' },
};

/** Words and ideas section 8 of the research forbids. Used by tests, and by a guard in the builder. */
export const FORBIDDEN_CLAIMS: readonly RegExp[] = [
  /squatter.?proof/i,
  /protects? (you |the landlord |landlords )?(from|against) squatters/i,
  /legally[ -]binding/i,
  /legally (valid|compliant|enforceable)/i,
  /\b(court|lawyer|attorney|advocate)[- ]approved\b/i,
  /guarantee[sd]?\b/i,
  /prevents? (a |the )?(tenant|overstay)/i,
  /conclusive evidence/i,
  /eviction (is )?(fast|quick|guaranteed)/i,
  /twice (the|monthly) rent/i,
  /no registration (is )?(needed|required)/i,
  /police verification is (mandatory|compulsory)/i,
];
