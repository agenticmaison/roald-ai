import "server-only";
import { getBusinessForOwner } from "@repo/auth/businesses";
import { verifiedUserId } from "@repo/auth/session";
import { isLocale } from "@repo/internationalization";
import type { RouteDeps } from "@repo/interview/routes";
import {
  interviewModel,
  interviewStore,
  registerInterviewJobs,
} from "@repo/interview/server";
import { kickJobs } from "@repo/jobs";
import { log } from "@repo/log";
import { registerSynthesisJobs } from "@repo/synthesis/server";
import { after } from "next/server";
import { getLocale } from "next-intl/server";

registerInterviewJobs();
// Finishing the interview kicks the queue, which then runs synthesis.
registerSynthesisJobs();

/** The interview routes' dependencies, wired to the real services. */
export const routeDeps = (): RouteDeps => ({
  userId: verifiedUserId,
  store: interviewStore(),
  model: interviewModel,
  waitUntil: (promise) => {
    after(promise);
  },
});

/** Runs due jobs right after the response (website read, synthesis). */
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
