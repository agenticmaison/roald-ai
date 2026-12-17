"use server";

import { authErrorCode } from "@repo/auth/errors";
import { auth } from "@repo/auth/server";
import { signUpWithBusiness, VERIFY_EMAIL_PATH } from "@repo/auth/sign-up";
import {
  emailField,
  fieldErrors,
  passwordField,
  signUpSchema,
} from "@repo/auth/sign-up-schema";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

// Server actions for sign-up and sign-in. Errors come back as message keys
// under `auth.errors` (or another `auth.*` key for whole-form messages).

export type FieldErrors = Partial<Record<string, string>>;

export interface FormState {
  readonly errors?: FieldErrors;
  readonly status: "idle" | "error" | "sent";
  readonly values?: Record<string, string>;
}

export interface SignUpState extends FormState {
  readonly email?: string;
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

export async function signUp(
  _previous: SignUpState,
  formData: FormData
): Promise<SignUpState> {
  const values = {
    email: text(formData, "email"),
    businessName: text(formData, "businessName"),
    website: text(formData, "website"),
    staffCount: text(formData, "staffCount"),
    role: text(formData, "role"),
    roleOther: text(formData, "roleOther"),
  };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: text(formData, "password"),
  });
  if (!parsed.success) {
    return { status: "error", errors: fieldErrors(parsed.error), values };
  }
  try {
    await signUpWithBusiness(parsed.data);
  } catch (error) {
    logFailure("auth.sign_up_failed", error);
    return { status: "error", errors: { form: "errors.generic" }, values };
  }
  return { status: "sent", email: parsed.data.email };
}

export async function resendVerification(
  _previous: FormState,
  formData: FormData
): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = emailField.safeParse(values.email);
  if (!parsed.success) {
    return { status: "error", errors: { email: "email" }, values };
  }
  try {
    await auth.api.sendVerificationEmail({
      body: { email: parsed.data, callbackURL: VERIFY_EMAIL_PATH },
      headers: await headers(),
    });
  } catch (error) {
    // Already verified, or signed in as someone else: answer the same way.
    logFailure("auth.resend_verification_failed", error);
  }
  return { status: "sent", values };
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
    if (code === "EMAIL_NOT_VERIFIED") {
      return {
        status: "error",
        errors: { form: "signIn.notVerified" },
        values,
      };
    }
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
