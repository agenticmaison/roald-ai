import "server-only";
import { getPool } from "@repo/database";
import { sendNoticeEmail } from "@repo/email/send";
import { interviewStore, SYNTHESIS_JOB } from "@repo/interview/server";
import { registerJob, registry } from "@repo/jobs";
import { log } from "@repo/log";
import { complete } from "@repo/model";
import { searchClient } from "@repo/search";
import { handleSynthesisJob } from "./job";
import type { Notice, RunDeps } from "./run";
import { createPgSynthesisStore } from "./store";
import type { SynthesisStore } from "./types";

// Synthesis wired to the real database, model layer, search and email.

let store: SynthesisStore | undefined;

export const synthesisStore = (): SynthesisStore => {
  store ??= createPgSynthesisStore(getPool());
  return store;
};

const TRAILING_SLASH = /\/$/;

const appUrl = () =>
  (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    TRAILING_SLASH,
    ""
  );

/** Emails the user that their options are ready, with a link to them. */
export const notifyOptionsReady = async (notice: Notice): Promise<void> => {
  const to = await synthesisStore().userEmail(notice.userId);
  if (!to) {
    log.warn("synthesis.notify_skipped", { synthesis_id: notice.synthesisId });
    return;
  }
  await sendNoticeEmail({
    kind: "options_ready",
    locale: notice.locale,
    to,
    url: `${appUrl()}/proposals?locale=${notice.locale}`,
  });
  log.info("synthesis.notified", { synthesis_id: notice.synthesisId });
};

export const runDeps = (): RunDeps => ({
  store: synthesisStore(),
  interviews: interviewStore(),
  model: { complete },
  // Resolved on first use, so a missing PARALLEL_API_KEY fails the
  // research step (with a usage line) rather than the whole app.
  search: { search: (request) => searchClient().search(request) },
  notify: notifyOptionsReady,
});

/** Registers the synthesis job. Safe to call more than once. */
export const registerSynthesisJobs = (): void => {
  if (!registry.has(SYNTHESIS_JOB)) {
    registerJob(registry, SYNTHESIS_JOB, (payload, ctx) =>
      handleSynthesisJob(payload, ctx, runDeps())
    );
  }
};
