import { describe, expect, it } from "vitest";
import { fieldErrors, signUpSchema } from "./sign-up-schema";

const errorsOf = (input: unknown) => {
  const result = signUpSchema.safeParse(input);
  return result.success ? {} : fieldErrors(result.error);
};

const valid = {
  email: "  Owner@Example.COM.hk ",
  password: "correct horse",
  businessName: "  Tai Kee Trading ",
  website: "https://www.TaiKee.com.hk/en",
  staffCount: "6-20",
  role: "owner",
};

describe("signUpSchema", () => {
  it("accepts a complete sign-up and normalises it", () => {
    const result = signUpSchema.parse(valid);
    expect(result).toEqual({
      email: "owner@example.com.hk",
      password: "correct horse",
      businessName: "Tai Kee Trading",
      website: "https://www.TaiKee.com.hk/en",
      websiteHost: "taikee.com.hk",
      staffCount: "6-20",
      role: "owner",
      roleOther: undefined,
    });
  });

  it("requires a description when the role is other", () => {
    expect(errorsOf({ ...valid, role: "other" })).toEqual({
      roleOther: "required",
    });

    const ok = signUpSchema.parse({
      ...valid,
      role: "other",
      roleOther: " Operations manager ",
    });
    expect(ok.roleOther).toBe("Operations manager");
  });

  it("drops the description for the other roles", () => {
    const result = signUpSchema.parse({
      ...valid,
      role: "department_head",
      roleOther: "ignored",
    });
    expect(result.roleOther).toBeUndefined();
  });

  it.each([
    ["email", { email: "not-an-email" }, "email"],
    ["password", { password: "short" }, "passwordShort"],
    ["password", { password: "x".repeat(129) }, "passwordLong"],
    ["businessName", { businessName: "   " }, "required"],
    ["businessName", { businessName: "x".repeat(201) }, "tooLong"],
    ["website", { website: "localhost" }, "website"],
    ["website", { website: "ftp://example.com" }, "website"],
    ["website", { website: "" }, "required"],
    ["staffCount", { staffCount: "7" }, "required"],
    ["staffCount", { staffCount: undefined }, "required"],
    ["role", { role: "ceo" }, "required"],
  ])("rejects a bad %s with %j", (field, change, key) => {
    expect(errorsOf({ ...valid, ...change })[field]).toBe(key);
  });

  it.each([
    "1-5",
    "6-20",
    "21-50",
    "51-200",
    "200+",
  ])("accepts the staff bucket %s", (staffCount) => {
    expect(signUpSchema.parse({ ...valid, staffCount }).staffCount).toBe(
      staffCount
    );
  });
});
