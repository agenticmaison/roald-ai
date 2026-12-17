import { handleMarkChoice } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: mark a choice invoiced or its deposit paid, or undo either.
// Anyone else gets a 404. Checks the operator session first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleMarkChoice(request, opsRouteDeps());
