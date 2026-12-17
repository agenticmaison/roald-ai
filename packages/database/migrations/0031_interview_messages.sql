-- Every message of the interview, in order. Each user message is saved
-- before the model call; Roald's reply is saved whole when its stream ends.

CREATE TABLE interview_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  -- 1, 2, 3 ... per interview.
  sequence integer NOT NULL CHECK (sequence > 0),
  role text NOT NULL CHECK (role IN ('roald', 'user')),
  -- What Roald was writing: the opening, a reply to the user, or the recap
  -- shown when the user comes back after a break. User messages: 'answer'.
  kind text NOT NULL CHECK (kind IN ('opening', 'reply', 'recap', 'answer')),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 20000),
  -- Sent by the browser so a resent message is stored once.
  client_message_id text,
  -- The model call that wrote a Roald message.
  model_usage_id uuid REFERENCES model_usage (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (interview_id, sequence),
  UNIQUE (interview_id, client_message_id),
  CHECK ((role = 'user') = (kind = 'answer')),
  CHECK (role = 'roald' OR model_usage_id IS NULL)
);
