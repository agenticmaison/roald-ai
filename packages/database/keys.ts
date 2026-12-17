import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const POSTGRES_PROTOCOL = /^postgres(ql)?$/;

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Required: a missing value stops the app at startup.
      DATABASE_URL: z.url({ protocol: POSTGRES_PROTOCOL }),
    },
    runtimeEnv: {
      DATABASE_URL: process.env.DATABASE_URL,
    },
  });
