import { handleStatus } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// A synthesis round's status and current step, for the waiting page.
// Checks the session and ownership first.
export const dynamic = "force-dynamic";
// The kick after the response may run synthesis in this function.
export const maxDuration = 300;

export const GET = (request: Request): Promise<Response> =>
  handleStatus(request, optionsRouteDeps());
