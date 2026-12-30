-- People create their own account now, confirm their email with a number, and
-- enter an invite code to start (Sean, 2026-12-28). Without a code they ask
-- for a call instead.

-- One code works for many people, up to a limit.
CREATE TABLE access_codes (
  -- As it is shown: upper case, with hyphens and no spaces.
  code text PRIMARY KEY CHECK (code = upper(code) AND code !~ '\s' AND length(code) BETWEEN 4 AND 40),
  max_uses integer NOT NULL CHECK (max_uses BETWEEN 1 AND 10000),
  active boolean NOT NULL DEFAULT true,
  -- The operator's email address (an OPERATOR_EMAILS entry).
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- How a code is looked up: "maison 26" finds MAISON-26.
CREATE UNIQUE INDEX access_codes_lookup_idx ON access_codes (replace(code, '-', ''));

-- Who used which code. One per person, so entering it twice takes one place.
CREATE TABLE access_code_uses (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  code text NOT NULL REFERENCES access_codes (code),
  used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX access_code_uses_code_idx ON access_code_uses (code);

-- People with an account but no code, who want a call. The details are optional.
CREATE TABLE call_requests (
  user_id text PRIMARY KEY REFERENCES "user" ("id") ON DELETE CASCADE,
  locale text NOT NULL CHECK (locale IN ('en', 'zh-Hant')),
  name text CHECK (length(name) BETWEEN 1 AND 200),
  phone text CHECK (length(phone) BETWEEN 1 AND 50),
  website text CHECK (length(website) BETWEEN 1 AND 2048),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Counts tries that are limited: invite codes and emailed numbers. Rows older
-- than a day are deleted as new ones come in (packages/database/attempts.ts).
CREATE TABLE attempts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('access_code', 'email_number', 'email_number_ip')),
  -- A hash, never the address itself.
  subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attempts_subject_idx ON attempts (kind, subject, created_at);
CREATE INDEX attempts_created_at_idx ON attempts (created_at);

-- A business without a website says what it does in one sentence instead.
ALTER TABLE businesses
  ALTER COLUMN website DROP NOT NULL,
  ALTER COLUMN website_host DROP NOT NULL,
  ADD COLUMN description text CHECK (length(btrim(description)) BETWEEN 1 AND 500),
  ADD CONSTRAINT businesses_website_or_description
    CHECK ((website IS NULL) = (website_host IS NULL)
      AND (website IS NOT NULL OR description IS NOT NULL)),
  -- The form no longer asks someone who picks "Other" what their role is.
  DROP CONSTRAINT businesses_check,
  ADD CONSTRAINT businesses_role_other_only_with_other
    CHECK (role_other IS NULL OR role IS NOT DISTINCT FROM 'other');
ALTER TABLE interviews ALTER COLUMN website_host DROP NOT NULL;

-- Null: the person created their own account. The row still holds what we
-- prepare for them, and sent_at is when we told them it was ready.
ALTER TABLE invites ALTER COLUMN invited_by DROP NOT NULL;
