import type { Locale } from "@repo/internationalization";
import { z } from "zod";
import { sendWaitlistEmail } from "./send";

export const WAITLIST_EMAIL_JOB = "waitlist_email";

const payloadSchema = z.object({ waitlistId: z.uuid() });

/** Shared handler for waitlist confirmation email jobs (apps/web + apps/app cron). */
export const handleWaitlistEmailJob = async (
  payload: unknown,
  load: (id: string) => Promise<{ email: string; locale: Locale } | null>
): Promise<{ status: "sent" | "skipped" }> => {
  const { waitlistId } = payloadSchema.parse(payload);
  const entry = await load(waitlistId);
  if (!entry) {
    return { status: "skipped" };
  }
  await sendWaitlistEmail({
    idempotencyKey: `waitlist-${waitlistId}`,
    locale: entry.locale,
    to: entry.email,
  });
  return { status: "sent" };
};
