import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Required: the Jobs GitHub workflow sends it as a bearer token to /api/jobs/run.
      CRON_SECRET: z.string().min(32),
    },
    runtimeEnv: {
      CRON_SECRET: process.env.CRON_SECRET,
    },
  });
