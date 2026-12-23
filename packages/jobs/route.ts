import { createHash, timingSafeEqual } from "node:crypto";
import { errorFields, log } from "@repo/log";
import type { RunSummary } from "./runner";

const NO_STORE = { "Cache-Control": "private, no-store" };

const digest = (value: string) =>
  createHash("sha256").update(value, "utf8").digest();

/** Constant-time check of `Authorization: Bearer <secret>`. */
export const hasCronSecret = (
  request: Request,
  secret: string | undefined
): boolean => {
  if (!secret) {
    return false;
  }
  const header = request.headers.get("authorization") ?? "";
  // Hashing first makes both sides the same length, so the compare leaks nothing.
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
};

/**
 * The body of `GET /api/jobs/run`, which the Jobs GitHub workflow calls with the
 * CRON_SECRET bearer token. This route has no user session: the secret is
 * its access check.
 */
export const handleRunRequest = async (
  request: Request,
  opts: { secret: string | undefined; run: () => Promise<RunSummary> }
): Promise<Response> => {
  if (!hasCronSecret(request, opts.secret)) {
    log.warn("jobs.route.unauthorized");
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: NO_STORE }
    );
  }
  try {
    return Response.json(await opts.run(), { headers: NO_STORE });
  } catch (error) {
    log.error("jobs.route.error", errorFields(error));
    return Response.json(
      { error: "failed" },
      { status: 500, headers: NO_STORE }
    );
  }
};
