import "server-only";
import { getBusinessForOwner } from "@repo/auth/businesses";
import { verifiedUserId } from "@repo/auth/session";
import {
  handleWaitlistEmailJob,
  WAITLIST_EMAIL_JOB,
} from "@repo/email/waitlist-job";
import { isLocale } from "@repo/internationalization";
import type { RouteDeps } from "@repo/interview/routes";
import {
  interviewModel,
  interviewStore,
  registerInterviewJobs,
  SEND_INVITE_JOB,
} from "@repo/interview/server";
import { kickJobs, registerJob, registry } from "@repo/jobs";
import { log } from "@repo/log";
import { opsStore, sendInvite } from "@repo/ops/server";
import { registerSynthesisJobs } from "@repo/synthesis/server";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";

const sendInvitePayload = z.object({ userId: z.string().min(1) });

registerInterviewJobs();
registerSynthesisJobs();

if (!registry.has(SEND_INVITE_JOB)) {
  registerJob(registry, SEND_INVITE_JOB, async (payload) => {
    const { userId } = sendInvitePayload.parse(payload);
    const store = opsStore();
    const link = await store.issueInitialInviteLink(userId);
    if (!link) {
      return { status: "skipped" };
    }
    await sendInvite(link, { idempotencyKey: `invite-initial-${userId}` });
    await store.markInviteSent(userId);
    log.info("ops.invite_auto_sent", { subject_user_id: userId });
    return { status: "sent" };
  });
}

if (!registry.has(WAITLIST_EMAIL_JOB)) {
  registerJob(registry, WAITLIST_EMAIL_JOB, (payload) =>
    handleWaitlistEmailJob(payload, (id) => opsStore().waitlistDetail(id))
  );
}

/** The interview routes' dependencies, wired to the real services. */
export const routeDeps = (): RouteDeps => ({
  userId: verifiedUserId,
  store: interviewStore(),
  model: interviewModel,
  waitUntil: (promise) => {
    after(promise);
  },
});

/** Runs due jobs right after the response (website read, prep, invite delivery, synthesis). */
export const kickJobsAfterResponse = () => {
  after(kickJobs);
};

/**
 * Starts the user's interview (one per business website), or finds the one
 * they have. It opens with what Roald prepared for the invitation; without
 * that, the website read starts right after the response.
 */
export const beginInterview = async (
  userId: string
): Promise<"started" | "taken" | "no_business"> => {
  const business = await getBusinessForOwner(userId);
  if (!business) {
    return "no_business";
  }
  const locale = await getLocale();
  const result = await interviewStore().startInterview(
    business,
    userId,
    isLocale(locale) ? locale : "en"
  );
  if (!result.ok) {
    log.info("interview.start_refused", { reason: result.reason });
    return "taken";
  }
  if (result.created) {
    log.info("interview.started", { interview_id: result.interview.id });
    if (result.interview.websiteStatus === "pending") {
      kickJobsAfterResponse();
    }
  }
  return "started";
};
