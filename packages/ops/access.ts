import "server-only";
import { getSession } from "@repo/auth/session";
import { log } from "@repo/log";
import { notFound } from "next/navigation";
import { keys } from "./keys";

// Access to the operator screens (/ops and /api/ops). Only Sean uses them in
// Stage 1. An operator is a signed-in user with a verified email address
// that is listed in OPERATOR_EMAILS. The session and the address are read
// from the database on every request (getSession has no cookie cache).
// Anyone else gets the same 404 as a page that doesn't exist, so the area
// isn't revealed.

export interface Operator {
  email: string;
  userId: string;
}

/** The OPERATOR_EMAILS list: trimmed, lowercased, empties dropped. */
export const parseOperatorEmails = (raw: string | undefined): Set<string> =>
  new Set(
    (raw ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );

export const operatorEmails = (): string[] => [
  ...parseOperatorEmails(keys().OPERATOR_EMAILS),
];

interface SessionLike {
  user: { email: string; emailVerified: boolean; id: string };
}

/** The operator a session belongs to, or null. Pure, for tests. */
export const operatorOf = (
  session: SessionLike | null,
  allowed: ReadonlySet<string>
): Operator | null => {
  if (!session?.user.emailVerified) {
    return null;
  }
  const email = session.user.email.trim().toLowerCase();
  return allowed.has(email) ? { email, userId: session.user.id } : null;
};

/** The signed-in operator, or null. For route handlers. */
export const currentOperator = async (): Promise<Operator | null> =>
  operatorOf(await getSession(), parseOperatorEmails(keys().OPERATOR_EMAILS));

/**
 * The signed-in operator, or a 404 (next/navigation's notFound). Every
 * operator page calls this before reading anything.
 */
export const requireOperator = async (): Promise<Operator> => {
  const operator = await currentOperator();
  if (!operator) {
    notFound();
  }
  return operator;
};

/** What a route handler returns to anyone who isn't an operator. */
export const opsNotFound = (): Response =>
  Response.json(
    { error: "not_found" },
    { status: 404, headers: { "Cache-Control": "private, no-store" } }
  );

/**
 * One JSON line per operator view or action: who (the operator's user id),
 * what, and which interview. Never content.
 */
export const logOps = (
  operator: Operator,
  event: string,
  fields: {
    action?: string;
    interview_id?: string;
    option_id?: string;
    page?: string;
    subject_user_id?: string;
    synthesis_id?: string;
  } = {}
): void => {
  log.info(`ops.${event}`, { operator_user_id: operator.userId, ...fields });
};
