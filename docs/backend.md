# Baseline backend (Amplify Gen 3)

Status: written as code and scripts. **Nothing here is deployed.** The app still runs on the in-browser mock
(`src/lib/mockApi.ts`). Nothing in this repo creates a cloud resource until someone runs a script in
`scripts/aws/` with `-Apply` and types YES.

## 1. Architecture

```
 Browser (React SPA, Vite)
   |  api = mockApi            (today)
   |  api = gen3Api            (when VITE_BACKEND=gen3; src/lib/gen3Api.ts)
   |
   |-- A. Direct Data API (publishable key + the user's session, Postgres RLS decides)
   |       profiles, tenancies, price_items, contacts, support_tickets
   |
   |-- B. /api  (Hono server, same origin, session cookie)        <- everything with rules or secrets
   |       zod validation, sign-in required on EVERY route, role gate -> membership -> state
   |       |-- Postgres through service_role (bypasses RLS, so the server re-checks every access itself)
   |       |-- S3: presigned PUT / GET, HEAD at seal                  (s3 integration)
   |       `-- Bedrock: triage classification, only if TRIAGE_MODE=bedrock   (bedrock integration)
   |
   `-- C. Presigned PUT straight to S3 (photos never pass through /api; the platform caps bodies at 6 MB)

 Amplify Gen 3 environment (preview, later production)
   built-in sign-in (email + password)    replaces Cognito
   managed Postgres 17 + RLS              replaces DynamoDB
   Node adapter: static SPA + Hono /api   replaces Lambda + API Gateway
   `s3` integration (BUCKET_NAME, BUCKET_REGION)
   `bedrock` integration (BEDROCK_REGION, BEDROCK_MODEL_ID), off until TRIAGE_MODE=bedrock
```

Why two paths. Row-level security can say "a tenant may read this row", but it cannot hide one column of that
row and it cannot compute things. A tenant must never see the AI assessment, a quote, unconfirmed findings, the
landlord's price list or the fixers' phone numbers. So tables that hold any of that have **no tenant policy at
all**: findings, frames and issues are readable by their landlord only, and the tenant reaches them only through
`/api`, which strips the fields (`server/dto.ts`). Tables where RLS is enough (profiles, tenancies, contacts,
price items, support tickets) are used directly.

Source map: `migrations/*.sql` (schema + RLS), `server/` (Hono API), `src/lib/gen3Api.ts` (browser client),
`seed.sql` + `scripts/local/seed-local.ps1` (demo data), `scripts/rls-smoke.mjs` (53 isolation checks),
`scripts/aws/*.ps1` (cloud setup, not run), `tests/unit/backend/` (backend tests).

### Auth

- Email + password, `minPasswordLength` 10. Email verification is **off** (open decision, section 10).
- Role (`landlord` or `tenant`) is chosen once at sign-up, stored in `profiles`, and **cannot change**: the
  column is not in the update grant and a trigger (`profiles_lock_role`) refuses it even for the owner.
- A tenant joins a tenancy through an invite link: the landlord creates a 7-day, single-use token (only its
  SHA-256 hash is stored), the tenant signs up or in and calls `POST /api/invites/accept`.
- The browser validates the whole sign-up (email, password, name, role, country, phone) **before** `auth.signUp`, so a bad
  phone never leaves an account without a profile. Someone signed in with no profile row (a cut-short sign-up) is sent
  to a "complete your profile" form: `gen3Auth.needsProfile()` and `completeProfile()`; `signIn` throws
  `ProfileRequiredError` instead of "Sign up first".
- Every free-text field rejects NUL and other control characters (newline and tab allowed) with a 400.
- User ids are `text` in Gen 3 (not uuid), so user columns are `text` referencing `auth."user"(id)`. Entity ids are uuid.

## 2. Auth matrix

Every `/api` route requires a signed-in user with a profile (401 otherwise; 403 `NO_PROFILE` if the profile is
missing). Order of checks, always: **role (403), then membership (404 for a stranger or a malformed id, so ids
are not probeable), then state (409 when the tenancy is closed or the thing is sealed)**. Mutations also check
`Origin` against the site and require a JSON content type (CSRF).

### Direct Data API (RLS)

| Table | Landlord | Tenant | Anon |
|---|---|---|---|
| profiles | read, insert, update own (role fixed) | same | none |
| tenancies | insert; read own | read own (member) | none |
| inspections | read own tenancies | read own tenancies | none |
| price_items | CRUD own | none | none |
| contacts | CRUD own | none | none |
| support_tickets | insert + read own | insert + read own | none |
| findings, frames, issues, issue_events | read own tenancies, select only | **no access** | none |
| invites, bedrock_usage, bedrock_usage_global | none (server only) | none | none |

### `/api` routes

| Route | Landlord | Tenant | Notes |
|---|---|---|---|
| `POST /tenancies` | yes | no | creates both inspections; undone if the second insert fails |
| `GET /tenancies/:id/home-contacts` | members | members | tenant gets the landlord, never fixers |
| `POST /tenancies/:id/invites` | yes | no | token shown once |
| `POST /invites/accept` | no | yes | single-use claim, released on failure |
| `POST /tenancies/:id/inspections` | yes | no | landlord only (the mock allows the same) |
| `POST /uploads/presign` | frames, recorder only | issue photo, own tenancy | `size` REQUIRED (whole bytes, max 5 MiB) and signed as Content-Length; key `t/<tenancy>/...`, 300 s, jpeg/png/webp, write-once. Frames: 60 per request, 120 URLs per inspection. Issue photos: 6 not yet attached per tenancy (an abandoned one stops counting when its URL has expired, 6 minutes), 30 per person per day (429); both claimed atomically in SQL (`claim_issue_photo`) |
| `POST /inspections/:id/seal` | recorder | no | HEADs every object. Anything missing is a 409 ("N of M frames have not finished uploading") and changes nothing; `allowPartial: true` is the only way to drop them. More than 60 stored objects (possible, because 120 URLs may be issued) is a 409 unless `allowPartial: true`, which keeps the first 60 and discards the rest. At most 60 frames are sealed |
| `GET /photos/:id` | frames; issue photos once attached | own issue photos | short-lived GET URL |
| `GET /tenancies/:id/report` | all items | confirmed items only | AI original shown only on disputed items |
| `POST /tenancies/:id/report/issue` | yes | no | |
| `GET /tenancies/:id/findings` | yes | no | |
| `POST /findings/:id/price-item`, `/confirm`, `/reject` | yes | no | amount comes from the price list only; one guarded statement, frozen by a trigger once the report is issued (409) |
| `POST /findings/:id/dispute` | no | yes | confirmed items only |
| `POST /tenancies/:id/issues` | no | yes | triage runs; tenant sees no assessment and no model text |
| `GET /issues`, `GET /issues/:id`, `GET /issues/unread-count` | own tenancies | own tenancies | assessment stripped for tenants |
| `POST /issues/:id/status` | yes | no | forward-only |
| `POST /issues/:id/messages`, `/read` | members | members | |
| `POST /issues/:id/triage` | yes | no | re-run; counts against the Bedrock caps; never replaces a stored AI result with a rules fallback (response carries a `note`) |

Enforced by `tests/unit/backend/routes.test.ts` (every route returns 401 signed out, wrong-role 403, stranger 404)
and, against a real Postgres with RLS, by `scripts/rls-smoke.mjs`.

## 3. Triage and Bedrock

`TRIAGE_MODE` is `rules` by default: free, deterministic (`src/lib/triage.ts`), and **no Bedrock client is ever
constructed**. With `TRIAGE_MODE=bedrock` (and the integration connected):

1. the caps are claimed in one database transaction: the per-user daily cap (`BEDROCK_DAILY_CAP`, default 20) and a
   global daily cap across all users (`BEDROCK_GLOBAL_DAILY_CAP`, default 200). A cap of 0 means never; a refused
   call counts for nobody;
2. one model call, 15 s timeout, 500 output tokens, temperature 0;
3. the reply is parsed with a strict zod schema that has **no price field**; an extra key such as `price` or `quote`
   fails the parse;
4. the quote is always computed server-side from the landlord's price list **in the tenancy's currency** (an INR item
   never prices a USD tenancy), else the cited per-country table;
5. the model can only raise urgency and severity above what the rules found; a gas hazard keeps the gas technician;
6. the model's free text is display-only and for the landlord only: links, emails, phone numbers and money are stripped
   and each field is prefixed `AI note:`. Stripping is deliberately aggressive: any word.tld token (with or without a
   path), anything containing `@`, phone numbers and amounts go. **A tenant never receives model-written text**: their
   `summary` is built by the server from the category and urgency, and the assessment is removed;
7. any failure (cap, timeout, bad JSON, error) returns the rules result. A report is never lost, and a re-run never
   downgrades: if the issue already holds an AI result and the new run would only be the rules fallback, the stored result
   is kept and the response says so.

The prompt carries only the tenant's text and the country: no ids, emails, phones or prices.

## 4. Photos

Presigned PUT straight to S3 (bodies over 6 MB cannot go through `/api`). Keys are built by the server under
`t/<tenancy>/frames/<inspection>/<id>.<ext>` or `t/<tenancy>/issues/<id>.<ext>`; the client never names a key.

What is signed into every URL: the content type, the **exact Content-Length** (`size` is required and at most 5 MiB, so
S3 itself refuses any other length), and `If-None-Match: *` (write-once: sealed evidence cannot be overwritten). The
client must send exactly the headers returned with the URL, and the bucket's CORS must allow them (`s3-bucket.ps1`
does). The browser does this with `gen3Api.putToSignedUrl`; `requestUploadUrls` returns the `headers`, and
`sealInspection` takes `allowPartial`. The capture screen must use `putToSignedUrl` when it is wired to this backend.
The S3 client uses `requestChecksumCalculation: WHEN_REQUIRED`, otherwise the SDK bakes the CRC32 of an empty body into
the URL and S3 rejects every real upload.

Sealing: every frame is HEADed. An object over its limit is deleted from the bucket and counts as missing. If any frame
is missing the seal is a **409 and changes nothing** (rows and `requested_frames` stay, the same URLs keep working until
they expire), so the client can simply retry. Only `allowPartial: true` drops the missing frames. At most 60 frames are
sealed, but up to 120 URLs may be requested per inspection so a lost upload can be re-requested; a seal is therefore
possible for every state the server allowed (extra objects are discarded with `allowPartial`).

**Open decision: the frame size is not known when the URLs are requested.** Capture asks for URLs before the frames are
encoded, and an exact signed Content-Length needs the real size. `gen3Api.requestUploadUrls` accepts an optional `size`
and otherwise declares 5 MiB, which a real frame will not match. Either request each URL after the frame is encoded, or
switch frames to a presigned POST with `content-length-range`. Issue photos are fine: the browser has the Blob first.

## 5. Live updates: polling

Gen 3 has no realtime. The client polls **every 5 seconds while the page is visible** (`subscribe` and
`subscribeIssues` in `gen3Api.ts`): it also refetches when the tab becomes visible or focused and right after the
user's own change. A hidden tab polls nothing, which keeps the request count low. Two phones therefore see each
other's changes within about 5 seconds.

## 6. Cost

No prices are invented here; follow the links for current terms. "Hard stop" means the service stops rather
than bills.

| Item | What it is | Cost | Source |
|---|---|---|---|
| Amplify Basic plan: hosting, backend, database, sign-in | everything except S3 and Bedrock | $0, with hard stops | https://aws.amazon.com/amplify/pricing/ |
| S3 photo bucket | storage, requests, transfer; 60-day lifecycle caps growth | pay per use (Free Tier for new accounts) | https://aws.amazon.com/s3/pricing/ |
| Bedrock triage | per token, only when `TRIAGE_MODE=bedrock` | pay per use; capped per user per day | https://aws.amazon.com/bedrock/pricing/ |
| AWS Budgets | $1 monthly alert budget | see page (free allowance) | https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/ |
| Auth email | shared sender, 100 emails per day | $0, hard stop | Amplify pricing page |

Risks: the Basic plan pauses idle backends after about 7 days (the 6-hourly smoke test is the keep-alive; also a
100 BCU-hour monthly allowance can be reached if a backend is never idle). S3 and Bedrock are the only things that
can cost money: that is why the budget comes first and Bedrock is off by default.

## 7. Scripts, in order

All are in `scripts/aws/`, PowerShell. **None has been run.** Each one: prints what it creates and costs, runs
`aws sts get-caller-identity` and prints the account and region, is a **dry run unless you pass `-Apply`**, and with
`-Apply` still waits for you to type `YES`. Production needs a second YES. Nothing is hardcoded: the email, bucket,
region, origins and ARN are parameters.

| Order | Script | Creates | Cost |
|---|---|---|---|
| 1 | `budget.ps1 -Email -LimitUsd -Region` | a monthly budget with alerts at 80 % actual and 100 % forecast | see budgets pricing |
| 2 | `deploy-preview.ps1 -Region` | runs `npm run build`, then `aws amplifygen3 deploy` to **preview** (app, backend, database, migrations, site, `/api`) | Basic plan $0 |
| 3 | `s3-bucket.ps1 -BucketName -Region -AppOrigins` | private bucket (block public access, SSE-S3, deny non-TLS, CORS PUT incl. `If-None-Match`, 60-day lifecycle) + `s3` integration. Runs `head-bucket` first and **refuses if the bucket exists**; `-UseExistingBucket` configures it, but every existing setting (public-access block, ownership, encryption, policy, CORS, lifecycle) is printed and replaced only after you type the bucket name; only the named "no such configuration" error counts as absent, any other error aborts | S3 pay per use |
| 4 | `bedrock.ps1 -Region -ListOnly`, then `-ProfileArn <arn>` (`-EnableTriage` to switch it on) | `bedrock` integration pinned to one profile | per token, capped |
| 5 | `deploy-preview.ps1` again | picks up the new integration variables | $0 |
| - | `teardown.ps1 -Region [-BucketName]` | creates nothing; removes integrations and the bucket. The bucket must be the exact bucket of an integration connected, for this app, to exactly `-Environment` (parsed from `integration get`, compared exactly, checked read-only first); a bucket production also uses needs the production YES | stops charges |

Why this order: the budget exists before anything that can spend; the first deploy creates the app that the
integrations attach to; the bucket's CORS needs the deployed origin (pass it in `-AppOrigins`, the preview URL is
printed by the first deploy); the model needs a one-time first call in the Bedrock console before you enable it.
Never run `local reset` or `local destroy`, and never deploy to production from these scripts.

## 7b. Migrations

`migrations/*.sql`, new files only, applied in name order. `20261229100200_atomic_seal.sql` makes sealing one atomic claim: `seal_inspection` locks the inspection, refuses if it is sealed, keeps exactly the frames the server checked in S3 (removing every other row, a frame registered during the checks included) and returns the removed keys, which the server deletes from S3 only after the seal commits; `register_frames` reserves and inserts in one call; the trigger `frames_locked_after_seal` refuses any insert, update or delete of a sealed inspection's frames (cascades from deleting a tenancy still work). `20261229100300_seal_trigger_fix.sql` replaces that trigger after an independent review: it now locks the inspection row without filtering on `captured_at`, so a direct write racing a seal waits and is then refused, and it lets a delete through as a cascade when the frame's tenancy or uploader is already gone, so tenancy and account deletes also work on a dumped and restored database. `bash tests/unit/review7/atomic-seal.db.sh <postgres-image>` proves both in a throwaway container with no network (two sessions, then `pg_dump` into a new database). Verified on the local stack on 2026-12-29, along with every earlier migration and `npm run rls:smoke`. `20261229100100_photo_claim_and_freeze_fix.sql` adds `claim_issue_photo` (counts and inserts under one advisory lock, ignoring abandoned uploads whose URL expired) and relaxes the freeze trigger so deleting a price item may null `price_item_id` (label and amount stay frozen). `20261229100000_review_fixes.sql` (from the review): raises the
`requested_frames` cap to 120; adds `bedrock_usage_global` and the 3-argument `bedrock_claim_call` (cap below 1 is false
before anything is inserted; user claim is taken back if the global cap is hit); a trigger that freezes a finding once the
report is issued (only the tenant's dispute columns may still change); `update_finding_if_open` (check and update in one
statement, tenancy locked FOR SHARE); explicit `service_role` grants on every table and function `/api` uses.

## 8. Local stack (free, no AWS account)

```
# Docker must be running. Run the stack from a folder WITHOUT a deploy block, otherwise `local run` also
# starts the frontend dev server on port 5173.
aws amplifygen3 local init --type fullstack --app baseline-local     # in an empty scratch folder
# in that folder: point it at this repo's migrations (junction or copy), then
aws amplifygen3 local run                      # gateway :3001, Postgres :5432, console :54323, Mailpit :8025
aws amplifygen3 local migration apply
aws amplifygen3 local db lint --level performance
.\scripts\local\seed-local.ps1 -StackDir <that folder>      # 8 demo users + seed.sql (India and Texas)
```

- The only expected lint warnings are `no_api_grant` for `invites` and `bedrock_usage`: they are server-only on purpose.
- API server on the local stack: set `AMPLIFY_BACKEND_URL=http://localhost:3001` and
  `AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local` in `.env.local`, then `npm run dev:api` (port 8787).
- RLS smoke test: set `DEMO_PASSWORD`, `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, then
  `npm run rls:smoke`. It refuses anything that is not localhost.
- Unit tests: `npm run test:backend`. Server typecheck: `npx tsc -p tsconfig.server.json --noEmit`.
- Demo accounts use `@demo.baseline.example` addresses; the password comes from `DEMO_PASSWORD` or is printed once.

## 9. Switch-over plan (mock to Gen 3)

Done by whoever owns `src/lib/api.ts` and `vite.config.ts`; the backend work does not touch them.

1. Add to `vite.config.ts`: a `define` exposing `VITE_AMPLIFY_BACKEND_URL` and `VITE_AMPLIFY_BACKEND_PUBLISHABLE_KEY`
   from `AMPLIFY_BACKEND_URL` / `AMPLIFY_BACKEND_PUBLISHABLE_KEY`, and a dev proxy `'/api' -> http://localhost:8787`.
   Only the publishable key may reach browser code.
2. In `api.ts`: `export const api: Api = import.meta.env.VITE_BACKEND === 'gen3' ? gen3Api : mockApi`, and take
   `subscribe` from `gen3Api` under the same flag. `gen3Api.ts` imports phone helpers from `api.ts`; that is a safe
   ESM cycle as long as the flag read happens at call time.
3. Remove `src/lib/gen3Api.ts` from the `exclude` in `tsconfig.app.json` and delete `tsconfig.gen3.json`.
4. Keep `typecheck:gen3` green until then: it checks `gen3Api` against the live `Api` interface.
5. Sign-up screens call `gen3Auth.signUp/signIn/signOut/acceptInvite`; the mock's one-click demo logins keep working
   with `VITE_BACKEND` unset.

## 10. Where this deviates from the spec, and open decisions

- **User ids are text, not uuid**: Gen 3 auth ids are text. Entity ids are uuid.
- **No realtime** in Gen 3: polling every 5 s replaces subscriptions.
- **Frame size at presign time** (section 4): exact Content-Length needs the encoded size; decide between requesting URLs after encoding and a presigned POST.
- **`createInspection`'s doc comment says "landlord or tenant"**; the mock and this server allow the landlord only.
- **`vite.config.ts` needs a `define` and an `/api` proxy** (section 9); not editable from the backend task.
- **Email verification is off**: the shared sender is capped at 100 emails a day. Turn on `requireEmailVerification`
  before real users, with a custom sender.
- **60-day photo lifecycle**: confirm it is long enough for deposit disputes (evidence may be needed later).
- **Findings producer** (the job that compares move-in and move-out frames and writes findings) is not part of this
  work. Findings come from the seed or the landlord's tools today.
- **`spa_fallback` with the Node adapter's manifest** is untested until the first deploy.
- **Project references**: `tsconfig.gen3.json` (the Gen 3 adapter and the review tests, with Node types) is now part of
  `tsc -b`; `tsconfig.server.json` covers `server/` and `tests/unit/backend`. `src/` for the SPA never gets Node types.
- **Dropped Gen 2 packages** (`aws-cdk-lib`, `constructs`, `@types/aws-lambda`, `@aws-sdk/client-bedrock-runtime`) were
  removed from `package.json`; nothing used them.
