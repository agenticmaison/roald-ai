import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const HTTP_PROTOCOL = /^https?$/;

export const keys = () =>
  createEnv({
    emptyStringAsUndefined: true,
    skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
    server: {
      // Required: a missing value stops the app at startup.
      // Generate one with `openssl rand -base64 32`.
      BETTER_AUTH_SECRET: z.string().min(32),
      // The app's own origin, e.g. http://localhost:3000 or https://app.agenticmaison.com.
      BETTER_AUTH_URL: z.url({ protocol: HTTP_PROTOCOL }),
    },
    runtimeEnv: {
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
      BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    },
  });
