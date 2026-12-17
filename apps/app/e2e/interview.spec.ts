import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { E2E } from "../playwright.config";

// The whole interview against the dev server, the fake model server and a
// local business website: sign up, start, the opening based on the website,
// turns until all five are covered (one in Traditional Chinese, one that
// fails and is retried), a resume on a fresh 375px browser with a recap;
// then synthesis (fake model, SEARCH_FAKE=1): the waiting page's steps, the
// options page with Roald's pick selected, another option, both languages,
// a "Not right? Tell Roald" round, choosing a build, and the options-ready
// emails in the server log. Screenshots go to docs/interview/ and
// docs/synthesis/.

const SHOTS = "../../docs/interview";
const SYNTH_SHOTS = "../../docs/synthesis";
// Hides the Next.js dev indicator in screenshots.
const HIDE_DEV = "nextjs-portal { display: none !important; }";
const HOST = "acme-trading.localhost";
const PASSWORD = "correct horse battery";

process.loadEnvFile(".env.local");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

test.afterAll(async () => {
  await db.end();
});

const devLines = (): { kind: string; url: string }[] =>
  readFileSync(E2E.serverLog, "utf8")
    .split("\n")
    .filter((line) => line.includes('"email.dev_link"'))
    .map(
      (line) =>
        JSON.parse(line.slice(line.indexOf("{"))) as {
          kind: string;
          url: string;
        }
    );

const devLinks = (): string[] =>
  devLines()
    .filter((line) => line.kind === "verify_email")
    .map((line) => line.url);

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

test("an interview from sign-up to a chosen build", async ({
  browser,
  page,
}) => {
  test.setTimeout(360_000);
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

  // The waiting page: Roald's steps with the current one marked. The user
  // may leave; an email follows.
  await phone.waitForURL("**/interview/done");
  await expect(
    phone.getByRole("heading", { name: "Roald is working on your options" })
  ).toBeVisible();
  await expect(phone.getByText("You don't need to wait here.")).toBeVisible();
  await expect(phone.getByTestId("steps").locator("li")).toHaveCount(7);
  await expect(
    phone.locator('[data-testid="steps"] li[aria-current="step"]')
  ).toHaveCount(1);
  await phone.screenshot({
    path: `${SYNTH_SHOTS}/waiting-phone.png`,
    style: HIDE_DEV,
  });
  await page.goto("/interview/done");
  await expect(
    page.locator('[data-testid="steps"] li[data-state="done"]').first()
  ).toBeVisible();
  await page.screenshot({
    path: `${SYNTH_SHOTS}/waiting-desktop.png`,
    style: HIDE_DEV,
  });

  // Both pages move to the options when synthesis is done.
  await page.waitForURL("**/options", { timeout: 60_000 });
  await phone.waitForURL("**/options", { timeout: 60_000 });

  // The options page: three options, Roald's pick selected, its scope beside.
  const options = page.getByTestId("option");
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText("Order inbox");
  const pick = page.locator('[data-testid="option"][data-pick="true"]');
  await expect(pick).toHaveCount(1);
  await expect(pick).toHaveAttribute("data-selected", "true");
  await expect(pick).toContainText("Roald's pick");
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
  const scope = page.getByTestId("scope");
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Payment chaser"
  );
  await expect(scope).toContainText("What it does");
  await expect(scope).toContainText("How you'll know it works");
  await expect(scope).toContainText("What it won't do");
  // Original price struck through, then the launch price; the monthly fee.
  await expect(options.nth(0).getByTestId("original-price")).toContainText(
    "HK$19,000"
  );
  await expect(options.nth(0).getByTestId("launch-price")).toContainText(
    "HK$9,500"
  );
  await expect(options.nth(0).getByTestId("monthly-fee")).toHaveText(
    "HK$900 a month"
  );
  // Nothing reviewer-only reaches the browser, in the HTML or the props.
  const html = await page.content();
  for (const reviewOnly of [
    '\\"review\\"',
    '"review"',
    "reasoning",
    "valueType",
    "Courier status reader",
    "Supplier portal sync",
    "Daily order summary",
  ]) {
    expect(html).not.toContain(reviewOnly);
  }
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await phone.screenshot({
    path: `${SYNTH_SHOTS}/options-phone.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // Select another option: by click, then with the arrow keys.
  await options.nth(1).click();
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Stock check"
  );
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { checked: true })).toBeFocused();
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Order inbox"
  );

  // The same page in Traditional Chinese.
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "zh-Hant", url: E2E.appUrl }]);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "三個我們可以建立的項目"
  );
  await expect(pick).toContainText("Roald 推薦");
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-desktop-zh-Hant.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await phone
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "zh-Hant", url: E2E.appUrl }]);
  await phone.reload();
  await expect(phone.getByTestId("scope")).toContainText("Roald 推薦的原因");
  await phone.screenshot({
    path: `${SYNTH_SHOTS}/options-phone-zh-Hant.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "en", url: E2E.appUrl }]);
  await page.reload();

  // Not right? Tell Roald: what's wrong, one follow-up, a new round.
  await expect(page.getByText("3 free rounds left")).toBeVisible();
  await page.getByRole("link", { name: "Not right? Tell Roald" }).click();
  await page.waitForURL("**/options/rescope");
  await page
    .getByLabel("What doesn't fit?")
    .fill("Orders are fine now. Quotes and stock are the real problem.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("rescope-transcript")).toContainText(
    "Which part of the business"
  );
  await page.screenshot({
    path: `${SYNTH_SHOTS}/rescope-desktop.png`,
    style: HIDE_DEV,
  });
  await page.getByLabel("Your answer").fill("Quotes first, then stock.");
  await page.getByRole("button", { name: "Work on new options" }).click();
  await page.waitForURL("**/interview/done");
  await expect(page.getByText("Round 2")).toBeVisible();
  await page.waitForURL("**/options", { timeout: 60_000 });
  await expect(page.getByText("Your options, round 2")).toBeVisible();
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText("Reorder alert");
  await expect(options.nth(1)).toContainText("Quote drafter");
  await expect(page.getByText("2 free rounds left")).toBeVisible();

  // Choose this build: recorded, no payment, an invoice from Sean.
  const selected = await scope.getByRole("heading", { level: 2 }).textContent();
  await page.getByRole("button", { name: "Choose this build" }).click();
  const confirmation = page.getByTestId("choice-confirmation");
  await expect(confirmation).toContainText(`You chose ${selected}`);
  await expect(confirmation).toContainText("HK$3,000 deposit");
  await expect(confirmation).toContainText("hello@roald.ai");
  // No payment fields: nothing to type on this page.
  await expect(page.getByRole("textbox")).toHaveCount(0);
  await page.screenshot({
    path: `${SYNTH_SHOTS}/chosen-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  // It stays chosen, and can still change.
  await page.reload();
  await expect(confirmation).toBeVisible();
  await options.nth(1).click();
  await expect(
    page.getByRole("button", { name: "Choose this build instead" })
  ).toBeVisible();

  // The options-ready email, once per round, links to the options page.
  const readyLinks = devLines()
    .filter((line) => line.kind === "options_ready")
    .map((line) => line.url);
  expect(readyLinks).toEqual([
    `${E2E.appUrl}/options`,
    `${E2E.appUrl}/options`,
  ]);

  // What was stored: the record, the flag, events, both synthesis rounds,
  // one usage row per model call and per search, no reply saved twice.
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
  const rounds = await db.query<{
    id: string;
    round: number;
    status: string;
    options: number;
  }>(
    `SELECT s.id, s.round, s.status,
            (SELECT count(*)::int FROM options o WHERE o.synthesis_id = s.id) AS options
       FROM syntheses s WHERE interview_id = $1 ORDER BY round`,
    [interviewId]
  );
  expect(rounds.rows.map(({ id: _id, ...rest }) => rest)).toEqual([
    { round: 1, status: "complete", options: 3 },
    { round: 2, status: "complete", options: 3 },
  ]);
  const jobs = await db.query(
    "SELECT status FROM jobs WHERE kind = 'synthesis' AND payload->>'interviewId' = $1",
    [interviewId]
  );
  expect(jobs.rows).toEqual([{ status: "done" }, { status: "done" }]);
  const choice = await db.query(
    "SELECT status FROM choices WHERE interview_id = $1",
    [interviewId]
  );
  expect(choice.rows).toEqual([{ status: "chosen" }]);
  const searches = await db.query<{ provider: string; n: number }>(
    `SELECT provider, count(*)::int AS n FROM search_usage
      WHERE subject_id = ANY($1::text[]) GROUP BY provider`,
    [rounds.rows.map((r) => r.id)]
  );
  expect(searches.rows).toEqual([{ provider: "fake", n: 4 }]);
  const usage = await db.query<{ purpose: string }>(
    `SELECT DISTINCT purpose FROM model_usage
      WHERE subject_id = $1 OR subject_id = ANY($2::text[]) ORDER BY purpose`,
    [interviewId, rounds.rows.map((r) => r.id)]
  );
  expect(usage.rows.map((r) => r.purpose)).toEqual([
    "interview",
    "interview_record",
    "research",
    "synthesis",
    "website_read",
  ]);
});
