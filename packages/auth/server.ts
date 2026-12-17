import "server-only";
import { getPool } from "@repo/database";
import { sendAuthEmail } from "@repo/email/send";
import { betterAuth } from "better-auth";
import { nextCookies, toNextJsHandler } from "better-auth/next-js";
import { headers as nextHeaders } from "next/headers";
import { keys } from "./keys";
import { localeFromHeaders } from "./locale";

const { BETTER_AUTH_SECRET, BETTER_AUTH_URL } = keys();

// Better Auth calls these from a route handler or a server action. Server
// calls through auth.api carry no Request, so fall back to Next's headers.
const emailLocale = async (request?: Request) => {
  if (request) {
    return localeFromHeaders(request.headers);
  }
  try {
    return localeFromHeaders(await nextHeaders());
  } catch {
    return localeFromHeaders(null);
  }
};

export const auth = betterAuth({
  appName: "Roald",
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,
  // The shared pg Pool; Better Auth's tables come from plain SQL migrations
  // (packages/database/migrations/0010_auth_tables.sql). No ORM.
  database: getPool(),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    // No session until the email address is confirmed.
    autoSignIn: false,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }, request) => {
      await sendAuthEmail({
        kind: "reset_password",
        locale: await emailLocale(request),
        to: user.email,
        url,
      });
    },
  },
  emailVerification: {
    // Sign-up sends it itself, once the business is saved (see sign-up.ts).
    sendOnSignUp: false,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }, request) => {
      await sendAuthEmail({
        kind: "verify_email",
        locale: await emailLocale(request),
        to: user.email,
        url,
      });
    },
  },
  session: {
    // No cookie cache: every session check reads the database, so a signed-out
    // or revoked session stops working at once.
    cookieCache: { enabled: false },
  },
  telemetry: { enabled: false },
  // Rate limiting stays at Better Auth's default (on in production, in memory).
  // nextCookies lets server actions set the session cookie. Keep it last.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;

/** GET and POST for app/api/auth/[...all]/route.ts. */
export const handlers = toNextJsHandler(auth);
