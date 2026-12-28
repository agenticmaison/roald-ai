import "server-only";
import { getBusinessForOwner } from "@repo/auth/businesses";
import { verifiedUserId } from "@repo/auth/session";
import { sendStepEmail } from "@repo/email/send";
import { isLocale } from "@repo/internationalization";
import type { RouteDeps } from "@repo/interview/routes";
import {
  CALL_REQUEST_EMAIL_JOB,
  interviewModel,
  interviewStore,
  joiningStore,
  registerInterviewJobs,
  SEND_INVITE_JOB,
} from "@repo/interview/server";
import { kickJobs, registerJob, registry } from "@repo/jobs";
import { log } from "@repo/log";
import { opsStore } from "@repo/ops/server";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { z } from "zod";

const userPayload = z.object({ userId: z.string().min(1) });

registerInterviewJobs();

if (!registry.has(SEND_INVITE_JOB)) {
  registerJob(registry, SEND_INVITE_JOB, async (payload) => {
    const { userId } = userPayload.parse(payload);
    const store = opsStore();
    const ready = await store.questionsReady(userId);
    if (!ready) {
      return { status: "skipped" };
    }
    await sendStepEmail({
      idempotencyKey: `questions-ready-${userId}`,
      kind: "questions",
      locale: ready.locale,
      to: ready.email,
    });
    await store.markQuestionsSent(userId);
    return { status: "sent" };
  });
}

if (!registry.has(CALL_REQUEST_EMAIL_JOB)) {
  registerJob(registry, CALL_REQUEST_EMAIL_JOB, async (payload) => {
    const { userId } = userPayload.parse(payload);
    const request = await joiningStore().callEmail(userId);
    if (!request) {
      return { status: "skipped" };
    }
    await sendStepEmail({
      idempotencyKey: `call-request-${userId}`,
      kind: "interest",
      locale: request.locale,
      to: request.email,
    });
    return { status: "sent" };
  });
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

/** Runs due jobs right after the response (website read, prep, emails). */
export const kickJobsAfterResponse = () => {
  after(kickJobs);
};

/**
 * The same, for a preparation. It usually outlasts the first kick's 20 s claim
 * window and queues an email when it finishes, so kick again: the email then
 * goes out now instead of at the next cron run (every 30 min).
 */
export const kickPreparationAfterResponse = () => {
  after(async () => {
    await kickJobs();
    await kickJobs();
  });
};

/**
 * Starts the user's interview (one per business website), or finds the one
 * they have. It opens with the question we prepared; without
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
