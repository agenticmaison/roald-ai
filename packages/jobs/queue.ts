import type { Queryable } from "@repo/database";

// Postgres-backed job queue (migration 0003). Workers claim due jobs with
// FOR UPDATE SKIP LOCKED and hold them for a lease (`locked_until`). A job
// whose worker died is claimed again once its lease runs out.

export type JobStatus = "queued" | "running" | "done" | "failed";

export interface Job {
  attempts: number;
  createdAt: Date;
  id: string;
  kind: string;
  lastError: string | null;
  lockedUntil: Date | null;
  maxAttempts: number;
  payload: unknown;
  result: unknown;
  runAfter: Date;
  status: JobStatus;
  updatedAt: Date;
}

interface JobRow {
  attempts: number;
  created_at: Date;
  id: string;
  kind: string;
  last_error: string | null;
  locked_until: Date | null;
  max_attempts: number;
  payload: unknown;
  result: unknown;
  run_after: Date;
  status: JobStatus;
  updated_at: Date;
}

const toJob = (row: JobRow): Job => ({
  id: row.id,
  kind: row.kind,
  payload: row.payload,
  status: row.status,
  attempts: row.attempts,
  maxAttempts: row.max_attempts,
  runAfter: row.run_after,
  lockedUntil: row.locked_until,
  lastError: row.last_error,
  result: row.result,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

export const DEFAULT_MAX_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 60 * 60_000;
const MAX_ERROR_LENGTH = 1000;

export interface EnqueueOptions {
  /** Delay before the job may run. Ignored when `runAfter` is set. */
  delayMs?: number;
  maxAttempts?: number;
  runAfter?: Date;
}

/** Adds a job. Pass a transaction client as `db` to enqueue atomically with other writes. */
export const enqueueJob = async (
  db: Queryable,
  kind: string,
  payload: unknown,
  opts: EnqueueOptions = {}
): Promise<Job> => {
  const runAfter = opts.runAfter ?? new Date(Date.now() + (opts.delayMs ?? 0));
  const { rows } = await db.query<JobRow>(
    `INSERT INTO jobs (kind, payload, max_attempts, run_after)
     VALUES ($1, $2::jsonb, $3, $4)
     RETURNING *`,
    [
      kind,
      JSON.stringify(payload ?? null),
      opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
      runAfter,
    ]
  );
  return toJob(rows[0] as JobRow);
};

export interface ClaimOptions {
  /** Only these kinds (the ones this worker has handlers for). */
  kinds: readonly string[];
  leaseMs: number;
  limit?: number;
}

/**
 * Claims up to `limit` due jobs: queued ones whose `run_after` has passed,
 * and running ones whose lease has expired. Each claim adds one attempt.
 * Concurrent claimers never get the same job.
 */
export const claimJobs = async (
  db: Queryable,
  opts: ClaimOptions
): Promise<Job[]> => {
  if (opts.kinds.length === 0) {
    return [];
  }
  const { rows } = await db.query<JobRow>(
    `UPDATE jobs
        SET status = 'running',
            attempts = attempts + 1,
            locked_until = now() + $2::double precision * interval '1 millisecond',
            updated_at = now()
      WHERE id IN (
        SELECT id FROM jobs
         WHERE ((status = 'queued' AND run_after <= now())
             OR (status = 'running' AND locked_until < now()))
           AND attempts < max_attempts
           AND kind = ANY($3::text[])
         ORDER BY run_after, created_at
         LIMIT $1
         FOR UPDATE SKIP LOCKED
      )
      RETURNING *`,
    [opts.limit ?? 1, opts.leaseMs, opts.kinds]
  );
  return rows.map(toJob);
};

/**
 * Marks jobs failed whose lease expired on their last attempt (the worker
 * died or ran out of time). Returns how many.
 */
export const failExpiredJobs = async (db: Queryable): Promise<number> => {
  const { rowCount } = await db.query(
    `UPDATE jobs
        SET status = 'failed',
            last_error = 'lease expired on the last attempt',
            locked_until = NULL,
            updated_at = now()
      WHERE status = 'running'
        AND locked_until < now()
        AND attempts >= max_attempts`
  );
  return rowCount ?? 0;
};

/**
 * Marks a claimed job done. Returns false if this worker no longer holds it
 * (its lease expired and another worker claimed it).
 */
export const completeJob = async (
  db: Queryable,
  job: Pick<Job, "id" | "attempts">,
  result: unknown = null
): Promise<boolean> => {
  const { rowCount } = await db.query(
    `UPDATE jobs
        SET status = 'done', result = $3::jsonb, locked_until = NULL, updated_at = now()
      WHERE id = $1 AND status = 'running' AND attempts = $2`,
    [job.id, job.attempts, JSON.stringify(result ?? null)]
  );
  return rowCount === 1;
};

/** Delay before attempt `attempts + 1`: 30 s, 1 min, 2 min, ... up to 1 h. */
export const backoffMs = (attempts: number): number =>
  Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, attempts - 1), BACKOFF_MAX_MS);

/**
 * Records a failed attempt. The job is queued again after `backoffMs`, or
 * marked failed once it has used `max_attempts` (or when `permanent`).
 * Returns the new status, or null if this worker no longer holds the job.
 */
export const failJob = async (
  db: Queryable,
  job: Pick<Job, "id" | "attempts">,
  error: string,
  opts: { permanent?: boolean } = {}
): Promise<"queued" | "failed" | null> => {
  const { rows } = await db.query<{ status: "queued" | "failed" }>(
    `UPDATE jobs
        SET status = CASE WHEN $4 OR attempts >= max_attempts THEN 'failed' ELSE 'queued' END,
            run_after = CASE WHEN $4 OR attempts >= max_attempts THEN run_after
                             ELSE now() + $5::double precision * interval '1 millisecond' END,
            last_error = $3,
            locked_until = NULL,
            updated_at = now()
      WHERE id = $1 AND status = 'running' AND attempts = $2
      RETURNING status`,
    [
      job.id,
      job.attempts,
      error.slice(0, MAX_ERROR_LENGTH),
      opts.permanent === true,
      backoffMs(job.attempts),
    ]
  );
  return rows[0]?.status ?? null;
};

export const getJob = async (
  db: Queryable,
  id: string
): Promise<Job | null> => {
  const { rows } = await db.query<JobRow>("SELECT * FROM jobs WHERE id = $1", [
    id,
  ]);
  return rows[0] ? toJob(rows[0]) : null;
};
