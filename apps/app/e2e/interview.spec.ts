import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { E2E } from "../playwright.config";

// The whole interview against the dev server, the fake model server and a
// local business website: sign up, start, the opening based on the website,
// turns until all five are covered (one in Traditional Chinese, one that
// fails and is retried), a resume on a fresh 375px browser with a recap, and
// the done page. Screenshots go to docs/interview/.

const SHOTS = "../../docs/interview";
// Hides the Next.js dev indicator in screenshots.
const HIDE_DEV = "nextjs-portal { display: none !important; }";
const HOST = "acme-trading.localhost";
const PASSWORD = "correct horse battery";

process.loadEnvFile(".env.local");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

test.afterAll(async () => {
  await db.end();
});

const devLinks = (): string[] =>
  readFileSync(E2E.serverLog, "utf8")
    .split("\n")
    .filter((line) => line.includes('"email.dev_link"'))
    .map(
      (line) =>
        (JSON.parse(line.slice(line.indexOf("{"))) as { url: string }).url
    );

const ANSWER_BOX = /Your answer|你的回答/;

const roaldTurns = (page: Page) =>
  page.locator('[data-testid="transcript"] > li[data-role="roald"]');

const answer = async (page: Page, text: string) => {
  const before = await roaldTurns(page).count();
  const box = page.getByLabel(ANSWER_BOX);
  await expect(box).toBeEnabled();
  await box.fill(text);
  await box.press("Enter");
  await expect(roaldTurns(page)).toHaveCount(before + 1);
  await expect(box).toBeEnabled();
};

const progress = (page: Page) => page.getByTestId("progress-count");

const signIn = async (browser: Browser, email: string, mobile: boolean) => {
  const context = await browser.newContext({
    baseURL: E2E.appUrl,
    ...(mobile
      ? {
          viewport: { width: 375, height: 812 },
          deviceScaleFactor: 2,
          isMobile: true,
          hasTouch: true,
        }
      : {}),
  });
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/");
  return page;
};

test("an interview from sign-up to the done page", async ({
  browser,
  page,
}) => {
  // One free interview per website host: clear earlier runs.
  await db.query("DELETE FROM interviews WHERE website_host = $1", [HOST]);
  const email = `e2e-${Date.now()}@example.com`;

  // Sign up and confirm the email with the link from the server log.
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByLabel("Business name").fill("Acme Trading");
  await page.getByLabel("Business website").fill(E2E.siteUrl);
  await page.getByLabel("6 to 20").check();
  await page.getByLabel("Owner").check();
  const linksBefore = devLinks().length;
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();
  await expect.poll(() => devLinks().length).toBeGreaterThan(linksBefore);
  await page.goto(devLinks().at(-1) as string);
  await page.goto("/");

  // Start: Roald reads the local website, then opens with what he understood.
  await page.screenshot({ path: `${SHOTS}/home-desktop.png`, style: HIDE_DEV });
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.waitForURL("**/interview");
  const opening = roaldTurns(page).first();
  await expect(opening).toContainText(
    "Acme Trading supplies commercial kitchen equipment to restaurants in Hong Kong."
  );
  await expect(progress(page)).toHaveText("0 of 5 covered");
  await page.screenshot({
    path: `${SHOTS}/opening-desktop.png`,
    style: HIDE_DEV,
  });

  // The mandate, then the number in Traditional Chinese: Roald mirrors it.
  await answer(
    page,
    "Orders that come in on WhatsApp get lost before they reach the warehouse."
  );
  await expect(progress(page)).toHaveText("1 of 5 covered");
  await answer(page, "我哋每星期大約有四十張單。");
  await expect(roaldTurns(page).last()).toContainText("有咩顯示問題");
  await expect(progress(page)).toHaveText("2 of 5 covered");
  await page.screenshot({
    path: `${SHOTS}/chinese-turn-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // A reply that fails shows an error and a retry; the answer is kept.
  const box = page.getByLabel("Your answer");
  await box.fill("Customers complain about missing deliveries. #fail");
  await box.press("Enter");
  await expect(page.getByTestId("turn-error")).toContainText(
    "Roald couldn't reply"
  );
  await page.screenshot({
    path: `${SHOTS}/error-desktop.png`,
    style: HIDE_DEV,
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("turn-error")).toHaveCount(0);
  await expect(roaldTurns(page)).toHaveCount(4);
  await answer(
    page,
    "A customer sends a WhatsApp to sales, sales copies it into Excel, the warehouse picks it, and it's done when it's delivered."
  );
  await expect(progress(page)).toHaveText("3 of 5 covered");

  // Leave for two hours, come back on a phone: transcript and a recap.
  const { rows } = await db.query<{ id: string }>(
    "UPDATE interviews SET last_active_at = now() - interval '2 hours' WHERE website_host = $1 RETURNING id",
    [HOST]
  );
  const interviewId = rows[0]?.id;
  const phone = await signIn(browser, email, true);
  await phone.goto("/interview");
  await expect(roaldTurns(phone).first()).toContainText(
    "Acme Trading supplies"
  );
  await expect(roaldTurns(phone).last()).toContainText("Welcome back");
  await expect(phone.getByLabel("Your answer")).toBeEnabled();
  await phone.screenshot({
    path: `${SHOTS}/resume-recap-phone.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // Finish the interview on the phone.
  await answer(
    phone,
    "Sales decides whether we have stock, from the spreadsheet, and often finds out too late."
  );
  await answer(
    phone,
    "Excel on Microsoft 365, WhatsApp Business, about 40 orders a week, sales would use it."
  );
  await expect(progress(phone)).toHaveText("4 of 5 covered");
  await answer(phone, "Chasing payment takes a lot of time too.");
  await answer(phone, "Yes, that's right.");
  await expect(progress(phone)).toHaveText("5 of 5 covered");
  await expect(phone.getByTestId("finish")).toBeVisible();
  await phone.screenshot({
    path: `${SHOTS}/ready-to-finish-phone.png`,
    style: HIDE_DEV,
  });
  await page.reload();
  await expect(page.getByTestId("finish")).toBeVisible();
  await page.screenshot({
    path: `${SHOTS}/ready-to-finish-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await phone.getByRole("button", { name: "Finish the interview" }).click();
  await phone.waitForURL("**/interview/done");
  await expect(
    phone.getByRole("heading", { name: "Roald is working on your options" })
  ).toBeVisible();
  await phone.screenshot({ path: `${SHOTS}/done-phone.png`, style: HIDE_DEV });
  await page.goto("/interview");
  await page.waitForURL("**/interview/done");
  await page.screenshot({ path: `${SHOTS}/done-desktop.png`, style: HIDE_DEV });

  // What was stored: the record, the flag, events, a queued synthesis job,
  // one usage row per model call, and no reply saved twice.
  const interview = await db.query(
    `SELECT status, completed_at, needs_whatsapp_or_wechat, coverage, active_seconds,
            (SELECT count(*)::int FROM interview_messages WHERE interview_id = i.id) AS messages,
            (SELECT count(*)::int FROM interview_messages WHERE interview_id = i.id AND kind = 'recap') AS recaps,
            (SELECT count(*)::int FROM interview_messages WHERE interview_id = i.id AND role = 'roald' AND model_usage_id IS NULL) AS unlinked
       FROM interviews i WHERE id = $1`,
    [interviewId]
  );
  expect(interview.rows[0]).toMatchObject({
    status: "complete",
    needs_whatsapp_or_wechat: true,
    recaps: 1,
    unlinked: 0,
    messages: 18,
  });
  const events = await db.query<{ kind: string }>(
    "SELECT DISTINCT kind FROM interview_events WHERE interview_id = $1",
    [interviewId]
  );
  expect(events.rows.map((r) => r.kind).sort()).toEqual(
    expect.arrayContaining(["completed", "message_sent", "opened", "resumed"])
  );
  const jobs = await db.query(
    "SELECT status FROM jobs WHERE kind = 'synthesis' AND payload->>'interviewId' = $1",
    [interviewId]
  );
  expect(jobs.rows).toEqual([{ status: "queued" }]);
  const usage = await db.query<{ purpose: string; n: number }>(
    `SELECT purpose, count(*)::int AS n FROM model_usage
      WHERE subject_id = $1 GROUP BY purpose ORDER BY purpose`,
    [interviewId]
  );
  expect(usage.rows.map((r) => r.purpose)).toEqual([
    "interview",
    "interview_record",
    "website_read",
  ]);
});
