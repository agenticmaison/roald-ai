import { handleCreateCode, handleSetCodeActive } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Create an invite code, or turn one on or off. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleCreateCode(request, opsRouteDeps());

export const PATCH = (request: Request): Promise<Response> =>
  handleSetCodeActive(request, opsRouteDeps());
