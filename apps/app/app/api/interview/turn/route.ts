import { handleTurn } from "@repo/interview/routes";
import { routeDeps } from "@/lib/interview";

// Streams the interviewer's next turn as plain text. The handler checks the session
// and that the interview belongs to the user before anything else.
export const dynamic = "force-dynamic";
// A reply is read to the end even if the browser goes away, then saved.
export const maxDuration = 120;

export const POST = (request: Request): Promise<Response> =>
  handleTurn(request, routeDeps());
