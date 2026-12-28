import { handleEmailQuestions } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Try again to tell someone their questions are ready. Operator only.
export const dynamic = "force-dynamic";
// The kick after the response may run the email in this function.
export const maxDuration = 300;

export const POST = (request: Request): Promise<Response> =>
  handleEmailQuestions(request, opsRouteDeps());
