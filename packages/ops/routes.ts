import { fieldErrors } from "@repo/auth/schema";
import type { CodeEmailInput } from "@repo/email/send";
import { formatCode } from "@repo/interview/joining";
import { errorFields, log } from "@repo/log";
import { shownSchema } from "@repo/proposals/content";
import type { ProposalsStore, SendOutcome } from "@repo/proposals/store";
import { readUpload } from "@repo/proposals/upload";
import { z } from "zod";
import type { Operator } from "./access";
import { CHOICE_ACTIONS, type OpsStore } from "./store";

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
  proposals: Pick<ProposalsStore, "findings" | "replace" | "save">;
  sendCode: (input: CodeEmailInput) => Promise<void>;
  /** Emails the customer. Throws if the email fails. */
  sendProposals: (interviewId: string, version: number) => Promise<SendOutcome>;
  store: Pick<
    OpsStore,
    | "addPriceReview"
    | "createCode"
    | "emailQuestionsAgain"
    | "markChoice"
    | "markCodeSent"
    | "openCode"
    | "person"
    | "prepareAgain"
    | "retrySynthesis"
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

const uploadSchema = z.object({ interviewId: z.uuid(), file: z.string() });

/**
 * POST /api/ops/proposals: the file that Claude or Codex wrote. It replaces
 * the draft. A file we can't use is a 422 with the reason, for Sean.
 */
export const handleUploadProposals = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = uploadSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { file, interviewId } = body.data;
  const known = await deps.proposals.findings(interviewId);
  if (!known) {
    return notFound();
  }
  const upload = readUpload(file, known);
  if (!upload.ok) {
    deps.log(operator, "proposals_refused", { interview_id: interviewId });
    return json({ error: "unusable", message: upload.message }, 422);
  }
  if (!(await deps.proposals.replace(interviewId, upload))) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "proposals_upload", { interview_id: interviewId });
  return json({ ok: true }, 201);
};

const versionSchema = z.object({
  interviewId: z.uuid(),
  version: z.int().min(1),
});

/** PATCH /api/ops/proposals: Sean's edits to the draft, saved as he types. */
export const handleSaveProposals = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = versionSchema
    .extend({ shown: shownSchema })
    .safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { interviewId, shown, version } = body.data;
  const saved = await deps.proposals.save(interviewId, version, shown);
  return saved ? json(saved) : json({ error: "conflict" }, 409);
};

/**
 * POST /api/ops/proposals/send: "Send now". The customer gets the email and
 * can open the proposals. A failed email is a 502 and leaves them unsent.
 */
export const handleSendProposals = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = versionSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { interviewId, version } = body.data;
  let outcome: SendOutcome;
  try {
    outcome = await deps.sendProposals(interviewId, version);
  } catch (error) {
    log.error("ops.proposals_email_failed", {
      interview_id: interviewId,
      ...errorFields(error),
    });
    return json({ error: "email_failed" }, 502);
  }
  if (outcome !== "sent") {
    return outcome === "not_found"
      ? notFound()
      : json({ error: "conflict" }, 409);
  }
  deps.log(operator, "proposals_send", { interview_id: interviewId });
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

const personSchema = z.object({ id: z.string().min(1).max(100) });

const prepareSchema = personSchema.extend({
  withoutWebsite: z.boolean().default(false),
});

/** POST /api/ops/people/prepare: write the questions again after a failure. */
export const handlePrepareAgain = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = prepareSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { id, withoutWebsite } = body.data;
  if (!(await deps.store.prepareAgain(id, { withoutWebsite }))) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "prepare_again", {
    action: withoutWebsite ? "without_website" : "all",
    subject_user_id: id,
  });
  deps.kick();
  return json({ ok: true });
};

/** POST /api/ops/people/questions: tell them again that they can start. */
export const handleEmailQuestions = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = personSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { id } = body.data;
  if (!(await deps.store.emailQuestionsAgain(id))) {
    return json({ error: "conflict" }, 409);
  }
  deps.log(operator, "questions_email", { subject_user_id: id });
  deps.kick();
  return json({ ok: true });
};

/**
 * POST /api/ops/people/code: emails an invite code to someone who asked for a
 * call. A failed email is a 502 and isn't recorded as sent.
 */
export const handleEmailCode = async (
  request: Request,
  deps: OpsRouteDeps
): Promise<Response> => {
  const operator = await deps.operator();
  if (!operator) {
    return notFound();
  }
  const body = personSchema.safeParse(await readJson(request));
  if (!body.success) {
    return json({ error: "invalid" }, 400);
  }
  const { id } = body.data;
  const person = await deps.store.person(id);
  if (!person) {
    return notFound();
  }
  const code = await deps.store.openCode();
  if (!code || person.codeUsed || person.hasBusiness) {
    return json({ error: "conflict" }, 409);
  }
  try {
    await deps.sendCode({
      code,
      hasAccount: !person.onWaitlist,
      locale: person.locale,
      to: person.email,
    });
  } catch (error) {
    log.error("ops.code_email_failed", {
      subject_user_id: id,
      ...errorFields(error),
    });
    return json({ error: "email_failed" }, 502);
  }
  await deps.store.markCodeSent(id);
  deps.log(operator, "code_email", { subject_user_id: id });
  return json({ ok: true });
};
