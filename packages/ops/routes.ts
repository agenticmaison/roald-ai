import { fieldErrors, inviteSchema } from "@repo/auth/schema";
import { formatCode } from "@repo/interview/joining";
import { errorFields, log } from "@repo/log";
import type { SendResult } from "@repo/synthesis/server";
import { z } from "zod";
import type { Operator } from "./access";
import { CHOICE_ACTIONS, type InviteLink, type OpsStore } from "./store";

// The bodies of the operator route handlers (/api/ops/*). Each starts with
// the operator check, read from the database; anyone else gets a 404, the
// same as a route that doesn't exist. Responses are never cached.

export interface OpsRouteDeps {
  /** Runs due jobs after the response (Next's after(kickJobs)). */
  kick: () => void;
  log: (
    operator: Operator,
    event: string,
    fields?: {
      action?: string;
      interview_id?: string;
      option_id?: string;
      subject_user_id?: string;
      synthesis_id?: string;
    }
  ) => void;
  /** The signed-in operator from a database session check, or null. */
  operator: () => Promise<Operator | null>;
  sendInvite: (link: InviteLink) => Promise<void>;
  /** Emails a finished round to the customer. Throws if the email fails. */
  sendProposals: (synthesisId: string) => Promise<SendResult>;
  store: Pick<
    OpsStore,
    | "addPriceReview"
    | "createCode"
    | "createInvite"
    | "issueInviteLink"
    | "markChoice"
    | "markInviteSent"
    | "prepareAgain"
    | "retrySynthesis"
    | "savePreparation"
    | "setCodeActive"
  >;
}

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: NO_STORE });

const notFound = () => json({ error: "not_found" }, 404);

// Only application/json: a page on another origin (roald.ai included) can't
// send that with the operator's cookies without a CORS preflight, which these
// routes never answer.
const readJson = async (request: Request): Promise<unknown> => {
  const type = request.headers.get("content-type") ?? "";
  if (type.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return null;
  }
  try {
    return JSON.parse(await request.text());
  } catch {
    return null;
  }
};

const markSchema = z.object({
  interviewId: z.uuid(),
  action: z.enum(CHOICE_ACTIONS),
});

/** POST /api/ops/choice: mark invoiced or paid, or undo either. */
export const handleMarkChoice = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = markSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { interviewId, action } = body.data;
  const result = await deps.store.markChoice(
    interviewId,
    action,
    operator.email
  );
  if (result === "not_found") {
    return notFound();
  }
  if (result === "conflict") {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "choice_mark", { interview_id: interviewId, action });
  return json({ ok: true });
};

/** The most a review may say a build costs, in HK$. */
export const MAX_REAL_COST_HKD = 100_000_000;

const reviewSchema = z.object({
  optionId: z.uuid(),
  realCostHkd: z.int().min(0).max(MAX_REAL_COST_HKD),
  note: z.string().trim().min(1).max(4000),
});

/** POST /api/ops/price-review: what the build would really cost. */
export const handlePriceReview = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = reviewSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const saved = await deps.store.addPriceReview({
    ...body.data,
    operatorEmail: operator.email,
  });
  if (!saved) {
    return notFound();
  }
  deps.log(operator, "price_review", {
    interview_id: saved.interviewId,
    option_id: body.data.optionId,
  });
  return json({ ok: true }, 201);
};

const roundSchema = z.object({ synthesisId: z.uuid() });

/**
 * POST /api/ops/synthesis/retry: "Retry synthesis" on a failed round. The
 * round goes back in the queue with a new job and resumes from its saved
 * steps, so finished steps aren't paid for again. Logged with who and when.
 */
export const handleRetrySynthesis = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = roundSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const result = await deps.store.retrySynthesis(
    body.data.synthesisId,
    operator.email
  );
  if (result.status === "not_found") {
    return notFound();
  }
  if (result.status === "not_failed") {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "synthesis_retry", {
    interview_id: result.interviewId,
    synthesis_id: body.data.synthesisId,
  });
  deps.kick();
  return json({ ok: true });
};

/**
 * POST /api/ops/synthesis/send: "Send proposals" on a finished round. The
 * customer gets the email and can open the proposals. A failed email is a
 * 502 and leaves the round unsent.
 */
export const handleSendProposals = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = roundSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { synthesisId } = body.data;
  let result: SendResult;
  try {
    result = await deps.sendProposals(synthesisId);
  } catch (error) {
    log.error("ops.proposals_email_failed", {
      synthesis_id: synthesisId,
      ...errorFields(error),
    });
    return json({ error: "email_failed" }, 502);
  }
  if (result.status !== "ok") {
    return result.status === "not_found"
      ? notFound()
      : json({ error: "conflict" }, 409);
  }
  deps.log(operator, "proposals_send", {
    interview_id: result.interviewId,
    synthesis_id: synthesisId,
  });
  return json({ ok: true });
};

const codeField = z.string().max(200).transform(formatCode);

// The limits of the access_codes table (migration 0067).
const newCodeSchema = z.object({
  code: codeField.pipe(z.string().min(4).max(40)),
  maxUses: z.coerce.number().int().min(1).max(10_000),
});

/** POST /api/ops/codes: a new invite code, on from the start. */
export const handleCreateCode = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = newCodeSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid", fields: fieldErrors(body.error) }, 400);
  }
  if (!(await deps.store.createCode(body.data, operator.email))) {
    return json({ error: "exists" }, 409);
  }
  deps.log(operator, "code_create");
  return json({ ok: true }, 201);
};

const codeActiveSchema = z.object({ code: codeField, active: z.boolean() });

/** PATCH /api/ops/codes: turns a code on or off. */
export const handleSetCodeActive = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = codeActiveSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { active, code } = body.data;
  if (!(await deps.store.setCodeActive(code, active))) {
    return notFound();
  }
  deps.log(operator, "code_switch", { action: active ? "on" : "off" });
  return json({ ok: true });
};

/**
 * POST /api/ops/invites: creates an account for someone and has Roald
 * prepare. Nothing is emailed until the operator sends the invitation.
 */
export const handleInvite = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = inviteSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid", fields: fieldErrors(body.error) }, 400);
  }
  const userId = await deps.store.createInvite(body.data, operator.email);
  if (!userId) {
    return json({ error: "exists" }, 409);
  }
  deps.log(operator, "invite", { subject_user_id: userId });
  deps.kick();
  return json({ userId }, 201);
};

const inviteIdSchema = z.object({ userId: z.string().min(1).max(100) });

/**
 * POST /api/ops/invites/prepare: prepare again for an unstarted invite (ready,
 * failed, or stuck) without resending an already-sent email.
 */
export const handlePrepareAgain = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = inviteIdSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { userId } = body.data;
  if (!(await deps.store.prepareAgain(userId))) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "invite_prepare", { subject_user_id: userId });
  deps.kick();
  return json({ ok: true });
};

// The limits of the invites table (migration 0065).
const preparationSchema = inviteIdSchema.extend({
  opening: z.string().trim().min(1).max(4000),
  questionBank: z.string().trim().min(1).max(20_000),
});

/** POST /api/ops/invites/preparation: saves the operator's edits. */
export const handleSavePreparation = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = preparationSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { userId, ...edits } = body.data;
  if (!(await deps.store.savePreparation(userId, edits))) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "invite_edit", { subject_user_id: userId });
  return json({ ok: true });
};

/**
 * POST /api/ops/invites/send: emails a link to set a password, the first time
 * or again. `emailed: false` means the email failed, so try again.
 */
export const handleSendInvite = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = inviteIdSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { userId } = body.data;
  const link = await deps.store.issueInviteLink(userId);
  if (!link) {
    return json({ error: "conflict" }, 409);
  }
  try {
    await deps.sendInvite(link);
  } catch {
    deps.log(operator, "invite_email_failed", { subject_user_id: userId });
    return json({ ok: true, emailed: false });
  }
  await deps.store.markInviteSent(userId);
  deps.log(operator, "invite_send", { subject_user_id: userId });
  return json({ ok: true, emailed: true });
};
