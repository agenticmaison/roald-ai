-- Rescoping rounds ("Not right? Tell Roald") keep what the user didn't
-- object to. The options of the round before that the user didn't object to
-- are copied into the new round unchanged, stored price included, and
-- point at the row they came from; only the objected ones are replaced.
-- A rescoping round may end with fewer than three options when nothing
-- workable replaces an objection; `rescope` says what it kept, what it
-- replaced and, in the interview's language, why something couldn't be.

-- The first round's option a copy came from (copies of copies point at the
-- first). The choice of an option follows it into later rounds.
ALTER TABLE options
  ADD COLUMN carried_from uuid REFERENCES options (id) ON DELETE SET NULL;

CREATE INDEX options_carried_from_idx ON options (carried_from)
  WHERE carried_from IS NOT NULL;

-- Null for round 1. For a finished rescoping round: the round it rescoped,
-- the options objected to (and why), those kept, how many were replaced,
-- how many couldn't be, and the note shown to the user.
ALTER TABLE syntheses ADD COLUMN rescope jsonb;

-- A rescoping round starts by reading the user's feedback.
ALTER TABLE syntheses DROP CONSTRAINT syntheses_current_step_check;
ALTER TABLE syntheses ADD CONSTRAINT syntheses_current_step_check
  CHECK (current_step IN ('record', 'feedback', 'map', 'candidates', 'research', 'score', 'scopes', 'price', 'done'));
