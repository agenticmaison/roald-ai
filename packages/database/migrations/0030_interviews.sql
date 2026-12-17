-- The interview: a typed chat with Roald, one free interview per business.
--
-- "One per business" is keyed on the business website's host
-- (businesses.website_host): a second account that signs up with the same
-- host can't start another. The row outlives the account and the business
-- (ON DELETE SET NULL), so deleting an account doesn't free the host for a
-- second free interview.

CREATE TABLE interviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid UNIQUE REFERENCES businesses (id) ON DELETE SET NULL,
  user_id text REFERENCES "user" ("id") ON DELETE SET NULL,
  -- Copied from businesses.website_host when the interview starts.
  website_host text NOT NULL CHECK (website_host = lower(website_host) AND website_host <> ''),
  status text NOT NULL DEFAULT 'reading_website'
    CHECK (status IN ('reading_website', 'in_progress', 'complete', 'abandoned')),
  -- The language the interview started in. Roald mirrors the user if they switch.
  locale text NOT NULL CHECK (locale IN ('en', 'zh-Hant')),
  -- The website read: pending until the website_read job finishes.
  website_status text NOT NULL DEFAULT 'pending'
    CHECK (website_status IN ('pending', 'read', 'unreadable')),
  website_summary text,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_active_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  -- Real time spent: counted from heartbeats while the tab is visible and
  -- the user is interacting, capped per heartbeat. Not wall-clock time.
  active_seconds integer NOT NULL DEFAULT 0 CHECK (active_seconds >= 0),
  last_heartbeat_at timestamptz,
  -- The five end conditions, as counted for the progress marker.
  coverage jsonb NOT NULL DEFAULT '{"mandate": false, "number": false, "workflows": false, "feasibility_facts": false, "confirm_pass": false}'::jsonb,
  -- The structured interview record (packages/interview/record.ts), for
  -- synthesis and the reviewer. The user never sees it.
  record jsonb,
  record_version integer NOT NULL DEFAULT 0,
  -- The last message sequence the record reflects.
  record_through_sequence integer NOT NULL DEFAULT 0,
  -- Stage 1 counts interviews with a need that depends on WhatsApp or WeChat.
  needs_whatsapp_or_wechat boolean NOT NULL DEFAULT false,
  -- Held while Roald writes a reply, so two tabs or a double submit can't
  -- produce two replies. Expires on its own if the server dies.
  replying_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT interviews_one_per_business UNIQUE (website_host),
  CHECK ((status = 'complete') = (completed_at IS NOT NULL))
);

CREATE INDEX interviews_user_id_idx ON interviews (user_id);
CREATE INDEX interviews_status_idx ON interviews (status);
