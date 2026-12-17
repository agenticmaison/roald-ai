-- 0002_create_model_usage.sql
-- One row for every model call, including failed ones (engineering
-- conventions: every model call writes one usage row).
CREATE TABLE model_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purpose text NOT NULL,
  requested_model text NOT NULL,
  served_model text,
  served_provider text,
  prompt_tokens integer,
  completion_tokens integer,
  cost_usd numeric(14, 8),
  latency_ms integer NOT NULL,
  ok boolean NOT NULL,
  error text,
  -- What the call was for, e.g. ('interview', '<uuid>'). Plain text so this
  -- table does not depend on tables that come later.
  subject_type text,
  subject_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX model_usage_created_at_idx ON model_usage (created_at);
CREATE INDEX model_usage_subject_idx ON model_usage (subject_type, subject_id)
  WHERE subject_id IS NOT NULL;
