import { createHmac } from "node:crypto";
import type { Page } from "@playwright/test";
import { E2E } from "../playwright.config";

/**
 * Stands in for Cal.com's script: shows what our page asked for, with a
 * button that says a booking was made.
 */
const STAND_IN = `(() => {
  const listeners = {};
  const take = (name, options) => {
    if (name === "on") {
      listeners[options.action] = options.callback;
    }
    if (name === "inline") {
      const box = document.createElement("div");
      box.dataset.testid = "cal";
      box.textContent = JSON.stringify([options.calLink, options.config]);
      const button = document.createElement("button");
      button.textContent = "Confirm";
      button.onclick = () =>
        (listeners.bookingSuccessfulV2 ?? listeners.rescheduleBookingSuccessfulV2)();
      box.append(button);
      options.elementOrSelector.append(box);
    }
  };
  const { q } = window.Cal;
  for (const instruction of q) {
    take(...instruction);
  }
  q.push = (instruction) => take(...instruction);
})();`;

export const standInForCal = (page: Page) =>
  page.route("https://app.cal.com/**", (route) =>
    route.fulfill({ body: STAND_IN, contentType: "text/javascript" })
  );

/** Tells the app about a booking as Cal.com does. Returns the status. */
export const tellBooking = async (
  page: Page,
  what: "CANCELLED" | "CREATED" | "RESCHEDULED",
  booking: {
    interviewId: string;
    replaces?: string;
    startsAt: Date;
    uid: string;
  },
  secret = E2E.calSecret
): Promise<number> => {
  const data = JSON.stringify({
    createdAt: new Date().toISOString(),
    payload: {
      endTime: new Date(booking.startsAt.getTime() + 30 * 60_000),
      metadata: {
        interview: booking.interviewId,
        videoCallUrl: "https://app.cal.com/video/e2e",
      },
      rescheduleUid: booking.replaces,
      startTime: booking.startsAt,
      uid: booking.uid,
    },
    triggerEvent: `BOOKING_${what}`,
  });
  const response = await page.request.post("/api/calls", {
    data,
    headers: {
      "content-type": "application/json",
      "x-cal-signature-256": createHmac("sha256", secret)
        .update(data)
        .digest("hex"),
    },
  });
  return response.status();
};
