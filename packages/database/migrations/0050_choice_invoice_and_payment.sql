-- Stage 1's gate is paid deposits: Sean sends each deposit invoice by hand
-- and marks it in the operator screens (/ops), then marks the deposit paid
-- when the money arrives. Each mark keeps who and when; "Undo" clears it
-- (choice_marks keeps the full history).

ALTER TABLE choices
  ADD COLUMN invoiced_at timestamptz,
  -- The operator's email address (an OPERATOR_EMAILS entry).
  ADD COLUMN invoiced_by text,
  ADD COLUMN paid_at timestamptz,
  ADD COLUMN paid_by text;

-- Rows marked invoiced before these columns existed keep their last update.
UPDATE choices
   SET invoiced_at = updated_at, invoiced_by = 'unknown'
 WHERE status = 'invoiced';

ALTER TABLE choices
  ADD CONSTRAINT choices_invoiced_when
    CHECK ((status = 'invoiced') = (invoiced_at IS NOT NULL)),
  ADD CONSTRAINT choices_invoiced_who
    CHECK ((invoiced_at IS NULL) = (invoiced_by IS NULL)),
  -- A deposit is paid against an invoice.
  ADD CONSTRAINT choices_paid_needs_invoice
    CHECK (paid_at IS NULL OR status = 'invoiced'),
  ADD CONSTRAINT choices_paid_who
    CHECK ((paid_at IS NULL) = (paid_by IS NULL));

CREATE INDEX choices_paid_idx ON choices (paid_at) WHERE paid_at IS NOT NULL;
