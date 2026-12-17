import type { Queryable } from "@repo/database";
import { errorFields, log } from "@repo/log";
import {
  claimJobs,
  completeJob,
  failExpiredJobs,
  failJob,
  type Job,
} from "./queue";
import { type JobRegistry, PermanentJobError } from "./registry";

/**
 * How long a claimed job is held. Longer than the route's maxDuration (300 s),
 * so a job is only claimed again after the function that held it has ended.
 */
export const DEFAULT_LEASE_MS = 6 * 60_000;

export interface RunOptions {
  db: Queryable;
  /** Stop claiming new jobs after this long. A running job is not cut short. */
  deadlineMs: number;
  leaseMs?: number;
  maxJobs: number;
  registry: JobRegistry;
}

export interface RunSummary {
  claimed: number;
  done: number;
  expired: number;
  failed: number;
  lost: number;
  retried: number;
}

const errorText = (error: unknown): string =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

const runOne = async (
  opts: RunOptions,
  job: Job,
  leaseMs: number,
  summary: RunSummary
) => {
  const handler = opts.registry.get(job.kind);
  const started = Date.now();
  const fields = { job_id: job.id, kind: job.kind, attempt: job.attempts };
  try {
    if (!handler) {
      throw new PermanentJobError(`No handler for job kind "${job.kind}"`);
    }
    const result = await handler(job.payload, {
      job,
      signal: AbortSignal.timeout(leaseMs),
    });
    if (await completeJob(opts.db, job, result)) {
      summary.done++;
      log.info("job.done", { ...fields, duration_ms: Date.now() - started });
    } else {
      summary.lost++;
      log.warn("job.lease_lost", fields);
    }
  } catch (error) {
    const status = await failJob(opts.db, job, errorText(error), {
      permanent: error instanceof PermanentJobError,
    });
    const errorLog = {
      ...fields,
      ...errorFields(error),
      duration_ms: Date.now() - started,
    };
    if (status === "queued") {
      summary.retried++;
      log.warn("job.retry", errorLog);
    } else if (status === "failed") {
      summary.failed++;
      log.error("job.failed", errorLog);
    } else {
      summary.lost++;
      log.warn("job.lease_lost", errorLog);
    }
  }
};

/** Claims and runs jobs one at a time until `maxJobs`, the deadline, or none are due. */
export const runJobs = async (opts: RunOptions): Promise<RunSummary> => {
  const leaseMs = opts.leaseMs ?? DEFAULT_LEASE_MS;
  const deadline = Date.now() + opts.deadlineMs;
  const kinds = [...opts.registry.keys()];
  const summary: RunSummary = {
    claimed: 0,
    done: 0,
    expired: await failExpiredJobs(opts.db),
    failed: 0,
    lost: 0,
    retried: 0,
  };
  while (summary.claimed < opts.maxJobs && Date.now() < deadline) {
    const [job] = await claimJobs(opts.db, { kinds, leaseMs, limit: 1 });
    if (!job) {
      break;
    }
    summary.claimed++;
    await runOne(opts, job, leaseMs, summary);
  }
  if (summary.claimed > 0 || summary.expired > 0) {
    log.info("jobs.run", { ...summary });
  }
  return summary;
};
