-- 0003_create_jobs.sql
-- Background jobs, claimed with FOR UPDATE SKIP LOCKED and a lease.
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  run_after timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Claiming: queued jobs that are due, oldest first.
CREATE INDEX jobs_claim_idx ON jobs (run_after, created_at)
  WHERE status = 'queued';
-- Re-claiming: running jobs whose lease has expired.
CREATE INDEX jobs_lease_idx ON jobs (locked_until)
  WHERE status = 'running';
