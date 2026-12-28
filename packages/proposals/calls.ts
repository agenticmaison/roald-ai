import { createHmac, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";

// Calls booked through Cal.com. The customer books on its calendar, inside
// our page, and Cal.com tells us with a signed request (a webhook).

export interface Call {
  /** Cal.com's id for the booking. It changes with the time. */
  bookingUid: string;
  endsAt: Date;
  /** They booked within the 24 hours, so the 50% off is theirs. */
  saved: boolean;
  startsAt: Date;
}

const https = z
  .url({ protocol: /^https$/ })
  .nullish()
  .catch(null);

const date = z.iso.datetime({ offset: true }).pipe(z.coerce.date());

const bookingSchema = z.object({
  createdAt: date,
  payload: z.object({
    endTime: date,
    metadata: z
      .object({
        interview: z.uuid().optional().catch(undefined),
        videoCallUrl: https,
      })
      .nullish(),
    /** The booking that this one replaces. */
    rescheduleUid: z.string().nullish(),
    startTime: date,
    uid: z.string().min(1).max(200),
    videoCallData: z.object({ url: https }).nullish(),
  }),
});

const KINDS = {
  BOOKING_CANCELLED: "cancelled",
  BOOKING_CREATED: "booked",
  BOOKING_RESCHEDULED: "moved",
} as const;

export interface BookingEvent {
  at: Date;
  bookingUid: string;
  endsAt: Date;
  /** From our page. Absent when they used a link in Cal.com's emails. */
  interviewId: string | null;
  kind: (typeof KINDS)[keyof typeof KINDS];
  replaces: string | null;
  startsAt: Date;
  videoUrl: string | null;
}

/** Whether Cal.com sent this, going by the secret we share. */
export const isSigned = (
  body: string,
  signature: string | null,
  secret: string
): boolean => {
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(signature ?? "", "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
};

/** Null for news about anything but a booking. Throws if it isn't readable. */
export const readBookingEvent = (body: string): BookingEvent | null => {
  const news: unknown = JSON.parse(body);
  const { triggerEvent } = z.object({ triggerEvent: z.string() }).parse(news);
  if (!(triggerEvent in KINDS)) {
    return null;
  }
  const { createdAt, payload } = bookingSchema.parse(news);
  return {
    at: createdAt,
    bookingUid: payload.uid,
    endsAt: payload.endTime,
    interviewId: payload.metadata?.interview ?? null,
    kind: KINDS[triggerEvent as keyof typeof KINDS],
    replaces: payload.rescheduleUid ?? null,
    startsAt: payload.startTime,
    videoUrl:
      payload.metadata?.videoCallUrl ?? payload.videoCallData?.url ?? null,
  };
};

/**
 * Saves the news. False when it changes nothing: it isn't about one of our
 * proposals, or we knew already.
 */
export const recordBooking = async (
  pool: Pool,
  event: BookingEvent
): Promise<boolean> => {
  const { at, bookingUid, endsAt, interviewId, kind, startsAt, videoUrl } =
    event;
  if (kind === "cancelled") {
    const { rowCount } = await pool.query(
      `UPDATE calls SET cancelled_at = $2, event_at = $2
        WHERE booking_uid = $1 AND event_at < $2`,
      [bookingUid, at]
    );
    return rowCount === 1;
  }
  if (event.replaces) {
    // When they first booked stays as it is.
    const { rowCount } = await pool.query(
      `UPDATE calls
          SET booking_uid = $2, starts_at = $3, ends_at = $4, video_url = $5,
              cancelled_at = NULL, event_at = $6
        WHERE booking_uid = $1 AND event_at < $6`,
      [event.replaces, bookingUid, startsAt, endsAt, videoUrl, at]
    );
    if (rowCount === 1) {
      return true;
    }
  }
  // Booking again after cancelling counts from then.
  const { rowCount } = await pool.query(
    `INSERT INTO calls (interview_id, booking_uid, starts_at, ends_at,
                        video_url, booked_at, event_at)
     SELECT interview_id, $2, $3, $4, $5, $6, $6 FROM proposals
      WHERE interview_id = $1 AND sent_at IS NOT NULL
     ON CONFLICT (interview_id) DO UPDATE
        SET booking_uid = excluded.booking_uid,
            starts_at = excluded.starts_at, ends_at = excluded.ends_at,
            video_url = excluded.video_url, event_at = excluded.event_at,
            booked_at = CASE WHEN calls.cancelled_at IS NULL
                             THEN calls.booked_at ELSE excluded.booked_at END,
            cancelled_at = NULL
      WHERE calls.event_at < excluded.event_at`,
    [interviewId, bookingUid, startsAt, endsAt, videoUrl, at]
  );
  return rowCount === 1;
};
