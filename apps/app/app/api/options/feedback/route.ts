import { handleFeedback } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// "Not right? Tell Roald": saves what's wrong, returns Roald's follow-up.
// Checks the session and ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleFeedback(request, optionsRouteDeps());
