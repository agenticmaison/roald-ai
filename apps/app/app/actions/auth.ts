"use server";

import { authErrorCode } from "@repo/auth/errors";
import { inviteEmail } from "@repo/auth/invites";
import { emailField, fieldErrors, passwordField } from "@repo/auth/schema";
import { auth } from "@repo/auth/server";
import { cancelSignUp } from "@repo/auth/sign-up";
import { getPool } from "@repo/database";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { beginInterview } from "@/lib/interview";

// Server actions for invitations, sign-in and passwords. Errors come back as message keys
// under `auth.errors` (or another `auth.*` key for whole-form messages).

export type FieldErrors = Partial<Record<string, string>>;

export interface FormState {
  readonly errors?: FieldErrors;
  readonly status: "idle" | "error" | "sent";
  readonly values?: Record<string, string>;
}

const text = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

// One JSON line, no customer data (engineering conventions).
const logFailure = (msg: string, error: unknown) => {
  console.error(
    JSON.stringify({
      level: "error",
      msg,
      error:
        authErrorCode(error) ??
        (error instanceof Error ? error.name : "unknown"),
    })
  );
};

/**
 * Sets the invited person's password, which uses up their link and verifies
 * their address, then signs them in and takes them into the interview.
 */
export async function acceptInvite(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const token = text(formData, "token");
  const password = passwordField.safeParse(text(formData, "password"));
  if (!password.success) {
    return {
      status: "error",
      errors: { password: password.error.issues[0]?.message ?? "required" },
    };
  }
  const email = await inviteEmail(getPool(), token);
  if (!email) {
    return { status: "error", errors: { form: "invite.invalidTitle" } };
  }
  const request = { headers: await headers() };
  let userId: string;
  try {
    await auth.api.resetPassword({
      body: { newPassword: password.data, token },
      ...request,
    });
    const { user } = await auth.api.signInEmail({
      body: { email, password: password.data },
      ...request,
    });
    userId = user.id;
  } catch (error) {
    logFailure("auth.accept_invite_failed", error);
    return { status: "error", errors: { form: "errors.generic" } };
  }
  // They are in now, so a problem here only means starting from the home page.
  const begun = await beginInterview(userId).catch((error) => {
    logFailure("interview.start_failed", error);
  });
  redirect(begun === "started" ? "/interview" : "/");
}

const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, "required"),
});

export async function signIn(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = signInSchema.safeParse({
    ...values,
    password: text(formData, "password"),
  });
  if (!parsed.success) {
    return { status: "error", errors: fieldErrors(parsed.error), values };
  }
  try {
    await auth.api.signInEmail({
      body: parsed.data,
      headers: await headers(),
    });
  } catch (error) {
    const code = authErrorCode(error);
    if (code === "INVALID_EMAIL_OR_PASSWORD") {
      return {
        status: "error",
        errors: { form: "errors.invalidCredentials" },
        values,
      };
    }
    logFailure("auth.sign_in_failed", error);
    return { status: "error", errors: { form: "errors.generic" }, values };
  }
  redirect("/");
}

export async function signOut() {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch (error) {
    logFailure("auth.sign_out_failed", error);
  }
  // The same button leaves a sign-up that is waiting for its number.
  await cancelSignUp();
  redirect("/sign-in");
}

export async function requestPasswordReset(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = emailField.safeParse(values.email);
  if (!parsed.success) {
    return { status: "error", errors: { email: "email" }, values };
  }
  try {
    await auth.api.requestPasswordReset({
      body: { email: parsed.data, redirectTo: "/reset-password" },
      headers: await headers(),
    });
  } catch (error) {
    logFailure("auth.request_password_reset_failed", error);
    return { status: "error", errors: { form: "errors.generic" }, values };
  }
  return { status: "sent", values };
}

export async function resetPassword(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const token = text(formData, "token");
  const parsed = passwordField.safeParse(text(formData, "newPassword"));
  if (!parsed.success) {
    return {
      status: "error",
      errors: { newPassword: parsed.error.issues[0]?.message ?? "required" },
    };
  }
  try {
    await auth.api.resetPassword({
      body: { newPassword: parsed.data, token },
      headers: await headers(),
    });
  } catch (error) {
    logFailure("auth.reset_password_failed", error);
    return { status: "error", errors: { form: "reset.invalid" } };
  }
  redirect("/sign-in?reset=1");
}
