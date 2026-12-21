import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { type Browser, expect, type Page, test } from "@playwright/test";
import pg from "pg";
import { E2E } from "../playwright.config";

// The whole interview against the dev server, the fake model server and a
// local business website: the operator invites someone from the waitlist,
// Roald prepares from the website and a search, the operator edits the opening
// and sends; the person sets a password and lands on that opening;
// turns until all five are covered (one in Traditional Chinese, one that
// fails and is retried), a resume on a fresh 375px browser with a recap;
// then synthesis (fake model, SEARCH_FAKE=1): the waiting page's steps, the
// options page with Roald's pick selected, another option, both languages,
// two "Not right? Tell Roald" rounds (one option objected to and replaced,
// the others kept at their prices; then one objected to with nothing
// workable to replace it, so the round keeps two options and says why),
// choosing a build, and the options-ready
// emails in the server log; then Sean's review screen (/ops): a 404 for the
// user, the interview in full for the operator, a price review, invoiced
// and paid marks, and the gate at 1 of 10. Screenshots go to
// docs/interview/, docs/synthesis/ and docs/ops/.

const SHOTS = "../../docs/interview";
const SYNTH_SHOTS = "../../docs/synthesis";
const OPS_SHOTS = "../../docs/ops";
const HTTPS = /^https:\/\//;
const INVITE_LINK = /http\S+\/invite\?token=\S+/;
const INVITE_PAGE = /\/ops\/invites\/(?!new)/;
const OPENING =
  /Acme Trading supplies commercial kitchen equipment to restaurants in Hong Kong\./;
const SIGN_IN = /\/sign-in$/;
const COPY_EMAILS = /Copy all \d+ emails/;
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

const inviteLinks = (): string[] =>
  devLines()
    .filter((line) => line.kind === "invite")
    .map((line) => line.url);

/** Opens an invitation link, sets the password and goes in. */
const accept = async (page: Page, link: string) => {
  await page.goto(link);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
};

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

interface Box {
  width: number;
  x: number;
}

// The header and the page content share one page width: the wordmark sits
// on the content's left edge, and on full-width pages the last control (the
// language menu) sits on its right edge.
const expectAligned = async (p: Page, bothEdges = false) => {
  const brand = (await p.locator("header a").first().boundingBox()) as Box;
  const lastControl = (await p
    .locator("header button")
    .last()
    .boundingBox()) as Box;
  const content = (await p.locator("main > div").first().boundingBox()) as Box;
  expect(Math.abs(brand.x - content.x)).toBeLessThanOrEqual(1);
  if (bothEdges) {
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
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/");
  return page;
};

test("an interview from invitation to a chosen build", async ({
  browser,
  page,
}) => {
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

  // Someone on the waitlist: the invitation starts from what they left.
  await db.query(
    "INSERT INTO waitlist (email, locale, website) VALUES ($1, 'en', $2)",
    [email, E2E.siteUrl]
  );
  await ops.goto("/ops/waitlist");
  const waiting = ops.getByTestId("waitlist-row").filter({ hasText: email });
  await waiting.getByRole("link", { name: "Invite" }).click();
  await ops.waitForURL("**/ops/invites/new?from=*");
  await expect(ops.getByLabel("Email")).toHaveValue(email);
  await expect(ops.getByLabel("Business website")).toHaveValue(E2E.siteUrl);
  const prepare = ops.getByRole("button", { name: "Prepare" });
  await prepare.click();
  await expect(ops.getByText("Fill this in.")).toBeVisible();
  await ops.getByLabel("Business name").fill("Acme Trading");
  await ops.getByLabel("Team size").selectOption("6-20");
  await ops.getByLabel("Their role").selectOption("owner");
  await prepare.click();

  // Roald reads the local website and searches; then the operator edits what
  // he wrote. Nothing has been emailed yet.
  await ops.waitForURL((url) => INVITE_PAGE.test(url.pathname));
  const openingBox = ops.getByLabel("Roald's opening message");
  await expect(openingBox).toHaveValue(OPENING, { timeout: 30_000 });
  await expect(ops.getByTestId("findings")).toContainText(
    "Kitchen equipment suppliers in Hong Kong"
  );
  expect(inviteLinks()).toEqual([]);
  await ops.screenshot({
    path: `${OPS_SHOTS}/invite-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await openingBox.fill(`${await openingBox.inputValue()} Take your time.`);
  const bankBox = ops.getByLabel("Question bank");
  await bankBox.fill(`${await bankBox.inputValue()}\n- Who covers sick days?`);
  await ops.getByRole("button", { name: "Send invite" }).click();
  await expect(ops.getByText("Sent.")).toBeVisible();
  await expect.poll(() => inviteLinks().length).toBe(1);

  // Sending again leaves the first link working until one is used.
  await ops.getByRole("button", { name: "Save and send again" }).click();
  await expect.poll(() => inviteLinks().length).toBe(2);
  const [firstLink, link] = inviteLinks() as [string, string];
  await ops.goto("/ops/invites");
  const invited = ops.getByTestId("invite-row").filter({ hasText: email });
  await expect(invited).toContainText("Waiting for them");

  // Nobody gets in without it, and nobody can make their own account.
  await page.goto("/interview");
  await expect(page).toHaveURL(SIGN_IN);
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    data: { email: "self@example.com", name: "", password: PASSWORD },
    headers: { Origin: E2E.appUrl },
  });
  expect(signUp.status()).toBe(400);

  await page.goto(link);
  await expectAligned(page);
  await expect(page.getByText(email)).toBeVisible();
  await page.screenshot({
    path: `${SHOTS}/invite-desktop.png`,
    style: HIDE_DEV,
  });
  await accept(page, link);

  // Straight into the interview: Roald's edited opening is already there.
  await page.waitForURL("**/interview");
  await expect(roaldTurns(page)).toHaveCount(1);
  await expect(roaldTurns(page).first()).toContainText(OPENING);
  await expect(roaldTurns(page).first()).toContainText("Take your time.");
  // Setting the password used up every link sent to them.
  await page.goto(firstLink);
  await expect(
    page.getByRole("heading", { name: "This invitation doesn't work any more" })
  ).toBeVisible();
  await ops.reload();
  await expect(invited).toContainText("Accepted");
  await page.goto("/");
  await page.screenshot({ path: `${SHOTS}/home-desktop.png`, style: HIDE_DEV });
  await page.getByRole("link", { name: "Continue" }).click();
  await page.waitForURL("**/interview");
  await expect(progress(page)).toHaveText("0 of 5 covered");
  await expectAligned(page);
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
  await expect(phoneBox).toBeEnabled();
  await expect(phoneBox).toHaveValue("Yes, that's right.");
  await expect(progress(phone)).toHaveText("4 of 5 covered");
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
  await expectAligned(page);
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
  await expectAligned(page, true);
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

  // Not right? Tell Roald: what's wrong, one follow-up, a new round. The
  // user objects to one option: the other two carry over unchanged, at the
  // same prices, and only the objected one is replaced.
  const priceOf = async (index: number) =>
    await options.nth(index).getByTestId("launch-price").textContent();
  const inboxPrice = await priceOf(0);
  const chaserPrice = await priceOf(2);
  await expect(page.getByText("3 free rounds left")).toBeVisible();
  await page.getByRole("link", { name: "Not right? Tell Roald" }).click();
  await page.waitForURL("**/options/rescope");
  await page
    .getByLabel("What doesn't fit?")
    .fill("The stock check isn't a big deal. Quotes are the real problem.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("rescope-transcript")).toContainText(
    "Which part of the business"
  );
  await page.screenshot({
    path: `${SYNTH_SHOTS}/rescope-desktop.png`,
    style: HIDE_DEV,
  });
  await page.getByLabel("Your answer").fill("Quotes first.");
  await page.getByRole("button", { name: "Work on new options" }).click();
  await page.waitForURL("**/interview/done");
  await expect(page.getByText("Round 2")).toBeVisible();
  // A rescoping round reads the feedback instead of mapping again.
  await expect(page.getByTestId("steps")).toContainText(
    "Reading what you told Roald"
  );
  await expect(page.getByTestId("steps")).not.toContainText(
    "Mapping how things run today"
  );
  await expect(
    page.getByText("keeping the options you didn't object to")
  ).toBeVisible();
  await page.waitForURL("**/options", { timeout: 60_000 });
  await expect(page.getByText("Your options, round 2")).toBeVisible();
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toContainText("Order inbox");
  await expect(options.nth(1)).toContainText("Reorder alert");
  await expect(options.nth(2)).toContainText("Payment chaser");
  await expect(options.nth(0).getByTestId("option-origin")).toHaveText(
    "Kept from round 1"
  );
  await expect(options.nth(1).getByTestId("option-origin")).toHaveText(
    "New this round"
  );
  expect(await priceOf(0)).toBe(inboxPrice);
  expect(await priceOf(2)).toBe(chaserPrice);
  // The pick stays where it was.
  await expect(pick).toContainText("Payment chaser");
  await expect(page.getByTestId("rescope-summary")).toContainText(
    "You kept 2 options from round 1"
  );
  await expect(page.getByTestId("rescope-note")).toHaveCount(0);
  await expect(page.getByText("2 free rounds left")).toBeVisible();
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-round-2-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // A third round where nothing workable replaces the objected option: the
  // round still finishes, with the two kept options and a note saying why.
  await page.getByRole("link", { name: "Not right? Tell Roald" }).click();
  await page.waitForURL("**/options/rescope");
  await page
    .getByLabel("What doesn't fit?")
    .fill("The reorder alert isn't needed. Can you track the couriers?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("rescope-transcript")).toContainText(
    "Which part of the business"
  );
  await page.getByLabel("Your answer").fill("Deliveries.");
  await page.getByRole("button", { name: "Work on new options" }).click();
  await page.waitForURL("**/interview/done");
  await page.waitForURL("**/options", { timeout: 60_000 });
  await expect(page.getByText("Your options, round 3")).toBeVisible();
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toContainText("Order inbox");
  await expect(options.nth(1)).toContainText("Payment chaser");
  expect(await priceOf(0)).toBe(inboxPrice);
  expect(await priceOf(1)).toBe(chaserPrice);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "2 things we could build"
  );
  const note = page.getByTestId("rescope-note");
  await expect(note).toContainText(
    "Roald couldn't find a workable build for that request"
  );
  await expect(note).toContainText("no published way to connect");
  await expect(note).toContainText("So this round has 2 options, not three.");
  await expect(page.getByText("1 free round left")).toBeVisible();
  // Still nothing reviewer-only in the page.
  const rescopeHtml = await page.content();
  for (const reviewOnly of ["Feasibility 2", "Courier portal watcher"]) {
    expect(rescopeHtml).not.toContain(reviewOnly);
  }
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-round-3-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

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
  await options.nth(0).click();
  await expect(
    page.getByRole("button", { name: "Choose this build instead" })
  ).toBeVisible();

  // The options-ready email, once per round, links to the options page.
  const readyLinks = devLines()
    .filter((line) => line.kind === "options_ready")
    .map((line) => line.url);
  expect(readyLinks).toEqual([
    `${E2E.appUrl}/options?locale=en`,
    `${E2E.appUrl}/options?locale=en`,
    `${E2E.appUrl}/options?locale=en`,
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
    // The opening: prepared before the interview and edited by the operator.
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
    { round: 3, status: "complete", options: 2 },
  ]);
  // Kept options are copies of round 1's rows, with the stored prices.
  const carried = await db.query(
    `SELECT s.round, o.position, o.carried_from IS NOT NULL AS carried,
            o.original_price = f.original_price
              AND o.launch_price = f.launch_price
              AND o.monthly_fee_introductory = f.monthly_fee_introductory
              AND o.monthly_fee_standard = f.monthly_fee_standard
              AND o.price = f.price
              AND o.pricing_config_version = f.pricing_config_version AS same_price
       FROM options o JOIN syntheses s ON s.id = o.synthesis_id
       LEFT JOIN options f ON f.id = o.carried_from
      WHERE s.interview_id = $1 AND s.round > 1 ORDER BY s.round, o.position`,
    [interviewId]
  );
  expect(carried.rows).toEqual([
    { round: 2, position: 1, carried: true, same_price: true },
    { round: 2, position: 2, carried: false, same_price: null },
    { round: 2, position: 3, carried: true, same_price: true },
    { round: 3, position: 1, carried: true, same_price: true },
    { round: 3, position: 2, carried: true, same_price: true },
  ]);
  const jobs = await db.query(
    "SELECT status FROM jobs WHERE kind = 'synthesis' AND payload->>'interviewId' = $1",
    [interviewId]
  );
  expect(jobs.rows).toEqual([
    { status: "done" },
    { status: "done" },
    { status: "done" },
  ]);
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
  // Later rounds reuse the research round 1 paid for.
  expect(searches.rows).toEqual([{ provider: "fake", n: 3 }]);
  const usage = await db.query<{ purpose: string }>(
    `SELECT DISTINCT purpose FROM model_usage
      WHERE subject_id = $1 OR subject_id = ANY($2::text[])
         OR subject_id = (SELECT user_id FROM interviews WHERE id::text = $1)
      ORDER BY purpose`,
    [interviewId, rounds.rows.map((r) => r.id)]
  );
  expect(usage.rows.map((r) => r.purpose)).toEqual([
    "interview",
    "interview_record",
    "research",
    "synthesis",
    "website_read",
  ]);

  // ------------------------------------------------ Sean's review screen

  // The user who just chose a build is not an operator: every /ops page
  // and route is a plain 404.
  for (const path of [
    "/ops",
    "/ops/waitlist",
    "/ops/invites",
    "/ops/invites/new",
    "/ops/interviews",
    `/ops/interviews/${interviewId}`,
    "/ops/usage",
  ]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
  }
  for (const path of [
    "/api/ops/invites",
    "/api/ops/invites/prepare",
    "/api/ops/invites/preparation",
    "/api/ops/invites/send",
    "/api/ops/choice",
    "/api/ops/price-review",
    "/api/ops/synthesis/retry",
  ]) {
    const response = await page.request.post(path, {
      data: {
        interviewId,
        action: "mark_paid",
        synthesisId: rounds.rows[0]?.id,
      },
    });
    expect(response.status(), path).toBe(404);
  }

  // The gate before Sean marks anything.
  await ops.goto("/ops");
  await expect(ops.getByTestId("gate-paid")).toHaveText("0");

  // The interview, from the list.
  await ops.goto("/ops/interviews");
  const row = ops.getByTestId("interview-row").filter({ hasText: HOST });
  await expect(row).toContainText("Acme Trading");
  await expect(row).toContainText("Yes");
  await row.getByRole("link", { name: "Acme Trading" }).click();
  await ops.waitForURL(`**/ops/interviews/${interviewId}`);
  await expect(ops.getByTestId("interview-facts")).toContainText(email);
  await expect(ops.getByTestId("transcript")).toContainText(
    "Orders that come in on WhatsApp get lost"
  );
  await expect(ops.getByTestId("record")).toContainText("Workflows");
  await expect(ops.getByTestId("website")).toContainText(
    "Acme Trading supplies commercial kitchen equipment"
  );
  await ops.screenshot({
    path: `${OPS_SHOTS}/interview-top-desktop.png`,
    style: HIDE_DEV,
  });

  // Every round, with what the options page never shows: scores with
  // reasoning, value types, the candidates synthesis dropped, the research
  // sources as links, and what each rescoping round kept and replaced.
  await expect(ops.getByTestId("round-1")).toBeVisible();
  const second = ops.getByTestId("round-2");
  await expect(second.getByTestId("rescope")).toContainText(
    "Option 2, Stock check"
  );
  const latest = ops.getByTestId("round-3");
  await expect(latest.getByTestId("ops-option")).toHaveCount(2);
  await expect(latest.getByTestId("reviewer-only")).toHaveCount(2);
  await expect(latest.getByTestId("reviewer-only").first()).toContainText(
    "Value type"
  );
  await expect(latest.getByTestId("ops-option").first()).toContainText(
    "kept unchanged, stored price"
  );
  await expect(latest.getByTestId("rescope")).toContainText(
    "no published way to connect"
  );
  await expect(latest.getByTestId("candidate").first()).toBeVisible();
  // No failed round, so nothing to retry.
  await expect(
    ops.getByRole("button", { name: "Retry synthesis" })
  ).toHaveCount(0);
  const sources = second.getByTestId("source-link");
  expect(await sources.count()).toBeGreaterThan(0);
  await expect(sources.first()).toHaveAttribute("href", HTTPS);
  await expect(latest.getByTestId("price-breakdown").first()).toContainText(
    "Original price"
  );
  await expect(ops.getByTestId("feedback")).toContainText("Quotes first.");
  await expect(ops.getByTestId("usage")).toContainText("synthesis");
  await latest.getByTestId("candidate").first().locator("summary").click();
  await latest.getByTestId("candidates").scrollIntoViewIfNeeded();
  await ops.screenshot({
    path: `${OPS_SHOTS}/interview-synthesis-desktop.png`,
    style: HIDE_DEV,
  });

  // A price review on the chosen option: Sean's real cost beside the
  // formula's price, and the difference.
  const chosenRow = await db.query<{
    option_id: string;
    original_price: number;
  }>(
    `SELECT c.option_id, o.original_price FROM choices c
       JOIN options o ON o.id = c.option_id WHERE c.interview_id = $1`,
    [interviewId]
  );
  const chosenOption = chosenRow.rows[0] as {
    option_id: string;
    original_price: number;
  };
  const chosenCard = ops.locator(
    `[data-testid="ops-option"][data-option-id="${chosenOption.option_id}"]`
  );
  await expect(chosenCard).toContainText("chosen");
  const review = chosenCard.getByTestId("price-review-form");
  await review.getByLabel("What it would really cost you (HK$)").fill("24,000");
  await review
    .getByLabel("Calibration note")
    .fill("Two connections, not one: the quote template lives in Word.");
  await review.getByRole("button", { name: "Save price review" }).click();
  await expect(chosenCard.getByTestId("real-cost")).toHaveText("HK$24,000");
  const difference = 24_000 - chosenOption.original_price;
  await expect(chosenCard.getByTestId("price-difference")).toContainText(
    `${difference > 0 ? "+" : "-"}HK$${Math.abs(difference).toLocaleString("en-HK")}`
  );
  await chosenCard.getByTestId("price-reviews").scrollIntoViewIfNeeded();
  await ops.screenshot({
    path: `${OPS_SHOTS}/interview-option-review-desktop.png`,
    style: HIDE_DEV,
  });

  // Mark invoiced, then paid; each asks first. Undo paid, then paid again.
  const status = ops.getByTestId("choice-status");
  const confirmAndWait = async (button: string, expected: string) => {
    await ops.getByRole("button", { name: button, exact: true }).click();
    await expect(ops.getByTestId("confirm")).toBeVisible();
    await ops
      .getByRole("button", { name: `Confirm: ${button.toLowerCase()}` })
      .click();
    await expect(status).toContainText(expected);
  };
  await ops.getByTestId("choice").scrollIntoViewIfNeeded();
  await confirmAndWait("Mark invoiced", "invoiced");
  await expect(status).toContainText("deposit not paid");
  await confirmAndWait("Mark deposit paid", "deposit paid");
  await confirmAndWait("Undo paid", "deposit not paid");
  await confirmAndWait("Mark deposit paid", "deposit paid");
  await expect(ops.getByTestId("choice")).toContainText(
    `by ${E2E.operatorEmail}`
  );

  const marked = await db.query(
    `SELECT c.status, c.invoiced_by, c.paid_by, c.paid_at IS NOT NULL AS paid,
            (SELECT array_agg(action ORDER BY created_at) FROM choice_marks m WHERE m.choice_id = c.id) AS marks,
            (SELECT count(*)::int FROM price_reviews r WHERE r.option_id = c.option_id) AS reviews
       FROM choices c WHERE c.interview_id = $1`,
    [interviewId]
  );
  expect(marked.rows[0]).toEqual({
    status: "invoiced",
    invoiced_by: E2E.operatorEmail,
    paid_by: E2E.operatorEmail,
    paid: true,
    marks: ["mark_invoiced", "mark_paid", "undo_paid", "mark_paid"],
    reviews: 1,
  });

  // Once invoiced, the user can't change their choice.
  await page.goto("/options");
  const locked = await page.request.post("/api/options/choose", {
    data: { optionId: chosenOption.option_id },
  });
  expect(locked.status()).toBeGreaterThanOrEqual(400);

  // The gate: 1 of 10 paid.
  await ops.goto("/ops");
  await expect(ops.getByTestId("gate-paid")).toHaveText("1");
  await expect(ops.getByTestId("gate")).toContainText("1 of 10 paid");
  await expect(ops.getByTestId("funnel")).toContainText("WhatsApp / WeChat");
  await expectAligned(ops, true);
  await ops.screenshot({
    path: `${OPS_SHOTS}/dashboard-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await ops.setViewportSize({ width: 375, height: 812 });
  await ops.screenshot({
    path: `${OPS_SHOTS}/dashboard-phone.png`,
    style: HIDE_DEV,
  });
  await ops.setViewportSize({ width: 1440, height: 1000 });

  await ops.goto("/ops/waitlist");
  await expect(ops.getByRole("button", { name: COPY_EMAILS })).toBeVisible();
  await expect(waiting).toContainText("Accepted");

  await ops.goto("/ops/usage");
  await expect(ops.getByTestId("per-interview")).toContainText(HOST);
  await expect(ops.getByTestId("model-purpose")).toContainText("synthesis");
  await expect(ops.getByTestId("search-purpose")).toContainText(
    "system_connection_docs"
  );
  await ops.screenshot({
    path: `${OPS_SHOTS}/usage-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // Operator views are logged as JSON lines with ids only.
  const opsLines = readFileSync(E2E.serverLog, "utf8")
    .split("\n")
    .filter((line) => line.includes('"ops.'));
  expect(opsLines.some((line) => line.includes(interviewId as string))).toBe(
    true
  );
  for (const line of opsLines) {
    expect(line).not.toContain(E2E.operatorEmail);
    expect(line).not.toContain("Acme");
  }
  await opsContext.close();
});
