# Research: rental agreements, squatter risk and emergency numbers (India and USA)

Status: research for the rental agreement builder and the tenant emergency contacts. Written 2026-12-20. Every source below was accessed on 2026-12-20 unless a line says otherwise.

This file is the only source the builder may use (see `docs/spec.md`, "Manager decisions 2026-12-20, newest"). It is research, not legal advice, and nobody qualified in Indian or US law has reviewed it.

## 0. Read this first

1. **A lease does not "protect against squatters" in the way the user means, and we must not say it does.** The people a landlord in either country usually fears are their own tenants who stop paying or refuse to leave. In law those people are tenants (or holdover tenants), not squatters, and the new US anti-squatter laws exclude them on purpose. Florida's fast sheriff removal is unavailable when the occupant is a "current or former tenant pursuant to a written or oral rental agreement" (Fla. Stat. 82.036(2)(f)). A lease therefore moves the landlord into the ordinary eviction process; it does not shortcut it.
2. **What a written agreement really does** is narrower and still valuable:
   - It proves the occupant is there by permission. Permission defeats adverse possession in both countries (section 1.6 and 2.2).
   - It fixes the end date, rent, deposit and notice, so a court or Rent Authority has something to enforce.
   - In Maharashtra, a registered leave and licence agreement unlocks a faster recovery route before the Competent Authority (section 1.3).
   - In the US it is the tenant's best proof that they are *not* a squatter (Georgia's law names "a properly executed lease or rental agreement or proof of rental payments").
   - Paired with our move-in inspection, it is evidence for deposit deductions.
3. **The 11-month agreement is not a loophole in Maharashtra.** Section 55 of the Maharashtra Rent Control Act requires every tenancy or leave and licence agreement to be written and registered, whatever its length, and puts the duty on the landlord.
4. **The Model Tenancy Act 2021 is a model, not national law.** It binds only where a state has enacted it. Viral "new rent rules" posts that present it as binding everywhere are wrong. We use it as a fairness benchmark and say so.
5. **Verification was uneven.** India Code (`indiacode.nic.in`) redirected to a blank page all day, and many US state legislature sites refused connections. Where I could not read a primary text I used a bare-act copy from a legal publisher and marked it. Items I could not verify are listed and kept out of the clause sets.

### Legend

- **[V]** read today in an official or primary text (statute, enrolled bill, government guide or press release).
- **[S]** read today in a reputable secondary copy or summary (bare-act publisher, FindLaw, Cornell LII, PRS, law firm note). Good enough to describe the rule; re-check before quoting numbers in the product.
- **[U]** not verified today. Described so the manager knows it exists. **Never used in a clause or a checklist step.**
- **[P]** common drafting practice, not a rule of law. A contractual term the parties choose.

---

## 1. India

### 1.1 Rent agreement (lease) versus leave and licence

| | Lease / rent agreement | Leave and licence |
|---|---|---|
| What it is | A transfer of the right to enjoy the property for a time, for rent. The tenant gets an interest in the property. | Permission to use the property. No interest in the property passes. |
| Law | Transfer of Property Act 1882, ss. 105 to 108; state rent control Acts | Indian Easements Act 1882, s. 52; in Maharashtra also the Maharashtra Rent Control Act 1999, ss. 24 and 55 |
| Where it is used | Default across most of India, including Karnataka and Delhi | Standard for homes in Maharashtra (Mumbai, Pune) |
| Why a landlord picks it | Familiar; fits state rent law | A licensee has weaker rights than a tenant, and Maharashtra gives a faster recovery route when a licence expires |

Points that matter for the builder:

- **The label does not decide it.** The Supreme Court's test in *Associated Hotels of India v. R.N. Kapoor* (AIR 1959 SC 1262) looks at substance: what the parties intended and whether exclusive possession was given. A document titled "licence" can be held to be a lease. [S: case commentary, https://www.casemine.com/commentary/in/comprehensive-commentary-on-associated-hotels-of-india-ltd-v.-r.n-kapoor/view]. We must not tell a landlord that choosing "leave and licence" guarantees licensee treatment.
- The definitions in TPA s. 105 and Easements Act s. 52 are stated here from my own knowledge; I could not open the bare text today. **[U for exact wording]**
- **Default notice when the contract is silent:** a lease for a purpose other than agriculture or manufacturing is treated as month to month and can be ended by 15 days' written notice. This applies only "in the absence of a contract or local law or usage to the contrary". [S: TPA s. 106, https://www.advocatekhoj.com/library/bareacts/transferofproperty/106.php]

Recommendation for the builder: offer "Rent agreement" by default and "Leave and licence" when the state is Maharashtra. Do not let the user pick the instrument type for its supposed legal effect.

### 1.2 Why 11 months, and the registration rule

- **Registration Act 1908, s. 17(1)(d):** registration is compulsory for "leases of immovable property from year to year, or for any term exceeding one year, or reserving a yearly rent". [S: https://www.advocatekhoj.com/library/bareacts/registration/17.php]
- **TPA s. 107** says the same from the property-law side: such a lease can be made only by a registered instrument. [S: summary of s. 107, https://www.casemine.com/in/column/analysis-of-section-107-transfer-of-property-act/view]
- **Effect of not registering (s. 49):** a document that needed registration cannot "affect any immovable property comprised therein" or "be received as evidence of any transaction affecting such property", though it can still be used as evidence of a "collateral transaction". [S: https://www.advocatekhoj.com/library/bareacts/registration/49.php]
- **So an 11-month term** sits below the one-year threshold. Landlords use it to avoid registration cost and effort and renew every 11 months. That is the whole reason for the custom.

The trade-off the user should understand: an unregistered 11-month agreement is cheaper, but it is weaker evidence than a registered one, and in Maharashtra it does not avoid registration at all (1.3). A longer agreement that is not registered is worse than a short one: s. 49 stops it being used to prove the lease terms.

### 1.3 Stamp duty and registration by state

Stamp duty is a state subject. Rates change in state budgets. **Show rates only as "as last verified on <date>", link the source, and tell the user to confirm on the state portal.**

**Karnataka** [V: Karnataka Stamp Act 1957, Schedule, Article 30(1) as substituted by the 2014 amending Act, read in the PRS copy with amendments appended: https://prsindia.org/files/bills_acts/acts_states/karnataka/1957/1957KR34.pdf]

- Lease of residential property for a term **not exceeding one year**: "fifty paise for every one hundred rupees or part thereof" on the total of "the average annual rent, premium, fine and money advanced, subject to a maximum of rupees five hundred".
- Lease exceeding one year and not exceeding ten years: one rupee per hundred on the same base (no cap stated).
- A **licence** of residential property up to one year carries the same 0.5 percent, capped at Rs 500 (Article 32-A).
- Note that the base includes "money advanced", so the deposit counts.
- Caveat: the PRS copy appends amendments only up to about 2014. Later changes to Article 30 were not checked. **[U]** Registration fee figures (one report says fees were revised from 31 August 2025) are unverified and not used.
- Registration is compulsory above one year under s. 17 (1.2). Karnataka's registration portal is Kaveri Online Services; I did not open it today. **[U]**
- The Karnataka Rent (Amendment) Act 2025 (Karnataka Act 07 of 2026, notified January 2026) replaced imprisonment with money penalties under the Karnataka Rent Act 1999. It did not change deposits, rent revision or eviction grounds, and it is not an adoption of the Model Tenancy Act. [S: Khaitan & Co note read in full, https://www.khaitanco.com/sites/default/files/2026-04/17042026%20-%20ERGO%20-%20Karnataka%20Rent%20(Amendment)%20Act.pdf]

**Maharashtra**

- **Stamp duty, Article 36A** [V: Maharashtra Stamp Act, Schedule I, text "as modified upto the 01st June 2022": https://itatonline.org/digest/wp-content/uploads/2025/02/The_Maharashtra_stamp_Act.pdf]. For a leave and licence agreement of up to 60 months the duty is 0.25 percent of the total of:
  1. the licence fees or rent payable under the agreement; plus
  2. any non-refundable deposit, advance or premium; plus
  3. interest "at the rate of 10 per cent, per annum on the refundable security deposit".
  
  Above 60 months it is charged like a lease under Article 36.
- A Maharashtra Stamp (Amendment) Act 2025 exists. I did not check whether it touched Article 36A. **[U]**
- **Registration is compulsory whatever the term, s. 55** [S: https://www.advocatekhoj.com/library/bareacts/maharashtrarentcontrol/55.php]:
  - (1) any leave and licence or letting agreement must be in writing and registered under the Registration Act;
  - (2) registering it is the landlord's responsibility, and without a written registered agreement the tenant's version of the terms "shall prevail, unless proved otherwise";
  - (3) a landlord who breaches the section risks up to three months' imprisonment, a fine up to Rs 5,000, or both.
- **Recovery when a licence expires, s. 24** [S: https://www.advocatekhoj.com/library/bareacts/maharashtrarentcontrol/24.php]: the landlord applies to the Competent Authority, which orders eviction once satisfied the licence period has ended. A licensee who stays on is liable for damages at double the licence fee. A written licence agreement is "conclusive evidence of the fact stated therein". This is the concrete reason Maharashtra landlords use registered leave and licence agreements.
- **E-registration:** the Inspector General of Registration's portal offers online registration of leave and licence agreements (now called "Leave and License 2.0"), with Aadhaar-based verification. [S: search extract of the official page https://igrmaharashtra.gov.in/Home/eregistration_about; the site's certificate failed in my fetch tool, so I did not read the page itself]. Registration fee amounts (Rs 1,000 in municipal corporation areas and Rs 500 elsewhere, plus a handling charge) come only from commercial sites. **[U]**

**Delhi** **[U]**. Commercial sites agree on 2 percent of average annual rent for leases up to five years and a registration fee near Rs 1,100, but disagree on longer terms and on the deposit, and I found no official source. Delhi is left out of the clause sets and checklists. The builder should say "check with the Sub-Registrar or the SHCIL e-stamp portal".

### 1.4 Model Tenancy Act 2021

Text read today: [V for content, in a publisher-hosted copy of the Act: https://livelaw.in/pdf_upload/model-tenancy-act-394449.pdf; cross-checked against the Delhi Urban Development Department's summary, https://udd.delhi.gov.in/sites/default/files/UD/generic_multiple_files/mta_hindi_english.pdf, and PRS, https://prsindia.org/billtrack/the-model-tenancy-act-2021]. The Ministry's own PDF returned 404 or 403.

| Section | Rule |
|---|---|
| s. 4(1) | No letting "except by an agreement in writing", which landlord and tenant jointly report to the Rent Authority "within a period of two months from the date of tenancy agreement", in the First Schedule form |
| s. 4(4) | The Rent Authority issues a unique identification number and uploads details within seven working days |
| s. 5 | The tenancy lasts for the agreed period. A tenant who stays past a fixed term that was not renewed pays enhanced rent under s. 23 |
| s. 7 | No sub-letting or assignment except by a supplementary agreement |
| s. 9(1), s. 10 | Rent revision follows the agreement; the Rent Authority decides disputes |
| s. 11 | Security deposit must "not exceed two months rent, in case of residential premises" (six months for non-residential), refunded "on the date of taking over vacant possession" after due deductions |
| s. 13 | The landlord gives a signed receipt for rent |
| s. 15, Second Schedule | Both keep the premises in as good a condition as at the start, "except for normal wear and tear"; repairs are split per the Second Schedule or the agreement |
| s. 17 | Entry only after written or electronic notice "at least twenty four hours before the time of entry", for repairs, inspection or another reason in the agreement; not "before sun rise and after sun set" |
| s. 20 | The landlord must not withhold any essential supply or service |
| s. 21 | No eviction during the agreement except on listed grounds, by order of the Rent Court. Grounds include rent unpaid for two consecutive months and not cleared within one month of a demand notice, parting with possession without written consent, and misuse after notice |
| s. 23 | A tenant who does not vacate when the tenancy ends owes "twice the monthly rent for the first two months" and "four times the monthly rent thereafter" |
| s. 29 | If the agreement is silent, the tenant gives at least one month's notice before leaving |
| ss. 30 to 37 | Three tiers: Rent Authority, Rent Court, Rent Tribunal |

**Adoption status. Uncertain; do not show a list of states in the product.**

- Tenancy is a state subject; the Centre circulated the Act for states to adopt or adapt. [S: PRS, above]
- In a 2022 Rajya Sabha reply the Ministry named four states that had aligned their laws: Andhra Pradesh, Tamil Nadu, Uttar Pradesh and Assam. Tamil Nadu and Andhra Pradesh acted on earlier drafts. [S: https://housing.com/news/only-4-states-have-adopted-model-tenancy-act-rajya-sabha-told]
- A later reply is reported with a different list (Assam, Arunachal Pradesh and three Union Territories). I could not find the original document. **[U]**
- Chandigarh is reported to have notified tenancy rules in 2026. Single news source. **[U]**
- Karnataka and Maharashtra have not adopted it as far as I could find; see 1.3 for what Karnataka did change. Absence of evidence, not proof. **[U]**
- Fact-checks confirm there is no new national rent law: [S: https://lawstreet.co/executive/fact-check-centre-has-not-notified-any-new-rent-law-claims-of-a-new-rent-agreement-act-2025-baseless]

Consequence for the builder: the two-month deposit cap, the 24-hour entry notice and the double-rent rule are **not** the law in Karnataka or Maharashtra. We may offer them as "fair defaults based on the Model Tenancy Act", never as legal limits.

### 1.5 Tenant police verification

- There is no single national statute. Where it is compulsory, that comes from local orders.
- **Delhi:** police issue area orders under section 163 of the Bharatiya Nagarik Suraksha Sanhita 2023 requiring landlords to report tenants; breach is punishable under section 223 of the Bharatiya Nyaya Sanhita 2023. The orders are area-specific and time-limited and are renewed. [S: secondary summaries; the Delhi Police notifications page lists such orders but I could not open their text: https://delhipolice.gov.in/notification]
- **Bengaluru / Karnataka:** sources conflict on whether it is legally compulsory or strongly recommended, and I found no official order. **[U]**
- Older guides citing IPC s. 188 are out of date; the IPC was replaced in 2024.

Checklist wording that is safe: "Ask your local police station whether tenant verification is required in your area, and keep the acknowledgement." Do not say "mandatory" for any city.

### 1.6 Overstaying tenants, the "squatter" fear and adverse possession

What the law says:

- **Limitation Act 1963, Schedule, Article 65:** a suit for possession based on title must be filed within twelve years from "when the possession of the defendant becomes adverse to the plaintiff". **Article 67:** a suit "by a landlord to recover possession from a tenant" must be filed within twelve years from "when the tenancy is determined". [S: https://www.advocatekhoj.com/library/bareacts/limitation/part5.php]
- **A tenant's possession is permissive, not adverse.** The Supreme Court is reported to have held in *Jyoti Sharma v. Vishnu Goyal* (2025) that a tenant who entered under a rent deed cannot claim ownership by adverse possession however long they stay. [S: Cyril Amarchand Mangaldas note, https://corporate.cyrilamarchandblogs.com/2026/01/supreme-courts-landmark-ruling-a-tenant-can-never-become-an-owner-based-on-adverse-possession/]. I did not read the judgment, and sources disagree on its date. Do not quote it in the product.

Why documentation helps, stated honestly:

1. A dated, signed agreement and rent receipts show the occupant came in as a tenant. That is the fact that keeps possession permissive.
2. A fixed end date and a notice clause establish when the tenancy ended, which is when Article 67's clock starts and when an eviction case can be filed.
3. In Maharashtra the registered licence is "conclusive evidence" before the Competent Authority (s. 24).
4. A registered agreement can be used as evidence of the lease terms; an unregistered one that needed registration cannot (s. 49).
5. The move-in inspection annexed to the agreement supports deposit deductions.

What it does not do: it does not let a landlord remove anyone without a court or authority order, it does not shorten how long a case takes, and nothing here is a statement about how long eviction takes in India (no reliable figure was verified).

### 1.7 Standard clauses in a fair Indian residential agreement

Parties and ID; description of the premises; term and start date; rent, due date and mode; rent receipt; deposit amount and refund; yearly rent revision; utilities and society charges; use as a residence only; no sub-letting without written consent; repairs split; landlord entry on notice; move-in condition report and inventory; termination and notice; lock-in (optional); handover and deductions; overstay charge; stamp duty and registration; governing law and jurisdiction; signatures and two witnesses. These map to the First Schedule and sections of the Model Tenancy Act cited in 1.4 and to TPA s. 106. The clause text is in section 4(a).

Witnesses: two attesting witnesses are universal practice on Indian rent agreements. I did not verify a statutory requirement for leases. **[P]**

---

## 2. USA

### 2.1 Squatter versus holdover tenant

- **Holdover tenant:** "a renter staying in the property after their lease terminates without signing a new lease". The landlord asks them to leave and, if they refuse, goes to court to evict. Accepting rent can renew the tenancy in some places. [V: Cornell LII, https://www.law.cornell.edu/wex/holdover_tenant]
- **Squatter:** someone who entered without permission and has no lease. New York now defines it in statute: "A tenant shall not include a squatter", and a squatter is a person who enters or intrudes on real property "without the permission of the person entitled to possession" and stays without title or right. [V: N.Y. RPAPL 711, https://www.nysenate.gov/legislation/laws/RPA/711]
- The difference decides the remedy. Tenants and holdovers get the eviction process. Squatters may, in some states, be removed by law enforcement on a sworn statement.

### 2.2 Adverse possession basics

[V: Cornell LII, https://www.law.cornell.edu/wex/adverse_possession]

- A trespasser in possession can gain title if possession is continuous, hostile, open and notorious, actual and exclusive for the statutory period.
- "Hostile" means it infringes the owner's rights, not that it is unfriendly. If the owner consents or gives a licence, it is not hostile.
- "Renters can't adversely possess rented property, regardless of how long they stay."
- Periods vary by state: typically 7 years with color of title or 20 without; California 5; New York 10. Some states also require the possessor to pay property taxes; that detail was not verified today. **[U]**

A written lease is therefore the cleanest evidence that occupation is by permission.

### 2.3 Recent anti-squatter laws and the documents they turn on

| State | Law | What it does | What it relies on |
|---|---|---|---|
| Florida | HB 621 (2024), ch. 2024-44, creating Fla. Stat. 82.036 | An owner files a verified complaint and the sheriff removes an unauthorized person | All of eight conditions, including that the person is **not** a "current or former tenant pursuant to a written or oral rental agreement", is not immediate family, was told to leave, and that no litigation is pending. Wrongful removal exposes the requester to triple fair-market rent in damages. [V: https://www.flsenate.gov/Laws/Statutes/2024/82.036] |
| Georgia | HB 1017 (2024), "Georgia Squatter Reform Act", creating O.C.G.A. 16-7-21.1 | Creates the offence of unlawful squatting. The accused gets a citation and three business days to produce authorization | "Such documentation may include a properly executed lease or rental agreement or proof of rental payments." A hearing follows within seven days if documents are produced. [V: enrolled bill, https://gov.georgia.gov/document/2024-signed-legislation/hb-1017/download]. Bills to amend this section were filed in 2025 to 2026; their status was not verified. **[U]** |
| New York | 2024 state budget, amending RPAPL 711 | Excludes squatters from the definition of tenant | Whether the occupant had permission. [V: statute text above]. Lawyers disagree about how much this changed in practice. |
| Texas | SB 1333 and SB 38 (signed 2025) | SB 1333: sheriffs and constables act on an owner's sworn complaint. SB 38: eviction trial within 21 days of filing | A sworn complaint of unlawful possession. [V: https://gov.texas.gov/news/post/governor-abbott-signs-laws-to-remove-squatters-from-private-property-in-austin]. Critics say SB 38 blurs squatters and late-paying tenants. |
| Alabama | HB 182 (2024) | Removal by law enforcement on a sworn affidavit; adds criminal provisions | Sworn affidavit. [S: https://governor.alabama.gov/newsroom/2024/05/governor-ivey-signs-house-bill-182-combatting-illegal-squatting/ via search extract]. Penalty grade conflicts between sources. |
| Tennessee | HB 1259 (2024) | Reported 72-hour sheriff process | **[U]**, signing not confirmed |

The pattern: each law asks "did this person ever have permission?" A written lease answers that question, in the tenant's favour. For a landlord the lease is useful against true strangers only indirectly: it shows who the authorized occupant is, so anyone else is not.

### 2.4 Standard residential lease clauses

Parties and occupants; premises; term (fixed or month to month); rent, due date, how to pay; late fees and returned payments; security deposit; utilities; use and occupancy limits; maintenance and repairs; alterations; landlord entry; pets; smoking; subletting and assignment; move-in condition report; renewal and holdover; termination and notice; default and remedies; abandonment; insurance (renter's insurance); required disclosures; notices and addresses; governing law; entire agreement; signatures. These track the topics in the official California and New York guides cited in 2.5. Clause text is in section 4(b).

### 2.5 Required disclosures: federal, then the ten most populous states

State order is by 2020 census population, stated from memory. **[U for the ranking]**

**Federal: lead-based paint, housing built before 1978** [V: EPA, https://www.epa.gov/lead/real-estate-disclosures-about-potential-lead-hazards; statute 42 U.S.C. 4852d, "Section 1018 of Title X"]

Before the lease is signed the landlord must:
- give the EPA pamphlet "Protect Your Family From Lead In Your Home";
- disclose known lead-based paint and hazards and hand over available records and reports;
- include a Lead Warning Statement in or attached to the lease, in the lease's language;
- keep the signed disclosure for three years from the start of the lease.

Exemptions include housing built after 1977, leases of 100 days or less with no renewal, zero-bedroom units and housing for the elderly (unless a child under six lives there), and units certified lead-free. No inspection is required.

**California** [V: California Department of Real Estate, *2026 Landlord Tenant Guide*, https://www.dre.ca.gov/publications/ResourceGuidebook/2026_Landlord_Tenant_Guide.pdf]

- Megan's Law notice in every rental agreement, in statutory wording (Civ. Code 2079.10a).
- Bed bug notice to every prospective tenant (Civ. Code 1954.602 and following).
- Pest control notice where a periodic service contract exists (Civ. Code 1940.8; Bus. & Prof. Code 8538).
- Flood hazard, where the owner has actual knowledge the unit is in a flood hazard zone, for agreements after 1 July 2018 (Gov. Code 8589.45).
- Demolition permit application (Civ. Code 1940.6); former military ordnance within one mile; death in the unit in the last three years (Civ. Code 1710.2); methamphetamine contamination order (Health & Saf. Code 25400.10 and following); asbestos in pre-1981 buildings when known; where smoking is prohibited.
- Security deposit: capped at one month's rent from 1 July 2024; a small landlord (a natural person or LLC of natural persons with no more than two properties and four units in total) may take two months (Civ. Code 1950.5(c)).
- Itemized statement and refund within 21 calendar days after the tenancy ends.
- **Photographs:** for tenancies beginning on or after 1 July 2025 the landlord must photograph the unit immediately before or at the start of the tenancy; from 1 April 2025 the landlord must also photograph at move-out, before and after repairs (Civ. Code 1950.5(g)). This is directly relevant to our inspection feature.
- Statewide just-cause and rent-cap rules may apply (Civ. Code 1946.2, 1947.12). The required lease notice text for these was not extracted. **[U]**

**Texas**

- The lease "must contain language in underlined or bold print that informs the tenant of the remedies available" under Prop. Code 92.056 and 92.0561. [S: https://texas.public.law/statutes/tex._prop._code_section_92.056]
- Owner's name and address and any off-site management company, in writing within seven days of a tenant's request, or in the lease (Prop. Code 92.201). [S: https://texas.public.law/statutes/tex._prop._code_section_92.201]
- Deposit refund "on or before the 30th day" after surrender (Prop. Code 92.103). [S: https://texas.public.law/statutes/tex._prop._code_section_92.103]
- Floodplain notice (Prop. Code 92.0135): written notice of whether the dwelling is in a 100-year floodplain and of flood damage in the last five years; since a 2025 amendment it may sit in the lease or an addendum signed by both; not required for leases under 30 days. [S: search extract of the bill text at capitol.texas.gov and the Texas Real Estate Commission form 54-1, https://www.trec.texas.gov/sites/default/files/pdf-forms/54-1.pdf]. The exact statutory wording must be copied from the statute, not paraphrased.
- Texas sets no statutory cap on deposits as far as I know. **[U]**

**Florida** [V: official statutes, http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0000-0099/0083/0083.html]

- Deposit (83.49): held in a Florida bank account or covered by a surety bond. A landlord with five or more units must, within 30 days of receiving it, give written notice of where it is held and include the statutory disclosure that begins "YOUR RENTAL AGREEMENT REQUIRES PAYMENT OF CERTAIN DEPOSITS". Return within 15 days if no claim; notice of a claim within 30 days.
- Name and address of the person authorized to receive notices, in writing at or before the start (83.50).
- Radon notice on at least one document when a rental agreement for any building is signed, in statutory wording beginning "RADON GAS:" (404.056(5)). [V: https://www.flsenate.gov/Laws/Statutes/2024/404.056]
- Flood disclosure for leases of one year or longer, as a separate document at or before signing (83.512, created by ch. 2025-166). The page does not show the effective date. **[U for the date]**
- Non-payment: three-day written demand, excluding weekends and court holidays (83.56). Month-to-month: 30 days' written notice (83.57).

**New York**

- Flood history and risk notice in every residential lease: whether the premises are in a FEMA floodplain, the 100-year or the 500-year floodplain, any known flood damage, and a notice beginning "Flood insurance is available to renters through the Federal Emergency Management Agency's (FEMA's)" (Real Property Law 231-b). [V: https://www.nysenate.gov/legislation/laws/RPP/231-B]
- Deposit: no more than one month's rent; itemized statement and refund within 14 days of move-out; the tenant may ask for a pre-move-out inspection (General Obligations Law 7-108). [V: NY Attorney General, https://ag.ny.gov/publications/residential-tenants-rights-guide; statute at https://www.nysenate.gov/legislation/laws/GOB/7-108]. Subdivision 1-a lists housing types it does not cover; read it before relying on it.
- Under 7-108 the landlord must offer a move-in inspection after signing and before occupancy, and both sign a written statement of the unit's condition. Our inspection report fits this.
- Late fee: rent is late only after five days, and the fee is capped at the lesser of $50 or 5 percent of monthly rent. Non-payment: 14-day written rent demand. Non-renewal or an increase over 5 percent: 30, 60 or 90 days' notice depending on length of occupancy. [V: Attorney General guide]
- Sprinkler disclosure, bed bug history (New York City), Good Cause Eviction notice and smoke detector notices exist but were not verified. **[U]**

**Pennsylvania**

- Deposit: up to two months' rent in the first year and one month after; deposits over $100 go in escrow; refund with a written list of damages within 30 days of move-out; the tenant must give a forwarding address in writing (68 P.S. 250.511a to 250.512). [S: FindLaw summary last updated 2020, https://www.findlaw.com/state/pennsylvania-law/pennsylvania-security-deposit-laws.html]
- I verified no Pennsylvania-specific lease disclosure beyond the federal lead rule. Philadelphia has its own requirements (not researched). **[U]**

**Illinois**

- Radon: for leases entered after the 2024 amendment, the lessor gives prospective tenants the state "Radon Guide for Tenants" pamphlet, any records showing a radon hazard, and the "Disclosure of Information on Radon Hazards to Tenants" form (420 ILCS 46/26). [S: https://codes.findlaw.com/il/chapter-420-nuclear-safety/il-st-sect-420-46-26/]
- Flood: from 1 January 2025 the landlord must disclose before signing, and in the written lease signed by both, whether the property is in a FEMA Special Flood Hazard Area, with extra rules for lower-level units (765 ILCS 705/25, added by Public Act 103-0754). [S: search extract of https://www.ilga.gov/Legislation/publicacts/view/103-0754]. The section was amended again effective 15 August 2025; the change was not read. **[U]**
- Deposit rules (interest and timing for larger buildings) and Chicago's ordinance were not verified. **[U]**

**Ohio**

- "Every written rental agreement for residential premises shall contain the name and address of the owner" and of the owner's agent, if any (Ohio Rev. Code 5321.18). [S: https://codes.findlaw.com/oh/title-liii-real-property/oh-rev-code-sect-5321-18/]
- Deposit rules in 5321.16 (30-day return, interest in some cases) could not be opened today. **[U]**

**Georgia**

- Before taking a deposit the landlord gives the tenant "a comprehensive list of any existing damage"; both sign; the tenant may inspect to check it. At move-out the landlord inspects within three business days and lists damage with estimated cost (O.C.G.A. 44-7-33). [S: FindLaw copy current to March 2024, https://codes.findlaw.com/ga/title-44-property/ga-code-sect-44-7-33/]. Our move-in report is exactly this list.
- Flooding: written notice before signing if the living space was flood-damaged at least three times in the previous five years (44-7-20). [S: https://codes.findlaw.com/ga/title-44-property/ga-code-sect-44-7-20/]
- Deposit cap: "No landlord shall demand or receive a security deposit in an amount that exceeds the equivalent of two months' rent" (44-7-30.1, added by HB 404, the "Safe at Home Act", 2024). [V for the bill text, House committee substitute: https://www.legis.ga.gov/api/legislation/document/20232024/216456; enactment confirmed by secondary sources]
- Escrow account location disclosure and the owner or agent disclosure were not verified. **[U]**

**North Carolina**

- Deposits go in a trust account at a licensed, insured institution, or the landlord posts a bond. The landlord must notify the tenant "within 30 days after the beginning of the lease term" of the bank's name and address or the bonding company (N.C.G.S. 42-50). [S: https://codes.findlaw.com/nc/chapter-42-landlord-and-tenant/nc-gen-st-sect-42-50/]
- Maximum deposit: two weeks' rent for week-to-week, one and a half months for month-to-month, two months for longer terms (42-51). [S: FindLaw copy current to 2023, https://codes.findlaw.com/nc/chapter-42-landlord-and-tenant/nc-gen-st-sect-42-51/]

**Michigan**

- Truth in Renting Act notice, in at least 12-point type, beginning "NOTICE: Michigan law establishes rights and obligations for parties to rental agreements." The agreement must also "state the name and address at which notice required under this act shall be given to the lessor" (MCL 554.634). [S: https://codes.findlaw.com/mi/chapter-554-real-and-personal-property/mi-comp-laws-554-634/]
- Inventory checklist: where a deposit is taken the landlord gives two blank move-in checklists; the tenant returns one within seven days; the first page carries a required 12-point bold notice (MCL 554.608). [S: https://codes.findlaw.com/mi/chapter-554-real-and-personal-property/mi-comp-laws-554-608/]
- The 1.5-month deposit cap and the forwarding-address notice were not verified today. **[U]**

### 2.6 Unauthorized practice of law and safe-harbor wording

Only lawyers may practise law, and each state defines that for itself. Selling blank forms is generally tolerated; software that picks clauses for a user based on their answers is closer to the line. Two statutes show where the line sits:

- **Texas Gov't Code 81.101(c):** the practice of law "does not include the design, creation, publication, distribution, display, or sale", including "by means of an Internet web site, of written materials, books, forms, computer software, or similar products if the products clearly and conspicuously state that the products are not a substitute for the advice of an attorney." [S: https://texas.public.law/statutes/tex._gov't_code_section_81.101]
- **North Carolina G.S. 84-2.2:** a website offering interactive document software is not practising law only if all conditions are met. They include: the consumer can see the blank template or finished document before paying; a North Carolina attorney has reviewed every template; the site says the forms are not a substitute for an attorney; it states its legal name and address; it does not disclaim warranties or limit liability; it does not force out-of-state venue; it has a complaint process. The provider must also **register with the State Bar** (fee up to $100, then up to $50 a year). [S: https://codes.findlaw.com/nc/chapter-84-attorneys-at-law/nc-gen-st-sect-84-2-2/]. This followed the 2015 LegalZoom consent judgment: https://www.nccourts.gov/assets/documents/opinions/2015_NCBC_96.pdf

What this means for us:

1. A conspicuous "not a substitute for an attorney" statement is necessary everywhere and is sufficient on its face only in Texas.
2. In North Carolina a disclaimer is not enough: no attorney has reviewed our templates and we are not registered. **The builder should not generate a North Carolina lease until that is resolved.** It may still show the North Carolina notes as information.
3. Behaviour matters more than wording. Stay on the safe side by: showing the whole template before any payment; letting the user choose every optional clause themselves; never recommending a clause "for your situation"; never answering "is this enforceable?"; never calling the output anything but a draft.
4. Our terms must not disclaim all liability in a way that conflicts with the North Carolina conditions if we later serve that state.
5. India: the Advocates Act 1961 reserves practice to advocates. I did not research how it treats document tools. **[U]** The same behaviour rules apply.

---

## 3. Emergency numbers

Only numbers confirmed today from an official source are in the "show" lists.

### 3.1 India: show these

| Label | Number | Source |
|---|---|---|
| All emergencies (police, fire, ambulance) | **112** | [V] Ministry of Home Affairs press release, 19 Feb 2019: "a single pan India number 112 for any emergency", combining "Police, Fire, Health and other helplines"; also the 112 India app. https://pib.gov.in/PressReleasePage.aspx?PRID=1565197 |
| Police | 100 | [V] Tripura Police (state government) lists 100, 101, 108 and 1091 as linked into 112. https://police.tripura.gov.in/112-police-helpline |
| Fire | 101 | same |
| Ambulance | 108 | same. Ambulance services are run by states; 108 is the widely used number but the operator differs by state |
| Women's helpline | 1091, and 181 | [V] 1091 on the page above; the same page names "Women Help Line (181)". [S] A 2023 Rajya Sabha answer says 181 is integrated with 112 in 29 states and UTs |
| LPG gas leak | **1906** | [V] PIB, Ministry of Petroleum and Natural Gas: "a multi-lingual emergency helpline 1906" (https://www.pib.gov.in/newsite/PrintRelease.aspx?relid=137891) and "the 24x7 LPG Emergency Helpline (1906), a dedicated all-India number for reporting gas leakages" (https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254376) |

Notes for the UI:
- Put 112 first. The legacy numbers are a state-run patchwork and coverage of each is not uniform.
- 1906 covers LPG cylinders from the public-sector oil companies. Piped gas (PNG) customers have a city gas company number; we do not list those.
- Safety text for a suspected LPG leak, from Indian Oil's citizen charter: switch off the regulator, open doors and windows, do not use a naked flame, call the distributor or 1906. [S: search extract of https://iocl.com/download/CitizenCharterofLPG21092026.pdf]
- Not verified today, so not shown: 102 (ambulance), 1098 (child helpline), 1930 (cyber crime), 1070/1078 (disaster). **[U]**

### 3.2 USA: show these

| Label | Number | Source |
|---|---|---|
| All emergencies | **911** | [S] FCC and 911.gov, read as search extracts because both sites refused my requests: 911 is "the universal emergency number"; call if you can, text if you cannot, and text-to-911 is not available everywhere. https://www.911.gov/calling-911/ and https://www.fcc.gov/general/9-1-1-and-e9-1-1-services |
| Suicide and crisis | **988** (call or text) | [V] 988 Suicide & Crisis Lifeline: "available 24/7/365", "free and confidential", chat at chat.988lifeline.org. https://988lifeline.org/ |
| Poison Help | **1-800-222-1222** | [V] America's Poison Centers: "Poison emergency? Call 1-800-222-1222". https://poisoncenters.org/. [S] HRSA: free, confidential, 24 hours a day. https://poisonhelp.hrsa.gov/ |
| Gas leak | Leave the building, then call **911**, then your gas utility | [V] one utility's published instruction (PG&E): "If you smell natural gas or suspect an emergency, leave the area now and call 9-1-1. Then call PG&E". https://www.pge.com/en/outages-and-safety/safety/gas-safety.html. The federal pipeline safety page (PHMSA) refused my request, so there is no federal citation. |

Notes for the UI:
- There is no national gas-leak number. Show the instruction, and let the landlord add the local utility's number as a contact.
- For poisoning with collapse, seizure, trouble breathing or unconsciousness, call 911 first. [V: https://www.poison.org/]

---

## 4. Clause sets for the builder

Rules for all three sets:

- Every clause carries a source tag. **[P]** means "a term the parties choose", not a legal rule.
- The builder fills placeholders only from tenancy data the landlord typed. It must not compute a "legal" value (for example, it must not cap the deposit unless the note for that jurisdiction is marked verified and the user turned the option on).
- The header on every page of output: `DRAFT. Not legal advice. Have a lawyer review it before signing.`
- Optional clauses are off unless the user turns them on.

Shared placeholders: `{{landlord_name}}`, `{{landlord_address}}`, `{{tenant_name}}`, `{{tenant_address}}`, `{{property_address}}`, `{{start_date}}`, `{{end_date}}`, `{{term_months}}`, `{{rent_amount}}`, `{{rent_due_day}}`, `{{deposit_amount}}`, `{{notice_days}}`, `{{lock_in_months}}`, `{{inspection_report_id}}`, `{{inspection_date}}`, `{{agreement_date}}`, `{{city}}`, `{{state}}`.

### 4(a) India: rent agreement (use "Licensor / Licensee / licence fee" wording when the type is leave and licence)

**A1. Parties.** This agreement is made on {{agreement_date}} at {{city}} between {{landlord_name}}, residing at {{landlord_address}} ("the Landlord"), and {{tenant_name}}, residing at {{tenant_address}} ("the Tenant").
Source: Model Tenancy Act 2021 (MTA) s. 4 and First Schedule [V].

**A2. Premises.** The Landlord lets, and the Tenant takes, the residential premises at {{property_address}} ("the Premises"), with the fixtures and fittings listed in Annexure A.
Source: MTA First Schedule [V].

**A3. Term.** The tenancy runs for {{term_months}} months, from {{start_date}} to {{end_date}}. It ends on that date unless both parties sign a renewal in writing.
Source: MTA s. 5 [V]. Builder note: if `term_months` is over 11, show checklist step IN-3 (registration).

**A4. Rent.** The Tenant will pay rent of ₹{{rent_amount}} a month, in advance, on or before day {{rent_due_day}} of each month, by {{payment_mode}}.
Source: MTA s. 13(1) [V].

**A5. Receipts.** The Landlord will give a signed or electronic receipt for every payment of rent or deposit.
Source: MTA s. 13(2) [V].

**A6. Security deposit.** The Tenant has paid a refundable, interest-free security deposit of ₹{{deposit_amount}}. The Landlord will refund it when the Tenant hands back vacant possession, after deducting only unpaid rent, unpaid charges and the cost of repairing damage beyond normal wear and tear. The Landlord will give a written list of any deductions.
Source: MTA s. 11(2) [V]. Builder note: an optional hint may say "The Model Tenancy Act suggests no more than two months' rent for homes. It is not the law in most states." Never block a higher amount.

**A7. Rent revision.** If the tenancy is renewed, the rent will increase by {{escalation_percent}} percent from the renewal date. There is no increase during the term.
Source: MTA s. 9(1) (revision follows the agreement) [V]; the percentage is [P].

**A8. Utilities and charges.** The Tenant pays for electricity, water, gas, internet and {{other_tenant_charges}} from the start date. The Landlord pays property tax and {{landlord_charges}}.
Source: MTA First Schedule [V]; the split is [P].

**A9. Use.** The Tenant will use the Premises only as a private residence for {{occupant_names}}, and will not use them for any business or unlawful purpose.
Source: MTA s. 21(2)(d) (misuse is an eviction ground) [V].

**A10. No sub-letting.** The Tenant will not sub-let, assign or part with possession of all or part of the Premises without the Landlord's written consent.
Source: MTA s. 7 and s. 21(2)(c) [V].

**A11. Repairs.** Each party will keep the Premises in as good a condition as at the start of the tenancy, except for normal wear and tear. The Landlord is responsible for structural repairs and for {{landlord_repairs}}. The Tenant is responsible for day-to-day upkeep and for {{tenant_repairs}}.
Source: MTA s. 15 and Second Schedule [V]. The detailed Second Schedule split was not extracted; the two lists are user-entered.

**A12. Landlord's entry.** The Landlord may enter the Premises to inspect or to carry out repairs after giving the Tenant at least 24 hours' notice in writing or by message, and only during daylight hours, except in an emergency.
Source: MTA s. 17 [V].

**A13. Essential services.** The Landlord will not cut off or withhold water, electricity or any other essential service.
Source: MTA s. 20 [V].

**A14. Move-in condition report (Annexure B).** The parties recorded the condition of the Premises on {{inspection_date}} in the Baseline move-in report, reference {{inspection_report_id}}, attached as Annexure B. Both parties have seen it. It is the agreed record of the condition of the Premises at the start of the tenancy. Any deduction from the deposit for damage will be judged against it.
Source: MTA s. 15(1) ("as good a condition as at the commencement of the tenancy, except for normal wear and tear") [V]. Builder note: do not write "conclusive evidence"; that phrase has a statutory meaning.

**A15. Ending the tenancy.** Either party may end this tenancy by giving the other {{notice_days}} days' written notice.
Source: TPA s. 106 lets the contract set the notice period [S]; MTA s. 29 [V]. Builder note: if the user leaves `notice_days` empty, do not fill a default.

**A16. Lock-in (optional).** Neither party may end this tenancy during the first {{lock_in_months}} months, except for the other party's serious breach.
Source: [P]. Enforceability of lock-in clauses in home tenancies was not verified. Show: "Ask your lawyer how a lock-in works in your state."

**A17. Handing back.** On the last day of the tenancy the Tenant will hand back vacant possession and all keys, with the Premises in the condition recorded in Annexure B, except for normal wear and tear.
Source: MTA s. 11(2) and s. 15 [V].

**A18. Staying on after the end (optional).** If the Tenant does not hand back the Premises when the tenancy ends, the Tenant will pay ₹{{overstay_daily_charge}} for each day until vacant possession is given. This does not extend the tenancy.
Source: [P], modelled on MTA s. 23 [V]. Builder note: do not insert "twice the rent" automatically. For Maharashtra leave and licence, the statutory figure (double the licence fee, s. 24 [S]) applies by law; the draft may refer to "damages as provided by law".

**A19. Stamp duty and registration.** This agreement will be stamped as required by the law of {{state}}. {{registration_sentence}} The cost of stamp duty and registration will be paid by {{cost_bearer}}.
Source: Registration Act s. 17(1)(d) [S]; Karnataka Stamp Act Art. 30 [V]; Maharashtra Stamp Act Art. 36A [V]; Maharashtra Rent Control Act s. 55 [S].
`registration_sentence` values: Maharashtra, any term: "The Landlord will register it under the Registration Act 1908." Other states, term exceeding one year (end date later than the same date one year after start; Registration Act s. 17(1)(d)): "The parties will register it under the Registration Act 1908." Otherwise: "Registration is optional because the term is not more than one year." (manager decision 2026-12-29; wording not lawyer-reviewed).

**A20. Law and disputes.** This agreement is governed by the laws of India. Disputes will be decided by the courts or rent authorities at {{city}} that have jurisdiction.
Source: [P].

**A21. Signatures.** Signed by the Landlord and the Tenant, each in the presence of two witnesses (name, address, signature).
Source: MTA s. 12 (signed in duplicate) [V]; witnesses [P].

Annexure A: list of fixtures and fittings. Annexure B: Baseline move-in report {{inspection_report_id}}.

Left out because unverified: a police-verification clause, any statement of eviction grounds or timelines, a Delhi stamp-duty reference, interest on deposits, a penalty for late rent.

### 4(b) USA: residential lease, generic

**B1. Parties and occupants.** This lease is made on {{agreement_date}} between {{landlord_name}} ("Landlord") and {{tenant_name}} ("Tenant"). Only the Tenant and {{occupant_names}} may live in the home.
Source: [P]; standard lease content per the California DRE guide [V].

**B2. Premises.** The Landlord rents to the Tenant the home at {{property_address}} (the "Premises").
Source: [P].

**B3. Term.** The lease begins on {{start_date}} and ends on {{end_date}}.
Source: [P].

**B4. Rent.** Rent is ${{rent_amount}} a month, due on day {{rent_due_day}} of each month, paid by {{payment_mode}}.
Source: [P].

**B5. Late fee (optional).** If rent is not received within {{grace_days}} days after it is due, the Tenant will pay a late fee of ${{late_fee}}.
Source: [P]. Builder note: states limit late fees (New York: lesser of $50 or 5 percent, after five days [V]). Show "Check your state's limit" and the state note where one exists.

**B6. Security deposit.** The Tenant has paid a security deposit of ${{deposit_amount}}. The Landlord will hold it and return it, with an itemized list of any deductions, within the time required by {{state}} law after the Tenant moves out. Deductions are limited to unpaid rent and the cost of repairing damage beyond ordinary wear and tear, or as {{state}} law allows.
Source: state deposit statutes in 2.5 [V/S]. Builder note: never print a number of days unless the state note is verified.

**B7. Utilities.** The Tenant pays for {{tenant_utilities}}. The Landlord pays for {{landlord_utilities}}.
Source: [P].

**B8. Use.** The Premises are to be used only as a private home. The Tenant will obey the law and will not disturb neighbours.
Source: [P].

**B9. Maintenance.** The Landlord will keep the Premises fit to live in and make repairs required by law. The Tenant will keep the Premises clean, report problems promptly in writing, and pay for damage the Tenant or guests cause beyond ordinary wear and tear.
Source: [P]; habitability duty confirmed for Georgia (44-7-13 as amended by HB 404) [V] and described in the California guide [V].

**B10. Alterations.** The Tenant will not paint, change locks or make alterations without the Landlord's written consent.
Source: [P].

**B11. Landlord's entry.** The Landlord may enter to inspect, repair or show the Premises after giving {{entry_notice_hours}} hours' notice, or the notice {{state}} law requires if longer, and at reasonable times. No notice is needed in an emergency.
Source: [P]. State entry-notice periods were not verified; the builder supplies no default.

**B12. Pets and smoking.** Pets: {{pet_policy}}. Smoking: {{smoking_policy}}.
Source: [P]; California requires the lease to say where smoking is prohibited if the landlord restricts it [V].

**B13. Subletting.** The Tenant will not sublet or assign this lease without the Landlord's written consent.
Source: [P].

**B14. Move-in condition report (Exhibit A).** The parties recorded the condition of the Premises on {{inspection_date}} in the Baseline move-in report, reference {{inspection_report_id}}, attached as Exhibit A. Each party has received a copy. Any deduction from the security deposit for damage will be measured against it.
Source: Georgia O.C.G.A. 44-7-33 [S], Michigan MCL 554.608 [S], New York GOL 7-108 [V], California Civ. Code 1950.5(g) photographs [V]. Builder note: in Michigan and Georgia the statute prescribes its own form or signing step; Exhibit A supplements it and does not replace it.

**B15. End of the lease and holding over.** If the Tenant stays after {{end_date}} with the Landlord's consent, the lease continues month to month on the same terms, and either party may end it with {{notice_days}} days' written notice or the notice {{state}} law requires if longer. If the Tenant stays without the Landlord's consent, the Tenant is a holdover tenant and the Landlord may use the remedies the law provides.
Source: Cornell LII, holdover tenant [V]. Builder note: do not write "the Landlord may remove the Tenant". Removal needs a court order.

**B16. Early termination (optional).** The Tenant may end the lease early by giving {{notice_days}} days' written notice and paying ${{early_termination_fee}}.
Source: [P].

**B17. Default.** If the Tenant does not pay rent or breaks this lease, the Landlord may give the notices and use the court process that {{state}} law provides.
Source: [P]; Florida 83.56 [V], New York 14-day demand [V] as examples of why no notice period is printed.

**B18. Lead-based paint (homes built before 1978).** Housing built before 1978 may contain lead-based paint. The Landlord has attached the Lead-Based Paint Disclosure and has given the Tenant the EPA pamphlet "Protect Your Family From Lead In Your Home".
Source: 42 U.S.C. 4852d; EPA [V]. Builder note: the Lead Warning Statement has fixed federal wording. Link the EPA sample disclosure form and tell the landlord to attach it; do not generate our own version. Ask "Was the home built before 1978?" If the answer is "don't know", treat as yes.

**B19. Notices.** Notices to the Landlord go to {{landlord_address}}. Notices to the Tenant go to the Premises. The owner of the Premises is {{owner_name}}, {{owner_address}}; the person authorized to manage them is {{agent_name}}, {{agent_address}}.
Source: Ohio Rev. Code 5321.18 [S]; Fla. Stat. 83.50 [V]; Tex. Prop. Code 92.201 [S]; MCL 554.634 [S].

**B20. Governing law.** This lease is governed by the law of {{state}}. If any term conflicts with that law, the law controls and the rest of the lease stays in force.
Source: [P].

**B21. Entire agreement and signatures.** This lease and its exhibits are the whole agreement. Changes must be in writing and signed by both. Signed: Landlord, Tenant, date.
Source: [P].

Left out because unverified: fair-housing statement, renter's insurance requirement, abandonment rules, attorney's fees, jury or class waivers, automatic renewal, any numeric notice period.

### 4(c) Per-state notes (show beside the generic lease; these are notes and attachments, not generated legal text)

For every state: the federal lead rule (B18) applies to pre-1978 homes.

| State | Notes to show (verified) | Attach or copy from the official source | Not verified: say "check" |
|---|---|---|---|
| CA | Deposit cap one month (two for qualifying small landlords). Return within 21 calendar days. Photos required at move-in (tenancies from 1 Jul 2025) and at move-out. [V] | Megan's Law notice (Civ. Code 2079.10a wording); bed bug notice; flood hazard, pest control, demolition, ordnance, death, meth, asbestos, smoking notices where they apply | Just-cause / rent-cap notice text; local rent control |
| TX | Deposit refund by the 30th day after surrender. Owner and manager details on request within 7 days. [S] | Bold or underlined statement of tenant remedies (Prop. Code 92.056(g)); floodplain notice (92.0135, TREC form 54-1) | Deposit cap; lockout and parking provisions |
| FL | Deposit: 15 days to return, 30 days to give notice of a claim; landlords with 5+ units must give the statutory deposit notice within 30 days. Give the notice address in writing. [V] | Radon notice (404.056(5) wording); flood disclosure for leases of a year or more (83.512); deposit disclosure text (83.49) | Effective date of 83.512 |
| NY | Deposit cap one month; 14 days to itemize and return; offer a move-in inspection. Late fee cap: lesser of $50 or 5 percent, after 5 days. [V] | Flood history and risk notice (RPL 231-b) | Sprinkler, bed bug (NYC), Good Cause Eviction notices; rent stabilization |
| PA | Deposit: two months in year one, one month after; escrow above $100; 30 days to return. [S, 2020 summary] | None verified beyond lead | Philadelphia rules; any state disclosure |
| IL | [S] Radon pamphlet, records and disclosure form to prospective tenants. Flood (Special Flood Hazard Area) disclosure in the lease, signed by both, from 1 Jan 2025. | Radon Guide for Tenants and disclosure form (420 ILCS 46/26); flood disclosure form (765 ILCS 705/25) | 2025 amendment to 705/25; deposit rules; Chicago ordinance |
| OH | Written lease must state owner's and agent's name and address. [S] | None | Deposit rules (5321.16) |
| GA | Deposit cap two months. Give a signed list of existing damage before taking a deposit; inspect within 3 business days of move-out. Flood notice if flooded 3 times in 5 years. [V/S] | Move-in damage list (44-7-33); our report can serve as it if both sign | Escrow account disclosure; small-landlord exemptions |
| NC | Deposit in a trust account or bonded; tell the tenant the bank's name and address within 30 days. Caps: 2 weeks / 1.5 months / 2 months by tenancy type. [S] | None | **Do not generate a lease for NC** until G.S. 84-2.2 is addressed (2.6) |
| MI | Lease must carry the Truth in Renting Act notice in 12-point type and the landlord's notice address. Give two blank inventory checklists; tenant returns one in 7 days. [S] | Truth in Renting notice (MCL 554.634 wording); inventory checklist with its 12-point bold notice (554.608) | Deposit cap; forwarding-address notice |

Statutory notices must be copied word for word from the statute or the official form. The builder should store them as fixed text with the source URL and date, never paraphrase them, and re-check them before each release.

---

## 5. After-signing checklists

### 5.1 India

| # | Step | Source |
|---|---|---|
| IN-1 | Print the agreement on stamp paper or e-stamp of the value your state requires. Karnataka homes, up to one year: 0.5 percent of annual rent plus deposit, maximum ₹500. Maharashtra leave and licence up to 60 months: 0.25 percent of total licence fee, plus non-refundable deposit, plus 10 percent a year notional interest on the refundable deposit. Confirm the current rate on your state's portal. | Karnataka Stamp Act Art. 30(1)(i) and 32-A [V]; Maharashtra Stamp Act Art. 36A [V] |
| IN-2 | Both parties sign every page, with two witnesses. Each party keeps an original. | MTA s. 12 [V]; witnesses [P] |
| IN-3 | Register the agreement at the Sub-Registrar's office if the term is more than one year. In Maharashtra, register it whatever the term; this is the landlord's duty. | Registration Act s. 17(1)(d) [S]; Maharashtra Rent Control Act s. 55 [S] |
| IN-4 | Maharashtra: you can register a leave and licence agreement online on the IGR Maharashtra portal with Aadhaar verification. | https://igrmaharashtra.gov.in/Home/eregistration_about [S] |
| IN-5 | If your state has adopted the Model Tenancy Act, report the agreement to the Rent Authority within two months. Ask locally whether this applies to you. | MTA s. 4 [V]; adoption status uncertain (1.4) |
| IN-6 | Ask your local police station whether tenant verification is required in your area, and keep the acknowledgement. | Delhi: BNSS s. 163 orders [S]; elsewhere unverified, hence "ask" |
| IN-7 | Complete the move-in inspection in Baseline with the tenant present and attach the report as Annexure B. | MTA s. 15(1) [V] |
| IN-8 | Give a receipt for every rent and deposit payment, and prefer bank transfer or UPI so there is a record. | MTA s. 13(2) [V] |
| IN-9 | Diarise the end date. If the tenant is staying, sign a new agreement before it ends; if not, give written notice as the agreement says. | MTA s. 5 [V]; TPA s. 106 [S] |
| IN-10 | Keep the agreement, receipts and inspection report for as long as the tenant is in the home and afterwards. They show the tenant is there by your permission. | Limitation Act Arts. 65 and 67 [S] |

### 5.2 USA

| # | Step | Source |
|---|---|---|
| US-1 | Home built before 1978: give the EPA lead pamphlet and the signed lead disclosure before signing, and keep the signed copy for three years. | EPA; 42 U.S.C. 4852d [V] |
| US-2 | Attach the disclosures your state requires (see the state note). Copy the wording from the official source. | Section 2.5, per state [V/S] |
| US-3 | Both parties sign and date the lease. Give the tenant a complete copy, with every exhibit. | [P] |
| US-4 | Complete the move-in inspection in Baseline with the tenant, both confirm it, and attach it as Exhibit A. Also complete your state's own checklist or damage list where the law prescribes one (Georgia, Michigan; New York must offer an inspection; California requires photos). | O.C.G.A. 44-7-33 [S]; MCL 554.608 [S]; N.Y. GOL 7-108 [V]; Cal. Civ. Code 1950.5(g) [V] |
| US-5 | Hold the deposit the way your state requires and send any required notice of where it is held (Florida: within 30 days if you have five or more units; North Carolina: within 30 days). | Fla. Stat. 83.49 [V]; N.C.G.S. 42-50 [S] |
| US-6 | Give the tenant, in writing, the name and address for notices and of the owner or manager. | Fla. Stat. 83.50 [V]; Ohio Rev. Code 5321.18 [S]; Tex. Prop. Code 92.201 [S]; MCL 554.634 [S] |
| US-7 | Keep the signed lease, the rent ledger and the inspection report. If someone you never rented to occupies the home, these show who is authorized and who is not. | Fla. Stat. 82.036(2) [V]; O.C.G.A. 16-7-21.1(a)(2) [V] |
| US-8 | If a tenant stays after the lease ends, do not change the locks or remove belongings. Give the notice your state requires and use the court eviction process. Ask a lawyer before accepting rent after the end date. | Cornell LII, holdover tenant [V] |
| US-9 | At move-out, inspect, compare with Exhibit A, and send the itemized statement and refund within your state's deadline. | State deposit statutes, 2.5 [V/S] |

### 5.3 Disclaimer text

Short form, on every page of the draft and above the "Generate" button:

> Draft. Not legal advice. Have a lawyer review it before signing.

Long form, on the builder screen and at the end of the draft:

> Baseline is not a law firm and does not give legal advice. This draft is a general template filled in with the details you entered. It is not a substitute for the advice of an attorney. Rental law differs by state and city and changes often, and this template may not meet the requirements where your property is. A lawyer licensed where the property is located should review it before anyone signs. Baseline does not review your answers for legal sufficiency and makes no promise that this document is valid or enforceable. The checklist shows general information with its sources and the date we last checked them. Confirm each step with the official source before you rely on it.

India variant of the third sentence: "It is not a substitute for the advice of an advocate."

---

## 6. How the builder should use this (two approaches)

| | A. One generic template per country, plus cited notes and checklist | B. Generate jurisdiction-specific legal text per state |
|---|---|---|
| What ships | Sets 4(a) and 4(b) as fixed text with placeholders; 4(c) and section 5 shown as notes with links | Different clauses, numbers and statutory notices assembled per state from rules |
| Pros | Small, reviewable, honest about limits; a lawyer can review two templates; low unauthorized-practice risk because the user makes every choice | Feels more complete; fewer manual steps for the landlord |
| Cons | The landlord must attach state notices themselves | Each state rule is a maintenance liability; errors look like legal advice; needs attorney review per state (required outright in North Carolina); statutory wording changes yearly |
| Cost | Days | Weeks, plus recurring legal review |

**Recommendation: A.** The verified facts in this file are thin in several states, statutory notices must be word-perfect, and the product promise in the spec is "draft plus cited checklist". B is where a real product would go after a lawyer is engaged; it is not a hackathon-month feature.

## 7. Risks and open questions

- **R1. The user's framing.** "A contract which will help them from squatters" overstates what a lease does. If marketing copy follows the framing, we misdescribe the law. Use "a clear written agreement and a move-in record" instead.
- **R2. Stale law.** Stamp rates, deposit caps and disclosure wording change. Every figure needs a "last checked" date in the UI, and a re-check before submission.
- **R3. Unauthorized practice of law.** See 2.6. North Carolina is blocked for lease generation.
- **R4. Secondary sources.** Much of the Indian bare-act text and several US statutes were read on publisher sites because official sites were unreachable. A second pass from a different network should re-read India Code and the state legislature sites.
- **R5. E-signature is a non-goal** (spec section 2). The draft is to be printed, stamped and signed on paper in India. Say so in the UI.
- Q1. Will anyone legally qualified review the two templates before the demo? If not, keep the feature labelled "Draft" and consider limiting it to the checklist plus a clause outline.
- Q2. Delhi: support it with "check with the Sub-Registrar", or leave it out until a source is found?
- Q3. Should the US state list be limited to the states where notes are marked [V] (CA, FL, NY, GA, TX)?
- Q4. Should the builder offer the Model Tenancy Act defaults (two-month deposit hint, 24-hour entry) as on-by-default "fair terms", or off by default?

## 8. What we must NOT claim

1. That the agreement "protects against squatters", "prevents" a tenant overstaying, or "guarantees" eviction or recovery of the property.
2. That the draft is legally valid, enforceable, compliant, court-approved, lawyer-approved or "legally binding" in any state.
3. That Baseline gives legal advice, or that the draft replaces a lawyer or advocate.
4. That the Model Tenancy Act is the law across India, that deposits are capped at two months nationally, or that "new rent rules" apply everywhere.
5. That an 11-month agreement needs no registration anywhere (false in Maharashtra) or that it is as strong as a registered one.
6. That calling a document "leave and licence" makes the occupant a licensee.
7. That police verification is mandatory in a named city, unless we hold the current local order.
8. Any stamp duty or registration fee as current without a "last checked" date and a link; any Delhi figure at all.
9. That a US landlord can use anti-squatter laws (Florida HB 621, Georgia HB 1017, Texas SB 1333, and similar) against their own tenant or former tenant.
10. That a landlord may change locks, cut utilities or remove a tenant's belongings without a court order, in either country.
11. Any eviction timeline, success rate or statistic. None was verified.
12. That a tenant can never gain rights by long occupation, stated as an absolute. Say "a written agreement is evidence the occupant is there by permission".
13. That our move-in report is "conclusive evidence", or that it replaces a statutory checklist (Michigan, Georgia) or the federal lead disclosure form.
14. That the state notes are complete. They list only what was verified on 2026-12-20.
15. That the emergency list is complete, or that every number works in every Indian state. Lead with 112 and 911.
16. That the builder is available for North Carolina leases.

## 9. Source list (all accessed 2026-12-20)

India
- Registration Act 1908, ss. 17 and 49 (publisher copy): https://www.advocatekhoj.com/library/bareacts/registration/17.php ; https://www.advocatekhoj.com/library/bareacts/registration/49.php
- Transfer of Property Act 1882, s. 106 (publisher copy): https://www.advocatekhoj.com/library/bareacts/transferofproperty/106.php
- Limitation Act 1963, Schedule Part V (publisher copy): https://www.advocatekhoj.com/library/bareacts/limitation/part5.php
- Karnataka Stamp Act 1957 with amendments appended (PRS): https://prsindia.org/files/bills_acts/acts_states/karnataka/1957/1957KR34.pdf
- Maharashtra Stamp Act, as modified up to 1 June 2022: https://itatonline.org/digest/wp-content/uploads/2025/02/The_Maharashtra_stamp_Act.pdf ; sections only, official: https://igrmaharashtra.gov.in/SB_PUBLICATION/DATA/Schedule/_STAMP_ACT%20amended%2003.6.2022.pdf
- Maharashtra Rent Control Act 1999, ss. 24 and 55 (publisher copy): https://www.advocatekhoj.com/library/bareacts/maharashtrarentcontrol/55.php ; https://www.advocatekhoj.com/library/bareacts/maharashtrarentcontrol/24.php
- IGR Maharashtra e-registration: https://igrmaharashtra.gov.in/Home/eregistration_about
- Model Tenancy Act 2021, text: https://livelaw.in/pdf_upload/model-tenancy-act-394449.pdf ; Delhi UDD summary: https://udd.delhi.gov.in/sites/default/files/UD/generic_multiple_files/mta_hindi_english.pdf ; PRS summary: https://prsindia.org/billtrack/the-model-tenancy-act-2021
- Adoption: https://housing.com/news/only-4-states-have-adopted-model-tenancy-act-rajya-sabha-told ; fact-check: https://lawstreet.co/executive/fact-check-centre-has-not-notified-any-new-rent-law-claims-of-a-new-rent-agreement-act-2025-baseless
- Karnataka Rent (Amendment) Act 2025, Khaitan & Co: https://www.khaitanco.com/sites/default/files/2026-04/17042026%20-%20ERGO%20-%20Karnataka%20Rent%20(Amendment)%20Act.pdf
- Lease versus licence: https://www.casemine.com/commentary/in/comprehensive-commentary-on-associated-hotels-of-india-ltd-v.-r.n-kapoor/view
- Tenant and adverse possession: https://corporate.cyrilamarchandblogs.com/2026/01/supreme-courts-landmark-ruling-a-tenant-can-never-become-an-owner-based-on-adverse-possession/
- Delhi Police notifications: https://delhipolice.gov.in/notification
- 112: https://pib.gov.in/PressReleasePage.aspx?PRID=1565197 ; https://police.tripura.gov.in/112-police-helpline
- 1906: https://www.pib.gov.in/newsite/PrintRelease.aspx?relid=137891 ; https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254376

USA
- Cornell LII: https://www.law.cornell.edu/wex/adverse_possession ; https://www.law.cornell.edu/wex/holdover_tenant
- Florida: https://www.flsenate.gov/Laws/Statutes/2024/82.036 ; https://www.flsenate.gov/Laws/Statutes/2024/404.056 ; chapter 83: http://www.leg.state.fl.us/statutes/index.cfm?App_mode=Display_Statute&URL=0000-0099/0083/0083.html
- Georgia: HB 1017, https://gov.georgia.gov/document/2024-signed-legislation/hb-1017/download ; HB 404, https://www.legis.ga.gov/api/legislation/document/20232024/216456 ; https://codes.findlaw.com/ga/title-44-property/ga-code-sect-44-7-33/ ; https://codes.findlaw.com/ga/title-44-property/ga-code-sect-44-7-20/
- New York: https://www.nysenate.gov/legislation/laws/RPA/711 ; https://www.nysenate.gov/legislation/laws/RPP/231-B ; https://www.nysenate.gov/legislation/laws/GOB/7-108 ; https://ag.ny.gov/publications/residential-tenants-rights-guide
- Texas: https://gov.texas.gov/news/post/governor-abbott-signs-laws-to-remove-squatters-from-private-property-in-austin ; https://texas.public.law/statutes/tex._prop._code_section_92.056 ; https://texas.public.law/statutes/tex._prop._code_section_92.201 ; https://texas.public.law/statutes/tex._prop._code_section_92.103 ; https://www.trec.texas.gov/sites/default/files/pdf-forms/54-1.pdf ; https://texas.public.law/statutes/tex._gov't_code_section_81.101
- Alabama: https://governor.alabama.gov/newsroom/2024/05/governor-ivey-signs-house-bill-182-combatting-illegal-squatting/
- EPA lead disclosure: https://www.epa.gov/lead/real-estate-disclosures-about-potential-lead-hazards
- California: https://www.dre.ca.gov/publications/ResourceGuidebook/2026_Landlord_Tenant_Guide.pdf
- Pennsylvania: https://www.findlaw.com/state/pennsylvania-law/pennsylvania-security-deposit-laws.html
- Illinois: https://codes.findlaw.com/il/chapter-420-nuclear-safety/il-st-sect-420-46-26/ ; https://www.ilga.gov/Legislation/publicacts/view/103-0754
- Ohio: https://codes.findlaw.com/oh/title-liii-real-property/oh-rev-code-sect-5321-18/
- North Carolina: https://codes.findlaw.com/nc/chapter-42-landlord-and-tenant/nc-gen-st-sect-42-50/ ; https://codes.findlaw.com/nc/chapter-42-landlord-and-tenant/nc-gen-st-sect-42-51/ ; https://codes.findlaw.com/nc/chapter-84-attorneys-at-law/nc-gen-st-sect-84-2-2/ ; https://www.nccourts.gov/assets/documents/opinions/2015_NCBC_96.pdf
- Michigan: https://codes.findlaw.com/mi/chapter-554-real-and-personal-property/mi-comp-laws-554-634/ ; https://codes.findlaw.com/mi/chapter-554-real-and-personal-property/mi-comp-laws-554-608/
- Emergency: https://www.911.gov/calling-911/ ; https://www.fcc.gov/general/9-1-1-and-e9-1-1-services ; https://988lifeline.org/ ; https://poisoncenters.org/ ; https://poisonhelp.hrsa.gov/ ; https://www.poison.org/ ; https://www.pge.com/en/outages-and-safety/safety/gas-safety.html
