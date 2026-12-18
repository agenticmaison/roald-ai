import { handleApproval } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: approve a sign-up, or undo it. Anyone else gets a 404.
// Checks the operator session first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleApproval(request, opsRouteDeps());
