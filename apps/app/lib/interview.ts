import "server-only";
import { getSession } from "@repo/auth/session";
import type { RouteDeps } from "@repo/interview/routes";
import {
  interviewModel,
  interviewStore,
  registerInterviewJobs,
} from "@repo/interview/server";
import { kickJobs } from "@repo/jobs";
import { registerSynthesisJobs } from "@repo/synthesis/server";
import { after } from "next/server";

registerInterviewJobs();
// Finishing the interview kicks the queue, which then runs synthesis.
registerSynthesisJobs();

/**
 * The signed-in user's id, read from the database session (no cookie
 * cache), or null when signed out or not yet verified.
 */
export const sessionUserId = async (): Promise<string | null> => {
  const session = await getSession();
  return session?.user.emailVerified ? session.user.id : null;
};

/** The interview routes' dependencies, wired to the real services. */
export const routeDeps = (): RouteDeps => ({
  userId: sessionUserId,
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
