import { z } from "zod";

/**
 * The structured scope that Roald's synthesis pass outputs for one build
 * option. Prices are not part of it: code computes them from `pricingInputs`
 * (see price.ts), so the same scope always gets the same price.
 *
 * Every field is required (nullable where a value may be absent), so the JSON
 * Schema export works with strict structured outputs.
 */

export const channels = ["web", "email", "whatsapp", "telegram"] as const;
export type Channel = (typeof channels)[number];

export const connectionDifficulties = ["standard", "complex"] as const;
export type ConnectionDifficulty = (typeof connectionDifficulties)[number];

export const valueTypes = [
  "time_saved",
  "cost_reduced",
  "risk_avoided",
  "better_decisions",
  "revenue",
] as const;
export type ValueType = (typeof valueTypes)[number];

export const MIN_CHECKS = 5;
export const MAX_CHECKS = 10;
export const DEFAULT_TRIAL_DAYS = 7;

const text = (description: string) => z.string().min(1).describe(description);

export const connectionSchema = z
  .object({
    system: text(
      "The external system or third-party API the build connects to (either a system the customer already uses, e.g. Xero, or a recommended commercial API, e.g. Apollo.io). Must have a published, documented way to connect."
    ),
    purpose: text("What the build reads from or writes to this system."),
    method: text(
      "The documented way to connect, e.g. 'Xero Accounting API (OAuth 2.0)'."
    ),
    planTier: text(
      "The plan tier of that system the connection needs, e.g. 'Standard or above'."
    ),
    sourceUrls: z
      .array(z.httpUrl())
      .min(1)
      .describe("URLs of the public documentation for the connection."),
    difficulty: z
      .enum(connectionDifficulties)
      .describe(
        "standard: a well-documented REST API with ready auth. complex: unusual auth, rate limits, webhooks or heavy mapping."
      ),
  })
  .describe("A link between the build and an external system or API.");
export type Connection = z.infer<typeof connectionSchema>;

export const dataSourceSchema = z.object({
  name: text("Short name of the data source, e.g. 'Bank statement CSV'."),
  description: text("What it contains and where it comes from."),
});
export type DataSource = z.infer<typeof dataSourceSchema>;

export const userRoleSchema = z.object({
  name: text("Short name of the role, e.g. 'Accounts clerk'."),
  description: text("What people in this role do with the build."),
});
export type UserRole = z.infer<typeof userRoleSchema>;

export const pricingInputsSchema = z
  .object({
    connections: z.array(connectionSchema),
    dataSources: z.array(dataSourceSchema),
    userRoles: z.array(userRoleSchema).min(1),
    channels: z
      .array(z.enum(channels))
      .min(1)
      .describe(
        "Where people use the build. whatsapp means the official WhatsApp Business API only."
      ),
  })
  .describe("The inputs the price formula needs.");
export type PricingInputs = z.infer<typeof pricingInputsSchema>;

export const sampleFileSchema = z.object({
  name: text("What the user must upload, e.g. 'Last month's bank statement'."),
  description: text("Why it is needed and what format is expected."),
});
export type SampleFile = z.infer<typeof sampleFileSchema>;

export const checkSchema = z.object({
  description: text(
    "Something a person can see happen when the build works, e.g. 'Each paid invoice is marked paid in Xero within 5 minutes'."
  ),
  assumption: text("What this check assumes about the data."),
});
export type Check = z.infer<typeof checkSchema>;

export const trialSchema = z.object({
  days: z
    .int()
    .min(DEFAULT_TRIAL_DAYS)
    .max(90)
    .describe(
      "Trial length in days. 7 by default; longer for rare work such as month-end."
    ),
  reason: text("Why this trial length."),
});
export type Trial = z.infer<typeof trialSchema>;

const scoreSchema = z.object({
  score: z.literal([1, 2, 3, 4, 5]).describe("1 (low) to 5 (high)."),
  reasoning: text("Written reasoning for the score."),
});

/**
 * For the reviewer only. Never render this on the options page: pass the
 * result of `customerView()` to the UI instead.
 */
export const reviewSchema = z
  .object({
    scores: z.object({
      impact: scoreSchema,
      feasibility: scoreSchema,
      time: scoreSchema.describe("5 means fastest to deliver."),
    }),
    valueType: z.enum(valueTypes),
    metric: z
      .object({
        measure: text(
          "The number the build moves, e.g. 'Hours per month spent matching payments'."
        ),
        baseline: text("Its value today, as the user described it."),
        expected: text("Its expected value after the build."),
      })
      .describe("The number this build moves."),
  })
  .describe("Reviewer-only assessment. Never shown to the user.");
export type Review = z.infer<typeof reviewSchema>;

export const scopeSchema = z.object({
  name: text("The build's name."),
  whatItDoes: text("What the build does, in plain words."),
  whatItChanges: text("What changes for the business once it runs."),
  pricingInputs: pricingInputsSchema,
  sampleFiles: z
    .array(sampleFileSchema)
    .describe("The sample files the user must upload."),
  checks: z
    .array(checkSchema)
    .min(MIN_CHECKS)
    .max(MAX_CHECKS)
    .describe(`Between ${MIN_CHECKS} and ${MAX_CHECKS} checks.`),
  trial: trialSchema,
  deliveryDate: z.iso.date().describe("Proposed delivery date, YYYY-MM-DD."),
  wontDo: z
    .array(z.string().min(1))
    .min(1)
    .describe("What the build won't do."),
  review: reviewSchema,
});
export type Scope = z.infer<typeof scopeSchema>;

/** A scope with the reviewer-only fields removed: safe for the options page. */
export type CustomerScope = Omit<Scope, "review">;

export const customerView = (scope: Scope): CustomerScope => {
  const { review: _review, ...rest } = scope;
  return rest;
};

export const OPTION_COUNT = 3;

export const synthesisSchema = z.object({
  options: z
    .array(scopeSchema)
    .length(OPTION_COUNT)
    .describe(`Exactly ${OPTION_COUNT} build options.`),
  pick: z
    .object({
      option: z
        .literal([1, 2, 3])
        .describe("Which option Roald recommends, 1 to 3."),
      reason: text("Why Roald recommends it."),
    })
    .describe("Roald's pick."),
  rejectedCandidates: z
    .array(
      z.object({
        name: text("The candidate build."),
        reason: text("One line on why it was not proposed."),
      })
    )
    .describe("Candidates considered and rejected, one line each."),
});
export type Synthesis = z.infer<typeof synthesisSchema>;
