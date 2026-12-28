import { handlePrepareAgain } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Prepare someone's questions again. Operator only.
export const dynamic = "force-dynamic";
// The kick after the response may run the preparation in this function.
export const maxDuration = 300;

export const POST = (request: Request): Promise<Response> =>
  handlePrepareAgain(request, opsRouteDeps());
