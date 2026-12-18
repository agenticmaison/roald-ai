-- Roald prepares before the invitation goes out: he reads the business's
-- website, searches the web, and writes a question bank and his opening
-- message. The operator edits both, then sends the invitation.
ALTER TABLE invites
  ADD COLUMN preparation text NOT NULL DEFAULT 'preparing'
    CHECK (preparation IN ('preparing', 'ready', 'failed')),
  ADD COLUMN preparation_started_at timestamptz NOT NULL DEFAULT now(),
  -- Null when the website couldn't be read.
  ADD COLUMN website_summary text,
  -- What the web search found, each with its source: [{finding, url}]. For
  -- the operator; Roald only gets the question bank.
  ADD COLUMN findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN question_bank text CHECK (length(question_bank) BETWEEN 1 AND 20000),
  ADD COLUMN opening text CHECK (length(opening) BETWEEN 1 AND 4000),
  ADD CONSTRAINT invites_ready_is_written
    CHECK (preparation <> 'ready' OR (question_bank IS NOT NULL AND opening IS NOT NULL));

-- Copied from the invitation when the interview starts. Null when it starts
-- without one: preparing failed and the operator sent the invitation anyway.
ALTER TABLE interviews ADD COLUMN question_bank text;
