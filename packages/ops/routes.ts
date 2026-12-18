import { fieldErrors, inviteSchema } from "@repo/auth/schema";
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
    fields: {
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
  store: Pick<
    OpsStore,
    | "addPriceReview"
    | "createInvite"
    | "issueInviteLink"
    | "markChoice"
    | "markInviteSent"
    | "retrySynthesis"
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

const retrySchema = z.object({ synthesisId: z.uuid() });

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
  const body = retrySchema.safeParse(await readJson(request));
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

/** Emails a fresh link. False when the email didn't go out. */
const emailInvite = async (
  operator: Operator,
  userId: string,
  link: InviteLink,
  deps: OpsRouteDeps
): Promise<boolean> => {
  try {
    await deps.sendInvite(link);
  } catch {
    deps.log(operator, "invite_email_failed", { subject_user_id: userId });
    return false;
  }
  await deps.store.markInviteSent(userId);
  return true;
};

/**
 * POST /api/ops/invites: creates an account for someone and emails them a
 * link to set a password. `emailed: false` means the account exists but the
 * email failed, so the operator can send it again.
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
  const link = userId && (await deps.store.issueInviteLink(userId));
  if (!link) {
    return json({ error: "exists" }, 409);
  }
  deps.log(operator, "invite", { subject_user_id: userId });
  const emailed = await emailInvite(operator, userId, link, deps);
  return json({ ok: true, emailed }, 201);
};

const resendSchema = z.object({ userId: z.string().min(1).max(100) });

/** POST /api/ops/invites/resend: a fresh link for someone who hasn't accepted. */
export const handleResendInvite = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = resendSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { userId } = body.data;
  const link = await deps.store.issueInviteLink(userId);
  if (!link) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "invite_resend", { subject_user_id: userId });
  return json({
    ok: true,
    emailed: await emailInvite(operator, userId, link, deps),
  });
};
