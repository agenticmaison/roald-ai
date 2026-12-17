import { handleFeedbackAnswer } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// The answer to Roald's follow-up: starts the next synthesis round.
// Checks the session and ownership first.
export const dynamic = "force-dynamic";
// The kick after the response may run synthesis in this function.
export const maxDuration = 300;

export const POST = (request: Request): Promise<Response> =>
  handleFeedbackAnswer(request, optionsRouteDeps());
