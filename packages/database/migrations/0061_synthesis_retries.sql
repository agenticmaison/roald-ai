-- Sean's "Retry synthesis" on a failed round (/ops/interviews/[id]): who
-- and when, and the error the round had. The round goes back to 'queued'
-- with a new job and resumes from its saved steps. Rows are never updated
-- or deleted by the app.

CREATE TABLE synthesis_retries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  synthesis_id uuid NOT NULL REFERENCES syntheses (id) ON DELETE CASCADE,
  operator_email text NOT NULL CHECK (operator_email = lower(operator_email)),
  -- The round's error code when it was retried, e.g. 'too_few_options'.
  previous_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX synthesis_retries_synthesis_idx
  ON synthesis_retries (synthesis_id, created_at);
