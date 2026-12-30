import { type Browser, expect, test } from "@playwright/test";
import pg from "pg";
import { E2E } from "../playwright.config";
import { createAccount, emails, typeNumber } from "./helpers";

// Joining against the dev server: Sean makes an invite code; someone creates
// an account, types the emailed number and the code, and tells us about a
// business without a website; someone else has no code, asks for a call and
// Sean emails them one from their page.

const CODE = `E2E-${Date.now()}`;

process.loadEnvFile(".env.local");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

test.beforeAll(async () => {
  await db.query("DELETE FROM attempts");
  await db.query('DELETE FROM "user" WHERE email = $1', [E2E.operatorEmail]);
});

test.afterAll(async () => {
  await db.query("DELETE FROM access_code_uses WHERE code = $1", [CODE]);
  await db.query("DELETE FROM access_codes WHERE code = $1", [CODE]);
  await db.end();
});

const newPage = async (browser: Browser) => {
  const context = await browser.newContext({ baseURL: E2E.appUrl });
  return context.newPage();
};

test("joining with a code, and without one", async ({ browser }) => {
  const ops = await newPage(browser);
  await typeNumber(ops, await createAccount(ops, E2E.operatorEmail));
  await ops.waitForURL("**/ops");
  await ops.getByRole("button", { name: "New code" }).click();
  await ops.getByLabel("Code", { exact: true }).fill(CODE.toLowerCase());
  await ops.getByLabel("How many people can use it").fill("2");
  await ops.getByRole("button", { name: "Create code" }).click();
  const code = ops.getByRole("row").filter({ hasText: CODE });
  await expect(code).toContainText("0 of 2 people");

  // With a code, for a business without a website.
  const page = await newPage(browser);
  const number = await createAccount(page, `join-${Date.now()}@example.com`);
  await typeNumber(page, number === "000000" ? "111111" : "000000");
  await expect(page.getByText("That number didn’t work.")).toBeVisible();
  // Filling the first box with all six is what a phone's autofill does.
  await page.getByLabel("Digit 1").fill(number);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/code");
  await page.getByLabel("Invite code").fill("not a code");
  await page.getByRole("button", { name: "Start now" }).click();
  await expect(page.getByText("That code didn’t work.")).toBeVisible();
  await expect(page.getByLabel("Invite code")).toHaveValue("not a code");
  await page.getByLabel("Invite code").fill(` ${CODE.toLowerCase()} `);
  await page.getByRole("button", { name: "Start now" }).click();
  await page.waitForURL("**/business");
  await page.getByLabel("Business name").fill("Harbour Bakery");
  await page.getByText("We don’t have a website").click();
  await page.getByRole("button", { name: "Prepare my questions" }).click();
  await expect(page.getByText("Choose one.")).toHaveCount(2);
  await page
    .getByLabel("What does your business do?")
    .fill("We bake bread for hotels.");
  await page.getByLabel("Your role").selectOption("other");
  await page.getByLabel("Team size").selectOption("6-20");
  await page.getByRole("button", { name: "Prepare my questions" }).click();
  await expect(
    page.getByRole("heading", { name: "We’re preparing your questions." })
  ).toBeVisible();
  await expect.poll(() => emails("questions").length).toBeGreaterThan(0);
  await page.goto("/");
  await page.getByRole("button", { name: "Start the interview" }).click();
  await page.waitForURL("**/interview");
  await expect(page.getByTestId("question")).not.toBeEmpty();

  // Without one: a call, optional details, and a code later.
  const visitor = await newPage(browser);
  const second = `call-${Date.now()}@example.com`;
  await typeNumber(visitor, await createAccount(visitor, second));
  await visitor.waitForURL("**/code");
  await visitor.getByRole("button", { name: "I don’t have a code" }).click();
  await visitor.waitForURL("**/interest");
  await visitor.getByLabel("Your name").fill("Ivy Moreau");
  await visitor.getByRole("button", { name: "Save" }).click();
  await expect(visitor.getByText("Saved. Thank you.")).toBeVisible();
  await expect.poll(() => emails("interest").length).toBeGreaterThan(0);
  // Home leads back to the same step, with what they saved.
  await visitor.goto("/");
  await visitor.waitForURL("**/interest");
  await expect(visitor.getByLabel("Your name")).toHaveValue("Ivy Moreau");
  await visitor.getByRole("link", { name: "Enter it here" }).click();

  // Sean sees that they want a call, and emails them the code from their page.
  await ops.reload();
  const row = ops.getByTestId("person-row").filter({ hasText: second });
  await expect(row).toContainText("Wants a call");
  await row.getByRole("link").click();
  await ops.waitForURL("**/ops/people/*");
  await expect(
    ops.getByRole("heading", { level: 1, name: "Ivy Moreau" })
  ).toBeVisible();
  const codes = emails("code").length;
  await ops.getByRole("button", { name: "Email the code" }).click();
  await expect(ops.getByText("They haven’t used it yet.")).toBeVisible();
  expect(emails("code")).toHaveLength(codes + 1);
  await ops.getByRole("link", { name: "Dashboard" }).click();
  await expect(row).toContainText("Has a code");

  // A code that is off, then on again.
  await expect(code).toContainText("1 of 2 people");
  await code.getByRole("switch").click();
  await expect(code).toContainText("Off");
  await visitor.getByLabel("Invite code").fill(CODE);
  await visitor.getByRole("button", { name: "Start now" }).click();
  await expect(visitor.getByText("That code didn’t work.")).toBeVisible();
  await code.getByRole("switch").click();
  await expect(code).toContainText("On");
  await visitor.getByRole("button", { name: "Start now" }).click();
  await visitor.waitForURL("**/business");

  // Someone who isn't Sean can't open the admin page.
  const response = await visitor.goto("/ops");
  expect(response?.status()).toBe(404);
});
