-- New accounts wait for an operator's approval before they can use Roald
-- (Sean, 2026-12-18). A row here means approved; no row means pending, so an
-- account created by any route starts out blocked.
CREATE TABLE account_approvals (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  -- The operator's email address (an OPERATOR_EMAILS entry).
  approved_by text NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT now()
);

-- Accounts from before this rule keep working.
INSERT INTO account_approvals (user_id, approved_by)
SELECT id, 'existing account' FROM "user";

-- The language the user signed up in, for the "you're approved" email.
ALTER TABLE businesses
  ADD COLUMN locale text NOT NULL DEFAULT 'en'
    CHECK (locale IN ('en', 'zh-Hant'));
