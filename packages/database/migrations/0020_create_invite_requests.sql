-- Emails left on the public page (roald.ai) by people asking for an
-- invitation in Stage 1. Stored lowercased; one row per address.
CREATE TABLE invite_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email) AND length(email) <= 254),
  locale text NOT NULL CHECK (locale IN ('en', 'zh-Hant')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invite_requests_email_key UNIQUE (email)
);
