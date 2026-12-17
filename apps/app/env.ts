import { keys as auth } from "@repo/auth/keys";
import { keys as database } from "@repo/database/keys";
import { keys as email } from "@repo/email/keys";
import { keys as core } from "@repo/next-config/keys";
import { createEnv } from "@t3-oss/env-nextjs";

// A missing or malformed value stops the app at startup (engineering conventions).
export const env = createEnv({
  emptyStringAsUndefined: true,
  extends: [core(), database(), email(), auth()],
  server: {},
  client: {},
  runtimeEnv: {},
});
