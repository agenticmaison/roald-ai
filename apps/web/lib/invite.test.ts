import { describe, expect, it } from "vitest";
import { parseInviteRequest } from "./invite";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
};

describe("parseInviteRequest", () => {
  it("trims and lowercases the email and keeps the locale", () => {
    expect(
      parseInviteRequest(
        form({ email: "  Owner@Example.HK ", locale: "zh-Hant" })
      )
    ).toEqual({ email: "owner@example.hk", locale: "zh-Hant" });
  });

  it("falls back to English for a missing or unknown locale", () => {
    expect(parseInviteRequest(form({ email: "a@b.co" }))?.locale).toBe("en");
    expect(
      parseInviteRequest(form({ email: "a@b.co", locale: "fr" }))?.locale
    ).toBe("en");
  });

  it("rejects a missing, malformed or overlong email", () => {
    expect(parseInviteRequest(form({}))).toBeNull();
    expect(parseInviteRequest(form({ email: "" }))).toBeNull();
    expect(parseInviteRequest(form({ email: "not-an-email" }))).toBeNull();
    expect(
      parseInviteRequest(form({ email: `${"a".repeat(250)}@b.co` }))
    ).toBeNull();
  });
});
