import { describe, expect, it } from "vitest";
import { fieldErrors, inviteSchema, joinSchema, passwordField } from "./schema";

const errorsOf = (input: unknown) => {
  const result = inviteSchema.safeParse(input);
  return result.success ? {} : fieldErrors(result.error);
};

const valid = {
  email: "  Owner@Example.COM.hk ",
  name: " Chan Tai Man ",
  businessName: "  Tai Kee Trading ",
  website: "https://www.TaiKee.com.hk/en",
  staffCount: "6-20",
  role: "owner",
  roleOther: "",
  locale: "zh-Hant",
};

describe("inviteSchema", () => {
  it("accepts a complete invitation and normalises it", () => {
    expect(inviteSchema.parse(valid)).toEqual({
      email: "owner@example.com.hk",
      name: "Chan Tai Man",
      businessName: "Tai Kee Trading",
      website: "https://www.TaiKee.com.hk/en",
      websiteHost: "taikee.com.hk",
      staffCount: "6-20",
      role: "owner",
      roleOther: null,
      locale: "zh-Hant",
    });
  });

  it("takes the name, team size and role as blanks", () => {
    expect(
      inviteSchema.parse({ ...valid, name: "", staffCount: "", role: "" })
    ).toMatchObject({ name: "", staffCount: null, role: null });
  });

  it("requires a description when the role is other, and only keeps it then", () => {
    expect(errorsOf({ ...valid, role: "other" })).toEqual({
      roleOther: "required",
    });
    const described = { ...valid, roleOther: " Operations manager " };
    expect(inviteSchema.parse({ ...described, role: "other" }).roleOther).toBe(
      "Operations manager"
    );
    expect(inviteSchema.parse(described).roleOther).toBeNull();
  });

  it.each([
    ["email", { email: "not-an-email" }, "email"],
    ["businessName", { businessName: "   " }, "required"],
    ["businessName", { businessName: "x".repeat(201) }, "tooLong"],
    ["website", { website: "localhost" }, "website"],
    ["website", { website: "ftp://example.com" }, "website"],
    ["website", { website: "" }, "required"],
  ])("rejects a bad %s with %j", (field, change, key) => {
    expect(errorsOf({ ...valid, ...change })[field]).toBe(key);
  });

  it.each([
    { staffCount: "7" },
    { role: "ceo" },
    { locale: "fr" },
  ])("rejects a choice that isn't on the form: %j", (change) => {
    expect(inviteSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});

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
