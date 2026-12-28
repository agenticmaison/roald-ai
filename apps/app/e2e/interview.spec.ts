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
// then synthesis (fake model, SEARCH_FAKE=1): held until the operator sends
// it, the proposals page with Roald's pick first and selected, another option, both
// languages, the two free revisions through the chat (one option objected to
// and replaced, the others kept at their prices; then one objected to with
// nothing workable to replace it, so the round keeps two options and says
// why), choosing a build and its deposit invoice, and the options-ready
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

  // Someone on the waitlist: open from the unified pipeline, then invite.
  await db.query(
    "INSERT INTO waitlist (email, locale, website) VALUES ($1, 'en', $2)",
    [email, E2E.siteUrl]
  );
  await ops.goto("/ops");
  const waiting = ops.getByTestId("pipeline-row").filter({ hasText: email });
  await expect(waiting).toContainText("Requested");
  await waiting.getByRole("link", { name: email }).click();
  await ops.waitForURL("**/ops/waitlist/*");
  await ops.getByRole("link", { name: "Invite" }).click();
  await ops.waitForURL("**/ops/invites/new?from=*");
  await expect(ops.getByLabel("Email")).toHaveValue(email);
  await expect(ops.getByLabel("Business website")).toHaveValue(E2E.siteUrl);
  const inviteBtn = ops.getByRole("button", { name: "Invite" });
  await inviteBtn.click();
  await expect(ops.getByText("Fill this in.")).toBeVisible();
  await ops.getByLabel("Business name").fill("Acme Trading");
  await ops.getByLabel("Team size").selectOption("6-20");
  await ops.getByLabel("Their role").selectOption("owner");
  await inviteBtn.click();

  // Roald prepares from the website and search, then automatically emails the invite.
  await ops.waitForURL((url) => INVITE_PAGE.test(url.pathname));
  await expect(ops.getByTestId("opening")).toContainText(OPENING, {
    timeout: 30_000,
  });
  await expect(ops.getByTestId("findings")).toContainText(
    "Kitchen equipment suppliers in Hong Kong"
  );
  await expect.poll(() => inviteLinks().length, { timeout: 30_000 }).toBe(1);
  await ops.screenshot({
    path: `${OPS_SHOTS}/invite-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  // Optional edit before the interview starts still works via the collapsible form.
  await ops.getByText("View or edit opening & question bank").click();
  // By name: the section above has the same id, so the label misses the field.
  const openingBox = ops.locator('textarea[name="opening"]');
  await openingBox.fill(`${await openingBox.inputValue()} Take your time.`);
  const bankBox = ops.getByRole("textbox", { name: "Question bank" });
  await bankBox.fill(`${await bankBox.inputValue()}\n- Who covers sick days?`);
  await ops.getByRole("button", { name: "Save and send again" }).click();
  await expect(ops.getByText("Sent.")).toBeVisible();
  await expect.poll(() => inviteLinks().length).toBe(2);
  const [firstLink, link] = inviteLinks() as [string, string];
  await ops.goto("/ops");
  const invited = ops.getByTestId("pipeline-row").filter({ hasText: email });
  await expect(invited).toContainText("Invited");

  // Nobody gets in without it, and nobody can make their own account.
  await page.goto("/interview");
  await expect(page).toHaveURL(SIGN_IN);
  const signUp = await page.request.post("/api/auth/sign-up/email", {
    data: { email: "self@example.com", name: "", password: PASSWORD },
    headers: { Origin: E2E.appUrl },
  });
  expect(signUp.status()).toBe(400);

  await page.goto(link);
  await expectAligned(page, false, page.locator("h1"));
  await expect(page.getByText(email)).toBeVisible();
  await page.screenshot({
    path: `${SHOTS}/invite-desktop.png`,
    style: HIDE_DEV,
  });
  await accept(page, link);

  // Straight into the interview: Roald's edited opening is already there.
  await page.waitForURL("**/interview");
  await expect(question(page)).toContainText(OPENING);
  await expect(question(page)).toContainText("Take your time.");
  // Setting the password used up every link sent to them.
  await page.goto(firstLink);
  await expect(
    page.getByRole("heading", { name: "This invitation doesn't work any more" })
  ).toBeVisible();
  await ops.reload();
  await expect(invited).toContainText("Interviewing");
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
  const interviewId = rows[0]?.id;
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
    path: `${SYNTH_SHOTS}/waiting-phone.png`,
    style: HIDE_DEV,
  });
  await page.goto("/interview/done");
  await expectAligned(page);
  await page.getByRole("button", { name: "Read back your answers" }).click();
  await expect(answers).toHaveCount(8);
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: `${SYNTH_SHOTS}/waiting-desktop.png`,
    style: HIDE_DEV,
  });

  // Finished proposals wait for the operator: no email, and nothing for the
  // customer to open, until "Send proposals".
  const readyEmails = () =>
    devLines().filter((line) => line.kind === "options_ready");
  const sendRound = async (round: number) => {
    const send = ops.getByRole("button", { name: "Send proposals" });
    await expect(async () => {
      await ops.goto(`/ops/interviews/${interviewId}`);
      await expect(send).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 60_000 });
    expect(readyEmails()).toHaveLength(round - 1);
    await expect(ops.getByTestId("interview-facts")).toContainText(
      "Ready to send"
    );
    await send.click();
    await ops.getByRole("button", { name: "Confirm: send proposals" }).click();
    await expect(send).toHaveCount(0);
    await expect
      .poll(() => readyEmails().length, { timeout: 10_000 })
      .toBe(round);
  };
  const finishedRound = async () => {
    const { rows: finished } = await db.query(
      "SELECT 1 FROM syntheses WHERE interview_id = $1 AND status = 'complete'",
      [interviewId]
    );
    return finished.length;
  };
  await expect.poll(finishedRound, { timeout: 60_000 }).toBe(1);
  await page.goto("/proposals");
  await page.waitForURL("**/interview/done");
  await sendRound(1);
  await page.goto("/proposals");
  await phone.goto("/proposals");

  // The proposals page: three options, Roald's pick first and selected, its
  // scope beside.
  const options = page.getByTestId("option");
  await expect(options).toHaveCount(3);
  await expectAligned(page, true, page.getByTestId("process-orientation"));
  await expect(options.nth(0)).toContainText("Payment chaser");
  await expect(options.nth(1)).toContainText("Order inbox");
  await expect(options.nth(2)).toContainText("Stock check");
  const pick = page.locator('[data-testid="option"][data-pick="true"]');
  await expect(pick).toHaveCount(1);
  await expect(pick).toHaveAttribute("data-selected", "true");
  await expect(pick).toContainText("Pick");
  await expect(page.getByRole("tab", { selected: true })).toHaveCount(1);
  const scope = page.getByTestId("scope");
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Payment chaser"
  );
  await expect(scope).toContainText("Roald's pick");
  await expect(scope).toContainText("Why it's valuable");
  await expect(scope).toContainText("Estimated delivery");
  // Original price struck through, then the launch price; the monthly fee.
  await options.nth(1).click();
  await expect(scope.getByTestId("original-price")).toContainText("HK$20,000");
  await expect(scope.getByTestId("launch-price")).toContainText("HK$10,000");
  await expect(scope.getByTestId("monthly-fee")).toHaveText(
    "Free for 2 months, then HK$900/month"
  );
  await options.nth(0).click();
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
  await options.nth(2).click();
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Stock check"
  );
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("tab", { selected: true })).toBeFocused();
  await expect(scope.getByRole("heading", { level: 2 })).toHaveText(
    "Order inbox"
  );

  // The same page in Traditional Chinese.
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "zh-Hant", url: E2E.appUrl }]);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("方案選項");
  await expect(pick).toContainText("推薦");
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-desktop-zh-Hant.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await phone
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "zh-Hant", url: E2E.appUrl }]);
  await phone.reload();
  await expect(phone.getByTestId("scope")).toContainText("Roald 推薦");
  await phone.screenshot({
    path: `${SYNTH_SHOTS}/options-phone-zh-Hant.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: "en", url: E2E.appUrl }]);
  await page.reload();

  // Two free revisions, asked for in the chat about a proposal: what's wrong,
  // Roald's follow-up, a new round. The user objects to one option: the other
  // two carry over unchanged, at the same prices, and only the objected one
  // is replaced.
  const priceOf = async (index: number) => {
    await options.nth(index).click();
    return await scope.getByTestId("launch-price").textContent();
  };
  const chaserPrice = await priceOf(0);
  const inboxPrice = await priceOf(1);
  await expect(page.getByTestId("process-orientation")).toContainText(
    "revise up to 2 times"
  );
  const chat = page.getByTestId("options-chat");
  const finalRound = chat.getByTestId("chat-final-round-notice");
  const revise = async (
    index: number,
    wrong: string,
    detail: string,
    isFinal: boolean
  ) => {
    await options.nth(index).click();
    await page.getByRole("button", { name: "Chat about this build" }).click();
    await expect(finalRound).toHaveCount(isFinal ? 1 : 0);
    const message = chat.getByRole("textbox", { name: "Ask Roald" });
    await message.fill(wrong);
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByTestId("options-chat-transcript")).toContainText(
      "Which part of the business"
    );
    await expect(message).toBeEnabled();
    await message.fill(detail);
    await message.press("Enter");
    await expect(page.getByTestId("regenerating-banner")).toContainText(
      "Updating this proposal"
    );
  };
  await revise(
    2,
    "The stock check isn't a big deal. Quotes are the real problem.",
    "Quotes first.",
    false
  );
  await page.screenshot({
    path: `${SYNTH_SHOTS}/rescope-desktop.png`,
    style: HIDE_DEV,
  });
  await sendRound(2);
  // The new round replaces the old one in place. The new option scores
  // highest, so it becomes the pick and comes first.
  await expect(options.nth(0)).toContainText("Reorder alert", {
    timeout: 60_000,
  });
  await expect(options).toHaveCount(3);
  await expect(pick).toContainText("Reorder alert");
  await expect(options.nth(1)).toContainText("Order inbox");
  await expect(options.nth(2)).toContainText("Payment chaser");
  await expect(options.nth(0).getByTestId("option-origin")).toHaveText(
    "New this round"
  );
  await expect(options.nth(1).getByTestId("option-origin")).toHaveText(
    "Kept from round 1"
  );
  expect(await priceOf(1)).toBe(inboxPrice);
  expect(await priceOf(2)).toBe(chaserPrice);
  await expect(page.getByTestId("rescope-note")).toHaveCount(0);
  await page.screenshot({
    path: `${SYNTH_SHOTS}/options-round-2-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });

  // A third round where nothing workable replaces the objected option: the
  // round still finishes, with the two kept options and a note saying why.
  await revise(
    0,
    "The reorder alert isn't needed. Can you track the couriers?",
    "Deliveries.",
    true
  );
  await sendRound(3);
  const note = page.getByTestId("rescope-note");
  await expect(note).toContainText(
    "Roald couldn't find a workable build for that request",
    { timeout: 60_000 }
  );
  await expect(note).toContainText("no published way to connect");
  await expect(note).toContainText("So this round has 2 options, not three.");
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).toContainText("Payment chaser");
  await expect(options.nth(1)).toContainText("Order inbox");
  expect(await priceOf(1)).toBe(inboxPrice);
  expect(await priceOf(0)).toBe(chaserPrice);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "2 things we could build"
  );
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
  // Both free revisions are used up.
  await page.getByTestId("option-none").click();
  await expect(page.getByTestId("no-rounds")).toContainText(
    "You've used both of your automated revisions."
  );
  await options.nth(0).click();

  // Choose a build: confirmed in a dialog, recorded, then the deposit
  // invoice. Nothing is charged in the app.
  const selected = await scope.getByRole("heading", { level: 2 }).textContent();
  await page
    .getByRole("button", { name: "Start with HK$3,000 deposit" })
    .click();
  const dialog = page.getByTestId("choose-confirm-dialog");
  await expect(dialog).toContainText(`Start ${selected}?`);
  await expect(dialog).toContainText("Nothing is charged right now.");
  await dialog.getByRole("button", { name: "Confirm & view invoice" }).click();
  await page.waitForURL("**/proposals/deposit");
  const invoice = page.getByTestId("deposit-invoice");
  await expect(invoice).toContainText(`Build deposit — ${selected}`);
  await expect(invoice).toContainText("HK$3,000");
  // It stays chosen, and can still change.
  await page.goto("/proposals");
  const confirmation = page.getByTestId("choice-confirmation");
  await expect(confirmation).toContainText(`You selected ${selected}`);
  await expect(confirmation).toContainText("HK$3,000 deposit");
  await expect(confirmation).toContainText("hello@roald.ai");
  await page.screenshot({
    path: `${SYNTH_SHOTS}/chosen-desktop.png`,
    fullPage: true,
    style: HIDE_DEV,
  });
  await options.nth(1).click();
  await expect(
    page.getByRole("button", { name: "Switch to this build" })
  ).toBeVisible();

  // The options-ready email, once per round, links to the options page.
  const readyLinks = readyEmails().map((line) => line.url);
  expect(readyLinks).toEqual([
    `${E2E.appUrl}/proposals?locale=en`,
    `${E2E.appUrl}/proposals?locale=en`,
    `${E2E.appUrl}/proposals?locale=en`,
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
    "/ops/invites/new",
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
    "/api/ops/synthesis/send",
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

  // The interview, from the unified pipeline (currently For Review).
  await ops.goto("/ops");
  const row = ops.getByTestId("pipeline-row").filter({ hasText: email });
  await expect(row).toContainText("Acme Trading");
  await expect(row).toContainText("For Review");
  await row.getByRole("link", { name: email }).click();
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

  // The unified pipeline now shows Paid.
  await ops.goto("/ops");
  const paidRow = ops.getByTestId("pipeline-row").filter({ hasText: email });
  await expect(paidRow).toContainText("Paid");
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

  await ops.goto("/ops/usage");
  await expect(ops.getByTestId("per-interview")).toContainText(HOST);
  await expect(ops.getByTestId("model-purpose")).toContainText("synthesis");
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
