import { handleInvite } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Create an account for someone and have Roald prepare. Operator only.
export const dynamic = "force-dynamic";
// The kick after the response may run the preparation in this function.
export const maxDuration = 300;

export const POST = (request: Request): Promise<Response> =>
  handleInvite(request, opsRouteDeps());
