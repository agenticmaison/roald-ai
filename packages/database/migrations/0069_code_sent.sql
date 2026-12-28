-- When Sean emailed the invite code to someone who asked for a call.
ALTER TABLE call_requests ADD COLUMN code_sent_at timestamptz;
ALTER TABLE waitlist ADD COLUMN code_sent_at timestamptz;
