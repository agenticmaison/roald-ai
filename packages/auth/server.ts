import "server-only";
import { getPool } from "@repo/database";
import { sendAuthEmail, sendNumberEmail } from "@repo/email/send";
import { betterAuth } from "better-auth";
import { nextCookies, toNextJsHandler } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { headers as nextHeaders } from "next/headers";
import { closeInvites, isInviteUnsent } from "./invites";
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

// The 6-digit number that confirms a new account's address (sign-up.ts).
const emailNumber = emailOTP({
  allowedAttempts: 5,
  expiresIn: 60 * 10,
  otpLength: 6,
  sendVerificationOTP: async ({ email, otp }) =>
    sendNumberEmail({
      locale: await emailLocale(),
      number: otp,
      to: email,
    }),
  storeOTP: "hashed",
});

export const auth = betterAuth({
  appName: "Agentic Maison",
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,
  // The shared pg Pool; Better Auth's tables come from plain SQL migrations
  // (packages/database/migrations/0010_auth_tables.sql). No ORM.
  database: getPool(),
  emailAndPassword: {
    enabled: true,
    // People sign up through sign-up.ts, which confirms the address first.
    disableSignUp: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }, request) => {
      // "Forgot your password?" is no way in before the invitation goes out.
      if (await isInviteUnsent(getPool(), user.id)) {
        return;
      }
      await sendAuthEmail({
        kind: "reset_password",
        locale: await emailLocale(request),
        to: user.email,
        url,
      });
    },
    onPasswordReset: ({ user }) => closeInvites(getPool(), user.id),
  },
  session: {
    // No cookie cache: every session check reads the database, so a signed-out
    // or revoked session stops working at once.
    cookieCache: { enabled: false },
  },
  // Only the server calls these (sign-up.ts), where the sends are limited.
  disabledPaths: Object.values(emailNumber.endpoints).flatMap((endpoint) =>
    endpoint.path ? [endpoint.path] : []
  ),
  telemetry: { enabled: false },
  // Rate limiting stays at Better Auth's default (on in production, in memory).
  // nextCookies lets server actions set the session cookie. Keep it last.
  plugins: [emailNumber, nextCookies()],
});

export type Session = typeof auth.$Infer.Session;

/** GET and POST for app/api/auth/[...all]/route.ts. */
export const handlers = toNextJsHandler(auth);
