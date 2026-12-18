import "server-only";
import { query } from "@repo/database";
import { headers } from "next/headers";
import { createBusiness } from "./businesses";
import { localeFromHeaders } from "./locale";
import { auth } from "./server";
import type { SignUpData } from "./sign-up-schema";

/** Where the email links land. */
export const VERIFY_EMAIL_PATH = "/verify-email";

/**
 * Creates the user and their business, then sends the verification email.
 *
 * Better Auth writes the user and account in its own statements, so the
 * business can't share its transaction. If saving the business fails, the
 * user is deleted again (accounts and sessions cascade) and the error is
 * rethrown, so the same address can sign up again.
 *
 * An address that already has an account gets the same answer as a new one
 * (Better Auth returns a look-alike user it never saves), so the form doesn't
 * reveal who has signed up. Nothing is written or sent for it.
 */
export const signUpWithBusiness = async (data: SignUpData): Promise<void> => {
  const requestHeaders = await headers();
  const { user } = await auth.api.signUpEmail({
    body: {
      email: data.email,
      password: data.password,
      // Better Auth requires a name; Roald doesn't ask for one.
      name: "",
      callbackURL: VERIFY_EMAIL_PATH,
    },
    headers: requestHeaders,
  });

  const saved = await query('SELECT 1 FROM "user" WHERE id = $1', [user.id]);
  if (saved.length === 0) {
    return;
  }

  try {
    await createBusiness({
      ownerUserId: user.id,
      name: data.businessName,
      website: data.website,
      websiteHost: data.websiteHost,
      staffCount: data.staffCount,
      role: data.role,
      roleOther: data.roleOther,
      locale: localeFromHeaders(requestHeaders),
    });
  } catch (error) {
    await query('DELETE FROM "user" WHERE id = $1', [user.id]);
    throw error;
  }

  await auth.api.sendVerificationEmail({
    body: { email: data.email, callbackURL: VERIFY_EMAIL_PATH },
    headers: requestHeaders,
  });
};
