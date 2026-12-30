import { errorFields, log } from "@repo/log";
import { isSigned, readBookingEvent } from "@repo/proposals/calls";
import { booking } from "@repo/proposals/keys";
import { saveBooking } from "@repo/proposals/server";

// Cal.com calls this when someone books, moves or cancels a call. There is no
// session here: the signature, made with a secret only we and Cal.com have, is
// the access check.
export const dynamic = "force-dynamic";

const answer = (status: number) =>
  Response.json(
    { ok: status === 200 },
    { headers: { "Cache-Control": "private, no-store" }, status }
  );

export const POST = async (request: Request): Promise<Response> => {
  const secret = booking()?.secret;
  const body = await request.text();
  const signature = request.headers.get("x-cal-signature-256");
  if (!(secret && isSigned(body, signature, secret))) {
    return answer(401);
  }
  let event: ReturnType<typeof readBookingEvent>;
  try {
    event = readBookingEvent(body);
  } catch (error) {
    // Only the kind of error: its message can quote the booking.
    log.error("calls.unreadable", { error: errorFields(error).error });
    return answer(400);
  }
  if (event) {
    log.info(`calls.${event.kind}`, {
      interview_id: event.interviewId,
      saved: await saveBooking(event),
    });
  }
  return answer(200);
};
