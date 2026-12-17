import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Where users reach a person (deposit invoices, rounds after the free
      // three, a failed synthesis). Placeholder until Sean sets it.
      CONTACT_EMAIL: z.email().default("hello@roald.ai"),
      // "1" or "true" closes the launch offer early.
      LAUNCH_OFFER_CLOSED: z.enum(["0", "1", "true", "false"]).optional(),
    },
    runtimeEnv: {
      CONTACT_EMAIL: process.env.CONTACT_EMAIL,
      LAUNCH_OFFER_CLOSED: process.env.LAUNCH_OFFER_CLOSED,
    },
  });
