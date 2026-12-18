import "server-only";
import { approvedUserId } from "@repo/auth/session";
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

/** The interview routes' dependencies, wired to the real services. */
export const routeDeps = (): RouteDeps => ({
  userId: approvedUserId,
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
