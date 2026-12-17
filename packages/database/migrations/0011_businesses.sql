-- The business a user signed up for. Kept apart from the user because the
-- interview reads the business website and there is one free interview per
-- business (enforced by the interview task, keyed on website_host).

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  -- The website as the user typed it.
  website text NOT NULL CHECK (length(website) BETWEEN 1 AND 2048),
  -- Lower case, no scheme, no "www.", no port or path: "example.com.hk".
  website_host text NOT NULL CHECK (website_host = lower(website_host) AND website_host <> ''),
  staff_count text NOT NULL CHECK (staff_count IN ('1-5', '6-20', '21-50', '51-200', '200+')),
  role text NOT NULL CHECK (role IN ('owner', 'department_head', 'other')),
  -- Free text, only when role is 'other'.
  role_other text CHECK (role_other IS NULL OR length(btrim(role_other)) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'other') = (role_other IS NOT NULL))
);

-- Not unique: the interview task decides what a repeat business means.
CREATE INDEX businesses_website_host_idx ON businesses (website_host);
CREATE INDEX businesses_owner_user_id_idx ON businesses (owner_user_id);
