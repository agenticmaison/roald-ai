import { handleState } from "@repo/interview/routes";
import { routeDeps } from "@/lib/interview";

// The transcript and progress. Checks the session and ownership first.
export const dynamic = "force-dynamic";

export const GET = (request: Request): Promise<Response> =>
  handleState(request, routeDeps());
