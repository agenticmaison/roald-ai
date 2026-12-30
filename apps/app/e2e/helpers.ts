import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { E2E } from "../playwright.config";

export const PASSWORD = "correct horse battery";

/** The server's log lines with this message. */
export const logged = (msg: string) =>
  readFileSync(E2E.serverLog, "utf8")
    .split("\n")
    .filter((line) => line.includes(`"${msg}"`))
    .map(
      (line) =>
        JSON.parse(line.slice(line.indexOf("{"))) as Record<string, string>
    );

/** How many emails of a kind were sent, each a link in the log. */
export const emails = (kind: string) =>
  logged("email.dev_link").filter((line) => line.kind === kind);

export const typeNumber = async (page: Page, number: string) => {
  await page.getByLabel("Digit 1").click();
  // One key at a time: each digit moves on to the next box.
  await page.keyboard.type(number);
  await page.getByRole("button", { name: "Continue" }).click();
};

/** Creates an account up to the emailed number, which it returns. */
export const createAccount = async (page: Page, email: string) => {
  const before = logged("email.dev_number").length;
  await page.goto("/create-account");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/confirm");
  await expect(page.getByText(email)).toBeVisible();
  await expect
    .poll(() => logged("email.dev_number").length)
    .toBeGreaterThan(before);
  return logged("email.dev_number").at(-1)?.number as string;
};
