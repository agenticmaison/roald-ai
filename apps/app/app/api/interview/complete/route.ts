import { handleComplete } from "@repo/interview/routes";
import { kickJobsAfterResponse, routeDeps } from "@/lib/interview";

// Finishes the interview once all five end conditions are covered, and
// enqueues synthesis. Checks the session and ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleComplete(request, {
    ...routeDeps(),
    afterComplete: kickJobsAfterResponse,
  });
