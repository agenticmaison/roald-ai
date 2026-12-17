import { handleEvent } from "@repo/interview/routes";
import { routeDeps } from "@/lib/interview";

// Opened, left and resumed events for drop-off. Checks the session and
// ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleEvent(request, routeDeps());
