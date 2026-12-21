import { handleRetrySynthesis } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: "Retry synthesis" on a failed round. Re-queues it (it
// resumes from its saved steps) and kicks the jobs. Anyone else gets a 404.
// Checks the operator session first.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export const POST = (request: Request): Promise<Response> =>
  handleRetrySynthesis(request, opsRouteDeps());
