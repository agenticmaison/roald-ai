-- Customer-reported deposit transfer details: phone/WhatsApp number and
-- optional payment reference note submitted on /proposals/deposit.

ALTER TABLE choices
  ADD COLUMN deposit_reported_at timestamptz,
  ADD COLUMN deposit_payer_phone text,
  ADD COLUMN deposit_reference_note text;
