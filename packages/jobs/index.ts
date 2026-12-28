import "server-only";
import { getPool, type Queryable } from "@repo/database";
import { errorFields, log } from "@repo/log";
import { keys } from "./keys";
import { type EnqueueOptions, enqueueJob, type Job } from "./queue";
import { registry } from "./registry";
import { handleRunRequest } from "./route";
import { type RunSummary, runJobs as runJobsWith } from "./runner";

export type { Job, JobStatus } from "./queue";
export {
  type JobContext,
  type JobHandler,
  PermanentJobError,
  registerJob,
  registry,
} from "./registry";
export type { RunSummary } from "./runner";

/**
 * Adds a job for a registered kind. Pass `db` (a transaction client) to
 * enqueue in the same transaction as the write that needs it.
 */
export const enqueue = (
  kind: string,
  payload: unknown,
  opts: EnqueueOptions & { db?: Queryable } = {}
): Promise<Job> => enqueueJob(opts.db ?? getPool(), kind, payload, opts);

/** Claims and runs due jobs until `maxJobs` or `deadlineMs`. */
export const runJobs = (opts: {
  maxJobs: number;
  deadlineMs: number;
}): Promise<RunSummary> => runJobsWith({ ...opts, db: getPool(), registry });

/**
 * Starts due jobs right away instead of waiting for the next cron tick.
 * Call it inside Next's `after()` right after enqueueing:
 * `after(kickJobs)`. It runs inside the calling function, so a route that
 * kicks long jobs (a preparation) needs a long enough `maxDuration`. Never throws.
 */
export const kickJobs = async (): Promise<void> => {
  try {
    await runJobs({ maxJobs: 3, deadlineMs: 20_000 });
  } catch (error) {
    log.error("jobs.kick.error", errorFields(error));
  }
};

/** Handles the cron route: checks CRON_SECRET, then runs jobs. */
export const handleCronRequest = (
  request: Request,
  opts: { maxJobs: number; deadlineMs: number }
): Promise<Response> =>
  handleRunRequest(request, {
    secret: keys().CRON_SECRET,
    run: () => runJobs(opts),
  });
