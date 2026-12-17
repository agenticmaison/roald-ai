import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Optional at startup: research fails with a clear error until it is set.
      PARALLEL_API_KEY: z.string().min(1).optional(),
      // Development and tests only: canned results, no Parallel calls.
      // Refused in production (packages/model/dev-only.ts).
      SEARCH_FAKE: z.enum(["0", "1"]).optional(),
    },
    runtimeEnv: {
      PARALLEL_API_KEY: process.env.PARALLEL_API_KEY,
      SEARCH_FAKE: process.env.SEARCH_FAKE,
    },
  });
