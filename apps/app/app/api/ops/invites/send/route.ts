import { handleSendInvite } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Email someone their invitation. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleSendInvite(request, opsRouteDeps());
