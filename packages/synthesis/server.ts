import "server-only";
import { getPool } from "@repo/database";
import { sendNoticeEmail } from "@repo/email/send";
import { interviewStore, SYNTHESIS_JOB } from "@repo/interview/server";
import { registerJob, registry } from "@repo/jobs";
import { complete } from "@repo/model";
import { searchClient } from "@repo/search";
import { handleSynthesisJob } from "./job";
import type { RunDeps } from "./run";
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

export type SendResult =
  | { interviewId: string; status: "ok" }
  | { status: "not_found" | "not_ready" };

/**
 * Sean's "Send proposals": emails the customer the link and opens the round
 * to them. Nothing else shows a customer a proposal. Throws if the email fails.
 */
export const sendProposals = async (
  synthesisId: string
): Promise<SendResult> => {
  const synthesis = await synthesisStore().getSynthesis(synthesisId);
  if (!synthesis) {
    return { status: "not_found" };
  }
  const { interviewId } = synthesis;
  const sent = await synthesisStore().send(synthesisId, async () => {
    const interview = await interviewStore().getInterview(interviewId);
    const to = interview?.userId
      ? await synthesisStore().userEmail(interview.userId)
      : null;
    if (!(interview && to)) {
      throw new Error("No address to send the proposals to");
    }
    await sendNoticeEmail({
      idempotencyKey: `proposals-${synthesisId}`,
      kind: "options_ready",
      locale: interview.locale,
      to,
      url: `${appUrl()}/proposals?locale=${interview.locale}`,
    });
  });
  return sent ? { status: "ok", interviewId } : { status: "not_ready" };
};

export const runDeps = (): RunDeps => ({
  store: synthesisStore(),
  interviews: interviewStore(),
  model: { complete },
  // Resolved on first use, so a missing PARALLEL_API_KEY fails the
  // research step (with a usage line) rather than the whole app.
  search: { search: (request) => searchClient().search(request) },
});

/** Registers the synthesis job. Safe to call more than once. */
export const registerSynthesisJobs = (): void => {
  if (!registry.has(SYNTHESIS_JOB)) {
    registerJob(registry, SYNTHESIS_JOB, (payload, ctx) =>
      handleSynthesisJob(payload, ctx, runDeps())
    );
  }
};
