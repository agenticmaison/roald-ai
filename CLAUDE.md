# Roald

Roald is a web app for business owners and department heads in Hong Kong. A user signs up, an AI interviewer named Roald asks how their business runs, and Roald proposes three priced builds. The full plan, which is the source of truth, is the "Roald.ai plan" Claude Doc. This repo covers the Roald web app only.

## Layout

- `apps/web`: the public site at roald.ai (port 3001). Locale in the URL: `/` is English, `/zh-Hant` is Traditional Chinese. One statically rendered page; only the invitation form's server action touches the database (`invite_requests`). Needs `DATABASE_URL` and `CONTACT_EMAIL`.
- `apps/app`: the product at app.roald.ai (port 3000). No locale in the URL: the `NEXT_LOCALE` cookie, then `Accept-Language`. Every page puts its content in `<Page>` (`components/page.tsx`), which shares one page width (`PAGE_WIDTH`) with the header, so the wordmark, the language switch and the content line up; narrower reading and form columns sit at its left edge (`column="text"`, `column="form"`).
- `packages/internationalization`: `messages/en.json` and `messages/zh-Hant.json`, plus locale helpers. Uses next-intl.
- `packages/design-system`: shared UI (shadcn components, to be restyled to the marquee direction).
- `packages/auth`: Better Auth (email + password, verified email required) on the shared `pg` Pool, no cookie cache. `getSession()` / `requireSession()` in `session.ts`; sign-up with the business in `sign-up.ts`; the `businesses` table in `businesses.ts`.
- `packages/email`: Resend client and `sendAuthEmail` (React Email templates in the user's locale). Without `RESEND_TOKEN`, development logs each link as one JSON line (`email.dev_link`); production fails.
- `packages/database`: Postgres via `pg`. `getPool()`, `query()`, `transaction()` (server-only). Plain SQL migrations in `migrations/NNNN_description.sql`, applied by `scripts/migrate.ts` and tracked with checksums in `schema_migrations`; never edit an applied file. Numbering: `0001` extensions, `0002`–`0009` the model layer, `0010`–`0011` auth (Better Auth's tables, hand-written to match better-auth 1.7.29; `businesses`), `0030`–`0032` the interview (`interviews`, `interview_messages`, `interview_events`), `0020` the public page (`invite_requests`), `0040`–`0043` synthesis (`syntheses`, `options` and `choices`, `search_usage`, `synthesis_feedback`), `0050`–`0052` the review screen (invoiced and paid marks on `choices`, `choice_marks`, `price_reviews`), `0060`–`0061` rescoping rounds and retries (`options.carried_from`, `syntheses.rescope`, `synthesis_retries`). New migrations take the next free number after the highest on `main`. Branches that add migrations in parallel should each use their own local database (`CREATE DATABASE` in the same container): the runner refuses a pending file that sorts before an applied one.
- `packages/model`: model calls through OpenRouter with plain `fetch` (`complete()`, `stream()`; server-only). `policy.ts` is the one record of models, provider policy and prices per purpose (slugs from `MODEL_*` env vars; OpenAI, Anthropic and Google refused). Each call checks the served model and provider and writes one `model_usage` row.
- `packages/jobs`: Postgres-backed background jobs (`jobs` table, `FOR UPDATE SKIP LOCKED` with a lease, backoff). `enqueue()`, `registerJob()`, `runJobs()`; `apps/app` runs them from `/api/jobs/run` (Vercel Cron, `CRON_SECRET`) and `after(kickJobs)`.
- `packages/model/dev/fake-openrouter.ts`: a fake OpenRouter for local runs and E2E (`npm run model:fake`, port 4010). OpenAI-compatible `/chat/completions` with SSE and a usage chunk; scripted, deterministic Roald turns and schema-generated JSON. Point the app at it with `OPENROUTER_BASE_URL` (dev and tests only; the app refuses to start in production with it set, see `packages/model/dev-only.ts` and `apps/app/instrumentation.ts`).
- `packages/interview`: the interview. `prompt.ts` (Roald's method as his system prompt, record prompt), `record.ts` (the strict interview record schema and the five end conditions), `turn.ts` (one turn: reply lock, user message saved first, streamed reply saved whole, record update in the background), `routes.ts` (route handler bodies with the session and ownership checks), `store.ts` (Postgres), `website/` (SSRF-guarded website reader and the `website_read` job), `server.ts` (wiring; registers the job kinds). `apps/app` has `/interview` and `/api/interview/{turn,state,activity,event,complete}`.
- `packages/search`: web search for synthesis research. `search()` (server-only) through Parallel's Search API with plain `fetch` (`parallel.ts`, `PARALLEL_API_KEY`), or canned results with `SEARCH_FAKE=1` (dev and tests only, refused in production). Every search writes one `search_usage` row with a cost estimate and no query text.
- `packages/synthesis`: the interview record in, three priced options out, as the `synthesis` job. `run.ts` (the steps: record check, map, candidates, research, scores, scopes, pricing with the shrink loop; each step's output saved so a retry resumes; invalid model output retried once with the problems), `gate.ts` (the feasibility gate with its sanity check on low feasibility scores, flagged for the reviewer and never overridden; ranking, three different problems, Roald's pick: all in code), `rescope.ts` (rescoping rounds: the model classifies the feedback into the options objected to and what the user wants; the rest are copied into the new round unchanged, stored prices included; only the objected ones are replaced, and what nothing workable can replace is left out with a note to the user), `prompt.ts`, `store.ts` (Postgres), `view.ts` (what the browser gets: stored prices, `customerView()` scopes, rounds, launch offer), `routes.ts` (status, choose, "Not right? Tell Roald"), `server.ts` (wiring, the options-ready email). A failed round can be retried from `/ops/interviews/[id]` (`requeue()`: back in the queue with a new job, resuming from its saved steps, logged in `synthesis_retries`). `apps/app` has `/interview/done` (the waiting page), `/options`, `/options/rescope` and `/api/synthesis/status`, `/api/options/{choose,feedback,feedback/answer}`. The fake OpenRouter's synthesis replies are in `packages/model/dev/fake-synthesis.ts`.
- `packages/ops`: Sean's review screen for Stage 1 (the operator screens). `access.ts` (`requireOperator()` for pages, `currentOperator()` + `opsNotFound()` for routes: a verified session whose email is in `OPERATOR_EMAILS`, read from the database on every request; anyone else gets a 404 so the area isn't revealed; `logOps()` logs the operator's user id and the interview id, never content), `stats.ts` (the gate, the abandoned rule, medians, where users stop; pure), `store.ts` (Postgres reads for the screens, the invoiced/paid marks, price reviews), `review.ts` (a synthesis round as the reviewer reads it, the gate re-applied), `routes.ts` (route handler bodies). `apps/app` has `/ops` (the gate dashboard), `/ops/invites`, `/ops/interviews`, `/ops/interviews/[id]` and `/ops/usage`, and `/api/ops/{choice,price-review,synthesis/retry}`. Every operator page and route calls the access check itself; `apps/app/lib/ops-access.test.ts` lists them all and fails when one is added without being listed. "Abandoned" means not finished and no activity for 7 days (`ABANDONED_AFTER_DAYS`); "paid" means a choice marked invoiced and its deposit marked paid; the gate is paid of 10 invited, target 3.
- `packages/log`: one JSON line per event on stdout. Ids, counts and timings only; never prompt or reply text, names or business figures.
- `packages/scope`: the scope schema Roald's synthesis outputs (zod, plus a strict JSON Schema for OpenRouter `response_format`), the price formula `priceScope()` with its placeholder weights in `pricing-config.ts`, the launch offer rule, and `formatHkd()`. Pure TypeScript. Reviewer-only fields sit under `review`; give the options page `customerView(scope)`.
- `docker-compose.yml`: local Postgres 17, credentials from the git-ignored root `.env`.
- `packages/next-config`, `packages/seo`, `packages/typescript-config`: shared config.

## Commands

```bash
npm run dev        # both apps
npm run build
npm run typecheck
npm run test
npm run check      # Biome via ultracite; `npm run fix` to autofix
npm run db:up      # start local Postgres (Docker) and wait until healthy
npm run db:down    # stop it (data stays in the named volume)
npm run db:migrate # apply pending migrations to DATABASE_URL
npm run db:new -- create_things   # next numbered empty migration
npm run model:fake # fake OpenRouter on 127.0.0.1:4010 (no key, no live calls)
npm run e2e -w app # Playwright: interview, synthesis, options and the review screen end to end on a free port, with the fake model, fake search and a local test site
```

Local runs without an OpenRouter key: in `apps/app/.env.local` set `OPENROUTER_API_KEY="sk-or-dev-fake"`, `OPENROUTER_BASE_URL="http://127.0.0.1:4010/api/v1"` and each `MODEL_*` to a made-up slug such as `fakemaker/roald-dev`, then run `npm run model:fake` next to `npm run dev`. The website reader refuses loopback and private addresses; to read a local test site, list its `*.localhost` host in `WEBSITE_FETCH_DEV_ALLOW_HOSTS` (also refused in production). To open the review screen locally, sign up, verify, and list that address in `OPERATOR_EMAILS` in `apps/app/.env.local`. The E2E run needs a Chromium: `npx playwright install chromium` once, or `E2E_CHROMIUM_PATH` pointing at one.

Copy `.env.example` to `.env` (Docker Postgres) and `apps/*/.env.example` to `.env.local` before running. The migrate script reads `DATABASE_URL` from the shell, `packages/database/.env`, or `apps/app/.env.local`. The database integration test runs only when `DATABASE_URL` is set to a local database.

## Engineering conventions (from the plan; follow them in every change)

1. **Dependencies.** Pin every dependency to an exact version (no `^` or `~`; `.npmrc` sets `save-exact`). The version must have been published at least two weeks before it's added. Install with `npm install --before=<today minus 14 days>` so transitive packages follow the same rule. `npm view --before` is unreliable: check `npm view <pkg> time` when choosing a version by hand. Commit the lockfile.
2. **Access.** Every signed-in page and every route handler starts with its own session check, read from the database. A proxy or middleware may only redirect a signed-out visitor; it never decides access.
3. **No caching of signed-in content.** Signed-in pages and route handlers render fresh (`dynamic = "force-dynamic"` or equivalent), and responses carry `Cache-Control: private, no-store`. `apps/app` sets that header on every non-static route in `next.config.ts`.
4. **Text.** Every string a user reads lives in both `messages/en.json` and `messages/zh-Hant.json`. A test fails if the two files have different keys. All customer-facing copy is a placeholder until design. Exception: the operator screens (`/ops`) are English only and keep their strings in the components, because only Sean uses them.
5. **Database.** Changes are plain SQL files in a `migrations/` folder. No ORM schema files.
6. **Logs.** One JSON line per request. No names or figures from customer data.
7. **Secrets.** No credential in the repo or a compose file. Everything comes from a git-ignored env file. A missing required value stops the app at startup (t3-env in each app's `env.ts`).
8. **Models.** Every model call writes one usage row with its purpose, tokens and cost. Models, versions and provider policy live in one record. Check each reply against the model and provider that actually served it. Models come through OpenRouter, and only from makers that permit users in Hong Kong. Sean chooses the model.

## Working rules

- Stage 1 only: public page, sign-up and sign-in, the interview, synthesis and scoring, the price formula, the options page. No payment in the app.
- Ask Sean before creating external accounts or anything that costs money (Vercel, Neon, OpenRouter, Resend, a search API, domains).
- Work on a branch and open a pull request against `main`.
