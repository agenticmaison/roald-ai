import { handleSendProposals } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Emails the three proposals to the customer. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleSendProposals(request, opsRouteDeps());
