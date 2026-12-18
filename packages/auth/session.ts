import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "./server";

/**
 * The current session, read from the database (no cookie cache), or null.
 * Signed-in pages start with requireSession, and route handlers with
 * verifiedUserId.
 */
export const getSession = async (): Promise<Session | null> =>
  auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });

/** The current session, or a redirect to /sign-in. */
export const requireSession = async (): Promise<Session> => {
  const session = await getSession();
  if (!session?.user.emailVerified) {
    redirect("/sign-in");
  }
  return session;
};

/** The signed-in user's id for route handlers, or null when signed out. */
export const verifiedUserId = async (): Promise<string | null> => {
  const session = await getSession();
  return session?.user.emailVerified ? session.user.id : null;
};
