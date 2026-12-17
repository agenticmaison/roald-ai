import "server-only";
import { currentOperator, logOps } from "@repo/ops/access";
import type { OpsRouteDeps } from "@repo/ops/routes";
import { opsStore } from "@repo/ops/server";

/** The operator routes' dependencies, wired to the real services. */
export const opsRouteDeps = (): OpsRouteDeps => ({
  operator: currentOperator,
  store: opsStore(),
  log: logOps,
});
