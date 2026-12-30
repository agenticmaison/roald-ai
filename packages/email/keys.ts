import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Where replies go: RESEND_FROM is on a domain that only sends.
      CONTACT_EMAIL: z.email().default("hello@agenticmaison.com"),
      RESEND_FROM: z.string().email().optional(),
      RESEND_TOKEN: z.string().startsWith("re_").optional(),
    },
    runtimeEnv: {
      CONTACT_EMAIL: process.env.CONTACT_EMAIL,
      RESEND_FROM: process.env.RESEND_FROM,
      RESEND_TOKEN: process.env.RESEND_TOKEN,
    },
  });
