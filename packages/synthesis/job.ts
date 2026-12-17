import { PermanentJobError } from "@repo/jobs/registry";
import { z } from "zod";
import {
  failureCode,
  logFailure,
  type RunDeps,
  runSynthesis,
  SynthesisFailure,
} from "./run";

// The `synthesis` job. The interview enqueues `{ interviewId }` when it
// ends (round 1); "Not right? Tell Roald" enqueues `{ interviewId,
// synthesisId }` for later rounds. A failed attempt is retried by the queue
// with backoff and resumes from the stored steps. The last failed attempt,
// or a failure that retrying can't fix, marks the round failed and logs an
// error line for Sean.

const payloadSchema = z.object({
  interviewId: z.uuid(),
  synthesisId: z.uuid().optional(),
});

export const handleSynthesisJob = async (
  payload: unknown,
  ctx: { signal: AbortSignal; job: { attempts: number; maxAttempts: number } },
  deps: RunDeps
): Promise<unknown> => {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new PermanentJobError("Bad synthesis payload");
  }
  const { interviewId, synthesisId } = parsed.data;
  const synthesis = synthesisId
    ? await deps.store.getSynthesis(synthesisId)
    : await deps.store.ensureFirstRound(interviewId);
  if (!synthesis || synthesis.interviewId !== interviewId) {
    throw new PermanentJobError("No such synthesis");
  }
  try {
    return await runSynthesis(synthesis.id, deps, ctx.signal);
  } catch (error) {
    const final =
      (error instanceof SynthesisFailure && error.permanent) ||
      ctx.job.attempts >= ctx.job.maxAttempts;
    logFailure(synthesis, error, final);
    if (final) {
      await deps.store.fail(synthesis.id, failureCode(error));
      throw new PermanentJobError(`Synthesis failed: ${failureCode(error)}`, {
        cause: error,
      });
    }
    await deps.store.recordError(synthesis.id, failureCode(error));
    throw error;
  }
};
