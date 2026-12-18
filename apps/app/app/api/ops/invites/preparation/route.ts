import { handleSavePreparation } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Save the edited opening message and question bank. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleSavePreparation(request, opsRouteDeps());
