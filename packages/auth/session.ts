import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "./server";

/**
 * The current session, read from the database (no cookie cache), or null.
 * Every signed-in page and route handler starts with this or requireSession.
 */
export const getSession = async (): Promise<Session | null> =>
  auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });

/**
 * The current session, or a redirect: to /sign-in when signed out, to
 * /verify-email when the email address is not confirmed yet.
 */
export const requireSession = async (): Promise<Session> => {
  const session = await getSession();
  if (!session) {
    redirect("/sign-in");
  }
  if (!session.user.emailVerified) {
    redirect("/verify-email");
  }
  return session;
};
