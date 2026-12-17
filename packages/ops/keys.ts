import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

// Who may open the operator screens (/ops): a comma-separated list of email
// addresses. Required in production, so a missing value stops the app at
// startup instead of quietly leaving the review screens unreachable. May be
// empty in development, which turns the screens off (every /ops URL is 404).
const operatorEmails =
  process.env.NODE_ENV === "production"
    ? z.string().min(3)
    : z.string().optional();

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      OPERATOR_EMAILS: operatorEmails,
    },
    runtimeEnv: {
      OPERATOR_EMAILS: process.env.OPERATOR_EMAILS,
    },
  });
