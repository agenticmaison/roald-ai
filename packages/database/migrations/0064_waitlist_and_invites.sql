-- No public sign-up for now (Sean, 2026-12-18): visitors join a waitlist on
-- the public page, and an operator invites people from /ops.

-- The emails left on the public page become the waitlist, with the optional
-- details asked for after joining.
ALTER TABLE invite_requests RENAME TO waitlist;
ALTER TABLE waitlist RENAME CONSTRAINT invite_requests_email_key TO waitlist_email_key;
ALTER TABLE waitlist
  ADD COLUMN name text CHECK (length(name) BETWEEN 1 AND 200),
  ADD COLUMN phone text CHECK (length(phone) BETWEEN 1 AND 50),
  ADD COLUMN website text CHECK (length(website) BETWEEN 1 AND 2048);

-- One row per account an operator created. Accepting an invitation sets the
-- password and marks "user"."emailVerified", so that is not repeated here.
-- The link's token lives in Better Auth's "verification" table.
CREATE TABLE invites (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  -- The operator's email address (an OPERATOR_EMAILS entry).
  invited_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The last time the email went out. Null when it never did.
  sent_at timestamptz
);

-- The operator may not know these. Roald asks for them in the interview.
ALTER TABLE businesses
  ALTER COLUMN staff_count DROP NOT NULL,
  ALTER COLUMN role DROP NOT NULL;

-- Only an operator creates accounts now, so there is nothing to approve.
DROP TABLE account_approvals;

-- The sign-up button is gone. /ops counts the waitlist instead.
DROP TABLE cta_clicks;
