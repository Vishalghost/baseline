# Baseline: competitor overlap and UI direction

Research date: 2026-12-20. Companion to `docs/spec.md` (read its "Manager decisions" block, section 1 and section 13 first). This file answers two worries: "does this already exist?" and "why does the UI look unfinished?".

Legend: **[V]** read on the vendor's or publisher's own page today. **[S]** from a search-result summary or a third-party directory, not opened. **[N]** looked for and not found. Almost everything about competitors is vendor marketing; none of it is independently tested.

---

## 0. Short answers

1. **The technology is not new. The arrangement of the two parties is.** AI comparison of move-in and move-out photos is sold by at least eight products, and "repair cost table turns findings into deductions" is also already sold. What I did not find anywhere is a product where the tenant holds an equal account, records their own evidence, and disputes one priced line with the landlord answering on that line. The closest prior art is UK inventory software (tenant comments on report items), and it has no AI and no pricing.
2. **Do not change the idea. Change the frame.** For a "commercial potential" category, named competitors are an asset: they prove people pay. The risk is a judge filing Baseline under "another AI inspection app". Recommended frame: India-first, two-sided deposit ledger (section 3, option P2).
3. **The UI complaint is fair, and the cause is specific.** Three things produce the "unfinished prototype" feeling, in this order: evidence images are grey SVG drawings, the header has a landlord/tenant toggle, and the sign-in page says "Placeholder". The cream-and-green palette is fourth. Fixing colours alone will not fix the impression.
4. **NoBroker is a useful reference for warmth and trust signals, and the wrong reference for the core screens.** It is a listings marketplace; its primary colour is a red. In a product where red means "damage, charge", a red brand colour fights the meaning. Recommended direction: A, "Clear Ledger" (section 6).

---

## PART A. Is the idea already done?

### 1. Competitor table

"Tenant first-class" means all three: own account, own evidence, per-item dispute with a response.

#### 1.1 AI comparison of move-in vs move-out

| Product | Sold to | AI | Tenant role | Per-item tenant dispute | Price | Market | Source |
|---|---|---|---|---|---|---|---|
| **Paraspot AI** | Multifamily, single-family, student, co-living operators | Yes. "compares before-and-after scans to identify discrepancies" | Tenant performs the scan ("Empower your tenants to perform AI-guided & verified property inspections"). The report belongs to the operator | Not described | Not published; 7-day trial | US/EU (footer: Paraspot GmbH) | [V] https://www.paraspot.ai/ ; integration listing https://www.rentmanager.com/integrations/paraspot-ai/ ; a competitor blog says it is now part of AppWork [S, unconfirmed] |
| **SnapHome** | "landlords, property managers, multifamily operators, and their tenants" | Yes. Room-level comparison summary, damage categories, repair cost ranges (beta). Deliberately "no fault attribution" | Reviews, comments, signs by link; optional guided self-inspection. No tenant account described | Not described | $15 per inspection; $29 with AI | Not stated (US by context) | [V] https://snaphome.io/ |
| **PropCheckAI** | Independent landlords, renters, short-term hosts, PMs, cleaners | Yes. "AI Align" ghost overlay of the check-in image, "AI Compare" ranks frames with changes | Single-party app; either side can use it alone | No | Free; $6.99/mo (15 AI compares); $29.99/mo | Global app | [S] Capterra/GetApp listings; getapp.com returned 403 to me |
| **RentCheck** | Property managers | "AI Damage Assist" flags possible damage in photos. Limited on the Accelerate plan, unlimited "coming soon" | Tenant performs the inspection ("allows tenants to complete inspections themselves") | Not mentioned | Per door per month, three tiers; add-ons $0.20 to $0.30 per door | US | [V] https://www.getrentcheck.com/pricing |
| **delegAIte inspection agent** | Property managers | Yes. Compares to the move-in baseline, flags damage "beyond normal wear and tear" and "cross-reference[s] a repair cost table to estimate deduction amounts" | Records "tenant-noted disputes or comments" as text | No structured dispute | Membership, not published | US | [V] https://www.delegaite.co/store/tenant-move-in-and-move-out-inspection-agent |
| **Inspecti (iListing AI)** | Agents, inventory clerks | "AI compares check-in and check-out photos, recommends any actions" | Not described | Not described | Not checked | UK/global | [S] App Store listing |
| **Property Inspect "Inspect AI"** | Inventory and inspection professionals | AI-assisted report writing | Signing | Not described | Not checked | UK/global | [S] https://propertyinspect.com/move-in-move-out-inspections/ |
| **HappyCo (Joy AI)** | Large multifamily, about 500-unit minimum | Voice notes, photo labelling | Resident move-in inspection through the Moved integration | No | Sales quote | US | [S] happy.co comparison pages, Business Wire |
| **zInspector** | Property managers | "zAssistant" report writing | Tenant-facing guided inspection mode with signatures | No | Free tier; about $22 per user or from $60/mo | US | [S] Capterra, zinspector.com |
| **RentProof AI, UnitCheck AI, Tracker** | Mixed, mostly single-party | Paid AI issue detection | Single-party | No | App-store pricing | US | [S] App Store listings (also in spec section 13) |

#### 1.2 Inspection tools without AI but with tenant participation

| Product | Sold to | Tenant role | Per-item dispute | Price | Market | Source |
|---|---|---|---|---|---|---|
| **InventoryBase** | Inventory clerks, letting agents | "Enable tenants to comment on reports and add supplementary photos"; landlords and tenants can "add their own comments and supporting evidence to manage potential disputes"; remote signature | **Closest thing found.** Free-text comment per item; no priced line, no landlord response state | Per report, set by the clerk | UK | [V] https://inventorybase.co.uk/features/ |
| **Inventory Hive** | Agents, landlords (NRLA partner) | Audit trail of tenant comments and photos from inventory to check-out; digital sign-off | Comments, as above | Not checked | UK | [S] https://inventoryhive.co.uk/ , NRLA listing |
| **No Letting Go (DigiSign)** | Agents via a clerk network | Tenant comments and signs inside a window; silence is deemed acceptance; the clerk decides whether to accept comments | The clerk rules, not the two parties | Service fee | UK | [S] nolettinggo.co.uk |
| **TurboTenant condition reports** | Small landlords | Landlord sends a report for the tenant to complete with photos and e-sign; landlord approves | No | Free | US | [S] https://www.turbotenant.com/condition-reports/ and support articles |
| **Zillow Rental Manager** | Small landlords | "Property Condition Report" feature | No | Bundled | US | [S] zillow.com/rental-manager resources |
| **DoneTrace** | Landlords, PMs, inspectors | Tenant can "review and sign the completed move-out report from their phone, no account required" | No | Free plan with unlimited move-outs; paid tiers | US | [V] https://www.donetrace.com/move-out-inspection |
| **Imfuna, SnapInspect, DoorLoop inspections** | PMs | Sign-off | No | Subscription (SnapInspect about $29/mo [S]) | US/UK/ANZ | [S] |
| **Avail, RentRedi** | Small landlords | Checklist articles only; no dedicated feature surfaced | n/a | n/a | US | [N] |

#### 1.3 Tenant-only proof apps

MoveProof, MoveSnap (ghost overlay of the move-in photo; paid dispute evidence bundle), DepositGuard (dispute letter templates, 50-state rights info), ProofMi (notarised capture, pitched to both sides), Rentproof ($1.99 to $4.99), RentProof (Android, SHA-256 photo verification), TenantInspect, TenantDesk, Tenant Trace. All single-party: one side builds a private file to use against the other. A few dollars, one-off. Mostly US. [S] App Store / Google Play listings.

Note for the spec: Baseline's P2 story US14 (ghost overlay) already ships in MoveSnap and PropCheckAI. It is a nice feature, not a differentiator.

#### 1.4 Deposit alternatives and claims processes

| Product | What it is | Relevance | Source |
|---|---|---|---|
| **Rhino, Jetty (now consolidating under Rhino), Obligo** | Surety or billing-authorisation products replacing the cash deposit. The landlord files a claim, the provider pays, then recovers from the tenant | These make the evidence problem worse, not better. NCLC's May 2026 report lists "No proof of claims or dispute resolution" as a tenant harm; an Obligo renter told the NYT "There's really no dispute process"; a class action against Jetty was filed in October 2026 (allegations only) | [S] https://www.nclc.org/resources/tenant-insecurity-how-security-deposit-alternatives-raise-tenants-costs-and-erode-their-protections/ ; insurancebusinessmag.com ; NYT via law.utexas.edu |
| **LeaseLock** | Insurance bought by the operator, no tenant recovery claimed | Not a competitor | [S] nhlp.org analysis |
| **Airbnb AirCover / Resolution Center** | Host files a request with photos and receipts within 14 days; guest has 24 hours to respond; either can involve Airbnb, which decides | The best-known consumer pattern for a two-sided damage claim. It has a referee and no baseline. Baseline has a baseline and no referee | [S] https://www.airbnb.com/help/article/1415 |
| **UK deposit schemes (TDS, DPS, mydeposits)** | Statutory free adjudication on evidence packs | Shows what "neutral" looks like when the law provides it. Adjudicators favour matched room-by-room comparisons over photo dumps, which supports the product thesis. Also shows the limit: in the UK the neutral party is a regulator, not software | [S] mydeposits.co.uk guide |

#### 1.5 India

| Player | What exists | Gap | Source |
|---|---|---|---|
| **NoBroker** | Marketplace plus services: rental agreement, packers and movers, painting, rent payment, a paid property-management service, and paid home inspection with a "digital report with images" | In its managed rentals NoBroker is the landlord's agent, not neutral. Public complaints describe exactly Baseline's problem: one tenant disputing Rs 28,115 of a Rs 60,456 move-out quotation says no move-in inspection evidence was produced. Its blog advises date-stamped move-in photos but I found no two-sided tool. NoBroker Hood is society (gated-community) management, unrelated | [V] homepage; [S] nobroker.in blog and prophub pages; consumercomplaints.in (unverified individual complaints) |
| **NestAway** | Managed rentals with app | Complaints of move-out inspections done without the tenant present and of a tenant being "told to refer to the recorded video" | [S] consumercomplaints.in, Trustpilot (unverified) |
| **RentOk** | PG and rental management app for owners; move-in/move-out photos and videos with a digital checklist | Owner-side tool | [S] rentok.com blog |
| **Housing.com, MagicBricks** | Listings, rent agreements, rent payment; advice articles on joint inspection | No inspection or dispute tool surfaced | [S]/[N] |
| **Settl and other co-living operators** | Operator apps | Reported delayed deposit refunds | [S] inc42.com |
| **Small projects** | "Verified Rentals", a Devpost student project "Wapas" (video fingerprinting plus landlord WhatsApp sign-off) | Shows others have had the India idea at hackathon scale; no established company | [S]; devpost.com returned 403 to me |

Market context for India, to be re-verified before it goes in the article:
- About Rs 1.26 lakh crore is locked in rental security deposits across six metros; Mumbai-MMR Rs 41,156 crore, Bengaluru Rs 31,628 crore. The number comes from an unnamed "recent study" quoted by the CEO of RentenPe, so cite it as "reported by Business Today", not as fact. [V] https://www.businesstoday.in/personal-finance/story/rs1-26-lakh-crore-in-rental-deposits-how-verified-data-could-transform-indias-housing-market-553799-2026-09-08
- Bengaluru landlords commonly take five to ten months' rent as deposit; the Model Tenancy Act caps residential deposits at two months but binds only states that adopt it. [S] Deccan Herald; adoption count is stale (four states as of 2022).
- Deposit-deduction stories go viral there several times a year (Rs 80,396 deducted from Rs 1 lakh, July 2026; Rs 82k from Rs 1.5 lakh, June 2025). [S] businesstoday.in. Anecdotes, not rates. The spec's rule stands: no dispute-rate statistic without a source.

Not found or not checked: Inspectify, Imagin, Zenya (no results under those names), Avail and RentRedi features, PropCheckAI's own site, any Indian deposit-escrow startup.

### 2. Verdict

**Not new (stop claiming these):**

| Claim | Who already does it |
|---|---|
| AI pairs and compares move-in and move-out photos | Paraspot, SnapHome, PropCheckAI, Inspecti, delegAIte, RentCheck (partly) |
| Wear versus damage classification | delegAIte ("beyond normal wear and tear"), SnapHome (categories; it refuses to assign fault, which is a deliberate legal choice worth noting) |
| Price table turns findings into deduction amounts | delegAIte (repair cost table), SnapHome (national cost ranges) |
| Tenant does the walkthrough on their phone | Paraspot, RentCheck, zInspector, TurboTenant |
| Tenant can comment and sign | InventoryBase, Inventory Hive, No Letting Go, DoneTrace, SnapHome |
| Ghost overlay to match the shot | MoveSnap, PropCheckAI |
| "Reduces" or "ends deposit disputes" | Every one of them |

**New, as far as this search found:**

1. **A structured per-line dispute.** A confirmed, priced line that the tenant contests with a reason and the landlord must uphold, adjust or waive, with the total recalculated for both. Others stop at a free-text comment (UK tools) or nothing.
2. **Symmetry of evidence.** Both parties can record an inspection of the same tenancy into the same record. In every tenant-performed product (Paraspot, RentCheck) the tenant is unpaid labour for the operator's report.
3. **The fairness rule as product behaviour.** "No baseline, no suggestion", a visible reason, and the "what would change my mind" line. SnapHome avoids fault entirely; nobody else explains the call to the person being charged.
4. **Aimed at the 1-to-10-unit landlord with no install.** Mostly a go-to-market difference, shared in part with SnapHome and TurboTenant.
5. **No video file ever exists.** Real, but a technical detail; it wins "craft" points, not "innovation" points.

**Which applies: threat or asset?** Asset, with one condition. Per-door PM pricing, $15 to $29 per inspection, and $2 to $7 consumer apps are three proofs that money changes hands here. The condition is that the pitch names the competitors and states the difference in one sentence. If the demo opens with "AI detects damage", the overlap is fatal. If it opens with the tenant disputing a line the landlord just confirmed, the overlap is supporting evidence.

**The weakness nobody will say out loud, so the article should.** Neutrality is hard to sell. The landlord pays, and a landlord can buy Paraspot or SnapHome, which work for the landlord alone. Why would a landlord pay for a tool that arms the tenant? There are only three honest answers: (a) a deduction the tenant has already seen evidence for gets paid without a fight, which saves the landlord time; (b) the tenant brings the product to the landlord; (c) a third party with an interest in fairness pays, such as a managed-rental platform, a deposit scheme or an insurer. The commercial story must pick one. Section 3 does.

Why the idea should not be thrown away: the owner's instinct ("if it exists, change the idea") treats novelty as a property of the feature list. Judges and customers experience novelty as a property of the story: who is this for and what happens that never happened before. The feature list overlaps about 70 percent. The story, two people looking at one ledger, overlaps close to zero. Rebuilding from a new idea on December 20 with 45 hours left would trade a positioning problem for a delivery problem, and delivery problems lose hackathons more reliably.

### 3. Positioning options

| | P1. Keep: US, independent landlord, neutral ledger | P2. India-first two-sided deposit ledger | P3. Tenant-first | P4. Deposit escrow tie-in |
|---|---|---|---|---|
| Pitch | "Deductions both sides can see and contest" | "Bengaluru tenants hand over up to ten months' rent and get back whatever the owner decides. Baseline makes every rupee of deduction point at a before and an after." | "Your move-in proof, countersigned by your landlord" | "Deposit held until the ledger is settled" |
| Buyer | Landlord, per move-out report | First: owner or tenant, per tenancy. Later: managed-rental platforms and brokers (the NoBroker and NestAway complaints are their churn and reputation problem) | Tenant, a few dollars | Both, a percentage |
| Overlap | Highest. Paraspot, SnapHome, RentCheck, TurboTenant are all here | Lowest. No two-sided or AI tool found; incumbents are the accused party | High. Ten or more tenant proof apps at $2 to $5 | Rhino, Obligo, Jetty territory, with lawsuits |
| Storytelling (25%) | Generic personas (Dana, Marcus) | Strongest if the owner lives in this market: first-person, specific, large numbers, viral news hooks | Sympathetic but familiar | Strong but unbuildable |
| Build cost from today | 0 | About 4 to 6 h: rupee formatting (`en-IN`, lakh grouping), personas, seed shoot in an Indian flat, Indian price-list defaults (painting, deep cleaning, key replacement), invite link shared by WhatsApp (`https://wa.me/?text=`; fits the spec's "no SES" decision), copy | About 8 to 12 h: US13 (tenant creates the tenancy) moves from P2 to P0 | Out of scope: payments are a spec non-goal, and holding deposits is regulated |
| Risks | "Another AI inspection app" (spec R10) | Judges may be less familiar with the market, so the article needs two sentences of context. Photos of Indian homes are processed in US Regions through the `us.` Bedrock profile: disclose it. "Painting charges" are often a lease term rather than damage, so the wear rubric needs an India note. Statistics are soft | Tenants pay little; a landlord can simply ignore the invite; neutrality claim weakens | Legal and scope |

**Recommendation: P2, built on top of P1's product.** Nothing in the data model, pipeline or authorization changes. It answers "who pays?" better (a platform accused in public of unfair deductions has a reason to buy neutrality; so does a tenant with ten months' rent at stake). It moves Baseline out of the densest part of the competitor map. And it converts the owner's own NoBroker reference from a UI mood board into the market thesis.

Costs and caveats the manager should weigh:
- It overrides "Market currently: US generic". Decide by December 23, because it changes the seed shoot (spec Q5) and all UI copy.
- Do not hard-code Indian law. Keep the spec non-goal: generic rubric, disclaimer, no statute names.
- Keep currency a per-tenancy setting (`currency: 'INR' | 'USD'`, integer minor units as already specified) so the US story is one seed file away. That is a small design decision now that avoids a rewrite later.
- If the manager stays with P1, the fallback is to sharpen P1 exactly as spec section 13 says and add the competitor names to the article.

Borrow from P3 regardless: let the tenant record the move-in inspection first in the demo narrative. "The tenant created the baseline the landlord later relied on" is the clearest proof of symmetry, and it is already supported by US3.

---

## PART B. UI

### 4. What is actually wrong with the current UI

Grounded in `src/styles/tokens.css`, `src/styles/global.css`, `src/components/*`, `src/features/*`.

| # | Cause | Where | Why it reads as unfinished |
|---|---|---|---|
| 1 | Evidence is drawn, not photographed | `src/components/SceneImage.tsx` renders flat grey-beige SVG rectangles for "wall", "floor", "counter" | The product is about photographs. The most important component on the two most important screens shows placeholders. No palette survives this |
| 2 | A role toggle sits in the global header | `src/components/RoleSwitch.tsx`, mounted in `AppLayout.tsx`, labelled "Demo role" | Real products do not let you become the other party from the nav bar. It also contradicts the pitch: a neutral ledger whose header says anyone can be anyone |
| 3 | Sign-in admits it is fake | `src/features/auth/SignIn.tsx`: "Placeholder: real sign-in arrives with the backend" and "Sign-in is not connected yet." | Stated in the UI itself |
| 4 | Low-chroma palette with one hue | `tokens.css`: paper `#f6f2e8`, brand `#1f3a34`, accent `#0d6b5c`. Every surface is cream, every action is dark green | Technically accessible (accent on paper is 5.7:1) and emotionally flat. There is no second colour to carry meaning, so landlord, tenant, AI and money all look the same |
| 5 | Skeuomorphic ledger details | `.ledger` ruled-paper gradient, `4px double` header border, `3px double` total rule, system serif headings (`Iowan Old Style`, Palatino, Georgia) | A period costume. It also renders differently on every OS because the serif is a system fallback stack, which is a craft problem on Windows and Android |
| 6 | No icons, no imagery, no identity | No icon dependency in `package.json`; landing "How it works" is three text cards; brand is a text word | The owner's "no image-based icons". Nothing to scan |
| 7 | Uniform weight | Every `.card` has the same `border-left: 4px solid var(--brand)`; every button is a 2px outlined box; radius 6px everywhere | "Clunky": no hierarchy between a tenancy, a finding and a how-it-works step |
| 8 | Dead ends | "New tenancy" button has no handler (`Dashboard.tsx`) | Judges click everything |

What is good and must be kept: 44px touch targets, focus management on route change, skip link, `prefers-reduced-motion`, tabular numerals for money, AA contrast, token-driven CSS. A redesign is a token swap plus about six components, not a rewrite.

Disagreement with the brief, stated plainly: the owner listed colours first. I would fix causes 1 to 3 first. With real photographs, real sign-in and no toggle, the current palette would look like a deliberate (if dull) choice. With a new palette and the same SVG placeholders, it will still look like a prototype.

### 5. Reference study

#### 5.1 NoBroker (web, read from the live homepage on 2026-12-20)

Measured from the page source [V]:
- `theme-color` is `#fd3752` (a pink-leaning red). It is the most frequent chromatic colour in the markup.
- Secondary is a teal, `#009587` (with `#008276` and `#209586` as states).
- Text is dark grey `#464646` and `#363636`, not black; muted text `#787676`.
- Surfaces and dividers are a ladder of near-white greys: `#fafafa`, `#f3f3f3`, `#e8e8e8`, `#e2e2e2`.
- A warm cream highlight `#ffefd9` for promotional tiles; a link blue `#0071f3`.
- Typeface: Source Sans Pro, self-hosted, one family for everything.
- Radii: 4 and 8px for controls, 12 to 20px for tiles and pills.

Accessibility note: white text on `#fd3752` is 3.6:1 and on `#009587` is 3.7:1. Both fail WCAG AA for normal-size text. This is a reason not to lift the colours even if it were allowed.

Structure and patterns [V]:
- One job above the fold: a search box with tabs (Buy / Rent / Commercial) and a city chip. Headline is a claim, not a description.
- Service tiles: a grid of small illustrated icons with two-word labels (Rental Agreement, Packers and Movers, Painting and Cleaning, Pay Rent). This is the "image-based icon" look the owner is asking for.
- Trust counters in the local number system: "Rs 130 cr+ brokerage saved monthly", "30 Lakh+ customers connected monthly".
- "Why use" cards with one icon and one promise each; star-rated testimonials; app-store badges; a very long SEO footer.
- Sign-in is phone number plus OTP [E, from experience with the product; not re-verified today].

Principles worth taking:
1. One loud accent on a neutral grey ladder. Colour is spent on actions, not on surfaces.
2. Every feature gets a small picture and two words. Scannable before readable.
3. Trust is shown as numbers and named promises, near the first action.
4. One humanist sans throughout; weight, not typeface, carries hierarchy.
5. Mobile-first tiles that become a grid on desktop.

Do not take: the red and teal pairing, the logo, the tile artwork, the homepage layout, or the density. NoBroker's page is a marketplace funnel with promotional banners; Baseline has one job per screen and no listings. And see section 0 point 4 on red.

#### 5.2 Other references (principles only)

| Reference | Principle to extract | Applies to |
|---|---|---|
| **Airbnb** listing and Resolution Center | Photography is the interface: large images, rounded 12 to 16px corners, almost no chrome around them. Claims are a thread between two named people with a visible deadline | EvidencePair, dispute thread |
| **Wise, Mercury** (fintech trust) | Show the full breakdown before commitment; a status timeline with timestamps and plain-language stage names; no jargon ("Transfer complete", not "Funds disbursed") [S: raw.studio, 925studios, Mind the Product; practitioner blogs, not studies] | Report total, deposit summary, tenancy timeline, job progress |
| **RentCheck** resident flow | Guided, resumable, room by room, progress saved; per-item rating then photo [S: help.getrentcheck.com resident guide]. Also a warning: one Trustpilot reviewer calls the tenant experience "humiliating and debasing". A tool the tenant is made to use for the landlord's benefit feels that way | Capture flow; tone of tenant-facing copy |
| **Zillow Rental Manager** | Calm blue-on-white utility styling for landlords who are not professionals; big primary button, one per screen | Landlord dashboard |
| **SnapHome** | Neutral AI wording: "Review recommended" rather than "damage found" [V] | Finding verdict labels |
| **UK inventory reports** | Item-level audit trail: who said what, when, on which line | Finding history |

### 6. Two design directions

Shared decisions for both (these fix causes 1 to 3 and 8, and are independent of taste):

- **Real photographs** from the seed shoot replace `SceneImage`. Until the shoot happens, use the owner's own phone photos of any room; never ship drawn placeholders.
- **Remove the header role toggle.** Role is derived from the signed-in user and the tenancy (the spec already says so in 6.4). The header shows an identity chip instead: avatar initial, name, and a role tag for the tenancy in view ("Landlord of Flat 3B").
- **Demo switching becomes a labelled demo bar**, not navigation: a slim strip under the header, visible only in a demo sandbox: "Demo sandbox. You are viewing as Dana (landlord). [See what Marcus sees]". This keeps spec US10's "switch side" control, which is the best ten seconds of the video, while making it obviously a demo affordance rather than an unfinished feature.
- **Sign-in is real** (Cognito on the Gen 2 path, Amplify-managed auth on the Gen 3 path; this is the M0 spike's decision, not a UI one) and carries **two demo account cards** above the form.
- **Role colour is semantic and constant**: landlord and tenant each own a hue used for avatar rings, "recorded by" tags and thread bubbles. It is never the only signal; a text label always accompanies it.
- **Verdict colour is separate from role colour**: red-family only for "new damage" and money owed; amber for "normal wear" and "not comparable"; green for "no change", "waived", "refund".
- **Self-host fonts** as WOFF2 (for example through Fontsource packages) with `font-display: swap`, two families at most, variable files. No runtime call to Google Fonts: it costs a third-party request and leaks visitor IPs.
- Keep every accessibility behaviour listed in section 4.

Contrast figures below were computed with the WCAG 2.x formula for this document.

---

#### Direction A: "Clear Ledger" (fintech trust)

The feeling: a statement from a bank you trust. Cool, bright, exact. The photographs supply the warmth.

**Palette**

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--bg` | `#F6F8FB` | page | |
| `--surface` | `#FFFFFF` | cards | |
| `--ink` | `#0F1B2D` | text | 16.3:1 on bg |
| `--ink-soft` | `#4B5B73` | secondary text | 6.5:1 on bg, 6.9:1 on surface |
| `--border` | `#E2E7EF` | card and divider lines (decorative) | |
| `--border-strong` | `#8A96A8` | input borders | 3.0:1 on surface, at the AA limit for UI components; darken one step if a checker disagrees |
| `--primary` | `#2347E0` | buttons, links, progress | white on it 6.9:1; as text on bg 6.5:1 |
| `--primary-tint` | `#E8EDFF` | selected chips, icon tiles | primary on tint 5.9:1 |
| `--landlord` / tint | `#6D28D9` / `#EFE9FF` | landlord tags, avatar ring | white on it 7.1:1; `#4C1D95` text on tint 9.3:1 |
| `--tenant` / tint | `#0F766E` / `#DDF5F1` | tenant tags, avatar ring | white on it 5.5:1; `#0B5E57` text on tint 6.7:1 |
| `--danger` / bg | `#B42318` / `#FEECEA` | new damage, amounts owed | 5.8:1 |
| `--warn` / bg | `#8A4B00` / `#FFF3D6` | normal wear, not comparable | 6.2:1 |
| `--ok` / bg | `#11703A` / `#E3F6EA` | no change, waived, refund | 5.5:1 |

Dark mode: keep the token names, invert the ladder (`#0B1220` bg, `#131C2E` surface, `#E8EDF5` ink, primary lightened to about `#8FA6FF`). Ship it only if time allows; a half-tested dark mode is worse than none, so otherwise remove the current `prefers-color-scheme` block.

**Type**: Plus Jakarta Sans (600 to 800) for headings and numbers in hero positions; Inter (400 to 600) for body and UI, with `font-variant-numeric: tabular-nums` for all money. Both are open-source families on Google Fonts under the SIL Open Font License [E; confirm the licence file when adding the package]. Drop the monospace for amounts: tabular Inter reads as "statement", mono reads as "terminal".

**Icons**: Lucide (`lucide-react`), ISC licence, free for commercial use [S: https://lucide.dev/license]. 1.75px stroke, 20px in UI. To answer "no image-based icons" without commissioning artwork, place each feature icon in a 40 to 48px rounded-square tile filled with a tint (primary, landlord or tenant tint) with the icon in the matching strong colour. Suggested mapping: `Video` record, `ScanSearch` compare, `Scale` decide, `Home` tenancy, `Receipt` report, `MessageSquareWarning` dispute, `Tags` price list, `ShieldCheck` baseline sealed.

**Illustration**: none drawn. Imagery is (a) real before/after photographs, (b) one product composite on the landing page: a phone frame containing a real evidence pair with a finding card overlapping it, built in HTML/CSS so it stays sharp and themeable, (c) empty states made from a large tinted icon tile plus one sentence. This is the cheapest route to a consistent look and it cannot clash with itself.

**Shape and depth**: radius 8px controls, 12px cards, 16px images; one soft shadow (`0 1px 2px rgb(15 27 45 / 0.06), 0 8px 24px rgb(15 27 45 / 0.06)`); remove the ruled-paper gradient and all double rules. Section headers are plain; the total row is distinguished by weight and a top border.

**Key screens**

- *Landing.* Left: eyebrow "Move-in and move-out evidence for rentals", headline "No baseline, no deduction.", one sentence, then two demo cards side by side instead of two buttons: each has an avatar, a name, a role tag in the role colour and one line of what you will see ("Review 6 AI findings and issue the report" / "See what you are being charged for and dispute a line"). Right: the product composite. Below: a three-step strip with icon tiles (Record, Compare, Decide); a "Both sides see the same thing" split panel showing the same finding as landlord and as tenant; a trust row of facts that are true on day one ("No video leaves your phone", "A person confirms every charge", "Photos deleted after 60 days"), not invented user counts.
- *Sign-in.* Centred 400px card. At the top, "Try a demo account" with the two cards (Dana, landlord; Marcus, tenant), one click each. A divider "or sign in". Email and password with show-password, a single primary button, "Create account" link, real inline errors. If arriving from an invite link, a banner above the card: "You are joining Flat 3B as tenant, invited by Dana". Footer line: the disclaimer and privacy note.
- *Landlord dashboard.* Greeting line with the identity chip. A summary strip of three figures (active tenancies, reports awaiting review, open disputes). Tenancy cards: property photo thumbnail (first kept frame), nickname and address, tenant avatar and name, deposit, and a four-dot stepper (Move-in, Move-out, Review, Report) with the current step labelled. One primary action per card, named for the next step ("Review 6 findings"). A working "New tenancy" button.
- *Review.* Sticky top bar: "4 of 6 reviewed" progress, running total, "Issue report" disabled until none are left. Each finding is one card: the before/after pair large, with capture date and "recorded by" tags in role colours; a verdict chip; the AI reason in plain text with a small "AI suggestion" label and a three-step confidence meter (low, medium, high); price item select with the suggested item preselected and the amount editable; three actions with distinct weight: Confirm (primary), Edit, Reject (quiet). Confirming collapses the card to one line with a tick. "Not comparable" findings are grouped at the bottom under "No baseline: nothing can be charged here", which shows the fairness rule working.
- *Tenant report.* Header card: deposit, total deductions, refund due, as three aligned figures with the arithmetic visible. Then the list of confirmed items; each row: thumbnail pair, label, amount, status chip. Tapping a row opens the full evidence pair, the landlord's note, an expandable "Why the AI flagged this" with the reasoning and the "what would change my mind" line, and a "Dispute this item" button that opens a reason box in place. A disputed item shows a two-person thread in role colours and the outcome (upheld, adjusted to an amount, waived) with the total updating. Footer: the coverage list (areas with no move-in evidence) and the disclaimer.

**What makes it feel finished**: real photographs; a single accent that only ever means "action"; role colours that make the two-sided idea visible at a glance; numbers aligned in tabular figures; skeleton loaders shaped like the cards they replace; an empty state and an error state for every list; a favicon and wordmark; no button without a handler; no text that says "placeholder".

Pros: suits the data-dense review and report screens, which carry the product. Blue-violet-teal is neutral between the parties and keeps red free for meaning. Lowest build cost (a token swap, one icon package, six component restyles). Works for the US or India frame unchanged.
Cons: the safest look in software. Without the photographs and role colours it would be anonymous SaaS. It will not, by itself, remind anyone of NoBroker, which the owner asked for.

---

#### Direction B: "Warm Home" (consumer proptech)

The feeling: a home-services app. Warm white, a confident warm accent, friendly rounded shapes, duotone pictorial icons. Closest in spirit to the NoBroker reference.

**Palette**

| Token | Hex | Use | Contrast |
|---|---|---|---|
| `--bg` | `#FFF9F4` | page (warm white, noticeably lighter and cleaner than today's `#f6f2e8`) | |
| `--surface` | `#FFFFFF` | cards | |
| `--sand` | `#F6E9DC` | section bands, icon tiles | ink on it 14.3:1 |
| `--ink` | `#231A15` | text | 16.4:1 on bg |
| `--ink-soft` | `#63564D` | secondary text | 6.8:1 on bg |
| `--border-strong` | `#9A8B7F` | input borders | 3.3:1 on surface |
| `--primary` | `#C7402D` | buttons | white on it 5.0:1; as text on bg 4.8:1 (passes AA, with little margin) |
| `--secondary` | `#1D3557` | links, secondary buttons, headings accent | about 11.7:1 on bg |
| `--highlight` | `#FFB547` | badges, hero highlight, illustration fill | ink on it 9.7:1; never put white text on it |
| `--teal` | `#0C6B63` | tenant role, success-adjacent accents | white on it 6.4:1 |
| `--danger` / bg | `#A8261C` / `#FDE8E4` | new damage | 6.0:1 |
| `--warn` / bg | `#7A4A00` / `#FFEFCC` | normal wear | 6.6:1 |
| `--ok` / bg | `#17663A` / `#E1F3E6` | no change, refund | 6.1:1 |

Role colours here: landlord `#1D3557` (navy), tenant `#0C6B63` (teal).

**Type**: Manrope (700 to 800) for headings; Figtree (400 to 600) for body. Both open-source on Google Fonts [E; confirm licence on install]. Rounded, friendly geometry; tabular numerals on amounts.

**Icons**: Phosphor (`@phosphor-icons/react`), MIT, in the **duotone** weight for feature tiles and **regular** for inline UI [S: 1,500+ icons in six weights, all MIT]. Duotone icons at 32 to 40px on a sand or highlight-tinted circle are the nearest free equivalent of NoBroker's illustrated service tiles. Suggested: `VideoCamera`, `ImagesSquare`, `Scales`, `HouseLine`, `Receipt`, `ChatCircleDots`, `Tag`, `SealCheck`.

**Illustration**: three or four spot illustrations for landing, empty states and the invite screen. Options in order of preference: (1) compose them from oversized Phosphor duotone icons on soft sand shapes, which guarantees a match with the icon set; (2) unDraw SVGs recoloured to `--primary`, which the unDraw licence permits for commercial use without credit [S: https://undraw.co/license], accepting that unDraw's style is widely recognised and can itself read as "template".

**Shape and depth**: radius 12px controls, 20px cards, pills for chips; a warmer, larger shadow; generous padding; bottom tab bar on mobile (Home, Tenancies, Price list or Report, Account) instead of header links.

**Key screens**

- *Landing.* Full-width warm hero: headline "Get your deposit back on evidence, not on argument." (or the existing tagline), a real photograph of a flat interior with a rounded mask and a floating "Before / After" chip, two big rounded demo buttons with avatars. Under it a NoBroker-style tile row, "What Baseline does", with four duotone tiles and two-word labels (Record walkthrough, Compare photos, Itemised deductions, Dispute a line). A "Why both sides use it" two-column band, landlord reasons on navy, tenant reasons on teal. Trust band with honest facts. If the India frame is chosen: rupee examples and a "Share invite on WhatsApp" illustration.
- *Sign-in.* Split layout on desktop (illustration and three promises on a sand panel, form on white); single column on mobile. "Who are you today?" with two large demo cards carrying duotone icons (`Key` for owner, `Backpack` or `User` for tenant), then the email form. Friendly microcopy.
- *Landlord dashboard.* "Good evening, Dana" header; quick-action tiles in a 2 by 2 grid (New tenancy, Record walkthrough, Review findings, Price list) in the tile-row style; then tenancy cards with a large photo header, status pill and a progress bar with a label.
- *Review.* One finding per screen on mobile, swipe or Next/Back, with the photo pair filling the width and a bottom sheet holding verdict, reason, price item and the three actions. Progress dots at the top. Desktop shows a list on the left and the active finding on the right.
- *Tenant report.* A receipt-style card with rounded corners: deposit paid, deductions, "You get back" in large type on a highlight band. Items as tappable cards with thumbnails. Dispute opens a chat-like sheet with a friendly prompt ("Tell Dana why you disagree with this charge").

**What makes it feel finished**: cohesive duotone iconography everywhere; photography with consistent rounded masks; a bottom tab bar that behaves like an app; warm microcopy; motion on confirm and dispute (respecting reduced motion).

Pros: answers the owner's request most directly (warmth, picture icons, NoBroker-like tiles). Strong on a phone, which is where capture happens. Fits the India consumer frame emotionally.
Cons, and they are structural, not cosmetic:
1. **Hue collision.** The primary is red-family and so is "new damage". On the review and report screens a red Confirm button sits next to a red damage chip and a red amount. The eye can no longer tell "act here" from "this is bad". That is the reason a red brand works for a marketplace and not for a dispute tool. Swapping the primary to teal removes the collision but lands within a few points of today's `#0d6b5c`, the colour the owner already called disappointing.
2. **Wrong expectation.** Tile rows and a warm hero say "marketplace with many services". Baseline does one thing. Judges who see a NoBroker-shaped page will look for listings.
3. **Cost.** Bottom tab bar, bottom sheets, a swipeable review and three or four illustrations are roughly twice the front-end work of A, in a schedule the spec already calls tight (R3), and illustration quality is the easiest place for a hackathon UI to look amateur.
4. **Tone risk.** Friendly microcopy during a money dispute can read as flippant to the person being charged.

---

### 7. Recommendation

**Direction A, "Clear Ledger"**, with two things borrowed from B: the tinted icon tiles (already specified in A) so features are pictorial, and one warm real photograph in the landing composite so the first screen is not cold.

Reasons:
1. The screens that win or lose the demo are Review and Tenant report. They are tables of evidence and money. Fintech patterns were designed for exactly that; marketplace patterns were not.
2. Neutrality is the differentiator from Part A. A cool palette with two equal role colours shows it; a single warm brand colour does not.
3. Red stays reserved for meaning.
4. It is about half the work of B and reuses the existing token structure, so more of the remaining hours go to real photographs, real sign-in and the demo bar, which are the changes that actually remove the "prototype" impression.

Where I am disagreeing with the owner, so it can be overruled knowingly: the request was to take inspiration from NoBroker. I recommend taking its principles (one accent on neutral greys, a pictorial tile per feature, trust facts near the first action, one sans family, mobile-first) and not its mood. If the owner still prefers B after reading the hue-collision point, B is viable provided the primary is not red-family on the review and report screens and the swipe review is cut to a simple list.

Suggested order of work for whoever implements (each item is independently shippable):
1. Replace `SceneImage` with real photographs (blocked on the seed shoot; use interim real photos).
2. Remove `RoleSwitch` from the header; add the identity chip and the demo bar.
3. Real sign-in with two demo cards.
4. Token swap to the chosen palette and fonts; delete ruled-paper and double-rule styles.
5. Add the icon package; icon tiles on landing, dashboard, empty states.
6. Restyle `EvidencePair`, finding card, report header, tenancy card, status stepper.
7. Skeletons, empty and error states, favicon and wordmark; wire or remove every dead button.

### 8. Risks and open questions

Risks
- **Seed photographs are on the critical path for the UI**, not only for the AI golden set. No design direction rescues drawn placeholders.
- **India pivot is a manager decision with a date.** After about December 23 it starts to cost rework in copy and seed data.
- **Competitor facts are marketing claims.** Before the article names a competitor, re-open its page and quote it; several details here are [S].
- **Paraspot ownership** (AppWork) is from a competitor's blog; do not print it.
- **Font and icon licences**: Lucide ISC and Phosphor MIT were confirmed from search summaries; the four font families' licences were not opened today. Keep the licence files in the repo.
- **A dark mode that is not tested on the new palette** should be removed rather than shipped.

Open questions for the manager and owner
1. P1 (US) or P2 (India-first)? If P2: is the owner able to shoot the seed walkthrough in an Indian flat, and is rupee-only acceptable for the submission?
2. Who pays in the commercial story: the landlord per report, the tenant per tenancy, or a platform? The article needs one answer.
3. Direction A or B? If B, accept a non-red primary on review and report screens?
4. Keep or drop dark mode for the submission?
5. Is the owner's "we need to use Cognito" a hard requirement? On the Gen 3 "go" path in the manager decisions, auth is Amplify-managed rather than a Cognito pool the team configures. The UI is the same either way, but the claim in the article differs.
6. Should the demo narrative start with the tenant recording the move-in baseline (recommended in section 3)?

### 9. Sources

Competitors (AI): https://www.paraspot.ai/ ; https://www.rentmanager.com/integrations/paraspot-ai/ ; https://snaphome.io/ ; https://www.getrentcheck.com/pricing ; https://www.getrentcheck.com/automation-and-workflows ; https://www.delegaite.co/store/tenant-move-in-and-move-out-inspection-agent ; https://www.capterra.co.uk/software/1108039/PropCheckAI ; https://propertyinspect.com/move-in-move-out-inspections/ ; https://rapideyeinspections.com/blog/best-move-in-move-out-inspection-software/ (competitor-written)
Competitors (non-AI, two-party): https://inventorybase.co.uk/features/ ; https://inventorybase.co.uk/blog/signing-inventory-check-in-reports/ ; https://inventoryhive.co.uk/ ; https://www.nrla.org.uk/services/inventories/inventory-hive ; https://www.turbotenant.com/condition-reports/ ; https://www.donetrace.com/move-out-inspection ; https://happy.co/comparisons/happyco-vs-zinspector ; https://zinspector.com/features/ ; https://www.capterra.com/p/176250/zInspector/pricing/
Tenant apps: https://apps.apple.com/us/app/movesnap/id6788945488 ; https://play.google.com/store/apps/details?id=com.moveproof ; https://apps.apple.com/app/proofmi/id6756241402 ; https://apps.apple.com/app/depositproof/id6744071134 ; https://www.getrentproof.app/
Deposit alternatives and claims: https://www.nclc.org/resources/tenant-insecurity-how-security-deposit-alternatives-raise-tenants-costs-and-erode-their-protections/ ; https://www.insurancebusinessmag.com/us/news/risk-compliance-legal/insurer-jetty-hit-with-class-action-deposit-allegedly-isnt-one-592857.aspx ; https://www.airbnb.com/help/article/1415 ; https://www.hostfully.com/blog/airbnb-damage-policy/
India: https://www.nobroker.in/ ; https://www.nobroker.in/blog/security-deposit-back-from-your-landlord/ ; https://nobroker.in/prophub/property-management/property-inspection ; https://www.consumercomplaints.in/nobroker-final-settlement-after-moving-out-c3544852 ; https://www.consumercomplaints.in/nesaway-formal-complaint-regarding-unjust-charges-deposit-non-refund-and-mental-harassment-c3543302 ; https://www.businesstoday.in/personal-finance/story/rs1-26-lakh-crore-in-rental-deposits-how-verified-data-could-transform-indias-housing-market-553799-2026-09-08 ; https://www.businesstoday.in/amp/latest/trends/story/rs1-lakh-deposit-rs19604-returned-bengaluru-tenant-alleges-massive-deduction-by-landlord-542774-2026-07-14 ; https://www.deccanherald.com/india/karnataka/bengaluru/owner-tenant-practices-set-to-change-with-new-legislation-1002985 ; https://rentok.com/blogs/market-trends/how-to-get-your-security-deposit-back-the-smart-guide ; https://inc42.com/buzz/settls-tenants-allege-delay-in-security-deposit-refunds-report/
UK adjudication: https://www.mydeposits.co.uk/?p=8279
Design: NoBroker homepage source (colours, font, radii measured from markup); https://lucide.dev/license ; https://undraw.co/license ; https://help.getrentcheck.com/en/articles/6888566-resident-guide ; https://raw.studio/blog/how-wise-uses-3-transparency-first-ux-principles/ ; https://www.mindtheproduct.com/ux-that-builds-trust-what-top-fintechs-get-right/
Codebase: `src/styles/tokens.css`, `src/styles/global.css`, `src/components/AppLayout.tsx`, `src/components/RoleSwitch.tsx`, `src/components/SceneImage.tsx`, `src/components/EvidencePair.tsx`, `src/features/landing/Landing.tsx`, `src/features/auth/SignIn.tsx`, `src/features/tenancy/Dashboard.tsx`, `package.json`
