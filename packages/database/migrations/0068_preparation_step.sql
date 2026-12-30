-- What the preparation is doing now, for the page the customer waits on.
ALTER TABLE invites
  ADD COLUMN preparation_step text NOT NULL DEFAULT 'reading'
    CHECK (preparation_step IN ('reading', 'searching', 'writing'));
