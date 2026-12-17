import { handlePriceReview } from "@repo/ops/routes";
import { opsRouteDeps } from "@/lib/ops";

// Operator only: what an option's build would really cost (the calibration
// log). Anyone else gets a 404. Checks the operator session first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handlePriceReview(request, opsRouteDeps());
