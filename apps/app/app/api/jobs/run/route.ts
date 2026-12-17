import { registerInterviewJobs } from "@repo/interview/server";
import { handleCronRequest } from "@repo/jobs";
import { registerSynthesisJobs } from "@repo/synthesis/server";

registerInterviewJobs();
registerSynthesisJobs();

// Vercel Cron calls this every minute (vercel.json) with
// `Authorization: Bearer $CRON_SECRET`. There is no user session here: the
// secret, compared in constant time, is the access check.

export const dynamic = "force-dynamic";
// Long enough for a synthesis job; the job lease (6 min) is longer still.
export const maxDuration = 300;

export const GET = (request: Request): Promise<Response> =>
  // Stop claiming new jobs after 200 s so the last one has time to finish.
  handleCronRequest(request, { maxJobs: 20, deadlineMs: 200_000 });
