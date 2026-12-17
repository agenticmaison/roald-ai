import { keys as database } from "@repo/database/keys";
import { keys as email } from "@repo/email/keys";
import { keys as core } from "@repo/next-config/keys";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

// A missing or malformed value stops the app at startup (engineering conventions).
export const env = createEnv({
  emptyStringAsUndefined: true,
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
  extends: [core(), database(), email()],
  server: {
    // The one address a visitor can write to before paying. It reaches Sean.
    CONTACT_EMAIL: z.email(),
  },
  client: {},
  runtimeEnv: {
    CONTACT_EMAIL: process.env.CONTACT_EMAIL,
  },
});
