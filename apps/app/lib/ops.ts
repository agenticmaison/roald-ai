import "server-only";
import { kickJobs } from "@repo/jobs";
import { currentOperator, logOps } from "@repo/ops/access";
import type { OpsRouteDeps } from "@repo/ops/routes";
import { opsStore, sendInvite } from "@repo/ops/server";
import { sendProposals } from "@repo/synthesis/server";
import { after } from "next/server";
// Registers the job kinds, so a kick from an operator route runs synthesis.
import "@/lib/interview";

/** The operator routes' dependencies, wired to the real services. */
export const opsRouteDeps = (): OpsRouteDeps => ({
  operator: currentOperator,
  store: opsStore(),
  log: logOps,
  // A preparation usually outlasts the first kick's 20 s claim window and
  // enqueues send_invite when it finishes; kick again so the invitation goes
  // out now instead of at the next cron run (every 30 min).
  kick: () => {
    after(async () => {
      await kickJobs();
      await kickJobs();
    });
  },
  sendInvite,
  sendProposals,
});
