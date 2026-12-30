import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isSigned, readBookingEvent } from "./calls";

const INTERVIEW = "0b9d9f3e-6a53-4a0e-9b0e-0b8f6f1f2a11";
const news = (triggerEvent: string, payload: object = {}) =>
  JSON.stringify({
    createdAt: "2026-12-28T10:00:00.000Z",
    payload: {
      attendees: [{ email: "someone@example.com" }],
      endTime: "2027-01-05T02:30:00Z",
      metadata: {
        interview: INTERVIEW,
        videoCallUrl: "https://app.cal.com/video/abc",
      },
      startTime: "2027-01-05T02:00:00Z",
      uid: "abc",
      ...payload,
    },
    triggerEvent,
  });

describe("what Cal.com sends", () => {
  it("counts only with a signature made with our secret", () => {
    const body = news("BOOKING_CREATED");
    const sign = (secret: string) =>
      createHmac("sha256", secret).update(body).digest("hex");
    expect(isSigned(body, sign("ours"), "ours")).toBe(true);
    expect(isSigned(`${body} `, sign("ours"), "ours")).toBe(false);
    expect(isSigned(body, sign("theirs"), "ours")).toBe(false);
    expect(isSigned(body, "no", "ours")).toBe(false);
    expect(isSigned(body, null, "ours")).toBe(false);
  });

  it("says which interview booked, when, and the way in", () => {
    expect(readBookingEvent(news("BOOKING_CREATED"))).toEqual({
      at: new Date("2026-12-28T10:00:00Z"),
      bookingUid: "abc",
      endsAt: new Date("2027-01-05T02:30:00Z"),
      interviewId: INTERVIEW,
      kind: "booked",
      replaces: null,
      startsAt: new Date("2027-01-05T02:00:00Z"),
      videoUrl: "https://app.cal.com/video/abc",
    });
    expect(
      readBookingEvent(news("BOOKING_RESCHEDULED", { rescheduleUid: "old" }))
    ).toMatchObject({ kind: "moved", replaces: "old" });
  });

  it("keeps only a safe video link, and an interview's own id", () => {
    expect(
      readBookingEvent(
        news("BOOKING_CREATED", {
          metadata: { interview: "x", videoCallUrl: "javascript:alert(1)" },
        })
      )
    ).toMatchObject({ interviewId: null, videoUrl: null });
  });

  it("passes over other news, and refuses what it can't read", () => {
    expect(readBookingEvent('{"triggerEvent":"PING"}')).toBeNull();
    expect(() => readBookingEvent("no")).toThrow();
    expect(() =>
      readBookingEvent(news("BOOKING_CREATED", { startTime: "soon" }))
    ).toThrow();
  });
});
