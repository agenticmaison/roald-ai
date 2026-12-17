import { handleActivity } from "@repo/interview/routes";
import { routeDeps } from "@/lib/interview";

// Heartbeats of active time. Checks the session and ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleActivity(request, routeDeps());
