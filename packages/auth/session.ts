import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isApproved } from "./approval";
import { auth, type Session } from "./server";

/**
 * The current session, read from the database (no cookie cache), or null.
 * On its own it doesn't mean the account may be used: signed-in pages start
 * with requireSession, and route handlers with approvedUserId.
 */
export const getSession = async (): Promise<Session | null> =>
  auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });

/**
 * The current session, or a redirect: to /sign-in when signed out, to
 * /verify-email when the email address is not confirmed yet, to /pending
 * when an operator hasn't approved the account yet.
 */
export const requireSession = async (): Promise<Session> => {
  const session = await getSession();
  if (!session) {
    redirect("/sign-in");
  }
  if (!session.user.emailVerified) {
    redirect("/verify-email");
  }
  if (!(await isApproved(session.user.id))) {
    redirect("/pending");
  }
  return session;
};

/**
 * The signed-in user's id for route handlers, or null when signed out, not
 * yet verified or not yet approved.
 */
export const approvedUserId = async (): Promise<string | null> => {
  const session = await getSession();
  if (!(session?.user.emailVerified && (await isApproved(session.user.id)))) {
    return null;
  }
  return session.user.id;
};
