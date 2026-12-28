-- The three proposals for a finished interview: uploaded, checked, edited and
-- sent by Sean. One row per interview, because uploading again replaces the
-- draft. What the customer sees and the notes only Sean sees are apart, so a
-- page for the customer never reads the notes (packages/proposals/content.ts).
CREATE TABLE proposals (
  interview_id uuid PRIMARY KEY REFERENCES interviews (id) ON DELETE CASCADE,
  shown jsonb NOT NULL,
  notes jsonb NOT NULL,
  -- Goes up with every change, so an edit never replaces one made elsewhere.
  version integer NOT NULL DEFAULT 1,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  saved_at timestamptz NOT NULL DEFAULT now(),
  -- Once sent, nothing in the row changes and the customer can see it.
  sent_at timestamptz,
  -- When the 50% off ends.
  offer_ends_at timestamptz,
  CHECK ((sent_at IS NULL) = (offer_ends_at IS NULL)),
  CHECK (offer_ends_at > sent_at)
);

-- Where the customer is, for deadlines in emails, e.g. 'Asia/Taipei'. Null
-- when their browser didn't say.
ALTER TABLE businesses ADD COLUMN time_zone text
  CHECK (length(time_zone) BETWEEN 1 AND 64);
