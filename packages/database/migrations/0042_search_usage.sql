-- One row for every web search (packages/search), failed ones included, like
-- model_usage for model calls. No query text: queries name the customer's
-- systems. The synthesis record keeps the queries for the reviewer.

CREATE TABLE search_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  -- Why the search was made, e.g. 'system_connection_docs'.
  purpose text NOT NULL,
  results_count integer NOT NULL DEFAULT 0 CHECK (results_count >= 0),
  -- Estimated from the provider's published prices.
  cost_usd numeric(14, 8),
  latency_ms integer NOT NULL,
  ok boolean NOT NULL,
  -- An error code such as 'http_429' or 'timeout'.
  error text,
  subject_type text,
  subject_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX search_usage_created_at_idx ON search_usage (created_at);
CREATE INDEX search_usage_subject_idx ON search_usage (subject_type, subject_id)
  WHERE subject_id IS NOT NULL;
