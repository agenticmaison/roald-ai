-- The calibration log: what a build would really cost Sean, written against
-- an option's formula price on the review screen. Compared with
-- options.original_price (fixed once shown) to tune the price formula's
-- weights. Append-only: a second review of the same option adds a row.

CREATE TABLE price_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id uuid NOT NULL REFERENCES options (id) ON DELETE CASCADE,
  operator_email text NOT NULL CHECK (operator_email = lower(operator_email)),
  real_cost_hkd integer NOT NULL CHECK (real_cost_hkd >= 0 AND real_cost_hkd <= 100000000),
  -- What drives the difference, e.g. which input the formula got wrong.
  note text NOT NULL CHECK (length(btrim(note)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX price_reviews_option_idx ON price_reviews (option_id, created_at);
