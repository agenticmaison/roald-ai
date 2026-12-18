import "server-only";
import { verifiedUserId } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { complete } from "@repo/model";
import type { OptionsRouteDeps } from "@repo/synthesis/routes";
import { registerSynthesisJobs, synthesisStore } from "@repo/synthesis/server";
import { kickJobsAfterResponse } from "@/lib/interview";

registerSynthesisJobs();

/** The synthesis and options routes' dependencies, wired to real services. */
export const optionsRouteDeps = (): OptionsRouteDeps => ({
  userId: verifiedUserId,
  interviews: interviewStore(),
  store: synthesisStore(),
  model: { complete: (input) => complete(input) },
  kick: kickJobsAfterResponse,
});
