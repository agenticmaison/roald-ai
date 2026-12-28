import { handleEmailCode } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Email someone an invite code. Operator only.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleEmailCode(request, opsRouteDeps());
