# Amplify Gen 3 for Baseline: analysis, mapping, spike plan, recommendation

Status: R&D input for the Dec 20 backend decision. Written 2026-12-20. Companion to `docs/spec.md`, which stays the source of truth for the product; this file only answers "which backend".

Legend (same as the spec): **[V]** verified today in a primary source (URL given), **[U]** unverified or third-party only, **[E]** engineering judgement, not verified today.

---

## 0. Summary

**Recommendation: go Gen 3 for auth, data and hosting, with two small self-deployed Lambda functions beside it for the things Gen 3 does not run (the 60 to 90 s job, presigning, the schedule). Conditional on the 3-hour spike in section 6 passing today. If either primary criterion is unproven at 3 h 00, fall back to the spec's Gen 2 backend plus Gen 3 Basic hosting (H2) without further debate.**

This is not "Gen 3 all-in" in the sense of "everything runs inside Amplify". That version is not buildable: Gen 3 has no functions of its own, its server compute is capped at 60 s per request, and it has no scheduler. But "Gen 3 backend + Lambda for long, scheduled or event work" is the architecture AWS's own Gen 3 guide documents, with SAM templates, so it is the platform's intended shape and not a workaround [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-server-logic.html].

Three findings that matter more than the rest:

1. **A pure Gen 3 backend fails spike criterion (a) by design.** "Max timeout per hosting compute function invocation: 60 sec. Configurable: No." [V: https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html]. The docs then say to use Lambda "for jobs that run on a schedule, react to events from other AWS services, or run for longer than a request from your website" [V: server-logic page above]. So the spike is really testing "Gen 3 data/auth + a Lambda worker", and the write-up to the user must say that plainly.
2. **Postgres RLS fits this product's authorization problem far better than Gen 2 owner rules**, and removes most of the pitfalls listed in spec section 6.1 (owner-string format, copying owner fields onto every child row, the batch rewrite in `acceptInvite`, scan-and-filter lists). Section 3 shows how.
3. **The Basic plan replaces "surprise bill" with "surprise outage", and one of the outage triggers can be pulled by anyone on the internet.** Each backend gets 100 BCU-hours a month; when they run out the backend is paused and "Amplify refuses the resume" until the 1st of the next month or a plan upgrade [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-capacity.html]. The backend URL and publishable key are public by design. A script that sends one request every four minutes keeps the database awake around the clock and would burn the month's allowance in roughly four days [E, arithmetic in section 2]. This is the top risk of going Gen 3 and it has no equivalent on the Gen 2 path.

Sources for the general picture: AWS user guide (URLs inline), a hands-on AWS Builder Center article [U as a source of platform facts: https://builder.aws.com/content/3MvaWd5QFhnBQnb0g1LGW2Pb0uv/aws-amplify-gen-3-in-practice-postgres-sign-in-and-bedrock-ai-in-one-app-and-what-changed-from-gen-2], and InfoQ's launch coverage [U: https://www.infoq.com/news/2026/12/aws-amplify-relaunch-postgres/].

Corrections to the brief's own wording, so nobody repeats them in the article:
- "Aurora Serverless Postgres": the docs say "managed PostgreSQL", "serverless PostgreSQL" and "PostgreSQL 17". The only Aurora hint is the extensions page linking to "Extensions supported for Aurora PostgreSQL 17" and an error hint naming `rds.allowed_delegated_extensions` [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-extensions.html]. Say "managed serverless Postgres"; "Aurora" is an inference [U].
- "Lambda Web Functions": I found no Amplify page using that term. An AWS Compute Blog title refers to Lambda "Event Functions" and search summaries mention "Web Functions" as a Lambda form factor, but the article body did not load [U: https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/]. Do not build on it.
- "WAF" on Basic means the Amplify-managed firewall with fixed rule sets only. Rate limiting, IP matching, CAPTCHA and any web ACL need Pro ($20/month) [V: https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html].
- Launch: announced at re:Invent, InfoQ article dated 2026-12-07 says generally available in nine Regions; one third-party post says 2026-11-30 [U]. The platform is about three weeks old.

Local machine check today (read-only): AWS CLI is now 2.44.5 at `C:\Program Files\Amazon\AWSCLIV2\aws.exe` and `aws amplifygen3` and `aws agent-toolkit` are present (the spec's "2.34.3" note is stale). It is **not on the Git Bash PATH**. Docker CLI 29.1.3 is installed but **the daemon is not running**. SAM CLI is **not installed**. `~/.claude/skills` still has no `aws-amplify`. The repo already has a backend seam, `src/lib/api.ts`, with an in-memory mock that enforces spec section 6.5; whichever backend wins plugs in behind that interface, so UI work is not blocked by this decision.

---

## 1. Feature inventory relevant to Baseline

### 1.1 Shape of the platform

One app has at most one backend: Postgres 17, managed Better Auth, and a PostgREST-compatible Data API behind one URL (`/rest`, `/auth`). Config is `amplify.jsonc` plus SQL files in `migrations/`. Every app starts with `preview` and `production` environments; each has its own backend branch (own database, own users, own publishable key). Deployments are immutable and a rollback is a pointer move that does **not** roll back the database [V: https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html, https://docs.aws.amazon.com/amplify/latest/userguide/backend-how-it-works.html, https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda-deploy.html].

"Your first `aws amplifygen3 deploy` from the CLI creates the backend. A deployment from a Git push doesn't." [V: welcome page].

### 1.2 Auth (managed Better Auth)

| Need | What Gen 3 gives | Source |
|---|---|---|
| Sign-up / sign-in | Email + password on by default; social, passkeys, email links/codes, 2FA, existing Cognito pool as a provider. Optional managed sign-in page under `<backend>/auth/ui/`. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth.html] |
| Email verification | **Off by default** (`requireEmailVerification: false`); sign-up signs the user in immediately with `emailVerified = false`. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-password.html] |
| Auth email quota | Shared sender: **100 auth emails per account per day**, across all backends. Own SMTP removes the cap. | [V: quotas page] |
| Sessions | Session lasts 7 days, extended on use. The SDK swaps it for a **15-minute JWT** per Data API call. Deployed apps run in "token mode": session in `localStorage` by default (readable by any script on the page); `sessionStorage`, `memory`, or a custom synchronous store are options. Revoked tokens stop within 30 s. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-sessions.html] |
| Roles | **None in the token.** "You can't add claims to a user's token"; keep roles in a table. This matches the spec: role is derived per tenancy. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-rls.html] |
| Invites | No invitation or organization feature is exposed. The documented "invite" is: disable sign-up, admin-create the account, user does a password reset. Not what US1/US2 need. **The spec's hashed single-use token stays**, implemented as a table with no grants plus one SQL function. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-users.html] |
| Admin user management | `createServerAdmin` from server code (SigV4, runs as `service_role`): `createUser` (no email sent, can be pre-verified), `listUsers`, `deleteUser`, `banUser`, `revokeUserSessions`. CLI: `aws amplifygen3 backend user create/list/get/edit/delete`. Browser admin methods are disabled. | [V: users page] |
| Rate limits | Per client address: 600 sign-in/sign-up requests per minute per endpoint, 100/min to email-sending endpoints. | [V: quotas page] |

User ids are `text`, not `uuid`; owner columns must be `text` or policies fail with `operator does not exist: uuid = text` [V: RLS page]. Migrations cannot put a trigger on `auth."user"` [V: users page].

### 1.3 Data, RLS, GRANTs, PostgREST

- Three database roles, chosen by the credentials on the request: `anon` (publishable key only), `authenticated` (key + user JWT), `service_role` (SigV4-signed, **bypasses RLS**, no secret key exists) [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-keys.html].
- Two gates per request: a GRANT (may this role attempt the operation on this table) and a policy (which rows). A new table has no grants; RLS is on by default for new `public` tables; a table with RLS on and no policy returns `[]` silently [V: RLS page].
- `auth.uid()` returns the caller's id. `auth.email()` and `auth.jwt()` exist; the docs warn to check `email_verified` before trusting the email [V: RLS page].
- Shared rows are a documented pattern ("Members who see each other"): read memberships through a `security definer` function in a non-public schema to avoid policy recursion [V: RLS page].
- Column visibility: "A role that can read a row through a policy can read every column of that row that the role has a grant on." Landlord and tenant are both `authenticated`, so **column grants cannot hide a column from the tenant only**. Fields with different visibility need their own table [V: RLS page; consequence is E].
- Database functions in `public` are callable at `/rest/rpc/<name>` once `execute` is granted. A `volatile` function called with POST can write [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-data-api-rpc.html]. PostgREST runs each request in one transaction, so one RPC is one atomic command [E; implied by the docs' "run in a read-only transaction" wording, confirm in the spike].
- Limits: 1,000 rows per read; statement timeout 3 s for `anon`, 8 s for `authenticated`; 500 requests/s per branch; 60 s gateway timeout [V: quotas page].
- Tooling: `aws amplifygen3 db lint --fail-on error` flags tables exposed with RLS off and unsafe views/functions; `local gen-types` emits TypeScript types [V: RLS page, https://docs.aws.amazon.com/amplify/latest/userguide/backend-local-database.html].
- **No realtime.** I found no subscribe or WebSocket API in the user guide or the SDK README, and the Builder Center article lists "no realtime subscriptions, WebSockets" as a limitation [V for absence in the pages read; U for the explicit statement]. Extension `tcn` is allowed but nothing delivers notifications to browsers.
- Extensions: 26 allowed, including `pgcrypto` and `vector`. **`pg_cron`, `dblink`, `postgres_fdw` are refused** [V: extensions page]. No in-database scheduler, no HTTP from SQL.

### 1.4 File storage

There is no storage service in Gen 3. You create an S3 bucket yourself and either connect it as an integration (gives hosting server code `s3:GetObject/PutObject/DeleteObject/ListBucket` on the whole bucket) or reach it from a Lambda with ordinary IAM. The documented access-control pattern is exactly the spec's: record the file in a table, check access by querying as the user under RLS, presign only if the query succeeds [V: https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-s3.html]. The docs example uses presigned PUT; the spec's presigned POST (for `content-length-range`) works the same from a Lambda [E]. Private bucket, CORS and the 60-day lifecycle rule are yours to define in the SAM template. S3 is billed outside the plan [V: pricing page].

### 1.5 Functions and long-running work

| Question | Answer | Source |
|---|---|---|
| Does Gen 3 have functions? | No. Two options: server code inside a framework app, or Lambda functions "that you deploy to your AWS account with their own tools, such as AWS SAM". | [V: server-logic page] |
| Server code max duration | **60 s**, 2,048 MB, 6 MB request, not configurable. All routes run in one compute function. | [V: quotas page, https://docs.aws.amazon.com/amplify/latest/userguide/ssr-supported-features.html] |
| Server code for a Vite SPA | Official adapters exist for Next.js, Nuxt, Astro, SvelteKit only. The Builder Center article uses an `@aws-amplifygen3/adapter-nodejs` with Hono for a Vite app; I did not find it in the user guide. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/frameworks.html] / [U] |
| Background work after the response | Not documented. | [U] |
| Lambda beside the backend | Documented in three pages: connect (IAM action `amplifygen3:Connect` on the branch ARN), deploy (one SAM stack per environment), schedule (EventBridge Scheduler `ScheduleV2`). The function calls the Data API with the same SDK, either as `service_role` (SigV4) or as the user (forwarded JWT). Exposed to the SPA through a function URL with `AuthType: NONE` plus token check. | [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda.html, https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda-deploy.html, https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda-schedule.html] |
| Can a job run 60 to 90 s and report progress? | In a Lambda, yes: async invoke, 15-minute limit [E], worker writes the job row as `service_role`. In Gen 3 compute alone, no. | derived |
| Progress transport | **Polling a row** through the Data API under RLS is the only built-in option. SSE from Gen 3 compute is capped at 60 s. WebSockets: none. | derived from the rows above |

The spec already decided that polling every 5 s is the correctness path and subscriptions are decoration (section 7.6). Losing AppSync subscriptions costs the "live" feel in the demo and nothing else. Poll every 2 to 3 s while a job is active to compensate.

### 1.6 Bedrock

- From a Lambda: ordinary IAM on the function's role. Everything in spec section 7.1 still applies (allow the `us.` inference-profile ARN and the foundation-model ARN in all three destination Regions).
- The Amplify Bedrock integration only covers Gen 3 hosting server code. It pins **one** model or allows **all** models; system-defined inference profiles such as `us.anthropic.<model>` are supported; it grants `InvokeModel`, `InvokeModelWithResponseStream`, `GetInferenceProfile` [V: https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-bedrock.html]. Baseline calls two models from a Lambda, so the integration is not on the critical path.
- **Trap, applies to both backends:** "A model from AWS Marketplace needs `aws-marketplace:Subscribe` on its first call, and the integration doesn't grant that permission." Call each Claude model once yourself with admin credentials before any function tries [V: same page]. A scoped Lambda role has the same gap [E].
- Bedrock is billed outside the plan [V: pricing page].

### 1.7 Scheduled jobs

None in Gen 3 and none in the database (`pg_cron` refused). The documented route is a Lambda with a `ScheduleV2` event [V: schedule page]. The GitHub Actions smoke test is the other scheduler and is independent of AWS.

### 1.8 WAF and rate limiting

Basic: always-on DDoS protection, core rule set, known bad inputs, Amazon IP reputation list, firewall request logs. **No web ACLs, no rate limiting, no IP matching, no CAPTCHA** [V: pricing page]. A Lambda function URL is not behind the Amplify firewall at all [E]. So the per-IP demo cap is application code either way: a counter row keyed by a hash of `requestContext.http.sourceIp` and the day, incremented in the same SQL function that creates the sandbox. This is what the spec already assumed ("WAF and CAPTCHA are omitted").

### 1.9 Local development

`aws amplifygen3 local init --type fullstack`, then `local run`: one Docker (or Finch) container with gateway, Postgres and auth, plus Mailpit for emails and a local console. No AWS account, no credentials, no charges. Local publishable key is `hpk_v1.local`. Commands for migrations, seed, reset, user create/delete, `db query`, `db lint`, `gen-types` [V: https://docs.aws.amazon.com/amplify/latest/userguide/backend-local.html, local-database page]. The `db` commands log in as `amplify_admin`, which bypasses RLS and cannot switch role, so **policies must be tested through the Data API with real users**, not in psql [V: RLS page]. A Lambda handler can be run locally against the local backend with plain `node` [V: backend-lambda page]. Known differences: some extensions missing locally, sort collation, token revocation timing [V].

Windows support is not stated in the pages I read [U]. Docker Desktop must be running; on this machine it is not.

### 1.10 CI/deploy and observability

- GitHub Actions with OIDC: build in CI, then `aws amplifygen3 deploy --env production --prebuilt`, which "uploads the built output and skips the service-side build" and also applies `migrations/`. Then `sam deploy` for the functions, in that order [V: https://docs.aws.amazon.com/amplify/latest/userguide/build-with-amplifygen3-github-actions.html, lambda-deploy page]. A Vite build needs the backend URL and key at build time: `aws amplifygen3 var download --env production` before `vite build`, exposed with a Vite `define` [V: password page].
- Basic allows 1 concurrent deployment and 0 custom environments [V: quotas page].
- "A deploy role reaches every backend in the account" (no resource-level permissions on backend deploy actions) [V: GitHub Actions page].
- Logs: `aws amplifygen3 logs get`, access logs and runtime logs go to CloudWatch Logs in your account, billed separately (5 GB free) [V: pricing page]. Usage: console usage page and `aws amplifygen3 app get --app <name>` shows `BCU-hours this month` and `Last used` [V: capacity page]. Lambda logs: `aws logs tail`.

---

## 2. Basic-plan limits against spec section 12 usage

Will Amplify itself stay at $0? **Yes, structurally.** Basic is $0, overage "is not available on Basic", and delivery has "no overage rate" [V: pricing page]. The question is not the bill; it is which allowance stops the site. Lambda, S3, Bedrock and CloudWatch are billed outside the plan on either backend path; with the spec's volumes Lambda and S3 stay inside their free allowances [E] and Bedrock is the $12 to $30 line already in the spec.

Assumed judging month (spec): 300 visitors, 150 demo sandboxes, 30 sign-ups, 40 analyses.

| Allowance (Basic) | Limit | Expected use | What happens at the limit | Verdict |
|---|---|---|---|---|
| CDN requests | 1 million / month | About 20k: 300 visitors x 3 visits x 15 assets, plus smoke tests [E] | "Amplify stops serving your website" until the next calendar month or an upgrade | Fine organically. A hostile loop reaches 1M in a day at 12 requests/s. No rate limiting on Basic. |
| Data transfer | 100 GB | Under 1 GB (frames go straight to S3) | Same stop | Fine |
| Compute duration + memory (includes builds) | 5 vCPU-hours, 400 GB-hours | Near zero if the SPA stays static and CI deploys `--prebuilt` [E: the docs say prebuilt skips the service-side build; that it consumes no allowance is not stated] | "Amplify blocks new builds" and server compute pauses: **you cannot ship a fix** | Fine with prebuilt deploys. Check the usage page after the first one. |
| **Backend compute** | **100 BCU-hours per backend per month, all branches of that backend together**; max 1 BCU | 60 to 80 BCU-hours worst case (below) | **Backend paused, API stops. Resume is refused** until the 1st (UTC) or a plan upgrade; then `backend resume`, "a few minutes" | **Tight, and attackable. Top risk.** |
| Database storage | 1 GiB per branch, 2 GB-months per account | A few MB (no images in Postgres) | Backend paused | Fine |
| Idle pause | 7 days with no branch "used" | Smoke test covers it | Paused; "a request doesn't resume it"; manual `backend resume` | Fine if the keep-alive really counts as use. What counts is not defined [U]. |
| Auth emails | 100 per account per day | Zero at sign-up with verification off; password resets only | Emails stop for the day | Fine with verification off. See risk R6. |
| Backends per account | 2 | 1 production app + 1 spike/dev app | Cannot create a third | Fine |
| Backend requests | 500/s per branch | Tiny | 429 | Fine |

BCU arithmetic, worst case (billed at the 1 BCU ceiling whenever awake; the backend sleeps "after your app has had no traffic for 5 minutes" and sleep is not metered [V: pricing page]):

- Visitor sessions that touch the backend: about 180 (150 sandboxes + 30 sign-ups), 8 minutes each plus the 5-minute tail = 13 min each, about 39 hours if none overlap.
- Six-hourly smoke test that signs in and clicks through: 124 runs x (2 + 5) min, about 14.5 hours.
- Janitor on its own six-hourly schedule: another 10 to 14 hours unless it is aligned with the smoke test or made lazy.
- Development and authz runs against the `preview` branch of the same app: 5 to 10 hours. **Preview and production share the one backend's 100 hours** ("each backend has its own backend compute allowance of up to 100 BCU-hours, across all of its branches") [V: pricing page].
- Total: roughly 60 to 80 of 100. If the database meters below 1 BCU under light load the real number is lower; the minimum is not documented [U]. The spike measures it.

Why this is a new class of problem: on Gen 2 every component is pay-per-request with no monthly wall, so an idle month costs nothing and a busy month costs cents. On Gen 3 Basic the database is metered by **awake time**, and anything that touches it restarts a five-minute meter. Uptime monitors, link-preview bots, a judge leaving a tab open with polling on, and a hostile script all spend the same budget. Continuous wakefulness is 720 hours a month against an allowance of 100.

Design rules that follow (adopt on the Gen 3 path):

1. The landing page and the read-only sample report make **zero** backend calls. Only clicking a demo or sign-in button touches the backend.
2. No polling unless a job is active and the tab is visible (`document.visibilityState`).
3. Janitor is lazy: `start_demo` deletes sandboxes older than 24 h before creating a new one. Keep one daily scheduled run as a backstop, at the same minute as a smoke test.
4. Do day-to-day development and the authz matrix on the **local** backend. Use a second app (`baseline-dev`) for anything that must be deployed, so its hours come out of a different backend's allowance.
5. Read `BCU-hours this month` in the smoke workflow and alert at 60 and 80.
6. Decide now what happens at 100: see open question Q-A (is upgrading to Pro at $20 during judging allowed by "built on the Amplify free tier"?).

Challenge to a manager decision: "the 6-hourly scheduled smoke test is mandatory during judging and doubles as a keep-alive". A keep-alive needs one touch per 7 days. Four backend-touching runs a day spend about 15% of the monthly backend allowance on monitoring. Cheaper and equally safe: keep the 6-hourly schedule but make three of the four runs static-only (landing page renders, assets load), and one run a day the full signed-in click-through. That is about 3.6 BCU-hours a month. If you keep four full runs, budget for it knowingly.

Hard stops that can take the site down during judging, ranked:

1. Backend BCU-hours exhausted (organic or hostile): backend dead until month end unless upgraded.
2. 1M CDN requests exceeded (hostile only): whole site dead until month end unless upgraded.
3. Seven-day idle pause if the keep-alive silently does not count as "use", or the GitHub schedule is disabled (GitHub disables scheduled workflows after 60 days without repository activity [E]).
4. Bedrock quota or model access (same on both paths; the demo path does not depend on it).
5. Account-level: credit-based free plan expiring (spec Q3), or AWS limiting Basic for abuse ("AWS can limit or prevent your use of Basic plans") [V: pricing page].
6. Compute allowance exhausted: cannot deploy a fix.
7. A deployment to a paused backend "stops at once" [V: capacity page], so fixes are blocked exactly when the backend is down.

Billing months are calendar months [V: pricing page]. Judging runs Jan 18 to Feb 26, so January's allowance also carries the last weeks of development. Stop touching the production app's preview branch after Jan 15.

---

## 3. Mapping: spec component to Gen 3 equivalent

| Spec component (Gen 2) | Gen 3 equivalent | Gap or change |
|---|---|---|
| Cognito user pool, `sub::username` owner strings | Better Auth users in `auth."user"`, `text` id, `auth.uid()` in policies | Owner-format pitfall disappears. No email verification by default. Sessions in browser storage. |
| AppSync + DynamoDB models with `ownerDefinedIn` read rules; `landlordId`/`tenantId` copied onto every child row | Postgres tables + RLS. Membership lives **only on `tenancies`**; child tables use `tenancy_id in (select private.my_tenancy_ids())` | Simpler and stronger. `acceptInvite` becomes one `UPDATE` of one row instead of a batch rewrite of every Inspection and Frame. Lists are indexed queries, not scans. |
| `Finding.tenantId` null until issue (visibility trick) | Policy: tenant can select a finding only where `status = 'CONFIRMED'` and the tenancy's report is `ISSUED` | The rule is now written as the rule, not encoded as a null. |
| Tenant sees AI reasoning only on disputed items (manager decision) | Separate table `finding_ai` (reason, confidence, suggested item) with its own policy: landlord always; tenant only where a dispute exists on that finding | Needed because column grants cannot differ between two `authenticated` users. |
| `commands` Lambda: createTenancy, acceptInvite, createInspection, sealInspection, reviewFinding, issueReport, openDispute, respondDispute | **SQL functions in `public`, `security definer`, each checking `auth.uid()` and state, called with `backend.rpc()`**. No write grants on tenancy-scoped tables. | No Lambda for these. Each call is one transaction, so invariants ("no finding left SUGGESTED", "invite unused") are checked and applied atomically. Cost: business rules in PL/pgSQL, which agents write less fluently than TypeScript and which Vitest reaches only through the API. `security definer` is a sharp tool: every function must check the caller itself. |
| `commands` Lambda: requestUploadUrls, getFrameUrls | Lambda `api` behind a function URL. It forwards the caller's JWT, calls an RPC as the user (membership and state check under RLS), then presigns POST/GET | Same design as the docs' S3 pattern. Function URL is public: validate the token on every request. |
| `startAnalysis` + `analyze` Lambda (async invoke, 5 min timeout, retries 0) | `api` Lambda calls `start_analysis` RPC as the user (landlord check, quota counters, job row insert in one transaction), then invokes `worker` Lambda with `InvocationType: Event`. Worker uses a `service_role` client to update `analysis_jobs` and insert findings | Unchanged in substance. Bedrock IAM stays on the worker's own role. |
| Progress via AppSync subscription + 5 s polling | Polling `analysis_jobs` under RLS every 2 to 3 s | No push channel. Spec already treats polling as the correctness path. |
| `Quota` model with DynamoDB conditional counters | `quotas` table, no grants; `update ... set count = count + 1 where scope = $1 and count < cap returning` inside the same function as the action | Atomic with the action it guards, which DynamoDB could not give without transactions. |
| S3 via `defineStorage` with function-only access | Bucket declared in the SAM template: Block Public Access, CORS for the app origin, 60-day lifecycle on `tenancies/`, read-only `seed/` | Amplify does not create or manage it. One more resource in your template. |
| Janitor Lambda + EventBridge Scheduler | Lazy cleanup inside `start_demo`, plus a daily `ScheduleV2` on the `api` Lambda that deletes demo users with `createServerAdmin().deleteUser` and their rows | `pg_cron` is not available. Every scheduled run wakes the database. |
| Authz tests: Vitest against `npx ampx sandbox --once` | Vitest against the **local Docker backend**: `local reset --yes`, create four users with `local backend user create --email-verified`, one SDK client per user, run the matrix; plus `db lint --fail-on error`; plus the same file run once against the deployed dev app | Faster (seconds, offline, free), no cloud sandbox. Gap: the "raw S3 URL returns 403" and Lambda-path rows of the matrix still need a deployed run. |
| Demo sandbox D4: `startDemo` creates two Cognito users and about 60 rows | `api` Lambda (no token needed): per-IP and global counters, `createUser` twice (pre-verified, random passwords), then one `service_role` RPC `seed_demo(landlord_id, tenant_id)` that copies a template tenancy inserted by a migration | One transaction for the copy. Switch-side can hold both sessions at once by creating two SDK clients with different custom `sessionStore` objects [E: custom stores are documented; two concurrent browser clients are not]. Cold path (database asleep + Lambda cold start + two user creations) may miss the 5 s target in US10: measure. |
| Budget kill-switch: Budgets action attaches a deny on `bedrock:InvokeModel*` to the analyze role | Identical. The worker's role is an ordinary IAM role declared in the SAM template with a fixed name | None. The `AI_ENABLED` switch becomes a row in a `settings` table read by `start_analysis`, which is quicker to flip than an env var redeploy. |
| Per-IP demo cap | Counter keyed by hashed source IP in `start_demo` | No WAF on Basic on either path. |
| Hosting H2 (Gen 3 Basic for the frontend) | Same app also owns the backend | One deploy command for site + migrations; `sam deploy` second. |
| `npx ampx` + CDK in `backend.ts` | `amplify.jsonc` + `migrations/*.sql` + `functions/template.yaml` (SAM) | No CDK inside Amplify. Two tools, ordered: app first, functions second. |
| Typed GraphQL client | `aws amplifygen3 local gen-types` + PostgREST-style client | Types come from the schema; RPC argument/return types need a check. |

Design principles from the spec carry over almost word for word: "reads are declarative" becomes RLS policies, "writes are commands" becomes SQL functions, "the server stamps identity" becomes `default auth.uid()` and functions that never accept an id from the client.

---

## 4. Approaches compared

| | A. Pure Gen 3 (server code in Amplify compute, no Lambda) | **B. Gen 3 auth + data + hosting, Lambda for long/scheduled/S3 work** | C. Gen 2 backend + Gen 3 Basic hosting (spec H2) |
|---|---|---|---|
| 60 to 90 s job | Not possible in one request (60 s cap). Would need the browser to drive stage-by-stage calls; job dies if the tab closes. Vite SPA would need an undocumented Node adapter or a move to an SSR framework. | Async Lambda, documented pattern | Async Lambda, well-trodden |
| Authorization fit | Excellent (RLS) | Excellent (RLS) | Workable with the six pitfalls in spec 6.1 |
| Scheduler | None | EventBridge via SAM | EventBridge via CDK |
| Realtime progress | None | None (poll) | Subscriptions + poll |
| Authz test loop | Local Docker, seconds | Local Docker, seconds | Cloud sandbox, minutes |
| Hackathon rule risk (spec R1) | Gone | Gone | Remains until organisers answer Q1 |
| Platform maturity | 3 weeks | 3 weeks for data/auth; Lambda is mature | Years; many examples; agents know it |
| Outage modes | BCU wall, idle pause, CDN wall | Same | CDN wall only (hosting); backend has no monthly wall |
| Bill exposure | None from Amplify | None from Amplify; Lambda/S3/Bedrock as in spec | AppSync/DynamoDB/Cognito pay-per-use (cents) plus the same |
| Build effort vs the spec | Unknown, high | Re-plan section 6 (about half a day), then likely **less** code than C: no owner-field plumbing, no subscription plumbing, commands are short SQL | As planned |
| Agent fluency | Low | Low for `amplifygen3` and its SDK (post-training-cutoff: every brief must point at the skill and the doc URLs); high for SQL, RLS, Lambda | High |

A is rejected: it fails criterion (a) on a documented, non-configurable limit.

**B is recommended, gated by the spike.** Reasons, in order of weight:
1. It removes the one risk in the spec rated M/H that you cannot engineer away (R1: judges or rules favouring the new Amplify). The hackathon page literally says "Build it as a web app with the new AWS Amplify" [V: https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules]. A Gen 2 backend behind Gen 3 hosting satisfies the letter; B satisfies the intent.
2. The authorization model is the heart of this product (G5, the two-sided ledger) and RLS expresses it directly. That is craft the judges can read in one SQL file.
3. Local, free, seconds-long authz testing is worth hours across four weeks.

What B costs, honestly:
- You take on the BCU wall and the idle pause, which C does not have. This is a real availability regression and section 2's design rules are mandatory, not optional.
- You are an early adopter. Expect at least one multi-hour surprise that no search result explains. The time box and the fallback exist for that.
- Rollbacks do not roll back the schema. Migrations must be additive during judging.
- Two deploy tools and an ordering rule.
- Business logic in SQL functions is harder to unit test and review than TypeScript handlers.

Why C remains a respectable fallback and not a failure: everything except section 6 of the spec survives, the hosting is already "the new Amplify, Basic plan", and the skill is exercised either way.

One thing I would push back on in the framing "all-in vs hybrid vs Gen 2": the choice that matters is not how much Gen 3 you use, it is whether the **data and auth layer** is Gen 3. Hosting is Gen 3 in every option and Lambda is in every viable option.

---

## 5. Risks and unknowns, ranked, with the cheapest experiment

| # | Risk / unknown | L | I | Cheapest experiment (inside the 3 h spike unless noted) |
|---|---|---|---|---|
| G1 | BCU-hours wall: organic use is 60 to 80% of the allowance by my worst-case estimate, and a trivial script can exhaust it. Resume is refused until month end. | M | H | Record `BCU-hours this month` from `aws amplifygen3 app get` before and after a timed 30-minute window of steady light traffic. That gives BCU per awake hour and settles the estimate. Cannot be fully mitigated on Basic; needs Q-A answered. |
| G2 | Lambda cannot reach the backend or Bedrock as documented (`amplifygen3:Connect` from a SAM role, SigV4 `service_role` writes, Marketplace subscription for Claude, public function URL blocked by account policy). This is criterion (a). | M | H | Spike step 4: deploy the two-function template, run one 75 s job end to end. |
| G3 | RLS cannot express the tenant/landlord split cleanly, or `security definer` + `auth.uid()` behaves differently from the docs, or RPC is not transactional. This is criterion (b). | L | H | Spike steps 2 and 3: the 14-assertion matrix, locally then deployed. |
| G4 | Idle pause: what counts as "used" is undefined. A keep-alive that only loads the static site may not count. | M | H | Not fully testable in 3 h. Partial: after a signed-in Data API call, confirm `Last used` in `app get` moves. Then make the daily smoke run perform that same call. |
| G5 | Docker-based local backend does not run on this Windows machine (daemon is off; WSL default distro is a Podman machine, which suggests a mixed setup). | M | M | Spike step 0: `docker info`, then `aws amplifygen3 local run`. If it fails in 15 minutes, skip local and do steps 2 to 4 against the deployed preview; the authz loop then costs BCU-hours and the "seconds-long local tests" benefit is gone, which weakens B. |
| G6 | Sign-up abuse: with verification off anyone can mint accounts, so per-user caps are soft; with verification on, 100 emails/day is an account-wide wall a bot can hit. | M | M | No experiment; a decision. Recommended: verification off, rely on the global caps (which the spec already calls "the real protection"), state it in the README. |
| G7 | Demo cold path misses US10's 5 seconds (database asleep "wakes in seconds", plus Lambda cold start, plus two `createUser` calls). | M | M | Spike step 5: wait 6 minutes, time one `start_demo`-shaped call with `curl -w "%{time_total}"`. Mitigation if slow: fire a cheap anonymous ping on `pointerenter`/`touchstart` of the demo button. |
| G8 | Coding agents have no training knowledge of `amplifygen3`, its SDK or its error codes, and will fall back to Supabase or Gen 2 habits (for example `uuid` owner columns, `supabase.auth.getUser()`). | H | M | Not a spike item. Every brief names the skill reference and the doc URL; the first migration and first SDK call are reviewed by the manager; `db lint --fail-on error` runs in CI. |
| G9 | CDN 1M-request wall under a hostile loop; no rate limiting on Basic. Same on C with H2. | L | H | None. Keep spec mitigations; Pro adds rate-limit rules and raises the stop to 3M. |
| G10 | Session token in `localStorage` is readable by any script (XSS becomes account takeover). | L | M | None. No third-party scripts, strict CSP header in `amplify.jsonc`, `sessionStorage` for demo sessions. |
| G11 | Schema cannot be rolled back with the app; a bad migration during judging is forward-fix only, and builds/deploys can be blocked by allowances. | L | H | None. Freeze migrations at feature freeze; additive only. |
| G12 | Platform churn or regional incident in a three-week-old service during a five-week judging window. | L | H | None. Keep the Gen 2 design in the spec as documentation of the fallback; do not delete section 6. |
| G13 | Two concurrent SDK sessions in one tab (for instant switch-side) not supported. | M | L | Ten minutes at the end of spike step 3: two clients with separate custom stores in one Node process is already what the test does; in the browser, fall back to sign-out/sign-in (about a second). |

---

## 6. The 3-hour spike

Purpose: prove or disprove the two go criteria from the manager decisions, on a throwaway app, without touching `d:\amplyfy`.

Go criteria (primary, both required):

- **(a) Async job.** On the **deployed** preview: a start call returns a job id in under 3 s; a Lambda worker runs at least 75 s of wall time including at least three real Bedrock Converse calls to `us.anthropic.claude-haiku-5-5` with an image; a client authenticated as the landlord, polling the Data API every 3 s, observes at least four distinct `(status, progress_pct)` values ending in `DONE`; the tenant of the same tenancy sees the same row; a stranger polling the same id gets `[]`; CloudWatch shows exactly one worker invocation (no async retry).
- **(b) RLS isolation.** All 14 assertions in the matrix below pass on the local backend **and** on deployed preview, and `db lint --schema public,private --fail-on error` exits 0.

Secondary measurements (recorded; they inform risk, they do not alone block): BCU per awake hour (G1), `Last used` moves on a Data API call (G4), cold-path latency (G7), `createUser` pre-verified from a Lambda works (D4).

No-go triggers: either primary criterion unproven at 3 h 00; or `amplifygen3:Connect` from Lambda not working after 45 minutes of trying; or Claude models not callable from a Lambda role in this account today. On no-go: Gen 2 backend + H2 as specified, and the spike notes go in `BUILDLOG.md`.

Run everything in **Git Bash**, not PowerShell: the documented commands use `printf %s ... |` to pass passwords on stdin, and PowerShell pipes append a newline [E]. Two Windows specifics:

```bash
alias aws='"/c/Program Files/Amazon/AWSCLIV2/aws.exe"'   # aws is not on the Git Bash PATH on this machine
export MSYS_NO_PATHCONV=1                                  # stops Git Bash rewriting /aws/lambda/... arguments
export AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
```

### Step 0. Preflight (15 min)

```bash
aws --version                                   # need >= 2.35.0; 2.44.5 found today
aws sts get-caller-identity
aws agent-toolkit add-skill --skill-name aws-amplify      # required by the rules anyway; save output to docs/proof/01-install.txt
aws agent-toolkit list-installed-skills
# Start Docker Desktop, then:
docker info --format '{{.ServerVersion}}'
winget install Amazon.SAM-CLI                   # then open a new shell; sam --version
aws bedrock list-inference-profiles --region us-east-1 \
  --query "inferenceProfileSummaries[?contains(inferenceProfileId,'claude')].inferenceProfileId"
# One manual call per model so the Marketplace subscription exists before any function tries:
echo '[{"role":"user","content":[{"text":"Say OK"}]}]' > /tmp/msg.json
aws bedrock-runtime converse --region us-east-1 --model-id us.anthropic.claude-haiku-5-5 --messages file:///tmp/msg.json
aws bedrock-runtime converse --region us-east-1 --model-id us.anthropic.claude-sonnet-5  --messages file:///tmp/msg.json
```

Stop here and report if the Converse calls fail: that blocks both backends (spec R8).

### Step 1. Scaffold a throwaway app (10 min)

```bash
mkdir -p ~/spike && cd ~/spike
npm create vite@latest baseline-spike -- --template react-ts && cd baseline-spike && npm install
aws amplifygen3 local init --type fullstack
npm install @aws-amplifygen3/backend-client-js
aws amplifygen3 local migration create --description "tenancy rls"
```

### Step 2. Schema, policies, commands; local matrix (60 min)

Put this in the new file under `migrations/`. It is the smallest schema that exercises every rule the real one needs.

```sql
create schema if not exists private;

create table public.tenancies (
  id            uuid primary key default gen_random_uuid(),
  landlord_id   text not null default auth.uid() references auth."user"(id),
  tenant_id     text references auth."user"(id),
  nickname      text not null,
  report_status text not null default 'DRAFT' check (report_status in ('DRAFT','ISSUED'))
);
create index tenancies_landlord_idx on public.tenancies (landlord_id);
create index tenancies_tenant_idx   on public.tenancies (tenant_id);

create table public.findings (
  id           uuid primary key default gen_random_uuid(),
  tenancy_id   uuid not null references public.tenancies(id) on delete cascade,
  status       text not null default 'SUGGESTED' check (status in ('SUGGESTED','CONFIRMED','REJECTED')),
  amount_cents integer
);
create index findings_tenancy_idx on public.findings (tenancy_id);

create table public.analysis_jobs (
  id           uuid primary key default gen_random_uuid(),
  tenancy_id   uuid not null references public.tenancies(id) on delete cascade,
  status       text not null default 'QUEUED',
  progress_pct integer not null default 0,
  stage_detail text,
  updated_at   timestamptz not null default now()
);
create index jobs_tenancy_idx on public.analysis_jobs (tenancy_id);

alter table public.tenancies     enable row level security;
alter table public.findings      enable row level security;
alter table public.analysis_jobs enable row level security;

-- Membership helpers. security definer so child-table policies do not re-run tenancies' own policy.
create function private.my_tenancy_ids() returns setof uuid
  language sql stable security definer set search_path = ''
  as $$ select id from public.tenancies
        where landlord_id = (select auth.uid()) or tenant_id = (select auth.uid()) $$;
create function private.my_landlord_tenancy_ids() returns setof uuid
  language sql stable security definer set search_path = ''
  as $$ select id from public.tenancies where landlord_id = (select auth.uid()) $$;
create function private.my_issued_tenant_tenancy_ids() returns setof uuid
  language sql stable security definer set search_path = ''
  as $$ select id from public.tenancies
        where tenant_id = (select auth.uid()) and report_status = 'ISSUED' $$;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

-- Reads: declarative.
create policy tenancies_party_select on public.tenancies for select to authenticated
  using ((select auth.uid()) = landlord_id or (select auth.uid()) = tenant_id);
create policy jobs_party_select on public.analysis_jobs for select to authenticated
  using (tenancy_id in (select private.my_tenancy_ids()));
create policy findings_landlord_select on public.findings for select to authenticated
  using (tenancy_id in (select private.my_landlord_tenancy_ids()));
create policy findings_tenant_select on public.findings for select to authenticated
  using (status = 'CONFIRMED' and tenancy_id in (select private.my_issued_tenant_tenancy_ids()));

-- Select only. No insert/update/delete grant: every write is a command below.
grant select on public.tenancies, public.findings, public.analysis_jobs to authenticated;

-- Writes: commands. Each checks the caller itself because security definer bypasses RLS.
create function public.create_tenancy(p_nickname text) returns public.tenancies
  language sql volatile security definer set search_path = ''
  as $$ insert into public.tenancies (landlord_id, nickname)
        values ((select auth.uid()), p_nickname) returning * $$;

create function public.review_finding(p_finding uuid, p_action text, p_amount integer)
  returns public.findings language plpgsql volatile security definer set search_path = '' as $$
declare r public.findings;
begin
  if p_action not in ('CONFIRMED','REJECTED') then raise exception 'bad_action' using errcode = '22023'; end if;
  update public.findings f set status = p_action, amount_cents = p_amount
    from public.tenancies t
   where f.id = p_finding and t.id = f.tenancy_id
     and t.landlord_id = (select auth.uid()) and t.report_status = 'DRAFT'
  returning f.* into r;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create function public.issue_report(p_tenancy uuid) returns public.tenancies
  language plpgsql volatile security definer set search_path = '' as $$
declare r public.tenancies;
begin
  if exists (select 1 from public.findings where tenancy_id = p_tenancy and status = 'SUGGESTED') then
    raise exception 'findings_pending' using errcode = '23514';
  end if;
  update public.tenancies set report_status = 'ISSUED'
   where id = p_tenancy and landlord_id = (select auth.uid()) and report_status = 'DRAFT'
  returning * into r;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create function public.start_analysis(p_tenancy uuid) returns public.analysis_jobs
  language plpgsql volatile security definer set search_path = '' as $$
declare r public.analysis_jobs;
begin
  if not exists (select 1 from public.tenancies
                  where id = p_tenancy and landlord_id = (select auth.uid())) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.analysis_jobs (tenancy_id) values (p_tenancy) returning * into r;
  return r;
end $$;

revoke execute on function public.create_tenancy(text), public.review_finding(uuid,text,integer),
  public.issue_report(uuid), public.start_analysis(uuid) from public;
grant execute on function public.create_tenancy(text), public.review_finding(uuid,text,integer),
  public.issue_report(uuid), public.start_analysis(uuid) to authenticated;
```

Run it and create the fixture users (L1 and TA share tenancy X; L2 owns tenancy Y; TB is a stranger):

```bash
aws amplifygen3 local run            # leave running; note the backend URL it prints (docs use http://localhost:3001)
# in a second Git Bash window, same folder:
for u in l1 l2 ta tb; do printf %s 'correct horse battery 1' | \
  aws amplifygen3 local backend user create --email $u@example.com --email-verified; done
aws amplifygen3 local db lint --schema public,private --fail-on error
```

Write `spike/rls-test.mjs` (about 80 lines): four `createClient(URL, KEY)` instances, each `auth.signIn.email(...)`; in Node each client keeps its own session [V: sessions page]. L1 and L2 each call `rpc('create_tenancy')`. Attach TA and seed findings with the admin connection, which is the stand-in for `accept_invite` and the worker:

```bash
aws amplifygen3 local db query "update public.tenancies set tenant_id = (select id from auth.\"user\" where email='ta@example.com') where nickname='X'"
aws amplifygen3 local db query "insert into public.findings (tenancy_id) select id from public.tenancies where nickname='X' union all select id from public.tenancies where nickname='X'"
URL=http://localhost:3001 KEY=hpk_v1.local node spike/rls-test.mjs
```

The matrix (each line is one assertion; exact SDK method names should be checked against the client README, https://github.com/aws-amplifygen3/amplifygen3/blob/main/packages/client-sdk/js/README.md):

| # | Actor | Action | Must be |
|---|---|---|---|
| 1 | L1 | select tenancies | exactly X |
| 2 | TA | select tenancies | exactly X |
| 3 | TB | select tenancies | `[]` |
| 4 | L2 | select tenancies where id = X | `[]` |
| 5 | signed out | select tenancies | 401 |
| 6 | L1 | select findings of X | 2 rows |
| 7 | TA | select findings of X while DRAFT | `[]` |
| 8 | TA | `update` a finding directly | refused (403, no grant) |
| 9 | TA | `rpc('review_finding')` on X | error `not_found` |
| 10 | TB | direct `update tenancies set tenant_id = <self>` on X | refused |
| 11 | TB | direct `insert` into tenancies with `landlord_id` = L1 | refused |
| 12 | L1 | `review_finding` one CONFIRMED with 8000, one REJECTED; then `issue_report(X)` | succeeds; calling `issue_report` before both are reviewed fails with `findings_pending` and changes nothing |
| 13 | TA | select findings of X after issue | exactly the CONFIRMED one |
| 14 | L2 | `rpc('start_analysis', X)` | error `not_found`; L1 succeeds and TA can then read the job row, TB cannot |

Assertion 12 doubles as the transactionality check: a failed command must leave no partial write.

### Step 3. Deploy and re-run the matrix on preview (25 min)

```bash
aws amplifygen3 create --name baseline-spike --yes
aws amplifygen3 deploy                                   # preview by default; first CLI deploy creates the backend
aws amplifygen3 app get --app baseline-spike             # note "BCU-hours this month" and "Last used"  (T0)
aws amplifygen3 backend info --env preview --output json # BackendUrl, PublishableKey, BranchArn
for u in l1 l2 ta tb; do printf %s 'correct horse battery 1' | \
  aws amplifygen3 backend user create --env preview --email $u@example.com --email-verified; done
aws amplifygen3 db lint --env preview --schema public,private --fail-on error
# same two db query lines as step 2, with "aws amplifygen3 db query ... --env preview"
URL=<BackendUrl> KEY=<PublishableKey> node spike/rls-test.mjs
```

Criterion (b) is decided here.

### Step 4. Async Bedrock job with polled progress (55 min)

Layout, following the docs' structure [V: backend-lambda page]:

```text
functions/template.yaml
functions/api/index.mjs      package.json   (function URL; start endpoint)
functions/worker/index.mjs   package.json   (async; Bedrock; progress)
```

`template.yaml` essentials (parameters `BackendUrl`, `PublishableKey`, `BranchArn`, `AppOrigin` as in the docs' template):

```yaml
  Worker:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: worker/
      Handler: index.handler
      Runtime: nodejs24.x
      Architectures: [arm64]
      Timeout: 300
      MemorySize: 1024
      EventInvokeConfig: { MaximumRetryAttempts: 0 }      # an async retry would double-spend on Bedrock
      Environment: { Variables: { AMPLIFY_BACKEND_URL: !Ref BackendUrl, MODEL_ID: us.anthropic.claude-haiku-5-5 } }
      Policies:
        - Statement:
            - { Effect: Allow, Action: amplifygen3:Connect, Resource: !Ref BranchArn }
            - Effect: Allow
              Action: [bedrock:InvokeModel]
              Resource:
                - !Sub arn:aws:bedrock:us-east-1:${AWS::AccountId}:inference-profile/us.anthropic.claude-haiku-5-5
                - arn:aws:bedrock:us-east-1::foundation-model/*
                - arn:aws:bedrock:us-east-2::foundation-model/*
                - arn:aws:bedrock:us-west-2::foundation-model/*
  Api:
    Type: AWS::Serverless::Function
    Properties:
      CodeUri: api/
      Handler: index.handler
      Runtime: nodejs24.x
      Architectures: [arm64]
      Timeout: 15
      Environment:
        Variables:
          AMPLIFY_BACKEND_URL: !Ref BackendUrl
          AMPLIFY_BACKEND_PUBLISHABLE_KEY: !Ref PublishableKey
          WORKER_NAME: !Ref Worker
      Policies:
        - LambdaInvokePolicy: { FunctionName: !Ref Worker }
      FunctionUrlConfig:
        AuthType: NONE
        Cors: { AllowOrigins: [!Ref AppOrigin], AllowHeaders: [authorization, content-type], AllowMethods: [POST] }
```

(The wildcard foundation-model resources are for the spike only; pin them in the real template.)

`api/index.mjs`: read the bearer token, 401 if missing; create an as-user client (`createClient(url, key, { webTokenProvider: () => token })`); `rpc('start_analysis', { p_tenancy })`; on error return 404; on success `InvokeCommand({ FunctionName: WORKER_NAME, InvocationType: 'Event', Payload: { jobId } })`; return the job.

`worker/index.mjs`: create the full-access client (`createClient(url, { awsCredentialsProvider: fromNodeProviderChain() })`); for each of three stages (`TAGGING` 20, `PAIRING` 55, `VERIFYING` 85): update the job row, make one Converse call with a small bundled JPEG, then `await` a 20 s sleep so the run exceeds 75 s; finally insert one finding and set `DONE` 100. Wrap in try/catch that writes `FAILED` and an error code.

```bash
cd functions && (cd api && npm install) && (cd worker && npm install)
sam deploy --template-file template.yaml --stack-name baseline-spike-fn-preview \
  --resolve-s3 --capabilities CAPABILITY_IAM --no-confirm-changeset --no-fail-on-empty-changeset \
  --parameter-overrides BackendUrl=<BackendUrl> PublishableKey=<PublishableKey> \
    BranchArn=<BranchArn> AppOrigin=<preview site URL from the "Visit:" line>
```

`spike/job-test.mjs`: sign in L1, TA, TB; `fetch(<FunctionUrl>, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: { tenancyId: X } })` where the token comes from `GET <BackendUrl>/auth/token` (the README documents the endpoint; the lambda page shows `backend.auth.token()` [V]); time the response; then every 3 s select the job row as each of the three users and log `(t, status, progress_pct)` until `DONE` or 150 s.

```bash
URL=<BackendUrl> KEY=<PublishableKey> FN=<FunctionUrl> node spike/job-test.mjs
aws logs tail /aws/lambda/<Worker function name> --since 10m --format short     # exactly one START line
```

Criterion (a) is decided here.

### Step 5. Measurements and teardown (15 min)

```bash
aws amplifygen3 app get --app baseline-spike     # T1: BCU-hours delta over the known awake window; "Last used" moved?
# wait 6 minutes with no traffic, then time a cold request:
curl -s -o /dev/null -w "%{time_total}\n" "<BackendUrl>/rest/tenancies" -H "apikey: <PublishableKey>"
# teardown
sam delete --stack-name baseline-spike-fn-preview --no-prompts
aws amplifygen3 app delete --app baseline-spike --yes   # frees one of the two Basic backends; skip if you want it as the dev app
```

Record in `BUILDLOG.md`: pass/fail per assertion, the polled progress log, start-call latency, BCU per awake hour, cold-request time, anything that needed a workaround. That log is also proof-of-skill-use material.

If the spike is given to an agent: it creates AWS resources, so the user must approve it; this document does not authorize that.

---

## 7. Judge appeal, honestly

Where Gen 3 genuinely strengthens the entry:

- **Craft (25%).** "Tenant A cannot read tenant B" stops being a claim about Lambda code and becomes four `create policy` statements plus a matrix test that runs in seconds. A judge skimming the repo can verify the security model in one file. This is the strongest argument and it is about substance.
- **Fit with the story.** The product's pitch is "one shared record both sides trust". "The database itself enforces who sees what, the server stamps identity, and the AI worker is the only thing allowed to write findings" is a clean, true paragraph for the article. Two policies on `findings` (landlord sees all, tenant sees confirmed-and-issued) map one-to-one onto the product rule "nothing reaches the tenant without a human confirming it".
- **Alignment with what the organisers are promoting.** The hackathon exists to showcase the relaunch. An entry that uses the new backend, the skill, the local stack and the agent-driven deploy is the case study they want to feature. This is real but soft: it is not a scoring criterion.
- **Skill proof.** The skill is built around Gen 3; a Gen 3 backend produces far more natural evidence of use (`aws amplifygen3 local ...`, migrations, `db lint`) than a Gen 2 backend with Gen 3 hosting.
- **An honest "what we learned" section.** The 60 s limit, the BCU wall and how the design routes around them is exactly the practical content a 500-word article needs, and few entries will have it.

Where it is only novelty, and should not be oversold:

- **Innovation (25%).** Using the new platform is not innovation. Hundreds of entries will be on it by default; "we used Postgres RLS" is the expected baseline for Gen 3 apps, not a differentiator. The innovation story is still the spec's: the two-sided ledger, on-device keyframes with no video, "no baseline, no deduction".
- **Bedrock integration.** The one-command Bedrock integration is not used on the critical path (the worker is a Lambda with plain IAM). Do not claim it. If US12 (sample pair) is ever built as Gen 3 server code it could be, but that is not a reason to build it.
- **Managed firewall.** On Basic it is default rule sets. Saying "protected by WAF" would be decoration.
- **Usefulness (25%).** Unchanged by the backend choice. If anything, the BCU wall makes "is it up when the judge clicks" slightly riskier.

Net: Gen 3 helps craft and storytelling moderately, helps rule-fit and skill-proof clearly, and does nothing for innovation or usefulness. That is enough to prefer it when the spike passes, and not enough to accept a shaky spike result.

---

## 8. If the spike passes: changes to the plan

Goals unchanged. Non-goals added: no Gen 3 server routes (SPA stays static), no realtime, no paid plan features.

Requirements added by this path:
- R-G1. Landing page and sample report make no backend request.
- R-G2. All tenancy-scoped tables have select-only grants for `authenticated`; every write is a `security definer` function that checks `auth.uid()`; `db lint --schema public,private --fail-on error` is a CI gate.
- R-G3. Function URLs reject requests without a valid user token, except `start_demo`, which is guarded by per-IP and global counters.
- R-G4. Polling only while a job is active and the tab is visible.
- R-G5. Migrations are additive after feature freeze.
- R-G6. BCU-hours and CDN usage are read daily during judging, with alerts at 60% and 80%.

Spec edits the manager should make (I have not edited the spec): replace section 6 with tables + policies + command functions per section 3 above; in 5.1/5.2 replace Cognito/AppSync/DynamoDB with the Gen 3 backend and add the SAM stack; 7.6 progress becomes polling only; 9 drops "email verification" as a control and adds the token-storage note; 10 uses `createServerAdmin` and `seed_demo`; 11 authz tests run on the local backend; 12 replaces the AppSync/DynamoDB/Cognito lines with "Gen 3 backend: $0, 100 BCU-hours wall"; 15 becomes `amplify.jsonc`, `migrations/`, `functions/`; 17 adds G1, G4, G8 from section 5.

M1 gains about half a day of re-planning and loses the owner-field and subscription plumbing. I expect it to net out even, with lower variance on authz bugs and higher variance on platform surprises [E].

---

## 9. Open questions

- **Q-A (blocks the availability plan).** If the backend hits 100 BCU-hours or the CDN hits 1M requests mid-judging, is upgrading to Pro ($20, takes effect immediately) acceptable under "built on the Amplify free tier"? Ask the organisers together with spec Q1. If the answer is no, the only defences on Basic are the design rules in section 2 and luck.
- **Q-B.** Do the organisers count a Lambda beside the Gen 3 backend as "deployed on AWS Amplify"? The judging text mentions "other AWS services", and AWS's own Gen 3 guide documents this pattern, so I expect yes [E].
- **Q-C.** Verification off (recommended) or on with the 100 emails/day wall?
- **Q-D.** Keep four full smoke runs a day (about 15% of the BCU allowance) or one full plus three static?
- **Q-E.** Use a second app (`baseline-dev`) for deployed development so production's allowance is untouched? It uses the account's second and last Basic backend.
- **Q-F.** What counts as "used" for the 7-day pause? Unanswered by the docs; treat a signed-in Data API call as the only safe keep-alive until measured.
- Spec Q3 (account type and credits) matters more on this path: a suspended account also stops `backend resume`.

---

## 10. Sources

Primary (AWS):
- Getting started / concepts: https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html
- Pricing, allowances, stops, firewall features: https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html
- Quotas (60 s compute timeout, statement timeouts, auth and email limits): https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html
- Backend overview: https://docs.aws.amazon.com/amplify/latest/userguide/deploy-backend.html ; how it works: https://docs.aws.amazon.com/amplify/latest/userguide/backend-how-it-works.html
- Capacity, sleep, pause, resume: https://docs.aws.amazon.com/amplify/latest/userguide/backend-capacity.html
- RLS, grants, testing, lint: https://docs.aws.amazon.com/amplify/latest/userguide/backend-rls.html
- Keys and roles: https://docs.aws.amazon.com/amplify/latest/userguide/backend-keys.html
- Database functions (RPC): https://docs.aws.amazon.com/amplify/latest/userguide/backend-data-api-rpc.html
- Extensions: https://docs.aws.amazon.com/amplify/latest/userguide/backend-extensions.html
- Auth: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth.html ; password: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-password.html ; sessions: https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-sessions.html ; users: https://docs.aws.amazon.com/amplify/latest/userguide/backend-users.html
- Server-side logic: https://docs.aws.amazon.com/amplify/latest/userguide/backend-server-logic.html ; server code: https://docs.aws.amazon.com/amplify/latest/userguide/backend-server-code.html
- Lambda: connect https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda.html ; deploy https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda-deploy.html ; schedule https://docs.aws.amazon.com/amplify/latest/userguide/backend-lambda-schedule.html
- Integrations: https://docs.aws.amazon.com/amplify/latest/userguide/integrations.html ; S3 https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-s3.html ; Bedrock https://docs.aws.amazon.com/amplify/latest/userguide/integrations-amazon-bedrock.html
- Permissions and modes: https://docs.aws.amazon.com/amplify/latest/userguide/add-IAM-roles.html
- Frameworks and SSR limits: https://docs.aws.amazon.com/amplify/latest/userguide/frameworks.html ; https://docs.aws.amazon.com/amplify/latest/userguide/ssr-supported-features.html
- Local development: https://docs.aws.amazon.com/amplify/latest/userguide/backend-local.html ; https://docs.aws.amazon.com/amplify/latest/userguide/backend-local-database.html
- GitHub Actions: https://docs.aws.amazon.com/amplify/latest/userguide/build-with-amplifygen3-github-actions.html
- Client SDK README: https://github.com/aws-amplifygen3/amplifygen3/blob/main/packages/client-sdk/js/README.md
- Skill: https://github.com/awslabs/agent-plugins/tree/main/plugins/aws-amplify
- Hackathon page: https://builder.aws.com/build/hackathons/f6996585-e410-3e91-911c-cffaf779e7ae/amplify-your-ideas?tab=rules
- Local CLI help, `aws amplifygen3 help` on aws-cli 2.44.5 (this machine, today)

Secondary (treat as [U] for platform facts):
- https://builder.aws.com/content/3MvaWd5QFhnBQnb0g1LGW2Pb0uv/aws-amplify-gen-3-in-practice-postgres-sign-in-and-bedrock-ai-in-one-app-and-what-changed-from-gen-2
- https://www.infoq.com/news/2026/12/aws-amplify-relaunch-postgres/
- https://dev.to/damogallagher/aws-amplify-reintroduced-hosting-postgres-and-auth-on-one-plan-49f9
- https://aws.amazon.com/blogs/compute/announcing-30-minute-timeout-for-on-demand-aws-lambda-event-functions/ (title only; body did not load)

Not verified and worth a second look before the article is written: the exact launch date and GA wording; whether Data API calls count toward CDN requests; whether `--prebuilt` deploys consume any compute allowance; the database's minimum BCU while awake; Windows support for the local stack; the full Rules tab of the hackathon (did not load, as in the spec).
