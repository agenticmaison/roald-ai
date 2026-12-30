import "server-only";
import { getPool } from "@repo/database";
import { takeAttempt } from "@repo/database/attempts";
import { sendNumberEmail } from "@repo/email/send";
import {
  hashPassword,
  symmetricDecrypt,
  symmetricEncrypt,
} from "better-auth/crypto";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { keys } from "./keys";
import { closeLinks } from "./links";
import { localeFromHeaders } from "./locale";
import { auth } from "./server";

// Creating an account: an email and a password, then the 6-digit number we
// email. Nothing is saved as an account until the number is right. Until then
// the address and the hashed password wait in an encrypted cookie, so the
// password that counts is the one typed in the browser that has the number.
// Someone else can't leave a password of theirs on your address first.
//
// Every address gets the same answer, also one that has an account already.
// The right number proves the inbox is theirs, so it then signs them in with
// the password they just chose, the same as "Forgot password?" would.

const COOKIE = "am-sign-up";
const COOKIE_SECONDS = 60 * 60;

const pendingSchema = z.object({
  email: z.string(),
  expiresAt: z.number(),
  passwordHash: z.string(),
});

const readPending = async () => {
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) {
    return null;
  }
  try {
    const pending = pendingSchema.parse(
      JSON.parse(
        await symmetricDecrypt({ key: keys().BETTER_AUTH_SECRET, data: value })
      )
    );
    return pending.expiresAt > Date.now() ? pending : null;
  } catch {
    return null;
  }
};

/** The address waiting for its number in this browser, or null. */
export const pendingSignUpEmail = async (): Promise<string | null> =>
  (await readPending())?.email ?? null;

export const cancelSignUp = async (): Promise<void> => {
  (await cookies()).delete(COOKIE);
};

/** False when too many numbers were sent this hour. Throws if sending fails. */
const sendNumber = async (email: string): Promise<boolean> => {
  const requestHeaders = await headers();
  const ip = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim();
  const allowed =
    (!ip || (await takeAttempt(getPool(), "email_number_ip", ip))) &&
    (await takeAttempt(getPool(), "email_number", email));
  if (allowed) {
    // Not Better Auth's own sending, which hides an email that failed.
    const number = await auth.api.createVerificationOTP({
      body: { email, type: "sign-in" },
    });
    await sendNumberEmail({
      locale: localeFromHeaders(requestHeaders),
      number,
      to: email,
    });
  }
  return allowed;
};

export const startSignUp = async (input: {
  email: string;
  password: string;
}): Promise<boolean> => {
  if (!(await sendNumber(input.email))) {
    return false;
  }
  const value = await symmetricEncrypt({
    key: keys().BETTER_AUTH_SECRET,
    data: JSON.stringify({
      email: input.email,
      expiresAt: Date.now() + COOKIE_SECONDS * 1000,
      passwordHash: await hashPassword(input.password),
    }),
  });
  (await cookies()).set(COOKIE, value, {
    httpOnly: true,
    maxAge: COOKIE_SECONDS,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
  return true;
};

/** Sends a new number, which replaces the last one. */
export const resendNumber = async (): Promise<"sent" | "too_many" | "gone"> => {
  const pending = await readPending();
  if (!pending) {
    return "gone";
  }
  return (await sendNumber(pending.email)) ? "sent" : "too_many";
};

/**
 * Checks the number, creates the account and signs them in. Throws Better
 * Auth's error when the number is wrong, too old or tried too often. False
 * when there is no sign-up waiting in this browser.
 */
export const finishSignUp = async (number: string): Promise<boolean> => {
  const pending = await readPending();
  if (!pending) {
    return false;
  }
  const { token, user } = await auth.api.signInEmailOTP({
    body: { email: pending.email, otp: number },
    headers: await headers(),
  });
  const { internalAdapter } = await auth.$context;
  const accounts = await internalAdapter.findAccounts(user.id);
  if (accounts.some((account) => account.providerId === "credential")) {
    await internalAdapter.updatePassword(user.id, pending.passwordHash);
    // Their password changed, so other devices sign in again.
    await getPool().query(
      'DELETE FROM "session" WHERE "userId" = $1 AND "token" <> $2',
      [user.id, token]
    );
  } else {
    await internalAdapter.linkAccount({
      accountId: user.id,
      password: pending.passwordHash,
      providerId: "credential",
      userId: user.id,
    });
  }
  await closeLinks(getPool(), user.id);
  await cancelSignUp();
  return true;
};
