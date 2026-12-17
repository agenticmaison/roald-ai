-- The three options of a finished synthesis round, and the user's choice.
--
-- Prices are computed by code (@repo/scope priceScope) when the options are
-- created and stored here with the pricing config version, so a price never
-- changes after it has been shown, even when the config changes. Rows are
-- never updated (the trigger refuses it).

CREATE TABLE options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  synthesis_id uuid NOT NULL REFERENCES syntheses (id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 3),
  is_pick boolean NOT NULL DEFAULT false,
  -- Roald's pick: why, in the interview's language.
  pick_reason text,
  -- The full scope (@repo/scope scopeSchema), reviewer fields included.
  scope jsonb NOT NULL,
  -- priceScope()'s result: breakdown, discount, export fee, cap check.
  price jsonb NOT NULL,
  original_price integer NOT NULL CHECK (original_price > 0),
  launch_price integer NOT NULL CHECK (launch_price > 0 AND launch_price <= original_price),
  monthly_fee_introductory integer NOT NULL CHECK (monthly_fee_introductory >= 0),
  monthly_fee_standard integer NOT NULL CHECK (monthly_fee_standard >= 0),
  pricing_config_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT options_position_unique UNIQUE (synthesis_id, position),
  CHECK (is_pick = (pick_reason IS NOT NULL))
);

CREATE UNIQUE INDEX options_one_pick_idx ON options (synthesis_id) WHERE is_pick;

CREATE FUNCTION options_refuse_update() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'options rows are fixed once created';
END;
$$;

CREATE TRIGGER options_fixed
  BEFORE UPDATE ON options
  FOR EACH ROW EXECUTE FUNCTION options_refuse_update();

-- "Choose this build". Stage 1 has no payment in the app: Sean sends an
-- invoice for the deposit by hand. The choice can change until he does
-- (status 'invoiced', set by him).
CREATE TABLE choices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interview_id uuid NOT NULL UNIQUE REFERENCES interviews (id) ON DELETE CASCADE,
  user_id text REFERENCES "user" ("id") ON DELETE SET NULL,
  option_id uuid NOT NULL REFERENCES options (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'chosen' CHECK (status IN ('chosen', 'invoiced')),
  chosen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX choices_option_idx ON choices (option_id);
