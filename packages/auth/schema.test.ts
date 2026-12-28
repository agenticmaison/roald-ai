import { describe, expect, it } from "vitest";
import { fieldErrors, joinSchema, passwordField } from "./schema";

describe("passwordField", () => {
  it("takes 8 to 128 characters", () => {
    expect(passwordField.safeParse("x".repeat(7)).success).toBe(false);
    expect(passwordField.safeParse("x".repeat(8)).success).toBe(true);
    expect(passwordField.safeParse("x".repeat(129)).success).toBe(false);
  });
});

describe("the business form", () => {
  const form = {
    businessName: " Acme ",
    description: "",
    noWebsite: false,
    role: "other",
    staffCount: "1-5",
    website: "https://www.Acme.com/about",
  };

  it("takes a website", () => {
    expect(joinSchema.parse({ ...form, description: "Ignored" })).toEqual({
      name: "Acme",
      description: null,
      role: "other",
      staffCount: "1-5",
      website: "https://www.Acme.com/about",
      websiteHost: "acme.com",
    });
  });

  it("takes a sentence in place of a website", () => {
    const business = { ...form, noWebsite: true, description: "We bake." };
    expect(joinSchema.parse(business)).toMatchObject({
      description: "We bake.",
      website: null,
      websiteHost: null,
    });
  });

  it("says which field needs something", () => {
    const errors = (overrides: object) => {
      const result = joinSchema.safeParse({ ...form, ...overrides });
      return result.success ? {} : fieldErrors(result.error);
    };
    expect(errors({ website: "" })).toEqual({ website: "required" });
    expect(errors({ website: "acme" })).toEqual({ website: "website" });
    expect(errors({ noWebsite: true })).toEqual({ description: "required" });
    expect(errors({ role: "", staffCount: "" })).toEqual({
      role: "choose",
      staffCount: "choose",
    });
  });
});
