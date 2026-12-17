-- Where users stop: Stage 1 measures how long interviews take and where
-- users leave, because the gate depends on users finishing a long typed chat.
-- No message text here: counts only.

CREATE TABLE interview_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  kind text NOT NULL
    CHECK (kind IN ('opened', 'message_sent', 'left', 'resumed', 'completed')),
  -- State at the time: how far the interview had got.
  message_count integer NOT NULL DEFAULT 0,
  covered_count integer NOT NULL DEFAULT 0 CHECK (covered_count BETWEEN 0 AND 5),
  active_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX interview_events_interview_idx ON interview_events (interview_id, created_at);
CREATE INDEX interview_events_kind_idx ON interview_events (kind, created_at);
