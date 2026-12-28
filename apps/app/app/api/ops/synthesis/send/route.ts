import { handleSendProposals } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: "Send proposals" on a finished round. The one way a
// customer is emailed or shown proposals. Anyone else gets a 404.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleSendProposals(request, opsRouteDeps());
