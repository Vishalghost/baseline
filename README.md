# Baseline

**No baseline, no deduction.**

Baseline is a web app that helps landlords and tenants avoid security-deposit disputes. Both sides work from the same dated photos of the home at move-in and move-out, and a deduction only reaches the tenant's report after the landlord has confirmed it.

It supports two markets, India (INR) and the United States (USD), each with its own prices, phone formats and emergency numbers.

> **Status: in development.** The app runs locally as a working demo. Data is stored in your browser, and the findings in the demo are sample data. The hosted backend and AI photo comparison are not connected yet. See [What works today](#what-works-today).

## Quick start

You need a recent version of Node.js (developed on Node 24).

```bash
git clone https://github.com/Vishalghost/baseline.git
cd baseline
npm install
npm run dev
```

Open the URL that Vite prints, go to **Sign in**, and pick a demo account: landlord or tenant, India or United States. No password is needed.

To see both sides at once, open the app in two tabs of the same browser and sign in as the landlord in one and the tenant in the other. Changes made in one tab appear in the other without a reload. **Reset demo data** restores the starting state.

## How it works

1. **Record.** The landlord walks through each room with a phone or laptop camera, or picks existing photos or a video. The browser samples the footage and keeps only sharp, well-lit frames that show something new.
2. **Seal.** The inspection is locked, so its frames can no longer change.
3. **Compare.** Move-in and move-out photos are shown side by side, with a slider to reveal the difference.
4. **Review.** The landlord confirms or rejects each finding and picks a price from their own price list.
5. **Report.** The tenant sees confirmed items only, and can dispute each one with a reason.

During the tenancy, the tenant can also report repairs. Keyword rules suggest the category, urgency and trade, and both sides follow the same timeline of updates and messages. Only the landlord contacts tradespeople.

Other pages:

- **Draft agreement** (landlord). Builds a draft rental agreement with a move-in record annex, for Karnataka, Maharashtra and Delhi, or California, Florida, New York, Georgia and Texas. Every clause shows where it comes from. It is a draft to review, not legal advice, and no lawyer has reviewed it.
- **Emergency** (tenant). Shows the local emergency numbers (112 in India, 911 in the United States) and the tenant's own emergency contacts.
- **Help.** Answers to common questions, and a form to contact support.
- **Contacts.** Save a service contact to your phone as a vCard, or add one directly from a repair request.

## What works today

| Area | Status |
|---|---|
| Frame selection from camera, photos or video | Working, in the browser |
| Review, report and dispute flow | Working, on sample findings |
| Repair requests, messages and service contacts | Working, synced between tabs of one browser |
| Repair triage | Working, using keyword rules |
| PostgreSQL schema with row-level security | Written in [`migrations/`](migrations), not connected to the app |
| Draft agreement, emergency and help pages | Working |
| Hosted API (Hono), sign-in, photo upload to S3 | Written in [`server/`](server), tested with fakes, not deployed |
| AWS setup scripts | Written in [`scripts/aws/`](scripts/aws), dry run by default |
| AI comparison of move-in and move-out photos | Planned |

## Design decisions

- **Sample the video, don't upload it.** Frames are chosen on the device by sharpness, brightness and how much the scene has changed. This keeps future uploads small and leaves the full video with the person who recorded it.
- **One interface between screens and data.** Every screen uses the `Api` interface in [`src/lib/api.ts`](src/lib/api.ts). The browser version enforces the same access rules the real backend must follow, so it can be swapped without rewriting screens.
- **Access rules in the database.** The schema turns on row-level security for every table, so a mistake in a screen or route should not expose another person's data.
- **People decide, not the software.** A suggested finding has no effect until the landlord confirms it, and prices come from the landlord's list.
- **Prices are never converted between countries.** Each market has its own price table, with sources in [`docs/research/price-tables.md`](docs/research/price-tables.md).

## Tech stack

React 19, TypeScript, Vite, React Router, Vitest and React Testing Library. The planned backend uses Hono on Node.js, PostgreSQL and AWS Amplify.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm test` | Run the test suite |
| `npm run typecheck` | Check types |
| `npm run lint` | Run ESLint |
| `npm run build` | Type-check and build to `dist/` |

## Project layout

```
src/capture/      camera and file capture, frame scoring and selection
src/features/     screens: inspection, compare, review, report, issues, pricing,
                  agreements, emergency, help
src/lib/          data interface, browser storage, repair triage, region rules
migrations/       PostgreSQL schema and row-level security policies
server/           backend API: routes, validation, S3 uploads, triage
scripts/aws/      AWS setup scripts (dry run unless -Apply)
tests/unit/       unit and component tests
docs/             product spec and research
```

The full product spec is in [`docs/spec.md`](docs/spec.md).

## Disclaimer

Baseline organises evidence. It does not give legal advice, and deposit rules vary by country and state. Draft agreements must be checked by a qualified person before anyone signs them.
