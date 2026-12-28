-- The call someone books about their proposals, as Cal.com tells us
-- (packages/proposals/calls.ts). One row per interview: changing the time
-- updates it.
CREATE TABLE calls (
  interview_id uuid PRIMARY KEY REFERENCES proposals (interview_id) ON DELETE CASCADE,
  -- Cal.com's id. It changes with the time.
  booking_uid text NOT NULL UNIQUE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  video_url text CHECK (video_url LIKE 'https://%'),
  -- When they first booked, which decides the 50% off. A new time keeps it.
  booked_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  -- When the latest news happened, so that news arriving late or twice
  -- changes nothing.
  event_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at)
);
