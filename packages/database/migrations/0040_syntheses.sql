-- Synthesis: turns a finished interview into three priced options
-- (packages/synthesis). One row per round: round 1 runs when the interview
-- ends; each "Not right? Tell Roald" adds the next round. Earlier rounds are
-- kept.
--
-- `steps` holds each step's validated output, keyed by step (and by system
-- for research), so a retry resumes after the last finished step instead of
-- paying for its model and search calls again. Everything here is for the
-- reviewer; the options page reads `options` through customerView() only.

CREATE TABLE syntheses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL REFERENCES interviews (id) ON DELETE CASCADE,
  round integer NOT NULL DEFAULT 1 CHECK (round BETWEEN 1 AND 10),
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'complete', 'failed')),
  -- The step being worked on, for the waiting page.
  current_step text NOT NULL DEFAULT 'record'
    CHECK (current_step IN ('record', 'map', 'candidates', 'research', 'score', 'scopes', 'price', 'done')),
  steps jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- The validated synthesis result (@repo/scope synthesisSchema), with code's
  -- pick, delivery dates and rejected candidates applied.
  result jsonb,
  -- Candidates not proposed, one line each with the reason.
  rejected_candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Per system: whether it has a documented way to connect, the sources
  -- (URL, title, what it shows) and the search queries used.
  research_sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- An error code only (e.g. 'timeout', 'too_few_options'), never text from
  -- the interview.
  error text,
  attempts integer NOT NULL DEFAULT 0,
  started_at timestamptz,
  completed_at timestamptz,
  -- Set once the "options ready" email has gone, so it goes once.
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT syntheses_one_per_round UNIQUE (interview_id, round),
  CHECK ((status = 'complete') = (completed_at IS NOT NULL)),
  CHECK (status <> 'complete' OR result IS NOT NULL)
);

CREATE INDEX syntheses_status_idx ON syntheses (status, created_at);
