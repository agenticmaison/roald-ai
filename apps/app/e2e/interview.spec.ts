import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { upload } from "@repo/proposals/fixtures";
import pg from "pg";
import { E2E } from "../playwright.config";
import { standInForCal, tellBooking } from "./cal";
import { createAccount, emails, PASSWORD, typeNumber } from "./helpers";

// The whole path against the dev server, the fake model server and a local
// business website: someone joins with an invite code, their questions are
// prepared from the website and a search, and they land on the opening; turns
// until all five are covered (one in Traditional Chinese, one that fails and
// is retried), a resume on a fresh 375px browser with a recap; then Sean's side
// (/ops, a 404 for everyone else): the file to work from, a bad and a good
// upload, an edit and "Send now"; then the customer's proposals, which nobody
// else can open and nothing of Sean's reaches, at 50% off for 24 hours.
// They book a call, which keeps the 50%, change its time and cancel it.
// Screenshots go to e2e/.output/shots.

const SHOTS = "e2e/.output/shots";
const INVITE_LINK = /http\S+\/invite\?token=\S+/;
const OPENING =
  /Acme Trading supplies commercial kitchen equipment to restaurants in Hong Kong\./;
const PROPOSALS = /\/proposals$/;
const SIGN_IN = /\/sign-in$/;
// Hides the Next.js dev indicator in screenshots.
const HIDE_DEV = "nextjs-portal { display: none !important; }";
const HOST = "acme-trading.localhost";
const CODE = `E2E-IV-${Date.now()}`;

process.loadEnvFile(".env.local");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

test.afterAll(async () => {
  await db.query("DELETE FROM access_code_uses WHERE code = $1", [CODE]);
  await db.query("DELETE FROM access_codes WHERE code = $1", [CODE]);
  await db.end();
});

/** Opens an invitation link, sets the password and goes in. */
const accept = async (page: Page, link: string) => {
  await page.goto(link);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
};

const ANSWER_BOX = /Your answer|你的回答/;

/** The one question on screen. */
const question = (page: Page) => page.getByTestId("question");

const answer = async (page: Page, text: string) => {
  const before = (await question(page).textContent()) as string;
  const box = page.getByLabel(ANSWER_BOX);
  await expect(box).toBeEditable();
  await box.fill(text);
  await box.press("Enter");
  await expect(question(page)).not.toHaveText(before);
  await expect(box).toBeEditable();
};

// The ring shows the same number a moment later, so read what was stored.
const expectCovered = (count: number) =>
  expect
    .poll(
      async () => {
        const { rows } = await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM interviews, jsonb_each(coverage)
            WHERE website_host = $1 AND value = 'true'`,
          [HOST]
        );
        return rows[0]?.n;
      },
      { timeout: 20_000 }
    )
    .toBe(count);

interface Box {
  width: number;
  x: number;
}

// The header and the page content share one page width: the seal sits
// on the content's left edge, and on full-width pages the last control (Sign
// out; signed-out pages have none) sits on its right edge.
const expectAligned = async (
  p: Page,
  bothEdges = false,
  column = p.locator("main > div > div").first()
) => {
  const brand = (await p.locator("header a").first().boundingBox()) as Box;
  const content = (await column.boundingBox()) as Box;
  expect(Math.abs(brand.x - content.x)).toBeLessThanOrEqual(1);
  if (bothEdges) {
    const lastControl = (await p
      .locator("header button:visible")
      .last()
      .boundingBox()) as Box;
    expect(
      Math.abs(lastControl.x + lastControl.width - (content.x + content.width))
    ).toBeLessThanOrEqual(1);
  }
};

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
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/");
  return page;
};

test("from an invite code to three proposals", async ({ browser, page }) => {
  test.setTimeout(360_000);
  // One free interview per website host: clear earlier runs.
  await db.query("DELETE FROM interviews WHERE website_host = $1", [HOST]);
  const email = `e2e-${Date.now()}@example.com`;

  // The operator, an address in OPERATOR_EMAILS, gets in with the script's link.
  await db.query('DELETE FROM "user" WHERE email = $1', [E2E.operatorEmail]);
  const printed = execFileSync(
    "node",
    ["../../packages/ops/scripts/invite-operator.ts", E2E.operatorEmail],
    {
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_APP_URL: E2E.appUrl },
    }
  );
  const opsContext = await browser.newContext({
    baseURL: E2E.appUrl,
    viewport: { width: 1440, height: 1000 },
  });
  const ops = await opsContext.newPage();
  await accept(ops, printed.match(INVITE_LINK)?.[0] as string);
  await ops.waitForURL("**/ops");

  // Nobody gets in without signing in, or around the confirmed address.
  await page.goto("/interview");
  await expect(page).toHaveURL(SIGN_IN);
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    data: { email: "self@example.com", name: "", password: PASSWORD },
    headers: { Origin: E2E.appUrl },
  });
  expect(signUp.status()).toBe(400);

  // They join with a code and tell us their website. Their questions are
  // prepared from it and from a search, and an email says so.
  await db.query("DELETE FROM attempts");
  await db.query(
    "INSERT INTO access_codes (code, max_uses, created_by) VALUES ($1, 1, $2)",
    [CODE, E2E.operatorEmail]
  );
  const told = emails("questions").length;
  await typeNumber(page, await createAccount(page, email));
  await page.waitForURL("**/code");
  await page.getByLabel("Invite code").fill(CODE);
  await page.getByRole("button", { name: "Start now" }).click();
  await page.waitForURL("**/business");
  await page.getByLabel("Business name").fill("Acme Trading");
  await page.getByLabel("Website", { exact: true }).fill(E2E.siteUrl);
  await page.getByLabel("Your role").selectOption("owner");
  await page.getByLabel("Team size").selectOption("6-20");
  await page.getByRole("button", { name: "Prepare my questions" }).click();
  await expect
    .poll(() => emails("questions").length, { timeout: 30_000 })
    .toBe(told + 1);
  await ops.goto("/ops");
  const row = ops.getByTestId("person-row").filter({ hasText: email });
  await expect(row).toContainText("Questions ready");

  // The page they are waiting on lets them start when the questions are there.
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.waitForURL("**/interview");
  await expect(question(page)).toContainText(OPENING);
  await ops.reload();
  await expect(row).toContainText("Interviewing");
  // Home leads back to it, and there is nothing to read back yet.
  await page.goto("/");
  await page.waitForURL("**/interview");
  await expectAligned(page, true, page.locator("main > div > div").last());
  const readBack = page.getByRole("button", {
    name: "See your earlier answers",
  });
  await expect(readBack).toHaveCount(0);
  await expectCovered(0);
  await page.screenshot({
    path: `${SHOTS}/opening-desktop.png`,
    style: HIDE_DEV,
  });

  // The mandate, then the number in Traditional Chinese: Roald mirrors it.
  await answer(
    page,
    "Orders that come in on WhatsApp get lost before they reach the warehouse."
  );
  await expectCovered(1);
  await answer(page, "我哋每星期大約有四十張單。");
  await expect(question(page)).toContainText("有咩顯示問題");
  await expectCovered(2);
  await page.screenshot({
    path: `${SHOTS}/chinese-turn-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // A reply that fails shows an error and a retry; the answer is kept.
  const box = page.getByLabel("Your answer");
  await box.fill("Customers complain about missing deliveries. #fail");
  await box.press("Enter");
  await expect(page.getByTestId("problem")).toHaveText(
    "We couldn’t write the next question. Your answers are saved."
  );
  await page.screenshot({
    path: `${SHOTS}/error-desktop.png`,
    style: HIDE_DEV,
  });
  const failedOn = (await question(page).textContent()) as string;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("problem")).toHaveCount(0);
  await expect(question(page)).not.toHaveText(failedOn);

  // Everything said so far can be read back.
  await readBack.click();
  const answers = page.getByTestId("answers").getByRole("listitem");
  await expect(answers).toHaveCount(3);
  await expect(answers.first()).toContainText(OPENING);
  await expect(answers.first()).toContainText("get lost before they reach");
  await page.screenshot({
    path: `${SHOTS}/answers-desktop.png`,
    style: HIDE_DEV,
  });
  await page.keyboard.press("Escape");
  await expect(answers).toHaveCount(0);
  await answer(
    page,
    "A customer sends a WhatsApp to sales, sales copies it into Excel, the warehouse picks it, and it's done when it's delivered."
  );
  await expectCovered(3);

  // Leave for two hours, come back on a phone: a recap.
  const { rows } = await db.query<{ id: string }>(
    "UPDATE interviews SET last_active_at = now() - interval '2 hours' WHERE website_host = $1 RETURNING id",
    [HOST]
  );
  const interviewId = rows[0]?.id as string;
  const phone = await signIn(browser, email, true);
  await phone.goto("/interview");
  await expect(question(phone)).toContainText("Welcome back");
  await expect(phone.getByLabel("Your answer")).toBeEditable();
  await expect(phone.getByText("Topic 4 of 5: Your systems")).toBeVisible();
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
  await expectCovered(4);
  await answer(phone, "Chasing payment takes a lot of time too.");
  // A message refused because another tab's reply is being written comes
  // back to the box instead of vanishing.
  await phone.route(
    "**/api/interview/turn",
    (route) => route.fulfill({ status: 409, json: { error: "busy" } }),
    { times: 1 }
  );
  const phoneBox = phone.getByLabel("Your answer");
  await phoneBox.fill("Yes, that's right.");
  await phone.getByRole("button", { name: "Send" }).click();
  await expect(phone.getByTestId("problem")).toContainText(
    "Your answer didn’t send."
  );
  await expect(phoneBox).toHaveValue("Yes, that's right.");
  await expectCovered(4);
  // The text is still in the box; the last answer moves on by itself.
  await phone.getByRole("button", { name: "Send again" }).click();

  // Once all five items are covered and saved, the interview ends and the
  // page says when to expect the proposals.
  await phone.waitForURL("**/interview/done");
  await expect(
    phone.getByRole("heading", { name: "Thank you for taking the time" })
  ).toBeVisible();
  await phone.screenshot({
    path: `${SHOTS}/waiting-phone.png`,
    style: HIDE_DEV,
  });
  await page.goto("/interview/done");
  await expectAligned(page);
  await page.getByRole("button", { name: "Read back your answers" }).click();
  await expect(answers).toHaveCount(8);
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: `${SHOTS}/waiting-desktop.png`,
    style: HIDE_DEV,
  });

  // Nothing for the customer to open yet, and none of Sean's side either:
  // every /ops page and route is a plain 404.
  await page.goto("/proposals");
  await page.waitForURL("**/interview/done");
  const { rows: accounts } = await db.query<{ user_id: string }>(
    "SELECT user_id FROM interviews WHERE id = $1",
    [interviewId]
  );
  const person = `/ops/people/${accounts[0]?.user_id}`;
  for (const path of [
    "/ops",
    person,
    `${person}/proposals`,
    `${person}/preview`,
    `/api${person}/brief`,
    `/api${person}/transcript`,
  ]) {
    expect((await page.request.get(path)).status(), path).toBe(404);
  }
  for (const path of ["/api/ops/proposals", "/api/ops/proposals/send"]) {
    const response = await page.request.post(path, {
      data: { file: "{}", interviewId, version: 1 },
    });
    expect(response.status(), path).toBe(404);
  }

  // Sean's page about them: the whole interview, and the same as a file.
  await ops.goto("/ops");
  await expect(row).toContainText("Needs proposals");
  await expectAligned(ops, true);
  await ops.screenshot({ path: `${SHOTS}/dashboard.png`, style: HIDE_DEV });
  await row.getByRole("link").click();
  await ops.waitForURL(`**${person}`);
  await expect(ops.getByRole("complementary")).toContainText(email);
  await expect(
    ops.getByRole("region", { name: "Interview" }).getByRole("listitem")
  ).toHaveCount(8);
  await ops.screenshot({ path: `${SHOTS}/person.png`, style: HIDE_DEV });
  const download = async (name: string) => {
    const downloading = ops.waitForEvent("download");
    await ops.getByRole("link", { exact: true, name }).click();
    const file = await downloading;
    return {
      name: file.suggestedFilename(),
      text: readFileSync(await file.path(), "utf8"),
    };
  };
  const transcript = await download("Download transcript");
  expect(transcript.name).toBe("acme-trading-interview.txt");
  expect(transcript.text).toContain("Orders that come in on WhatsApp get lost");

  // The file to work from says nothing about who they are.
  const brief = await download("Download");
  expect(brief.name).toBe("acme-trading-proposals.md");
  expect(brief.text).toContain("Orders that come in on WhatsApp get lost");
  expect(brief.text).not.toContain(email);

  // A bad answer says what is wrong. A good one becomes the draft.
  const answerFile = upload(interviewId);
  const choose = (body: unknown) =>
    ops.getByLabel("The file from Claude or Codex").setInputFiles({
      buffer: Buffer.from(JSON.stringify(body)),
      mimeType: "application/json",
      name: "proposals.json",
    });
  await choose({ ...answerFile, builds: answerFile.builds.slice(1) });
  await expect(ops.getByRole("alert").first()).toContainText(
    "We couldn’t use that file."
  );
  await choose(answerFile);
  await ops.waitForURL(`**${person}/proposals`);
  await expect(ops.getByText("PRIVATE why").first()).toBeVisible();
  await ops.screenshot({
    path: `${SHOTS}/check.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // An edit saves by itself. The customer still can't see anything.
  await ops
    .getByLabel("Your problem, build 1")
    .fill("Orders get lost between WhatsApp and the warehouse.");
  await expect(ops.getByText("All changes saved")).toBeVisible();
  await page.goto("/proposals");
  await page.waitForURL("**/interview/done");
  expect(emails("proposals")).toHaveLength(0);
  await ops.getByRole("button", { name: "Send proposals" }).click();
  await ops.getByRole("button", { name: "Send now" }).click();
  await ops.waitForURL(`**${person}`);
  expect(emails("proposals").map((line) => line.url)).toEqual([
    `${E2E.appUrl}/proposals?locale=en`,
  ]);
  await ops.goto("/ops");
  await expect(row).toContainText("50% off ends");

  // The customer's page: the three builds, half price, and the time left.
  await page.goto("/proposals");
  const builds = page.getByRole("article");
  await expect(builds).toHaveCount(3);
  await expect(builds.nth(0)).toContainText(
    "Orders get lost between WhatsApp and the warehouse."
  );
  await expect(builds.nth(1)).toContainText("Our pick");
  await expect(builds.nth(0)).toContainText("HK$10,000");
  await expect(builds.nth(0)).not.toContainText("HK$20,000");
  await expect(page.getByRole("region", { name: "Your call" })).toContainText(
    "hours left"
  );
  await page.screenshot({
    path: `${SHOTS}/proposals.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await phone.goto("/proposals");
  await phone.screenshot({
    path: `${SHOTS}/proposals-phone.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  // Nothing that only Sean sees, in the page or the data sent with it.
  const html = await (await page.request.get("/proposals")).text();
  expect(html).toContain("Payment chaser");
  for (const secret of ["PRIVATE", "facebook.com", "dataSource"]) {
    expect(html).not.toContain(secret);
  }

  // Someone else who is signed in gets none of it.
  await ops.goto("/proposals");
  await expect(ops).not.toHaveURL(PROPOSALS);

  // Booking: Cal.com's calendar in our page, then its news about the booking.
  await standInForCal(page);
  await page.getByRole("link", { name: "Book a call" }).click();
  await expect(page.getByText("to keep 50% off")).toBeVisible();
  await expect(page.getByTestId("cal")).toContainText("maison/builds");
  await expect(page.getByTestId("cal")).toContainText(interviewId);
  await page.screenshot({ path: `${SHOTS}/book.png`, style: HIDE_DEV });
  const startsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const first = { interviewId, startsAt, uid: `${interviewId}-1` };
  expect(await tellBooking(page, "CREATED", first, "someone else's")).toBe(401);
  expect(await tellBooking(page, "CREATED", first)).toBe(200);
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.waitForURL("**/proposals/booked");
  await expect(page.getByRole("listitem")).toContainText([
    "calendar invitation",
    "go through the builds",
    "50% off is saved",
  ]);
  await page.screenshot({ path: `${SHOTS}/booked.png`, style: HIDE_DEV });

  // Another time, once the 24 hours are over: still half price.
  await db.query(
    "UPDATE proposals SET offer_ends_at = now() WHERE interview_id = $1",
    [interviewId]
  );
  await page.getByRole("link", { name: "Change the time" }).click();
  await expect(page.getByTestId("cal")).toContainText(
    `reschedule/${first.uid}`
  );
  const second = {
    interviewId,
    replaces: first.uid,
    startsAt: new Date(startsAt.getTime() + 60 * 60 * 1000),
    uid: `${interviewId}-2`,
  };
  expect(await tellBooking(page, "RESCHEDULED", second)).toBe(200);
  await page.getByRole("button", { name: "Confirm" }).click();
  await page.waitForURL("**/proposals/booked");
  await page.getByRole("link", { name: "See your proposals" }).click();
  await expect(page.getByRole("region", { name: "Your call" })).toContainText(
    "Your 50% off is saved."
  );
  await expect(builds.nth(0)).toContainText("HK$10,000");
  await page.screenshot({
    path: `${SHOTS}/proposals-booked.png`,
    style: HIDE_DEV,
  });
  await ops.goto("/ops");
  await expect(row).toContainText("Call booked");
  await row.getByRole("link").click();
  await expect(
    ops.getByRole("link", { name: "Join the call" })
  ).toHaveAttribute("href", "https://app.cal.com/video/e2e");
  await ops.screenshot({ path: `${SHOTS}/person-call.png`, style: HIDE_DEV });

  // Cancelled, and the 24 hours are over: the full price, in Chinese.
  expect(await tellBooking(page, "CANCELLED", second)).toBe(200);
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "zh-Hant", url: E2E.appUrl }]);
  await page.reload();
  await expect(builds.nth(0)).toContainText("HK$20,000");
  await expect(builds.nth(1)).toContainText("我們的推薦");
  await page.screenshot({
    path: `${SHOTS}/proposals-ended-zh-Hant.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // What was stored: the record, the flag, events, no reply
  // saved twice, and nothing written about proposals.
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
    // The opening: prepared before the interview.
    unlinked: 1,
    messages: 18,
  });
  const events = await db.query<{ kind: string }>(
    "SELECT DISTINCT kind FROM interview_events WHERE interview_id = $1",
    [interviewId]
  );
  expect(events.rows.map((r) => r.kind).sort()).toEqual(
    expect.arrayContaining(["completed", "message_sent", "opened", "resumed"])
  );
  const usage = await db.query<{ purpose: string }>(
    `SELECT DISTINCT purpose FROM model_usage
      WHERE subject_id = ANY($1::text[]) ORDER BY purpose`,
    [[interviewId, accounts[0]?.user_id]]
  );
  expect(usage.rows.map((r) => r.purpose)).toEqual([
    "interview",
    "interview_record",
    // Prepares the questions.
    "synthesis",
    "website_read",
  ]);

  // Operator views are logged as JSON lines with ids only.
  const opsLines = readFileSync(E2E.serverLog, "utf8")
    .split("\n")
    .filter((line) => line.includes('"ops.'));
  expect(opsLines.some((line) => line.includes(interviewId))).toBe(true);
  for (const line of opsLines) {
    expect(line).not.toContain(E2E.operatorEmail);
    expect(line).not.toContain("Acme");
  }
  await opsContext.close();
});
