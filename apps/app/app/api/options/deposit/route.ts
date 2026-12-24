import { handleReportDeposit } from "@repo/synthesis/routes";
import { optionsRouteDeps } from "@/lib/synthesis";

// "I have paid the deposit": records the user's phone number and optional
// transfer reference note, and notifies operators. Checks session and
// ownership first.
export const dynamic = "force-dynamic";

export const POST = (request: Request): Promise<Response> =>
  handleReportDeposit(request, optionsRouteDeps());
