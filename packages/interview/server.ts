import "server-only";
import { getPool } from "@repo/database";
import { registerJob, registry } from "@repo/jobs";
import { complete, stream } from "@repo/model";
import { search } from "@repo/search";
import { runPrepareInvite } from "./prepare";
import {
  createPgPreparationStore,
  createPgStore,
  PREPARE_INVITE_JOB,
  WEBSITE_READ_JOB,
} from "./store";
import type { ModelPort } from "./turn";
import type { InterviewStore } from "./types";
import { runWebsiteRead } from "./website/read-job";

// The interview wired to the real database and model layer.

let store: InterviewStore | undefined;

export const interviewStore = (): InterviewStore => {
  store ??= createPgStore(getPool());
  return store;
};

export const interviewModel: ModelPort = { complete, stream };

/** Registers the interview's job kinds. Safe to call more than once. */
export const registerInterviewJobs = (): void => {
  if (!registry.has(WEBSITE_READ_JOB)) {
    registerJob(registry, WEBSITE_READ_JOB, (payload, ctx) =>
      runWebsiteRead(
        payload,
        {
          signal: ctx.signal,
          lastAttempt: ctx.job.attempts >= ctx.job.maxAttempts,
        },
        { complete, store: interviewStore() }
      )
    );
  }
  if (!registry.has(PREPARE_INVITE_JOB)) {
    registerJob(registry, PREPARE_INVITE_JOB, (payload, ctx) =>
      runPrepareInvite(
        payload,
        {
          signal: ctx.signal,
          lastAttempt: ctx.job.attempts >= ctx.job.maxAttempts,
        },
        {
          complete,
          search,
          store: createPgPreparationStore(getPool()),
        }
      )
    );
  }
};

export {
  SEND_INVITE_JOB,
  SYNTHESIS_JOB,
  WEBSITE_READ_JOB,
} from "./store";
