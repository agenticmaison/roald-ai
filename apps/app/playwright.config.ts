import { defineConfig, devices } from "@playwright/test";

// End-to-end run of the interview, synthesis, the options page and Sean's
// review screen (/ops) against `pnpm --filter app dev`, with the
// fake OpenRouter server and a local business website. No real model is
// called. Run from the repo root:
//
//   pnpm db:up && pnpm --filter app e2e
//
// Needs a Chromium: `pnpm --filter app exec playwright install chromium` once, or set
// E2E_CHROMIUM_PATH to one already on this machine.
//
// Uses apps/app/.env.local for the database and secrets; the variables below
// override the model server, ports and website allowlist for the run.

const APP_PORT = Number(process.env.E2E_APP_PORT ?? 3123);
const MODEL_PORT = Number(process.env.E2E_MODEL_PORT ?? 4011);
const SITE_PORT = Number(process.env.E2E_SITE_PORT ?? 4020);
const APP_URL = `http://localhost:${APP_PORT}`;

export const E2E = {
  appUrl: APP_URL,
  // Invited by the script during the run; opens the operator screens (/ops).
  operatorEmail: "e2e-operator@example.com",
  siteUrl: `http://acme-trading.localhost:${SITE_PORT}`,
  serverLog: "e2e/.output/next.log",
};

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.output/results",
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: APP_URL,
    // A step that can't be done fails here, instead of using up the test.
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    // Optional: a Chromium already on this machine, instead of running
    // `playwright install` (which downloads one).
    launchOptions: process.env.E2E_CHROMIUM_PATH
      ? { executablePath: process.env.E2E_CHROMIUM_PATH }
      : {},
  },
  webServer: [
    {
      command: "node ../../packages/model/dev/fake-openrouter.ts",
      url: `http://127.0.0.1:${MODEL_PORT}/health`,
      env: {
        FAKE_OPENROUTER_PORT: String(MODEL_PORT),
        // Slow enough to watch the waiting page's steps move.
        FAKE_OPENROUTER_SYNTHESIS_DELAY_MS: "700",
      },
      reuseExistingServer: false,
    },
    {
      command: "node e2e/site-server.ts",
      port: SITE_PORT,
      env: { E2E_SITE_PORT: String(SITE_PORT) },
      reuseExistingServer: false,
    },
    {
      command: `mkdir -p e2e/.output && pnpm --filter app dev -p ${APP_PORT} > ${E2E.serverLog} 2>&1`,
      cwd: ".",
      url: `${APP_URL}/sign-in`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        BETTER_AUTH_URL: APP_URL,
        NEXT_PUBLIC_APP_URL: APP_URL,
        OPENROUTER_BASE_URL: `http://127.0.0.1:${MODEL_PORT}/api/v1`,
        WEBSITE_FETCH_DEV_ALLOW_HOSTS: "acme-trading.localhost",
        RESEND_TOKEN: "",
        MODEL_SYNTHESIS: "fakemaker/roald-dev",
        MODEL_RESEARCH: "fakemaker/roald-dev",
        // Canned search results: no Parallel calls.
        SEARCH_FAKE: "1",
        PARALLEL_API_KEY: "",
        CONTACT_EMAIL: "hello@roald.ai",
        LAUNCH_OFFER_CLOSED: "",
        OPERATOR_EMAILS: "e2e-operator@example.com",
      },
    },
  ],
});
