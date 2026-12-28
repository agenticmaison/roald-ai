import "server-only";
import { sendCodeEmail } from "@repo/email/send";
import { currentOperator, logOps } from "@repo/ops/access";
import type { OpsRouteDeps } from "@repo/ops/routes";
import { opsStore } from "@repo/ops/server";
import { proposalsStore, sendProposals } from "@repo/proposals/server";
// Registers the job kinds, so a kick from an operator route runs synthesis.
import { kickPreparationAfterResponse } from "@/lib/interview";

/** The operator routes' dependencies, wired to the real services. */
export const opsRouteDeps = (): OpsRouteDeps => ({
  operator: currentOperator,
  store: opsStore(),
  log: logOps,
  kick: kickPreparationAfterResponse,
  proposals: proposalsStore(),
  sendCode: sendCodeEmail,
  sendProposals,
});
