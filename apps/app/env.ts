import { keys as auth } from "@repo/auth/keys";
import { keys as database } from "@repo/database/keys";
import { keys as email } from "@repo/email/keys";
import { keys as jobs } from "@repo/jobs/keys";
import { keys as model } from "@repo/model/keys";
import { keys as core } from "@repo/next-config/keys";
import { keys as ops } from "@repo/ops/keys";
import { keys as search } from "@repo/search/keys";
import { keys as synthesis } from "@repo/synthesis/keys";
import { createEnv } from "@t3-oss/env-nextjs";

// A missing or malformed value stops the app at startup (engineering conventions).
// That includes a model slug from a maker that does not permit users in Hong Kong.
export const env = createEnv({
  emptyStringAsUndefined: true,
  extends: [
    core(),
    database(),
    email(),
    auth(),
    jobs(),
    model(),
    search(),
    synthesis(),
    ops(),
  ],
  server: {},
  client: {},
  runtimeEnv: {},
});
