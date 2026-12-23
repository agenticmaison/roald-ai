import { handleOptionsChat } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// Chat with Roald on the options page about a build or requested changes.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export const POST = (request: Request): Promise<Response> =>
  handleOptionsChat(request, optionsRouteDeps());
