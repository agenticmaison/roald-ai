-- "Not right? Tell Roald": asking for different options continues the
-- interview. The user says what's wrong, Roald asks one follow-up, the
-- answer starts the next synthesis round. Three rounds are free; after that
-- the options page points to a person.

CREATE TABLE synthesis_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  -- The round whose options didn't fit.
  after_round integer NOT NULL CHECK (after_round >= 1),
  what_is_wrong text NOT NULL CHECK (length(btrim(what_is_wrong)) BETWEEN 1 AND 4000),
  -- Roald's one follow-up question, in the interview's language.
  follow_up text,
  follow_up_usage_id uuid REFERENCES model_usage (id) ON DELETE SET NULL,
  answer text CHECK (answer IS NULL OR length(btrim(answer)) BETWEEN 1 AND 4000),
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT synthesis_feedback_one_per_round UNIQUE (interview_id, after_round),
  CHECK ((answer IS NULL) = (answered_at IS NULL))
);
