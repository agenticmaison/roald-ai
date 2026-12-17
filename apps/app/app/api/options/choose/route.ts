import { handleChoose } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// "Choose this build": records the choice. No payment in the app.
// Checks the session and ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleChoose(request, optionsRouteDeps());
