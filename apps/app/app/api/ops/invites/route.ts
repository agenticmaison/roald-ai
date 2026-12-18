import { handleInvite } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: create an account and email its invitation. Anyone else
// gets a 404. Checks the operator session first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleInvite(request, opsRouteDeps());
