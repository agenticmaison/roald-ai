import "server-only";
import { currentOperator, logOps } from "@repo/ops/access";
import type { OpsRouteDeps } from "@repo/ops/routes";
import { notifyApproved, opsStore } from "@repo/ops/server";
// Registers the job kinds, so a kick from an operator route runs synthesis.
import { kickJobsAfterResponse } from "@/lib/interview";

/** The operator routes' dependencies, wired to the real services. */
export const opsRouteDeps = (): OpsRouteDeps => ({
  operator: currentOperator,
  store: opsStore(),
  log: logOps,
  kick: kickJobsAfterResponse,
  notifyApproved,
});
