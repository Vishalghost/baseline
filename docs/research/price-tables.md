# Research: fallback price tables (India, USA) and deposit-return rules

Written 2026-12-20. All URLs were accessed on 2026-12-20. Scope: replaces the guessed `TYPICAL_RUPEES` table in `src/lib/triage.ts` and adds a US table. Nothing here is legal advice.

Confidence labels used per cell:

- **cited**: both ends of the range are figures printed by a named source.
- **derived**: built from cited figures by a stated, simple step (for example a union of two cited ranges, or a per-metre rate times a stated length).
- **none**: no good public source. Recommendation: return `null` (no estimate), which `buildQuote` already supports.

How far I verified each source:

- **[R]** I fetched the page and read the figures on it.
- **[S]** The figure was quoted in a search-result excerpt of that page. The page itself refused automated fetching (Angi, HomeGuide, HomeAdvisor, Fixr and Thumbtack all returned 403 or empty). These need a five-minute human spot-check in a browser before shipping.

---

## 0. Three findings that change the design, not just the numbers

1. **Indian rate cards are labour-only.** Urban Company and NoBroker print a fixed service charge per task and bill spare parts separately ("Actual price based on scope of work and rate card"). The current table is commented "labour plus parts", and no public source supports a parts-inclusive range for plumbing, electrical or carpentry. So the honest India figure for those trades is "service charge, parts extra", and it is much lower than the current guesses. The quote's `basis` string must say so, or a landlord will read ₹100 to ₹450 as the full bill. Pest control, cleaning and the AC rate card are all-in prices, so those cells are not affected.
2. **Most SEVERE cells have no source in either country.** A burst pipe, burnt wiring or a gas leak is priced after inspection; no rate card lists it. Those cells should be `null`. The table type has to become `[number, number] | null`.
3. **The US figures are national and the spread between metros is larger than any single multiplier can carry** (section 2.3). Recommendation: no multiplier.

Also worth knowing: `PRICE_LIST_SPREAD` (0.8 to 1.2, 1 to 2, 2 to 4 times the landlord's unit price) is itself an invented multiplier. It is out of scope here, but it is the same class of problem as the table this document replaces.

---

## 1. India (Bengaluru), INR

### 1.1 Sources

| ID | Source | What it gives | Verified |
|---|---|---|---|
| UC-PL | Urban Company, Plumbers in Bangalore, https://www.urbancompany.com/bangalore-plumbers | Per-task labour prices | [R] |
| UC-EL | Urban Company, Electricians in Bangalore, https://www.urbancompany.com/bangalore-electricians | Per-task labour prices, wiring per 5 m | [R] |
| UC-CA | Urban Company, Carpenters (Yesvantpur / Mahalakshmi Layout), https://www.urbancompany.com/bangalore-carpenters-yesvantpur-industrial-suburb-mahalakshmi-layout | Per-task labour prices | [R] |
| NB-CA | NoBroker, Carpentry services in Bangalore (service cards and rate card), https://www.nobroker.in/carpentry-services-in-bangalore | Per-task labour prices | [R] |
| UC-PE | Urban Company, Pest control Koramangala, https://www.urbancompany.com/bangalore-pest-control-koramangala | Cockroach control by area treated | [R] |
| UC-PE2 | Urban Company pest locality pages (Kartik Nagar, Banswadi, Nagapura), e.g. https://urbancompany.com/bangalore-pest-control-kartik-nagar | Apartment price varies by locality | [S] |
| UC-BB | Urban Company, Bed bugs control Bangalore, https://www.urbancompany.com/bangalore-bed-bugs-control | Bed bug two-visit treatment | [S] |
| HC | HiCare Bengaluru, https://hicare.in/pest-control-service/bangalore | Stated floor and ceiling for the city | [R] |
| FA | Falcon Pest Control listing, https://threebestrated.in/pest-control-services-in-bengaluru-ka | Single-vendor prices | [S] |
| UC-AC | Urban Company, AC service and repair Bangalore (includes spare-part rate card), https://www.urbancompany.com/bangalore-ac-service-repair | Repair, parts, gas charging, compressors | [R] |
| UC-WM | Urban Company, Washing machine repair Bangalore, https://www.urbancompany.com/bangalore-washing-machine-repair | Check-up, flat labour | [R] |
| UC-RF | Urban Company, Refrigerator repair Bangalore, https://www.urbancompany.com/bangalore-refrigerator-repair | Check-up, flat labour | [R] |
| UC-GS | Urban Company, Gas stove repair Bangalore, https://www.urbancompany.com/bangalore-gas-stove-repair | Check-up, steam service | [R] |
| HT-GS | HomeTriangle, "Gas Stove Service Cost in Bangalore" (published 3 Dec 2023), https://hometriangle.com/blogs/gas-stove-service-repair-cost-in-bangalore | Repair ranges by fault | [R] |
| UC-BC | Urban Company, Bathroom cleaning Bangalore, https://www.urbancompany.com/bangalore-professional-bathroom-cleaning | Per-bathroom price and packs | [S] |
| UC-HC | Urban Company, Home deep cleaning (BTM 2nd Stage), https://www.urbancompany.com/bangalore-professional-home-cleaning-btm-2nd-stage | Full and partial home | [R] |
| NB-CL | NoBroker, Home cleaning in Bangalore, https://www.nobroker.in/home-cleaning-services-in-bangalore and forum https://www.nobroker.in/forum/how-much-does-house-cleaning-cost/ | Full-home start price; 2BHK range (forum, 2023) | [R] headline, [S] forum |

Limits that apply to every India cell:

- These are two organised platforms. An independent neighbourhood plumber or electrician may charge more or less; I found no citable source for the informal market.
- Most prices are "starts at". Platform pages vary by locality and by day (tap repair appeared at ₹49, ₹79 and ₹129 on different Bangalore pages).
- GST and any visit fee are on top. Urban Company waives its visit fee on orders above ₹499 but does not print the fee.
- No page carried a publication date; they are live listings as of the access date.

### 1.2 Table and comparison with the current guesses

Ranges are rounded outward to the nearest ₹10 or ₹50.

| Trade | Severity | Current guess | Proposed | Confidence | Basis | Change? |
|---|---|---|---|---|---|---|
| plumber | MINOR | 300 to 800 | **100 to 450** | cited | UC-PL: shower repair 99, basin leak 99 to 199, tap repair 129, drain blockage 199, flush tank repair 199, flush tank replacement 449. Labour only. | Yes, lower |
| plumber | MODERATE | 800 to 2,500 | **300 to 1,700** | cited | UC-PL: PVC pipeline leak 299, motor install 449, basin install 479, toilet repair from 699, pot blockage from 1,299, toilet replacement from 1,699. Labour only. | Yes, lower |
| plumber | SEVERE | 2,500 to 8,000 | **null** | none | No rate card prices a burst or concealed pipe or flooding. | Remove |
| electrician | MINOR | 300 to 800 | **80 to 300** | cited | UC-EL: switch or socket 79, bulb holder 79, regulator 89, fan install 99, MCB 149, fan repair 149, switchboard from 149, main board from 279. Labour only. | Yes, lower |
| electrician | MODERATE | 800 to 3,000 | **300 to 1,100** | derived | UC-EL: submeter 299, switchbox install up to 349 (Mailasandra page), internal wiring 269 per 5 m; 20 m of internal wiring is 4 x 269 = 1,076. Labour only. The 20 m length is my assumption. | Yes, lower |
| electrician | SEVERE | 3,000 to 10,000 | **null** | none | Rewiring, burnt wiring and short-circuit tracing are quoted on inspection. | Remove |
| carpenter | MINOR | 300 to 1,000 | **90 to 300** | cited | UC-CA: drawer or cupboard repair 89, lock or latch repair 99, hinge 149 to 199, window jam 149. NB-CA: cupboard hinge 96, wooden door repair 191 to 193, sliding door repair 284 to 290. Labour only. | Yes, lower |
| carpenter | MODERATE | 1,000 to 4,000 | **300 to 1,050** | cited | NB-CA: mesh install 344, door lock installation 578, door install 670 to 775. UC-CA: new door install from 999, wardrobe assembly 599 to 1,049. Labour only. | Yes, lower |
| carpenter | SEVERE | 4,000 to 15,000 | **null** | none | A new door or major joinery is mostly material cost; no source. | Remove |
| pest control | MINOR | 800 to 1,500 | **900 to 1,500** | cited | FA: cockroach 899. UC-PE: kitchen or bathroom treatment 1,199 to 1,499. | Small change |
| pest control | MODERATE | 1,500 to 3,500 | **1,500 to 2,100** | cited | UC-PE and UC-PE2: whole-apartment cockroach treatment 1,498 to 2,099 depending on locality and utensil removal. | Yes, lower the top |
| pest control | SEVERE | 3,500 to 8,000 | **1,900 to 11,900** | derived | UC-BB: bed bug two-visit treatment from 1,899. HC: "may reach up to Rs. 11,900 for bed bug pest control". Wide because it depends on home size. No termite price found anywhere; termite work is quoted per square foot after inspection. | Yes; or `null` if a range this wide is not useful |
| appliance technician | MINOR | 400 to 1,000 | **200 to 700** | cited | UC-WM and UC-RF: check-up from 199, flat labour 249. UC-AC: repair from 315, minor repairs 368 to 680. | Yes, lower |
| appliance technician | MODERATE | 1,000 to 4,000 | **750 to 3,100** | cited (AC only) | UC-AC rate card: capacitor 770, sensor 860, contactor 1,010, PCB repair 1,520, blower 1,610, fan motor 2,310 to 3,110, gas charging 2,800. | Minor change |
| appliance technician | SEVERE | 4,000 to 15,000 | **4,000 to 10,000** | cited (AC only) | UC-AC rate card: compressors 4,020 to 10,020, inverter PCB repair 4,520, coils 4,020 to 6,520. | Lower the top |
| gas technician | MINOR | 300 to 800 | **200 to 550** | cited | UC-GS: stove check-up 199, steam service 399, hob steam service 549. HT-GS: burner cleaning 100 to 200, pilot adjustment 200 to 500. | Yes, lower |
| gas technician | MODERATE | 800 to 2,500 | **500 to 3,500** | cited | HT-GS: valve replacement 500 to 1,500, ignition repair 1,000 to 3,500, overall repair range 500 to 3,500. One source, dated December 2023. | Yes |
| gas technician | SEVERE | 2,500 to 8,000 | **null** | none | No price for a gas leak or piped-gas line repair. A leak is also a safety event, not a quote: show "turn off the regulator, call the gas supplier" instead. | Remove |
| cleaner | MINOR | 500 to 1,200 | **400 to 650** | cited | UC-BC: one bathroom 399 to 479. An IndiaMART listing gives 649 for a normal bathroom [S]. | Yes, lower |
| cleaner | MODERATE | 1,200 to 3,000 | **800 to 2,350** | cited | UC-BC: two-bathroom pack 798, four-bathroom pack 1,596. UC-HC: partial home 2,348. | Yes, lower |
| cleaner | SEVERE | 3,000 to 6,000 | **2,700 to 5,250** | cited | NB-CL: full home from 2,699; forum 2BHK deep clean 4,399 to 5,249. UC-HC: apartment 3,199 to 3,499, bungalow 3,999 to 4,399. | Small change |
| handyman | MINOR | 300 to 800 | **80 to 450** | derived | No Indian platform sells "handyman". Union of the plumber, electrician and carpenter MINOR cells above. | Yes, lower |
| handyman | MODERATE | 800 to 2,500 | **300 to 1,700** | derived | Union of the three MODERATE cells above. | Yes, lower |
| handyman | SEVERE | 2,500 to 8,000 | **null** | none | Follows the three parent trades. | Remove |

Summary: 19 of 24 cells change materially. Every current low bound for plumber, electrician, carpenter and handyman is roughly three times the cited labour price, because the guesses silently included parts. 5 cells have no source.

Appliance caveat: the MODERATE and SEVERE cells come from the AC rate card only. Urban Company keeps its refrigerator and washing-machine part prices inside the app ("rate card is on the app itself"), so a fridge compressor or washing-machine motor is not covered by a public source. If the triage engine can tell which appliance it is, show the range only for AC and return `null` for the others at MODERATE and SEVERE. If it cannot, label the basis "typical Bengaluru AC repair range".

---

## 2. USA, USD (national)

### 2.1 Sources

| ID | Source | Verified |
|---|---|---|
| AN-PL | Angi, plumber cost (2026 data, 94,386 projects), https://angi.com/articles/plumber-cost.htm | [S] |
| AN-EP | Angi, emergency plumber cost, https://angi.com/articles/emergency-plumber-cost.htm | [S] |
| MO-PL | Modernize, plumbing repair cost, https://modernize.com/plumbing/plumbing-repair-cost | [S] |
| TOH-PL | This Old House, plumbing cost, https://www.thisoldhouse.com/plumbing/reviews/plumbing-cost | [S] |
| IC-PL | Inch Calculator, cost to hire a plumber (page says updated 18 Sep 2023), https://www.inchcalculator.com/plumbing-cost/ | [R] |
| AN-EL | Angi, electrician cost (2025 data), https://angi.com/articles/how-much-does-it-cost-hire-electrician.htm | [S] |
| HG-EL | HomeGuide, electrician cost per hour, https://homeguide.com/costs/electrician-cost-per-hour | [S] |
| IC-EL | Inch Calculator, electrician cost (page says updated 14 Aug 2023), https://www.inchcalculator.com/electrical-work-cost-guide/ | [R] |
| HG-DR | HomeGuide, door repair cost, https://homeguide.com/costs/door-repair-cost | [S] |
| AN-CB | Angi, cabinet repair cost (2026), https://www.angi.com/articles/cabinet-repair-cost.htm | [S] |
| AN-CA | Angi, carpenter cost (2026), https://www.angi.com/articles/carpenter-cost.htm | [S] |
| HA-PE | HomeAdvisor, pest control cost (2026), https://homeadvisor.com/cost/environmental-safety/hire-an-insect-control-service | [S] |
| HG-PE | HomeGuide, pest control prices, https://www.homeguide.com/costs/pest-control-prices | [S] |
| TOH-BB | This Old House, bed bug exterminator cost, https://www.thisoldhouse.com/pest-control/bed-bug-exterminator-cost | [S] |
| FX-PE | Fixr, pest control cost, https://www.fixr.com/costs/pest-control | [S] |
| TT-AP | Thumbtack, appliance repair cost, https://www.thumbtack.com/p/appliance-repair-cost | [S] |
| AN-AP | Angi, appliance repair cost, https://match.angi.com/cost/kitchens/repair-an-appliance | [S] |
| HG-GL | HomeGuide, gas line repair cost, https://homeguide.com/costs/gas-line-repair-cost | [S] |
| HA-GL | HomeAdvisor, gas line cost (2025 data), https://www.homeadvisor.com/cost/plumbing/install-or-repair-gas-pipes | [S] |
| AN-DC | Angi, deep cleaning house cost, https://angi.com/articles/deep-cleaning-house-cost.htm | [S] |
| AN-MO | Angi, move-out cleaning cost (2026), https://angi.com/articles/how-much-cost-move-out-cleaning.htm | [S] |
| TT-MO | Thumbtack, move-out cleaning cost (updated May 2026), https://www.thumbtack.com/p/move-out-cleaning-cost | [S] |
| HCP-CL | Housecall Pro, house cleaning prices (2026), https://www.housecallpro.com/resources/house-cleaning-prices/ | [S] |
| HA-HM | HomeAdvisor, handyman pricing, https://homeadvisor.com/cost/handyman | [S] |
| BV-HM | Bob Vila, handyman costs, https://www.bobvila.com/articles/handyman-costs/ | [S] |
| AT-HM | Airtasker US, handyman prices, https://www.airtasker.com/us/costs/handyman/handyman-prices/ | [S] |

Unlike the Indian rate cards, US cost-guide figures are what homeowners paid in total, so they include labour and ordinary parts.

### 2.2 Table

There is no current US table (a USD tenancy gets no estimate today), so there is nothing to compare against.

| Trade | Severity | Proposed (USD) | Confidence | Basis |
|---|---|---|---|---|
| plumber | MINOR | **100 to 300** | cited | MO-PL: leaky faucet repair 100 to 300. Consistent with AN-PL clog clearing from 95 and IC-PL toilet repair 150 to 300. |
| plumber | MODERATE | **180 to 500** | cited | AN-PL: "most homeowners pay between $182 and $501" for a plumbing repair, average 341. IC-PL and TOH-PL give 150 to 500. |
| plumber | SEVERE | **1,000 to 4,000** | cited | AN-PL and TOH-PL: burst pipe 1,000 to 4,000. Excludes water-damage repair. |
| electrician | MINOR | **85 to 200** | cited | AN-EL: light switch 85 to 200. HG-EL: outlet replacement 80 to 200. |
| electrician | MODERATE | **150 to 600** | cited | IC-EL: typical job range 150 to 600. HG-EL: GFCI outlet 150 to 350, main breaker 200 to 600. |
| electrician | SEVERE | **1,400 to 4,500** | cited | HG-EL: 200-amp panel replacement 1,400 to 2,800. IC-EL: full panel replacement up to 4,500. Angi says up to 4,400. Whole-home rewiring (10,000 to 30,000, IC-EL) is deliberately excluded. |
| carpenter | MINOR | **130 to 370** | cited | HG-DR: door repair 132 to 372, typical 239. |
| carpenter | MODERATE | **200 to 490** | cited | AN-CB: cabinet repair, most pay 200 to 490, average 280. |
| carpenter | SEVERE | **null** | none | Only hourly rates exist (AN-CA: 40 to 100 per hour). No per-job figure for major carpentry. |
| pest control | MINOR | **100 to 260** | derived | HG-PE: one-time extermination from 100. Angi's 2026 one-time visit for a 1,500 sq ft home is reported as 108 to 261, but I only saw it through a third-party site (thepricer.org), so treat the top as secondary. |
| pest control | MODERATE | **300 to 550** | cited | HA-PE: one-time service 300 to 550. Note this conflicts with the lower Angi figure above; the guides disagree. |
| pest control | SEVERE | **1,500 to 5,000** | cited | TOH-BB: whole-home bed bug treatment 1,500 to 5,000. HG-PE: 2,500 to 5,000. FX-PE: one-time termite treatment 1,570 to 2,857, inside the range. |
| appliance technician | MINOR | **130 to 330** | cited | TT-AP: national average 129 to 329. |
| appliance technician | MODERATE | **200 to 450** | cited | AN-AP: refrigerator repair averages 200 to 330, up to 450 with a compressor. |
| appliance technician | SEVERE | **null** | none | Sources conflict: Angi says a compressor job tops out near 450; a home-warranty seller and a content site say 700 to 1,250. At this level the real question is repair or replace. |
| gas technician | MINOR | **150 to 300** | cited | HG-GL: minor gas line repair (small leak, fitting, sealant) 150 to 300. |
| gas technician | MODERATE | **270 to 940** | cited | HA-GL: typical range 272 to 936, average 598 (2025 data). |
| gas technician | SEVERE | **null** | none | HG-GL says "300 to 3,000+" and HA-GL says 120 to 5,000 for leaks: open-ended. A leak is a call to the gas utility or 911, not a quote. |
| cleaner | MINOR | **90 to 200** | cited | AN-DC: deep clean of a 1-bedroom 90 to 130, 2-bedroom 120 to 200. No source prices a single room. |
| cleaner | MODERATE | **180 to 375** | cited | AN-DC: whole-home deep clean typically 180 to 375, average 260. |
| cleaner | SEVERE | **220 to 540** | cited | HCP-CL: move-out deep clean 220 to 400. TT-MO: up to 541 for larger homes. AN-MO: normal range 120 to 420. |
| handyman | MINOR | **60 to 250** | cited | HA-HM and AT-HM: small job, one to two hours, 60 to 250. |
| handyman | MODERATE | **250 to 500** | cited | AT-HM: medium job 250 to 500. Bob Vila says 150 to 300, so the guides differ. |
| handyman | SEVERE | **300 to 1,000** | cited | BV-HM: large job 300 to 1,000. |

20 cells have a range, 4 are `null`.

Note that adjacent severities overlap in some trades (cleaner, plumber MINOR and MODERATE). That is what the sources say; do not "tidy" the numbers to make them stack.

### 2.3 Metro variation and a regional multiplier

Recommendation: **no multiplier.** Label the estimate "US national typical range; prices in large metros are often higher" and rely on the landlord's own price list as the localisation mechanism, which the app already prefers.

Why:

- The spread is not a tidy percentage. Inch Calculator (IC-PL, read directly) puts a plumber's service call at $150 to $200 in low-labour-rate areas and "around $800 or more" in large cities. That is a fourfold difference, far beyond a 1.1 or 1.3 factor.
- The free official index measures the wrong thing. The BEA regional price parities put the San Francisco and New York metros at roughly 116 and 113 against a US average of 100 (https://apps.bea.gov/scb/infographics/2026/0526-rpp.pdf), but that is all consumer prices, not trade labour. Applying it would understate the real gap and still be a number the app made up for this purpose.
- The index that does measure it is not usable. The RSMeans City Cost Index (https://www.gordian.com/resources/city-cost-index/) is a paid commercial-construction product; Gordian's own example puts New York City at 129.1. It is licensed data and does not cover small residential repairs.
- Angi confirms the direction without giving a factor: plumbers "charge more ... in areas with a higher cost of living" (AN-PL).

Multiplying a cited range by an uncited factor produces an uncited number. That breaks the "prices are never invented" rule one step removed.

---

## 3. Security-deposit return rules

### 3.1 USA: the ten most populous states

Verification: **P** = statute text read or quoted from an official site this session. **S** = official-adjacent or secondary summary; the statute citation is correct to my knowledge but I did not read the official text today. Every row should be re-checked against the linked source before any of it reaches a user.

| State | Deadline | Runs from | Deposit cap | Normal wear and tear deductible? | Source | Ver. |
|---|---|---|---|---|---|---|
| California | 21 days: itemised statement plus balance | Tenant vacates | 1 month's rent since 1 Jul 2024 (AB 12). Small landlords (a natural person or family LLC owning at most 2 properties with at most 4 units) may take 2 months | No | Cal. Civ. Code 1950.5; AG guide https://www.oag.ca.gov/system/files/media/Know-Your-Rights-Security-Deposits-English.pdf ; text https://california.public.law/codes/civil_code_section_1950.5 | S |
| Texas | 30 days: refund, with itemised list of deductions | Tenant surrenders the premises; no duty until the tenant gives a written forwarding address (92.107) | None | No (92.104(b)) | Tex. Prop. Code 92.103, 92.104, 92.107; Texas State Law Library https://guides.sll.texas.gov/landlord-tenant-law/security-deposit-refunds | S |
| Florida | 15 days to return if no claim; 30 days to send written notice of a claim; tenant then has 15 days to object | Tenant vacates on termination of the lease | None | 83.49 does not use the phrase; I did not confirm a statutory rule | Fla. Stat. 83.49(3), https://www.flsenate.gov/Laws/Statutes/2025/83.49 | P |
| New York | 14 days: itemised statement plus balance | Tenant vacates | 1 month's rent | No ("may not retain any amount ... for ordinary wear and tear") | N.Y. Gen. Oblig. Law 7-108(1-a), https://www.nysenate.gov/legislation/laws/GOB/7-108 | P |
| Pennsylvania | 30 days: written list of damages plus balance | Termination of the lease or surrender and acceptance, whichever is first; tenant must give a forwarding address in writing | 2 months' rent in the first year, 1 month after | Not explicit in the statute as far as I could confirm | 68 P.S. 250.511a, 250.512, https://codes.findlaw.com/pa/title-68-ps-real-and-personal-property/pa-st-sect-68-250-511a.html | S |
| Illinois | 30 days for the itemised statement; 45 days to return the deposit | Tenant vacates | None statewide | Not confirmed in the Act's text | Security Deposit Return Act, 765 ILCS 710/1, https://www.ilga.gov/Documents/legislation/ilcs/documents/076507100K1.htm ; AG guide https://illinoisattorneygeneral.gov/Page-Attachments/LandlordAndTenantRightsLaws.pdf | S |
| Ohio | 30 days: itemised list plus balance | Termination of the rental agreement and delivery of possession | None (interest is owed on the part above one month's rent in some tenancies) | Not explicit in 5321.16; secondary sources say no | Ohio Rev. Code 5321.16, https://codes.ohio.gov/ohio-revised-code/section-5321.16 | S |
| Georgia | 30 days | Landlord obtains possession | 2 months' rent, for leases made or renewed on or after 1 Jul 2024 (HB 404) | No | O.C.G.A. 44-7-30.1, 44-7-34, https://law.justia.com/codes/georgia/title-44/chapter-7/article-2/section-44-7-30-1 | S (cap text P via Justia) |
| North Carolina | 30 days; if the claim cannot be fixed by then, an interim accounting at 30 days and a final one within 60 days | Termination of the tenancy and delivery of possession | 2 weeks' rent (weekly tenancy), 1.5 months (month-to-month), 2 months (longer terms) | No | N.C. Gen. Stat. 42-51, 42-52, https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/ByArticle/Chapter_42/Article_6.html | S |
| Michigan | 30 days: itemised list of damages plus balance; tenant has 7 days to dispute | Termination of occupancy; tenant must give a forwarding address within 4 days | 1.5 months' rent | No, in effect (deductions limited to damage beyond normal habitation) | MCL 554.602, 554.609, 554.611, https://www.legislature.mi.gov/documents/mcl/pdf/mcl-act-348-of-1972.pdf | S |

Things the table cannot show, each of which can make a computed date wrong:

- **Illinois's Act covers only buildings of 5 or more units.** Smaller buildings have no state deadline. Chicago, Evanston (21 days), Oak Park and suburban Cook County have their own ordinances (https://www.illinoislegalaid.org/legal-information/getting-security-deposit-back).
- **New York's subdivision 1-a does not apply to rent-controlled units**, and rent-stabilised units fall under 7-107.
- **The clock starts on different events**: vacating, surrender, termination of the lease, or the landlord regaining possession. These can be different days.
- **Texas, Pennsylvania and Michigan condition the duty on a forwarding address.**
- **Laws change.** California's and Georgia's caps both date from July 2024. California also now requires move-in and move-out photographs (AB 2801, phased in from 1 Apr 2025), which is directly relevant to this product.
- **Missing the deadline is expensive for the landlord**: forfeiting the right to deduct (Florida, Michigan) or owing two or three times the amount (Pennsylvania, Illinois, Texas, Georgia).

### 3.2 India

**Model Tenancy Act, 2021 (MTA).** Section 11 caps the security deposit at two months' rent for residential premises and six months' for non-residential, and says the deposit is refunded to the tenant at the time of taking over vacant possession, after due deductions. Text: https://udd.delhi.gov.in/sites/default/files/UD/generic_multiple_files/mta_hindi_english.pdf and https://revenue.py.gov.in/downloads/notification/Model%20Tenancy%20Act.pdf . I did not read the PDF directly; the wording comes from search excerpts of those copies and matching commentary (https://www.legal500.com/intelligence/india/real-estate-and-construction/model-tenancy-act-2021).

The concept that matters: the MTA is a **model**. Land and tenancy are state subjects, so it has no force until a state enacts it. It binds no one in Karnataka.

**Karnataka status.**

- The law in force is the Karnataka Rent Act, 1999 (https://www.indiacode.nic.in/bitstream/123456789/7810/1/34_of_2001_e.pdf).
- The Karnataka Rent (Amendment) Act, 2025 (Karnataka Act 7 of 2026) was notified on 8 January 2026. It replaces criminal punishments in section 54 with civil penalties and makes the Rent Controller the adjudicating officer. Commentary from two law-firm notes says it does **not** change security-deposit limits, rent fixation or eviction grounds (https://www.mondaq.com/india/landlord-tenant-leases/1774772/changes-introduced-by-the-karnataka-rent-amendment-act-2025 ; https://www.khaitanco.com/sites/default/files/2026-04/17042026%20-%20ERGO%20-%20Karnataka%20Rent%20(Amendment)%20Act.pdf).
- Karnataka has announced several times since 2021 that it will adopt the MTA (https://www.deccanherald.com/india/karnataka/karnataka-house-owners-may-soon-be-barred-from-demanding-more-than-two-months-rent-as-advance-1006391.html). I found no enacted statute or gazette notification doing so.
- **Conflicting claims exist.** At least two blogs say a two-month cap is in force in Karnataka from January 2026 (for example https://www.propnewz.com/blog/karnataka-rent-amendment-act-2026-deposit-cap-bangalore). They cite no notification, and the law-firm notes on the same amendment contradict them. I treat the cap as **not in force**, but I did not read the Gazette text of Act 7 of 2026. This is the one item in this document I would have a Karnataka lawyer confirm.

**Karnataka practice.** Bengaluru landlords customarily take five to ten months' rent as an advance (Deccan Herald, link above). There is no statutory refund deadline that I could find; the refund date and any deductions (commonly a painting or cleaning charge) are whatever the rental agreement says. The agreement is the governing document.

### 3.3 Recommendation: is a "return by" date safe to show?

**Not as a computed fact. Show the rule as cited text instead, and show nothing for India.**

Reasoning. A date looks authoritative. To compute it correctly the app must know the right trigger event, whether a forwarding address was given, the building's unit count, the city, and that the statute has not changed since this document was written. The app knows none of those reliably. The two ways to be wrong are not symmetric: a date that is too late leads a landlord to miss a deadline that carries a forfeiture or a double or triple penalty; a date that is too early misleads a tenant into a wrongful demand. A tool that calls itself the neutral record for both sides cannot afford either.

What I recommend instead:

1. **USA, in the report:** an informational line, not a date. Example for New York: "New York state law generally requires an itemised statement and any balance within 14 days after the tenant vacates (N.Y. Gen. Oblig. Law 7-108). Local rules and exceptions may apply." Link the statute. Store a `lastVerified` date with each state's entry and hide the line for any state not verified against the official text.
2. **USA, optional later step:** a date only if the landlord enters the move-out date themselves, worded as "30 days after the move-out date you entered is 14 March 2027", next to the rule text, never as "Return by". Skip Illinois (unit-count and city dependence) and Florida (two-stage rule) in any date arithmetic.
3. **India:** no statutory line and no date. If the landlord has typed a refund date from the rental agreement, show that, labelled "As per your rental agreement".
4. **States outside the ten:** show nothing.

This costs some product polish. A hard "Return by 14 March" is a stronger feature. It is also the one feature here that could get a user sued.

**Disclaimer wording.**

Next to any deposit-rule line (US):

> General information only, not legal advice. Deposit rules vary by state and city and change over time. This summary was last checked on {lastVerified} and may not apply to your tenancy. Confirm the current rule with the statute linked above or a local attorney before relying on it.

Report footer (both countries):

> Baseline records what each party submitted and agreed. It does not decide who is right, and it is not a legal document or legal advice.

Next to every fallback estimate:

> Estimate only. Based on published typical prices ({basis}), not a quote. Actual cost depends on the fault found on inspection.

India, where a deposit refund is discussed:

> Deposit refund terms are set by your rental agreement. Baseline does not apply any statutory deadline in India.

---

## 4. Ready-to-paste constants

Changes the integrating developer must make (none made here):

- The cell type becomes `[number, number] | null`; `buildQuote` must return `null` for a `null` cell.
- Values below are **minor units** (paise, cents). The current code holds rupees and multiplies by 100 in `buildQuote`; drop that multiplication.
- `basis` strings: India `'typical Bengaluru service charge, parts extra'` for plumber, electrician, carpenter, handyman and gas technician; `'typical Bengaluru range'` for pest control and cleaner; `'typical Bengaluru AC repair range'` for appliance technician. USA: `'US national typical range'`.
- The comment on `Quote.basis` and the "labour plus parts" comment on the table are now wrong and should be updated.

```ts
type Range = [lowMinor: number, highMinor: number];

/**
 * India, Bengaluru. Paise. Researched 2026-12-20, see docs/research/price-tables.md.
 * Plumber, electrician, carpenter, handyman, gas technician: platform SERVICE CHARGE ONLY, parts extra.
 * Pest control, cleaner, appliance technician: all-in prices.
 * null = no public source; show no estimate.
 */
const TYPICAL_MINOR_IN: Record<Trade, Record<Severity, Range | null>> = {
  plumber: {
    MINOR: [10000, 45000], // cited: urbancompany.com/bangalore-plumbers (shower repair 99 .. flush tank replacement 449)
    MODERATE: [30000, 170000], // cited: same page (PVC pipeline leak 299 .. toilet replacement from 1,699)
    SEVERE: null, // no source: burst or concealed pipe is quoted on inspection
  },
  electrician: {
    MINOR: [8000, 30000], // cited: urbancompany.com/bangalore-electricians (switch 79 .. main board from 279)
    MODERATE: [30000, 110000], // derived: same page (submeter 299; internal wiring 269 per 5 m x 20 m = 1,076)
    SEVERE: null, // no source: rewiring or burnt wiring is quoted on inspection
  },
  carpenter: {
    MINOR: [9000, 30000], // cited: urbancompany.com/bangalore-carpenters-yesvantpur-... (drawer repair 89) + nobroker.in/carpentry-services-in-bangalore (sliding door repair 290)
    MODERATE: [30000, 105000], // cited: nobroker.in rate card (mesh install 344, lock install 578) + Urban Company (wardrobe assembly up to 1,049)
    SEVERE: null, // no source: new door or major joinery is mostly material
  },
  'pest control': {
    MINOR: [90000, 150000], // cited: threebestrated.in Falcon cockroach 899 + urbancompany.com/bangalore-pest-control-koramangala kitchen/bathroom 1,499
    MODERATE: [150000, 210000], // cited: Urban Company apartment cockroach treatment 1,498 (Kartik Nagar) .. 2,099 (Koramangala)
    SEVERE: [190000, 1190000], // derived: urbancompany.com/bangalore-bed-bugs-control from 1,899 + hicare.in/pest-control-service/bangalore "up to Rs. 11,900". No termite price exists.
  },
  'appliance technician': {
    MINOR: [20000, 70000], // cited: Urban Company check-up 199 (washing machine, refrigerator) .. AC minor repair 680
    MODERATE: [75000, 310000], // cited, AC only: urbancompany.com/bangalore-ac-service-repair rate card (capacitor 770 .. fan motor 3,110)
    SEVERE: [400000, 1000000], // cited, AC only: same rate card (compressor 4,020 .. 10,020)
  },
  'gas technician': {
    MINOR: [20000, 55000], // cited: urbancompany.com/bangalore-gas-stove-repair (check-up 199 .. hob steam service 549)
    MODERATE: [50000, 350000], // cited, one source, Dec 2023: hometriangle.com/blogs/gas-stove-service-repair-cost-in-bangalore
    SEVERE: null, // no source, and a gas leak is a safety call, not a quote
  },
  cleaner: {
    MINOR: [40000, 65000], // cited: urbancompany.com/bangalore-professional-bathroom-cleaning (399 per bathroom) + IndiaMART 649
    MODERATE: [80000, 235000], // cited: Urban Company 2-bathroom pack 798 .. partial home 2,348
    SEVERE: [270000, 525000], // cited: nobroker.in/home-cleaning-services-in-bangalore from 2,699 .. NoBroker forum 2BHK 5,249
  },
  handyman: {
    MINOR: [8000, 45000], // derived: union of plumber, electrician, carpenter MINOR
    MODERATE: [30000, 170000], // derived: union of plumber, electrician, carpenter MODERATE
    SEVERE: null, // no source
  },
};

/**
 * USA, national typical ranges. Cents. Researched 2026-12-20, see docs/research/price-tables.md.
 * Labour and ordinary parts. No regional multiplier: metro prices can be far higher.
 * Most sources were read as search excerpts, not full pages; spot-check before release.
 * null = no public source or sources conflict; show no estimate.
 */
const TYPICAL_MINOR_US: Record<Trade, Record<Severity, Range | null>> = {
  plumber: {
    MINOR: [10000, 30000], // cited: modernize.com/plumbing/plumbing-repair-cost (leaky faucet 100-300)
    MODERATE: [18000, 50000], // cited: angi.com/articles/plumber-cost.htm (most pay 182-501, 2026)
    SEVERE: [100000, 400000], // cited: Angi + thisoldhouse.com/plumbing/reviews/plumbing-cost (burst pipe 1,000-4,000)
  },
  electrician: {
    MINOR: [8500, 20000], // cited: angi.com/articles/how-much-does-it-cost-hire-electrician.htm (light switch 85-200)
    MODERATE: [15000, 60000], // cited: inchcalculator.com/electrical-work-cost-guide (typical 150-600)
    SEVERE: [140000, 450000], // cited: homeguide.com/costs/electrician-cost-per-hour (panel 1,400-2,800) + Inch Calculator (up to 4,500)
  },
  carpenter: {
    MINOR: [13000, 37000], // cited: homeguide.com/costs/door-repair-cost (132-372)
    MODERATE: [20000, 49000], // cited: angi.com/articles/cabinet-repair-cost.htm (200-490)
    SEVERE: null, // no source: only hourly rates are published
  },
  'pest control': {
    MINOR: [10000, 26000], // derived: homeguide.com/costs/pest-control-prices (from 100) + Angi 2026 one-time visit 108-261 seen via a secondary site
    MODERATE: [30000, 55000], // cited: homeadvisor.com/cost/environmental-safety/hire-an-insect-control-service (one-time 300-550)
    SEVERE: [150000, 500000], // cited: thisoldhouse.com/pest-control/bed-bug-exterminator-cost (whole home 1,500-5,000)
  },
  'appliance technician': {
    MINOR: [13000, 33000], // cited: thumbtack.com/p/appliance-repair-cost (129-329)
    MODERATE: [20000, 45000], // cited: match.angi.com/cost/kitchens/repair-an-appliance (refrigerator 200-330, up to 450)
    SEVERE: null, // sources conflict (Angi about 450 vs others 700-1,250)
  },
  'gas technician': {
    MINOR: [15000, 30000], // cited: homeguide.com/costs/gas-line-repair-cost (minor repair 150-300)
    MODERATE: [27000, 94000], // cited: homeadvisor.com/cost/plumbing/install-or-repair-gas-pipes (typical 272-936, 2025 data)
    SEVERE: null, // open-ended in every source, and a gas leak is a call to the utility
  },
  cleaner: {
    MINOR: [9000, 20000], // cited: angi.com/articles/deep-cleaning-house-cost.htm (1 to 2 bedroom deep clean 90-200)
    MODERATE: [18000, 37500], // cited: same (whole-home deep clean 180-375)
    SEVERE: [22000, 54000], // cited: housecallpro.com/resources/house-cleaning-prices (220-400) + thumbtack.com/p/move-out-cleaning-cost (up to 541)
  },
  handyman: {
    MINOR: [6000, 25000], // cited: homeadvisor.com/cost/handyman (small job 60-250)
    MODERATE: [25000, 50000], // cited: airtasker.com/us/costs/handyman/handyman-prices (medium job 250-500)
    SEVERE: [30000, 100000], // cited: bobvila.com/articles/handyman-costs (large job 300-1,000)
  },
};
```

---

## 5. Open questions for the manager

1. India plumbing, electrical and carpentry: accept "service charge, parts extra" (honest, low, cited) or return `null` for those trades until a parts-inclusive source exists? I recommend the first, with the basis string changed.
2. India appliance cells are AC-only. Restrict by appliance type, or relabel?
3. India pest SEVERE is ₹1,900 to ₹11,900. Useful, or too wide to show?
4. US sources marked [S] need a human spot-check in a browser. Who does it?
5. Karnataka Act 7 of 2026: get the Gazette text confirmed so the "no deposit cap in force" statement is verified, not inferred.
6. Deposit rule lines in the US report: ship the cited-text version now, or leave deposits out of the report entirely for the hackathon build?
