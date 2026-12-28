import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Where customers reach a person.
      CONTACT_EMAIL: z.email().default("hello@roald.ai"),
    },
    runtimeEnv: {
      CONTACT_EMAIL: process.env.CONTACT_EMAIL,
    },
  });
