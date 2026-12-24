import "server-only";
import { verifiedUserId } from "@repo/auth/session";
import { interviewStore } from "@repo/interview/server";
import { complete } from "@repo/model";
import { searchClient } from "@repo/search";
import type { OptionsRouteDeps } from "@repo/synthesis/routes";
import { registerSynthesisJobs, synthesisStore } from "@repo/synthesis/server";
import {
  notifyBuildChosen,
  notifyDepositReported,
} from "@/lib/deposit-notifications";
import { kickJobsAfterResponse } from "@/lib/interview";

registerSynthesisJobs();

/** The synthesis and options routes' dependencies, wired to real services. */
export const optionsRouteDeps = (): OptionsRouteDeps => ({
  userId: verifiedUserId,
  interviews: interviewStore(),
  store: synthesisStore(),
  model: { complete },
  search: { search: (request) => searchClient().search(request) },
  kick: kickJobsAfterResponse,
  onChosen: notifyBuildChosen,
  onDepositReported: notifyDepositReported,
});
