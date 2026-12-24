import type { Interview, InterviewStore } from "@repo/interview/types";
import { errorFields, log } from "@repo/log";
import type { CallInput, CompleteResult, Structured } from "@repo/model/client";
import { pricingConfig } from "@repo/scope";
import type { SearchClient } from "@repo/search/types";
import { z } from "zod";
import {
  followUpMessages,
  optionsChatMessages,
  optionsChatSearchMessages,
} from "./prompt";
import { chatSearchPlanSchema, strict } from "./schema";
import type { ChoiceRecord, OptionRecord, SynthesisStore } from "./types";
import {
  DEPOSIT_HKD,
  invoiceNumberOf,
  launchOfferOpen,
  proposalList,
  roundsView,
  statusView,
} from "./view";

export interface ChoiceNotification {
  choice: ChoiceRecord;
  interview: Interview;
  invoiceNumber: string;
  isSwitch: boolean;
  option: OptionRecord;
}

export interface DepositReportedNotification {
  choice: ChoiceRecord;
  interview: Interview;
  invoiceNumber: string;
  option: OptionRecord;
  payerPhone: string;
  referenceNote: string | null;
}

// The bodies of the synthesis and options route handlers. Each checks the
// session (read from the database by `userId`), then that what it touches
// belongs to the signed-in user. Something that isn't theirs gets the same
// 404 as something that doesn't exist. Responses are never cached.

export interface OptionsRouteDeps {
  interviews: Pick<InterviewStore, "getInterview" | "getInterviewForUser">;
  /** Runs due jobs after the response (Next's after(kickJobs)). */
  kick: () => void;
  model: {
    complete(input: CallInput): Promise<CompleteResult<undefined>>;
    complete<T>(
      input: CallInput & { structured: Structured<T> }
    ): Promise<CompleteResult<T>>;
  };
  /** Optional notification hook called after a user chooses a build. */
  onChosen?: (event: ChoiceNotification) => Promise<void>;
  /** Optional notification hook called after a user marks their deposit paid. */
  onDepositReported?: (event: DepositReportedNotification) => Promise<void>;
  /** Optional web search for verifying external tools/platforms mentioned in options chat. */
  search?: SearchClient;
  store: SynthesisStore;
  /** The signed-in, verified user's id from a database session check, or null. */
  userId: () => Promise<string | null>;
}

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: NO_STORE });

const readJson = async (request: Request): Promise<unknown> => {
  try {
    return JSON.parse(await request.text());
  } catch {
    return null;
  }
};

const unauthorized = () => json({ error: "unauthorized" }, 401);
const notFound = () => json({ error: "not_found" }, 404);

type Owned =
  | { ok: true; interview: Interview; userId: string }
  | { ok: false; response: Response };

/** The session check, then the user's own finished interview. */
export const ownInterview = async (
  deps: Pick<OptionsRouteDeps, "userId" | "interviews">
): Promise<Owned> => {
  const userId = await deps.userId();
  if (!userId) {
    return { ok: false, response: unauthorized() };
  }
  const interview = await deps.interviews.getInterviewForUser(userId);
  if (!interview || interview.userId !== userId) {
    return { ok: false, response: notFound() };
  }
  return { ok: true, interview, userId };
};

/** GET /api/synthesis/status?id=...: the round's status and current step. */
export const handleStatus = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const userId = await deps.userId();
  if (!userId) {
    return unauthorized();
  }
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("id"));
  const synthesis = id.success ? await deps.store.getSynthesis(id.data) : null;
  const interview = synthesis
    ? await deps.interviews.getInterview(synthesis.interviewId)
    : null;
  if (!(synthesis && interview) || interview.userId !== userId) {
    return notFound();
  }
  if (synthesis.status === "queued" || synthesis.status === "running") {
    // Keeps the work moving without waiting for the next cron tick. Jobs
    // are claimed with SKIP LOCKED, so this never runs one twice.
    deps.kick();
  }
  return json(statusView(synthesis));
};

const chooseSchema = z.object({ optionId: z.uuid() });

/** POST /api/options/choose: records the chosen build and sends invoice/ops notices. */
export const handleChoose = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const owned = await ownInterview(deps);
  if (!owned.ok) {
    return owned.response;
  }
  const body = chooseSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const latest = await deps.store.latestSynthesis(owned.interview.id);
  const options =
    latest?.status === "complete"
      ? await deps.store.listOptions(latest.id)
      : [];
  const chosenOption = options.find((o) => o.id === body.data.optionId);
  if (!chosenOption) {
    return notFound();
  }
  const previous = await deps.store.getChoice(owned.interview.id);
  const result = await deps.store.choose(
    owned.interview.id,
    owned.userId,
    body.data.optionId
  );
  if (result === "not_found") {
    return notFound();
  }
  if (result === "locked") {
    return json({ error: "locked" }, 409);
  }
  const choice = await deps.store.getChoice(owned.interview.id);
  const invoiceNumber = choice ? invoiceNumberOf(choice.id) : null;
  log.info("options.chosen", {
    interview_id: owned.interview.id,
    option_id: body.data.optionId,
  });
  if (choice && invoiceNumber && deps.onChosen) {
    const isSwitch =
      previous !== null && previous.optionId !== body.data.optionId;
    try {
      await deps.onChosen({
        interview: owned.interview,
        option: chosenOption,
        choice,
        invoiceNumber,
        isSwitch,
      });
    } catch (error) {
      log.error("options.choose_notify_failed", {
        interview_id: owned.interview.id,
        ...errorFields(error),
      });
    }
  }
  return json({ ok: true, optionId: body.data.optionId, invoiceNumber });
};

const depositReportSchema = z.object({
  payerPhone: z.string().trim().min(4).max(40),
  referenceNote: z.string().trim().max(200).optional().default(""),
});

/**
 * POST /api/options/deposit: lets the user report that they wired/FPS'd the
 * deposit, recording their contact phone number and optional reference note
 * and notifying operators.
 */
export const handleReportDeposit = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const owned = await ownInterview(deps);
  if (!owned.ok) {
    return owned.response;
  }
  const body = depositReportSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const existing = await deps.store.getChoice(owned.interview.id);
  if (!existing) {
    return notFound();
  }
  const referenceNote = body.data.referenceNote || null;
  const result = await deps.store.reportDeposit(owned.interview.id, {
    payerPhone: body.data.payerPhone,
    referenceNote,
  });
  if (result === "not_found") {
    return notFound();
  }
  if (result === "already_paid") {
    return json({ error: "already_paid" }, 409);
  }
  const updated = await deps.store.getChoice(owned.interview.id);
  const option = await deps.store.getOption(existing.optionId);
  const invoiceNumber = invoiceNumberOf(existing.id);
  log.info("options.deposit_reported", {
    interview_id: owned.interview.id,
    option_id: existing.optionId,
  });
  if (updated && option && deps.onDepositReported) {
    try {
      await deps.onDepositReported({
        interview: owned.interview,
        choice: updated,
        option,
        invoiceNumber,
        payerPhone: body.data.payerPhone,
        referenceNote,
      });
    } catch (error) {
      log.error("options.deposit_notify_failed", {
        interview_id: owned.interview.id,
        ...errorFields(error),
      });
    }
  }
  return json({
    ok: true,
    invoiceNumber,
    reportedAt: updated?.depositReportedAt?.toISOString() ?? null,
  });
};

const MAX_FEEDBACK_CHARS = 4000;
const feedbackSchema = z.object({
  whatIsWrong: z.string().trim().min(1).max(MAX_FEEDBACK_CHARS),
});

/**
 * POST /api/options/feedback: "Not right? Tell Roald". Saves what the user
 * says is wrong and returns Roald's one follow-up question.
 */
export const handleFeedback = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const owned = await ownInterview(deps);
  if (!owned.ok) {
    return owned.response;
  }
  const body = feedbackSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const { interview } = owned;
  const latest = await deps.store.latestSynthesis(interview.id);
  if (latest?.status !== "complete") {
    return json({ error: "not_ready" }, 409);
  }
  const feedback = await deps.store.listFeedback(interview.id);
  if (!roundsView(feedback).canAsk) {
    return json({ error: "no_rounds_left" }, 409);
  }
  const existing = feedback.find((f) => f.afterRound === latest.round);
  if (existing?.followUp) {
    return json({ followUp: existing.followUp });
  }
  const row =
    existing ??
    (await deps.store.insertFeedback(
      interview.id,
      latest.round,
      body.data.whatIsWrong
    ));
  if (!row) {
    return json({ error: "busy" }, 409);
  }
  try {
    const result = await deps.model.complete({
      purpose: "interview",
      subject: { type: "interview", id: interview.id },
      signal: request.signal,
      messages: followUpMessages({
        locale: interview.locale,
        options: latest.result?.options.map((o) => o.name) ?? [],
        record: interview.record,
        whatIsWrong: row.whatIsWrong,
      }),
    });
    const followUp = result.text.trim();
    if (!followUp) {
      throw new Error("Empty follow-up");
    }
    await deps.store.setFollowUp(row.id, followUp, result.usageId);
    log.info("options.feedback", {
      interview_id: interview.id,
      round: latest.round,
    });
    return json({ followUp });
  } catch (error) {
    log.error("options.feedback.failed", {
      interview_id: interview.id,
      ...errorFields(error),
    });
    return json({ error: "reply_failed" }, 502);
  }
};

const answerSchema = z.object({
  answer: z.string().trim().min(1).max(MAX_FEEDBACK_CHARS),
});

/**
 * POST /api/options/feedback/answer: the answer to Roald's follow-up. Starts
 * the next synthesis round.
 */
export const handleFeedbackAnswer = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const owned = await ownInterview(deps);
  if (!owned.ok) {
    return owned.response;
  }
  const body = answerSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const latest = await deps.store.latestSynthesis(owned.interview.id);
  const feedback = await deps.store.listFeedback(owned.interview.id);
  const open = feedback.find(
    (f) => f.afterRound === latest?.round && f.followUp && f.answer === null
  );
  if (!open) {
    return json({ error: "nothing_to_answer" }, 409);
  }
  const next = await deps.store.answerFeedback(open.id, body.data.answer);
  if (!next) {
    return json({ error: "nothing_to_answer" }, 409);
  }
  log.info("options.round_started", {
    interview_id: owned.interview.id,
    synthesis_id: next.id,
    round: next.round,
  });
  deps.kick();
  return json({ ok: true, synthesisId: next.id });
};

const optionsChatSchema = z.object({
  selectedOptionId: z.union([z.literal("none"), z.uuid()]),
  message: z.string().trim().min(1).max(MAX_FEEDBACK_CHARS),
  history: z
    .array(
      z.object({
        role: z.enum(["roald", "user"]),
        content: z.string().max(MAX_FEEDBACK_CHARS),
      })
    )
    .max(30)
    .default([]),
});

const REGENERATE_TAG = /\[\[REGENERATE:\s*([\s\S]*?)\]\]\s*$/;

const parseChatReply = (
  raw: string
): { regenerateSummary: string | null; reply: string } => {
  const match = raw.match(REGENERATE_TAG);
  if (!match) {
    return { reply: raw.trim(), regenerateSummary: null };
  }
  const reply = raw.slice(0, match.index).trim();
  const summary = (match[1] ?? "").trim();
  return {
    reply: reply || "Got it — putting together updated options for you now.",
    regenerateSummary: summary || null,
  };
};

const startRegeneration = async (input: {
  answer: string;
  deps: OptionsRouteDeps;
  feedback: Awaited<ReturnType<SynthesisStore["listFeedback"]>>;
  followUp: string;
  interviewId: string;
  round: number;
  whatIsWrong: string;
}): Promise<string | null> => {
  const existing = input.feedback.find((f) => f.afterRound === input.round);
  if (existing?.answer !== undefined && existing.answer !== null) {
    return null;
  }
  const row =
    existing ??
    (await input.deps.store.insertFeedback(
      input.interviewId,
      input.round,
      input.whatIsWrong.slice(0, MAX_FEEDBACK_CHARS)
    ));
  if (!row) {
    return null;
  }
  if (!row.followUp) {
    await input.deps.store.setFollowUp(
      row.id,
      input.followUp.slice(0, MAX_FEEDBACK_CHARS),
      null
    );
  }
  const next = await input.deps.store.answerFeedback(
    row.id,
    input.answer.slice(0, MAX_FEEDBACK_CHARS)
  );
  if (!next) {
    return null;
  }
  log.info("options.round_started", {
    interview_id: input.interviewId,
    synthesis_id: next.id,
    round: next.round,
  });
  input.deps.kick();
  return next.id;
};

/**
 * Runs a lightweight pre-search when the user references an external tool,
 * platform, or capability. Non-fatal: chat proceeds cleanly if planning or
 * search fails.
 */
const maybeSearchForChat = async (input: {
  deps: OptionsRouteDeps;
  history: { content: string; role: "roald" | "user" }[];
  interviewId: string;
  message: string;
  signal: AbortSignal;
}): Promise<{ excerpts: string[]; title: string | null; url: string }[]> => {
  if (!input.deps.search) {
    return [];
  }
  try {
    const plan = await input.deps.model.complete({
      purpose: "research",
      subject: { type: "interview", id: input.interviewId },
      signal: input.signal,
      messages: optionsChatSearchMessages({
        history: input.history,
        message: input.message,
      }),
      structured: {
        name: "options_chat_search",
        schema: chatSearchPlanSchema,
        jsonSchema: strict.chatSearchPlan,
      },
    });
    if (!(plan.data.needs_search && plan.data.queries.length > 0)) {
      return [];
    }
    const found = await input.deps.search.search({
      purpose: "options_chat",
      objective:
        plan.data.objective?.trim() ||
        "Verify current capabilities and pricing of the external tool mentioned.",
      queries: plan.data.queries.slice(0, 3),
      maxResults: 4,
      subject: { type: "interview", id: input.interviewId },
    });
    return found.results.map(({ url, title, excerpts }) => ({
      url,
      title,
      excerpts,
    }));
  } catch (error) {
    log.warn("options.chat_search_failed", {
      interview_id: input.interviewId,
      ...errorFields(error),
    });
    return [];
  }
};

/**
 * POST /api/options/chat: lets the user chat with Roald on the options page
 * about the selected build or "None of the above". Automatically starts a
 * fresh synthesis round when Roald confirms the user's requested changes.
 */
export const handleOptionsChat = async (
  request: Request,
  deps: OptionsRouteDeps
): Promise<Response> => {
  const owned = await ownInterview(deps);
  if (!owned.ok) {
    return owned.response;
  }
  const body = optionsChatSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "bad_request" }, 400);
  }
  const { interview } = owned;
  const latest = await deps.store.latestSynthesis(interview.id);
  if (latest?.status !== "complete") {
    return json({ error: "not_ready" }, 409);
  }
  const [rawOptions, feedback, choice] = await Promise.all([
    deps.store.listOptions(latest.id),
    deps.store.listFeedback(interview.id),
    deps.store.getChoice(interview.id),
  ]);
  const { options, noneLetter } = proposalList(rawOptions);
  if (
    body.data.selectedOptionId !== "none" &&
    !options.some((option) => option.id === body.data.selectedOptionId)
  ) {
    return notFound();
  }
  const rounds = roundsView(feedback);
  const roundsLeft = Math.max(0, rounds.free - rounds.used);
  const canRegenerate =
    rounds.canAsk &&
    choice?.status !== "invoiced" &&
    choice?.depositReportedAt == null;
  const launchOffer = launchOfferOpen();
  try {
    const webSearchResults = await maybeSearchForChat({
      deps,
      interviewId: interview.id,
      history: body.data.history,
      message: body.data.message,
      signal: request.signal,
    });
    const result = await deps.model.complete({
      purpose: "interview",
      subject: { type: "interview", id: interview.id },
      signal: request.signal,
      messages: optionsChatMessages({
        canRegenerate,
        depositHkd: DEPOSIT_HKD,
        launchCustomerLimit: pricingConfig.launchCustomerLimit,
        launchDiscountPercent: pricingConfig.launchDiscountPercent,
        roundsLeft,
        locale: interview.locale,
        selectedOptionId: body.data.selectedOptionId,
        message: body.data.message,
        history: body.data.history,
        record: interview.record,
        webSearchResults,
        noneLetter,
        options: options.map((option) => ({
          letter: option.letter,
          id: option.id,
          name: option.name,
          isPick: option.isPick,
          pickReason: option.pickReason,
          buildPriceHkd: launchOffer
            ? option.launchPrice
            : option.originalPrice,
          ...(launchOffer ? { originalPriceHkd: option.originalPrice } : {}),
          includedFreeMonths: option.includedMonths,
          monthlyFeeIntroductoryHkd: option.monthlyFeeIntroductory,
          monthlyFeeStandardHkd: option.monthlyFeeStandard,
          scope: option.scope,
        })),
      }),
    });
    const raw = result.text.trim();
    if (!raw) {
      throw new Error("Empty reply");
    }
    const { reply, regenerateSummary } = parseChatReply(raw);
    let synthesisId: string | null = null;
    if (regenerateSummary && canRegenerate) {
      const selected = options.find((o) => o.id === body.data.selectedOptionId);
      const contextLabel = selected
        ? `While reviewing "${selected.name}"`
        : 'Selected "None of the above"';
      const transcript = [
        ...body.data.history,
        { role: "user" as const, content: body.data.message },
      ]
        .map(
          (turn) =>
            `${turn.role === "roald" ? "Roald" : "User"}: ${turn.content}`
        )
        .join("\n\n");
      synthesisId = await startRegeneration({
        deps,
        feedback,
        interviewId: interview.id,
        round: latest.round,
        whatIsWrong: `${contextLabel}: ${regenerateSummary}`,
        followUp:
          body.data.history.filter((t) => t.role === "roald").at(-1)?.content ??
          "What changes or different options would you like Roald to prepare?",
        answer: `${regenerateSummary}\n\n${transcript}`,
      });
    }
    log.info("options.chat", {
      interview_id: interview.id,
      round: latest.round,
      option_id: body.data.selectedOptionId,
      regenerating: synthesisId !== null,
      searched: webSearchResults.length > 0,
    });
    return json({ reply, regenerating: synthesisId !== null, synthesisId });
  } catch (error) {
    log.error("options.chat.failed", {
      interview_id: interview.id,
      ...errorFields(error),
    });
    return json({ error: "reply_failed" }, 502);
  }
};
