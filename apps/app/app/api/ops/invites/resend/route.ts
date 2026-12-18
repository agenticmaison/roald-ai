import { handleResendInvite } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: email an invited person a fresh link. Anyone else gets a
// 404. Checks the operator session first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleResendInvite(request, opsRouteDeps());
