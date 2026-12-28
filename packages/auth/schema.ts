import { locales } from "@repo/internationalization";
import { z } from "zod";
import { normaliseWebsite } from "./website";

// What an invitation and the password forms accept. Error messages are keys:
// under `auth.errors` in the message files for the user's forms, and in the
// invite form itself for the operator's (English only).

export const STAFF_COUNTS = ["1-5", "6-20", "21-50", "51-200", "200+"] as const;
export type StaffCount = (typeof STAFF_COUNTS)[number];

export const ROLES = ["owner", "department_head", "other"] as const;
export type Role = (typeof ROLES)[number];

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

export const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "email")
  .pipe(z.email("email"));

export const passwordField = z
  .string()
  .min(MIN_PASSWORD, "passwordShort")
  .max(MAX_PASSWORD, "passwordLong");

// A form sends "" for a choice left blank.
const blankAsNull = <T>(value: T) => value || null;

/** The operator's "Invite someone" form. */
export const inviteSchema = z
  .object({
    email: emailField,
    /** The person's name. Optional, like team size and role. */
    name: z.string().trim().max(200, "tooLong"),
    businessName: z.string().trim().min(1, "required").max(200, "tooLong"),
    website: z
      .string()
      .trim()
      .min(1, "required")
      .max(2048, "tooLong")
      .refine((value) => normaliseWebsite(value) !== null, "website"),
    staffCount: z.preprocess(blankAsNull, z.enum(STAFF_COUNTS).nullable()),
    role: z.preprocess(blankAsNull, z.enum(ROLES).nullable()),
    roleOther: z.string().trim().max(100, "tooLong"),
    /** The language of the email, and of the app when they open it. */
    locale: z.enum(locales),
  })
  .superRefine((value, ctx) => {
    if (value.role === "other" && !value.roleOther) {
      ctx.addIssue({
        code: "custom",
        path: ["roleOther"],
        message: "required",
      });
    }
  })
  .transform((value) => ({
    ...value,
    // Only kept when the role is "other".
    roleOther: value.role === "other" ? value.roleOther : null,
    websiteHost: normaliseWebsite(value.website) as string,
  }));

export type InviteData = z.output<typeof inviteSchema>;

const optional = (max: number) =>
  z.string().trim().max(max, "tooLong").transform(blankAsNull);

/** "Tell us about your business": a website, or a sentence instead of one. */
export const joinSchema = z
  .object({
    businessName: z.string().trim().min(1, "required").max(200, "tooLong"),
    noWebsite: z.boolean(),
    website: z.string().trim().max(2048, "tooLong"),
    description: z.string().trim().max(500, "tooLong"),
    role: z.enum(ROLES, "choose"),
    staffCount: z.enum(STAFF_COUNTS, "choose"),
  })
  .superRefine((value, ctx) => {
    const field = value.noWebsite ? "description" : "website";
    const add = (message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (!value[field]) {
      add("required");
    } else if (!(value.noWebsite || normaliseWebsite(value.website))) {
      add("website");
    }
  })
  .transform(({ businessName, noWebsite, ...value }) => ({
    ...value,
    name: businessName,
    website: noWebsite ? null : value.website,
    websiteHost: noWebsite ? null : normaliseWebsite(value.website),
    description: noWebsite ? value.description : null,
  }));

/** "Tell us a little about you": all optional. */
export const callDetailsSchema = z.object({
  name: optional(200),
  phone: optional(50),
  website: optional(2048),
});

/** First error key per field, for the form. */
export const fieldErrors = (
  error: z.ZodError
): Partial<Record<string, string>> => {
  const errors: Partial<Record<string, string>> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    errors[field] ??= issue.message;
  }
  return errors;
};
