# Roald.ai Plan

This document is the local source of truth for the Roald product, architecture, commercial model, and build roadmap.

> **Note on provenance:** The earlier "Roald.ai plan" document lived on a Claude account that is no longer accessible. This file was reconstructed on 2026-12-21 from the repo's history, prior engineering docs, and the live codebase so any developer or AI coding agent has complete local context. Items that still need verification or calibration are marked in [Open checks](#open-checks).

---

## 1. What Roald is

Roald is a web app for business owners and department heads in Hong Kong.

- An invited owner or department head signs in, and an AI interviewer named **Roald** asks how their business runs.
- From the structured interview record, Roald maps how the business runs today, generates candidate builds, researches each referenced system on the web for documented APIs and plan tiers, scores and filters candidates through a hard code-enforced feasibility gate, writes structured scopes with observable checks, and prices **three distinct-problem builds** deterministically in code (marking one as Roald's pick).
- The customer chooses one, pays a flat deposit, and uploads sample files. Sean reviews the order within 3 working days and either confirms it, revises the offer, asks a clarifying question, or rejects and refunds the deposit.
- Once the customer pays the balance, Sean builds the software, hosts it, and charges a monthly fee to keep it running.
- Roald is its own brand. There is no audit report and no presentation between the interview and the options.
- This repository (`roald-ai`) covers the **Roald web app** (`apps/web` and `apps/app`) only. Customer builds are separate applications (Stage 3).

---

## 2. Build order & stages

### Stage 1 — Interview and options, tested by invitation (current)

**Goal:** Validate the three hardest risks before taking money in-app:
1. Roald names a price before any person looks at the work.
2. The interview has no fixed script and no human in the room to catch a wrong turn.
3. Feasibility depends on real customer data and systems an interview cannot directly inspect.

**Scope:**
- Public landing page (`apps/web`) with waitlist form (no prices on the page).
- Sign-up in the app with an emailed number and a shared invite code; without a code, a request for a call.
- Operator-created invitations with pre-invite research & editable opening message + question bank (`/ops/invites`).
- Bilingual text interview with Roald (`apps/app`), resumable across days and devices.
- Background synthesis pipeline with web research, feasibility gate, deterministic pricing formula, and up to 3 rescope rounds.
- Options page (`/options`) with "Choose this build" (no in-app payment; Sean invoices the deposit manually).
- Operator review and gate dashboard (`/ops`).

**Stage 1 Gate:** Invite 5–10 Hong Kong business owners Sean knows. Target: **3 paid deposits out of 10 invited** (`GATE_INVITED = 10`, `GATE_TARGET = 3`). "Paid" means a chosen build is marked invoiced and its deposit marked paid in `/ops`. "Abandoned" means an unfinished interview with no activity for 7 days (`ABANDONED_AFTER_DAYS = 7`).

**Stage 1 measurements:**
- Review every transcript, synthesis round, and price against what the build would really cost Sean (`price_reviews` calibration log).
- Measure real AI model + search cost per finished interview (`/ops/usage`).
- Count how many interviews surface a need that depends on WhatsApp or WeChat (`needs_whatsapp_or_wechat`).

### Stage 2 — Payment and review (post-gate)

Opens Roald to the public after Stage 1 passes its gate:
- Stripe flat deposit (proposed HK\$1,000) with plain-language terms on the deposit screen.
- Blocking sample file upload checklist (uploading or skipping with a reason completes the step; reminders on days 3 and 10; lapses after 30 days).
- Operator review workflow with 4 outcomes: accept as quoted, revise offer, reject with reason + alternative (auto-refund deposit), or ask a question (pauses the 3-working-day clock).
- Separate AI second-opinion pass (`review_objections`) raising risks before Sean reviews.
- Confirmed offer screen (final scope, price, checks, trial length) + balance invoice (FPS / bank transfer, marked paid manually at first; lapses if unpaid after 7 days).
- Queue-aware delivery dates when 3 builds are already in progress.
- Expanded public site: example builds, refund & trial terms, FAQ, Terms of Service, Privacy Notice (including HK PDPO, sample file rules, OpenRouter disclosure, audio rules).

### Stage 3 — Running builds and monthly billing (before first customer's 2 prepaid months end)

- Shared customer-build plumbing package + thin starter (SSO via short-lived signed pass from Roald account, hourly usage reporting back to Roald, remote stop/resume switch, per-customer OpenRouter key handling).
- Per-customer containers (app + Postgres) on shared AWS EC2 server behind one Caddy reverse proxy, with per-customer secrets, CPU/memory limits, and backups (plus documented server recovery runbook).
- Monthly Stripe billing (flat base fee + usage allowance + owner-set spending limit), 7-day failed-payment grace period, cancellation with data export (kept 30 days then deleted).
- Staff invitations from the Roald account page (staff use the build without seeing billing).
- Delivery tracking (queued / building / ready to try) and trial checklist screen (tick boxes, up to 2 fix rounds, silence = accepted).

**Explicitly deferred past initial launch:** Cantonese speech-to-text dictation (until a ~20-recording benchmark picks Deepgram / Google Cloud / Azure / Soniox with zero audio retention; English-only fallback if Cantonese is poor), buying a second build from unchosen options, and automatic delivery dates from queue depth (Stage 1).

---

## 3. Customer journey (Stage 1 vs full flow)

### Stage 1 implemented flow

1. **Waitlist (`apps/web`):** Visitor at `roald.ai/en-hk` or `roald.ai/zh-hk` submits their email to join the waitlist. New sign-ups receive a confirmation email and redirect to `/waitlist` (`"You've joined the waitlist."` / `"We'll contact you soon."`) with an optional details form (`"Help us learn more about your business"`: name, phone, website). Navbar has one **Sign in** button and a language switcher. No prices on the page.
   **Joining (`apps/app`, Sean 2026-12-28):** `/create-account` → `/confirm` (a 6-digit emailed number) → `/code`. With an invite code: `/business` (name, website or one sentence, role, team size), then we prepare the questions and email when they are ready. Without one: `/interest` (optional details; we email to arrange a call; a code can be entered later). Sean makes codes and turns them on and off in `/ops`.
2. **Invite & automatic preparation (`/ops`):** Sean manages all people in one unified `/ops` pipeline table (statuses: `Requested`, `Preparing`, `Prep Failed`, `Send Failed`, `Invited`, `Interviewing`, `Synthesizing`, `Synthesis Failed`, `Ready to send`, `Scoping`, `For Review`, `Invoiced`, `Paid`). Clicking **Invite** creates the account, runs `prepare_invite` (SSRF-guarded website read + Parallel web search for opening message and question bank), and automatically emails the 7-day `/invite` link once preparation finishes. Detail pages (`/ops/waitlist/[id]`, `/ops/invites/[userId]`, `/ops/interviews/[id]`) hold full details and actions.
3. **Invite redemption (`/invite`):** The 7-day link (a Better Auth password-reset token) lets the user set a password, verifies their email, burns all invite tokens, and drops them straight into `/interview` with Roald's prepared opening already waiting. ("Forgot password?" sends nothing before an invite has gone out.)
4. **Interview (`/interview`):** One question on screen at a time with one answer box (Sean's design, 2026-12-28). The next question appears when it is written and saved; the ring shows how many of the 5 topics are done; earlier answers can be read back; resumable with a short recap on return; active-time heartbeats. The interviewer has no name and speaks as "we". One free interview per business (keyed by normalised `website_host`).
5. **Our review (`/interview/done`):** Thanks the user and says the proposals come within 2 working days. Finished proposals are held until Sean presses **Send proposals** on `/ops/interviews/[id]`; only then does the user get the email (in their locale) and see them (Sean, 2026-12-28).
6. **Options & rescoping (`/options`, `/options/rescope`):** Lists 3 options (each solving a different problem, Roald's pick selected by default) beside the selected scope on desktop (below on mobile). User can click **Choose this build** (Stage 1: notifies/records choice for manual deposit invoicing) or **Not right? Tell Roald** (asks one follow-up and runs a new round; 3 rounds free).

### Full planned journey (Stages 2–3)

`Sign-up / Invite → Interview → Waiting → Options → Deposit (Stripe) → File uploads → Review wait (≤3 working days) → Confirmed offer + Balance invoice (FPS/bank transfer) → Build in progress → Trial (7+ days, tick checks) → Live (usage, billing, build link)`

---

## 4. Interview method & record rules

Implemented in `packages/interview/`:

- **How Roald asks:**
  - One question at a time, never two in one turn.
  - Offer a best guess where available so the user can confirm/correct — **except for numbers** (never suggest or invent revenue, volumes, counts, or times).
  - Never re-ask facts already known from the website, invite, or earlier turns; state them back to confirm.
  - Sharpen vague terms ("the team" → which roles) and keep consistent terminology.
  - Probe with concrete edge cases (approver on holiday, invoice before PO, etc.) and surface contradictions immediately.
  - Never quote a price, promise feasibility, or pitch a solution during the interview.
  - Question bank prepared before the invite guides Roald; it is not a rigid script.
- **Language:** Prompted in English; replies in the user's chosen language (`en` or Hong Kong `zh-Hant`, keeping English business terms in English) and mirrors language switches automatically.
- **Strict Interview Record (`packages/interview/record.ts`):** Rewritten after each user turn in strict JSON mode (`interview_record` model call). Nothing is guessed; missing facts go into `gaps`.
- **Five required end conditions (`coverageOf`):** Checked in code against the saved record (model flags alone do not count):
  1. `mandate` — why they came, pain/opportunity, what a win looks like in their words (plus owner's view for department heads).
  2. `number` — approximate annual revenue or a named operating number (`value_as_stated`).
  3. `workflows` — every recorded workflow has `who_starts_it`, `stages` (with owners/handoffs), `where_exceptions_go`, and `what_done_looks_like`.
  4. `feasibility_facts` — every recorded workflow has `systems_touched`, `data_location_and_form`, `who_would_use_a_build`, `channel`, and `how_often` ("none"/"unknown" count as answers).
  5. `confirm_pass` — Roald played back his understanding and the user confirmed it (only eligible once the other 4 are covered).
- **Finish guard:** Near the end, Roald's reply waits for the record update before telling the user they can finish. The Finish endpoint rechecks the saved record and refuses while any required fact or turn is unsaved.

---

## 5. Synthesis, feasibility gate, rescoping & pricing

Implemented in `packages/synthesis/` and `packages/scope/`:

### Synthesis pipeline (`synthesis` job)

Each step's output is saved to Postgres so retries resume from the last completed step. Invalid structured model output is retried once with validation errors listed. Failed rounds can be requeued from `/ops/interviews/[id]` (`synthesis_retries`).

1. **Record check (code):** Requires `mandate` and `number`. Collects unique non-blank systems and lists gaps.
2. **Current-state map (model):** Maps workflows, owners, time/money sinks, bottlenecks, and at least one area not worth automating (English, for reviewer).
3. **Candidates (model):** Generates credible candidate builds covering every named problem (including decision-improvement builds, not just time-saving ones), shaped to satisfy the gate.
4. **System research (Parallel Search API + model):** Searches each system (`<system> API documentation`, `<system> API plan pricing`) and determines from vendor docs only whether a published, documented API/integration exists, method, plan tier, source URLs, and difficulty (`standard` vs `complex`).
5. **Scoring (model):** Scores each candidate 1–5 on `impact`, `feasibility`, `time`, `grounding`, and `adoption`, plus boolean flags (`reads_screens`, `logs_in_as_staff`, `reads_mailbox`, `chat_outside_official_api`, `data_problem`, `heavy_staff_change`) and `weeks_to_first_result`.
6. **Feasibility gate (code — `packages/synthesis/gate.ts`):** Hard-rejects any candidate that breaks any rule:
   - `feasibility <= 2`
   - `reads_screens` (UI scraping / screen automation)
   - `logs_in_as_staff` (impersonating a staff login)
   - `reads_mailbox` (direct mailbox reading — deferred until Google/mailbox approval is resolved)
   - `chat_outside_official_api` (WhatsApp/WeChat outside official Business APIs; **note:** official WhatsApp Business Platform / Cloud API IS allowed as a documented connection, rated ≥3 on its own)
   - `undocumented_system` (connects to a system without `documented: true` in research)
   - `over_four_weeks` (`weeks_to_first_result > 4` or `time == 1`)
   - `over_cap` (original price exceeds cap even after shrink loop)
   - **Sanity flag:** If `feasibility <= 2` even though every system is documented and no data/adoption problem is named, the rejection still stands (code never overrides), and a flag is surfaced for the reviewer in `/ops`.
7. **Ranking, distinct problems & Roald's pick (code):**
   - Ranks workable (`feasibility >= 3`) first, then `impact → grounding → feasibility → adoption → time`.
   - Picks top 3 candidates solving **three different problems**.
   - **Roald's pick:** Strongest first build by `feasibility + time + adoption + (impact >= 3 ? 2 : 0) - max(0, connections_count - 1)`.
8. **Scopes & pricing (model + code):**
   - Model writes structured scopes (`whatItDoes`, `whatItChanges`, `pricingInputs`, `sampleFiles`, 5–10 observable `checks` with data assumptions, `trial` ≥7 days, `deliveryDate`, `wontDo`, and reviewer-only `review`). Never writes a price.
   - Code computes prices with `priceScope()` and runs a **shrink-then-replace loop** if any option's original price exceeds the cap.
   - Reviewer-only fields under `scope.review` are stripped via `customerView(scope)` before reaching the browser.

### Rescoping rounds (`packages/synthesis/rescope.ts`)

- Up to **3 free rounds** total.
- User says what's wrong → Roald asks one follow-up → model classifies feedback into `objected` vs `kept` options and what the user wants.
- **Unobjected options are carried forward unchanged** with their original stored prices (`options.carried_from`); only objected options are replaced (reusing the map and prior research).
- If nothing workable can replace an objected option, the round completes with what is workable plus a note to the user (`syntheses.rescope`).

### Pricing formula (`packages/scope/pricing-config.ts`, `price.ts`)

Prices are computed purely in code from `pricingInputs` (NFKC-normalised, deduplicated, order-independent, rounded to nearest HK\$1,000) so regenerating options cannot game the price.

**Current placeholder weights (uncalibrated — to be calibrated against real builds in Stage 1):**

| Component | Placeholder (HK\$) |
|---|---|
| Base build | 8,000 |
| Standard connection | 6,000 each |
| Complex connection | 10,000 each |
| Data source | 2,000 each |
| User role | 1,500 each |
| Channel: `web` / `email` | 1,000 each |
| Channel: `telegram` | 2,000 |
| Channel: `whatsapp` (official Cloud API only) | 4,000 |
| Rounding | Nearest 1,000 (halves round up) |
| **Cap (original price)** | **60,000** (→ **30,000** at 50% launch offer) |
| **Launch offer** | **50% off** for first **20 customers** (closable early via `LAUNCH_OFFER_CLOSED=1`) |
| **Monthly base fee** | **900** introductory / **2,000** standard (placeholders) |
| **Code export fee** | **20%** of original price |

**Pricing principles (decided):**
- Build price must cover build cost + margin + 2 months of monthly base fee prepaid, so no build loses money if a customer leaves in month 3.
- Monthly fee is the main recurring income and is driven by monthly upkeep hours + hosting + margin (not server cost alone).

---

## 6. Commercial model (Stages 2–3)

- **Deposit & balance:** Flat deposit (proposed HK\$1,000) by card via Stripe when choosing an option; balance by FPS or bank transfer against an invoice after Sean confirms the order (manual reconciliation first, merchant FPS API later if volume grows). Build starts only after balance is paid.
- **Refund rules:**
  - Deposit refunded in full if Sean rejects the order or revises the offer and the customer declines.
  - Deposit kept if Sean accepts as quoted and the customer does not pay the balance, or if the customer never completes uploads (skipping a file with a reason counts as completing it).
  - Delivery carries **fix-or-refund** measured against the written checks: up to 2 fix rounds; if a written check still fails after round 2, full refund and the build is switched off. Anything outside the written checks is a separate paid build/change request.
- **Trial:** 7 days by default (longer for rare/month-end tasks), finalized at review before balance payment. Silence through the trial counts as acceptance (with reminders). The 2 prepaid months start at acceptance.
- **Monthly billing:** Flat base fee + AI model usage allowance (usage billed in dollars with markup). Owner sets a spending limit (pause at allowance or bill overage up to limit). No minimum term; cancel anytime, runs to end of paid month. Failed payments get a 7-day grace period, pause at day 7, cancel at day 30.
- **Ownership & data:** Customer owns their data (downloadable on cancellation; kept 30 days then deleted along with backups). Sample files are used only for review/build and deleted if rejected. Roald owns the code; customer pays for a running service, with a code export option priced at 20% of the build's original price (`exportFeePercent` in `@repo/scope`).
- **Capacity:** Sean alone reviews and builds; maximum 3 builds in progress at once.

---

## 7. Architecture & technical decisions

### Web app (`roald-ai`)

- **Stack:** Next.js App Router, Turborepo, `pnpm` (exact versions, ≥14-day release age enforced in `pnpm-workspace.yaml`, install scripts denied by default), Biome/Ultracite, Vitest, Playwright E2E.
- **Hosting & data:** Vercel + Neon Postgres (`pg` driver, plain SQL migrations with SHA-256 checksums in `schema_migrations`, no ORM).
- **Auth & email:** Better Auth (email + password, no cookie cache, DB-checked on every page/route) + Resend (React Email templates in user's locale; dev logs links as `email.dev_link` JSON).
- **Background jobs:** Postgres `jobs` table (`FOR UPDATE SKIP LOCKED`, leases, exponential backoff), triggered by a GitHub Actions schedule (`/api/jobs/run` every 30 minutes with `CRON_SECRET`, a safety net for retries) and `after(kickJobs)`.
- **AI models (`@repo/model`):** Direct `fetch` to OpenRouter (`allow_fallbacks: false`, `data_collection: "deny"`), no agent framework for interviews.
  - **Hong Kong compliance rule:** Models from **OpenAI, Anthropic, and Google** (`openai/`, `anthropic/`, `google/`) are refused at startup and on every call because their terms do not permit users in Hong Kong.
  - Six purposes configured via `MODEL_<PURPOSE>*` env vars: `website_read`, `interview`, `interview_record`, `synthesis`, `research`, `review_objections` (including optional `_PROVIDERS`, `_PRICE`, and `_REASONING` effort).
  - Every call verifies served model & provider and logs one `model_usage` row.
- **Web search (`@repo/search`):** Parallel Search API (`PARALLEL_API_KEY`), with `SEARCH_FAKE=1` for dev/tests (refused in production). Logs `search_usage` without query text.
- **Security & privacy:**
  - Every signed-in page/route checks session against Postgres itself; `proxy.ts` only redirects signed-out visitors.
  - `/ops` checks `OPERATOR_EMAILS` from Postgres on every request and returns 404 otherwise (`ops-access.test.ts` enforces coverage).
  - `Cache-Control: private, no-store` and `force-dynamic` on signed-in routes.
  - SSRF guard on website fetching (blocks loopback/private IPs; `WEBSITE_FETCH_DEV_ALLOW_HOSTS` dev-only, refused in prod).
  - Structured JSON logs (`@repo/log`) contain IDs, counts, and timings only — never prompt/reply text, names, or business figures.
- **CI:** GitHub Actions on `blacksmith-4vcpu-ubuntu-2404` running `pnpm db:migrate`, `pnpm check`, `turbo typecheck`, `turbo test`, `turbo build`, and `pnpm audit --prod --audit-level=high` on every push to `main`.

### Customer builds (Stage 3, planned)

- One custom app + Postgres container pair per customer on shared AWS EC2 behind Caddy (e.g. `acme.roald.ai`), with per-customer secrets, resource limits, and backups.
- Shared plumbing package for Roald signed-pass SSO (no callback required if Roald is down), hourly usage reporting, stop switch, and per-customer OpenRouter keys.
- Framework follows the build (e.g. chat assistant vs upload/scheduled app); no provider-hosted agent platform.

---

## 8. Visual design & localization

- **Design direction:** Agentic Maison (Sean, 2026-12-28): stone or black ground, one typeface, brass buttons, square corners, no shadows. Light and dark; the page follows the device until the person picks a mode.
- **Colours (`packages/design-system/styles/globals.css`):** the exact values of the design's `tokens.css`, checked by `contrast.test.ts` in both modes. Red is only for error text.
- **Typography:** Mona Sans, then Noto Sans HK for Han characters. Body text is 18px and nothing is smaller than 16px.
- **Public site:** `apps/web` keeps the old orange look, frozen in `packages/design-system/public-site`, until it is retired.
- **Localization:** Every customer-facing string lives in both `packages/internationalization/messages/en.json` and `zh-Hant.json` (parity enforced by tests). Customer-facing copy is still placeholder until design polish. Operator screens (`/ops`) are English-only with inline strings.

---

## 9. Stage 1 production-readiness checklist

Stage 1 code is implemented end-to-end on `main`. Before inviting the first 5–10 real Hong Kong business owners:

- [ ] **Local & E2E verification:** Run full lint, typecheck, unit/integration tests, production build, and Playwright E2E; test full user + operator journeys manually (both EN and zh-Hant) and fix any bugs found.
- [ ] **Real-model testing:** Run end-to-end tests with Sean's chosen HK-permitted OpenRouter model(s) + Parallel Search API across realistic HK SMB scenarios (EN + zh-Hant), checking interview pacing, record extraction, synthesis quality, reasoning token limits, and cost per interview.
- [ ] **Copy & design review:** Replace any rough placeholder copy on `apps/web` and `apps/app` (EN and zh-Hant) needed for the first 10 invitees.
- [ ] **Production infrastructure (ask Sean before creating paid/external accounts):**
  - Neon Postgres database + run `pnpm db:migrate`
  - Vercel projects for `apps/web` (`roald.ai`) and `apps/app` (`app.roald.ai`), the Jobs workflow calling `/api/jobs/run`
  - Resend domain verification + `RESEND_FROM` / `RESEND_TOKEN`
  - OpenRouter API key + `MODEL_*` slugs/providers/reasoning settings
  - Parallel Search API key (`PARALLEL_API_KEY`)
  - Secrets: `BETTER_AUTH_SECRET`, `CRON_SECRET`, `OPERATOR_EMAILS`, `CONTACT_EMAIL`
  - Bootstrap first operator account via `pnpm operator:invite`

---

## 10. Open checks

Unverified commercial, legal, and technical questions (primarily for calibrating Stage 1 results and preparing Stage 2–3):

1. **Monthly upkeep hours per live build:** Most important unknown — sets the monthly base fee and Sean's solo customer capacity.
2. **Pricing formula calibration:** Tune weights, margin, and monthly base fees (`HK$900` intro / `HK$2,000` standard placeholders) against real Stage 1 builds.
3. **WhatsApp / WeChat demand:** Track `needs_whatsapp_or_wechat` in Stage 1 and confirm whether official WhatsApp Business Platform (Cloud API) stays enabled in Stage 1 scopes or is held back.
4. **Model cost per interview & hosting cost per customer:** Measure actual OpenRouter + Parallel spend per finished interview (early unverified estimate was US\$3–10) and EC2 cost per customer.
5. **OpenRouter per-key spend caps:** Verify whether OpenRouter supports hard spend limits per customer build key (for Stage 3).
6. **Deposit & payment operations (Stage 2):** Confirm HK\$1,000 deposit amount; pick merchant FPS provider (e.g., HSBC Business Collect vs Airwallex) when volume outgrows manual marking; verify legal bank account name shown to FPS payers vs Roald brand; check HK card surcharge rules.
7. **Mailbox access approvals:** Check whether Google/Microsoft require app verification before a customer build can read a mailbox (`reads_mailbox` is currently gated out).
8. **Cantonese/English dictation:** Benchmark ~20 real recordings across Deepgram, Google Cloud, Azure, and Soniox (zero audio retention required).
9. **Legal & compliance (Stage 2 public launch):** Terms of Service, Privacy Notice (HK PDPO, OpenRouter/subprocessor disclosure, sample file retention/deletion, audio rules), and confirming chosen AI model makers' regional terms permit commercial use in Hong Kong.
