import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";
import {
  blockedMaker,
  blockedMakerMessage,
  MODEL_SLUG,
  PRICE,
  REASONING_EFFORTS,
} from "./policy";

// A model slug: optional (a purpose without one fails when it is first
// used), but a slug from a blocked maker stops the app at startup.
const slug = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    const blocked = blockedMaker(value);
    if (blocked) {
      ctx.addIssue({
        code: "custom",
        message: blockedMakerMessage(value, blocked.maker),
      });
    } else if (!MODEL_SLUG.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: 'Use an OpenRouter model slug like "maker/model".',
      });
    }
  })
  .optional();

// Comma-separated OpenRouter provider names allowed to serve the model.
const providers = z.string().trim().optional();

// "input,output" in USD per million tokens, used when OpenRouter returns no cost.
const price = z
  .string()
  .trim()
  .regex(
    PRICE,
    'Use "input,output" in USD per million tokens, e.g. "0.30,1.20".'
  )
  .optional();

// How much a reasoning model may think: none, minimal, low, medium or high.
const reasoning = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.enum(REASONING_EFFORTS))
  .optional();

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Required: a missing key stops the app at startup.
      OPENROUTER_API_KEY: z.string().startsWith("sk-or-"),
      // Development and tests only: send model calls to another
      // OpenAI-compatible server, such as the fake one in dev/. Refused in
      // production (see devBaseUrl in dev-only.ts and apps/app/instrumentation.ts).
      OPENROUTER_BASE_URL: z.url().optional(),
      MODEL_WEBSITE_READ: slug,
      MODEL_WEBSITE_READ_PROVIDERS: providers,
      MODEL_WEBSITE_READ_PRICE: price,
      MODEL_WEBSITE_READ_REASONING: reasoning,
      MODEL_INTERVIEW: slug,
      MODEL_INTERVIEW_PROVIDERS: providers,
      MODEL_INTERVIEW_PRICE: price,
      MODEL_INTERVIEW_REASONING: reasoning,
      MODEL_INTERVIEW_RECORD: slug,
      MODEL_INTERVIEW_RECORD_PROVIDERS: providers,
      MODEL_INTERVIEW_RECORD_PRICE: price,
      MODEL_INTERVIEW_RECORD_REASONING: reasoning,
      MODEL_SYNTHESIS: slug,
      MODEL_SYNTHESIS_PROVIDERS: providers,
      MODEL_SYNTHESIS_PRICE: price,
      MODEL_SYNTHESIS_REASONING: reasoning,
      MODEL_RESEARCH: slug,
      MODEL_RESEARCH_PROVIDERS: providers,
      MODEL_RESEARCH_PRICE: price,
      MODEL_RESEARCH_REASONING: reasoning,
      MODEL_REVIEW_OBJECTIONS: slug,
      MODEL_REVIEW_OBJECTIONS_PROVIDERS: providers,
      MODEL_REVIEW_OBJECTIONS_PRICE: price,
      MODEL_REVIEW_OBJECTIONS_REASONING: reasoning,
    },
    runtimeEnv: {
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
      OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL,
      MODEL_WEBSITE_READ: process.env.MODEL_WEBSITE_READ,
      MODEL_WEBSITE_READ_PROVIDERS: process.env.MODEL_WEBSITE_READ_PROVIDERS,
      MODEL_WEBSITE_READ_PRICE: process.env.MODEL_WEBSITE_READ_PRICE,
      MODEL_WEBSITE_READ_REASONING: process.env.MODEL_WEBSITE_READ_REASONING,
      MODEL_INTERVIEW: process.env.MODEL_INTERVIEW,
      MODEL_INTERVIEW_PROVIDERS: process.env.MODEL_INTERVIEW_PROVIDERS,
      MODEL_INTERVIEW_PRICE: process.env.MODEL_INTERVIEW_PRICE,
      MODEL_INTERVIEW_REASONING: process.env.MODEL_INTERVIEW_REASONING,
      MODEL_INTERVIEW_RECORD: process.env.MODEL_INTERVIEW_RECORD,
      MODEL_INTERVIEW_RECORD_PROVIDERS:
        process.env.MODEL_INTERVIEW_RECORD_PROVIDERS,
      MODEL_INTERVIEW_RECORD_PRICE: process.env.MODEL_INTERVIEW_RECORD_PRICE,
      MODEL_INTERVIEW_RECORD_REASONING:
        process.env.MODEL_INTERVIEW_RECORD_REASONING,
      MODEL_SYNTHESIS: process.env.MODEL_SYNTHESIS,
      MODEL_SYNTHESIS_PROVIDERS: process.env.MODEL_SYNTHESIS_PROVIDERS,
      MODEL_SYNTHESIS_PRICE: process.env.MODEL_SYNTHESIS_PRICE,
      MODEL_SYNTHESIS_REASONING: process.env.MODEL_SYNTHESIS_REASONING,
      MODEL_RESEARCH: process.env.MODEL_RESEARCH,
      MODEL_RESEARCH_PROVIDERS: process.env.MODEL_RESEARCH_PROVIDERS,
      MODEL_RESEARCH_PRICE: process.env.MODEL_RESEARCH_PRICE,
      MODEL_RESEARCH_REASONING: process.env.MODEL_RESEARCH_REASONING,
      MODEL_REVIEW_OBJECTIONS: process.env.MODEL_REVIEW_OBJECTIONS,
      MODEL_REVIEW_OBJECTIONS_PROVIDERS:
        process.env.MODEL_REVIEW_OBJECTIONS_PROVIDERS,
      MODEL_REVIEW_OBJECTIONS_PRICE: process.env.MODEL_REVIEW_OBJECTIONS_PRICE,
      MODEL_REVIEW_OBJECTIONS_REASONING:
        process.env.MODEL_REVIEW_OBJECTIONS_REASONING,
    },
  });
