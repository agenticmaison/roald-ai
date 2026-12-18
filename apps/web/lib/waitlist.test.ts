import { describe, expect, it } from "vitest";
import { parseDetails, parseEntry } from "./waitlist";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  return data;
};

describe("parseEntry", () => {
  it("trims and lowercases the email and keeps the locale", () => {
    expect(
      parseEntry(form({ email: "  Owner@Example.HK ", locale: "zh-Hant" }))
    ).toEqual({ email: "owner@example.hk", locale: "zh-Hant" });
  });

  it("falls back to English for a missing or unknown locale", () => {
    expect(parseEntry(form({ email: "a@b.co" }))?.locale).toBe("en");
    expect(parseEntry(form({ email: "a@b.co", locale: "fr" }))?.locale).toBe(
      "en"
    );
  });

  it("rejects a missing, malformed or overlong email", () => {
    expect(parseEntry(form({}))).toBeNull();
    expect(parseEntry(form({ email: "" }))).toBeNull();
    expect(parseEntry(form({ email: "not-an-email" }))).toBeNull();
    expect(parseEntry(form({ email: `${"a".repeat(250)}@b.co` }))).toBeNull();
  });
});

describe("parseDetails", () => {
  const blank = { email: "a@b.co", name: "", phone: " ", website: "" };

  it("reads blanks as null, because every detail is optional", () => {
    expect(parseDetails(form(blank))).toEqual({
      email: "a@b.co",
      name: null,
      phone: null,
      website: null,
    });
    expect(parseDetails(form({ ...blank, name: " Chan Tai Man " }))?.name).toBe(
      "Chan Tai Man"
    );
  });

  it("rejects a bad email or a detail that's too long for the table", () => {
    expect(parseDetails(form({ ...blank, email: "nope" }))).toBeNull();
    expect(parseDetails(form({ ...blank, phone: "1".repeat(51) }))).toBeNull();
  });
});
