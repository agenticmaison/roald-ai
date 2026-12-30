import { handleSaveProposals, handleUploadProposals } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// The three proposals: upload a draft, or save an edit to it. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleUploadProposals(request, opsRouteDeps());

export const PATCH = (request: Request): Promise<Response> =>
  handleSaveProposals(request, opsRouteDeps());
