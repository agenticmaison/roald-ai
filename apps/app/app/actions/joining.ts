"use server";

import { authErrorCode } from "@repo/auth/errors";
import {
  callDetailsSchema,
  emailField,
  fieldErrors,
  joinSchema,
  passwordField,
} from "@repo/auth/schema";
import { requireSession } from "@repo/auth/session";
import { finishSignUp, resendNumber, startSignUp } from "@repo/auth/sign-up";
import type { Locale } from "@repo/internationalization";
import { readTimeZone } from "@repo/internationalization/moment";
import { joiningStore } from "@repo/interview/server";
import { errorFields, log } from "@repo/log";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import {
  kickJobsAfterResponse,
  kickPreparationAfterResponse,
} from "@/lib/interview";

// Server actions for joining: a new account, its number, the invite code, the
// business and the request for a call. Errors are keys under `auth.errors`.

export interface JoinState {
  readonly errors?: Partial<Record<string, string>>;
  readonly status: "idle" | "error" | "done";
}

const failed = (errors: JoinState["errors"]): JoinState => ({
  status: "error",
  errors,
});

const fields = (formData: FormData) => Object.fromEntries(formData);

const accountSchema = z.object({ email: emailField, password: passwordField });

export async function createAccount(
  _previous: JoinState,
  formData: FormData
): Promise<JoinState> {
  const account = accountSchema.safeParse(fields(formData));
  if (!account.success) {
    return failed(fieldErrors(account.error));
  }
  try {
    if (!(await startSignUp(account.data))) {
      return failed({ form: "tooManyNumbers" });
    }
  } catch (error) {
    log.error("auth.sign_up_failed", errorFields(error));
    return failed({ form: "generic" });
  }
  redirect("/confirm");
}

const NUMBER = /^\d{6}$/;
// Better Auth's answers to a number that is wrong, too old or tried too often.
const REFUSED = ["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS"];

export async function confirmNumber(
  _previous: JoinState,
  formData: FormData
): Promise<JoinState> {
  const number = formData.getAll("digit").join("");
  if (!NUMBER.test(number)) {
    return failed({ number: "number" });
  }
  try {
    if (!(await finishSignUp(number))) {
      return failed({ number: "numberGone" });
    }
  } catch (error) {
    if (REFUSED.includes(authErrorCode(error) ?? "")) {
      return failed({ number: "number" });
    }
    log.error("auth.confirm_number_failed", errorFields(error));
    return failed({ number: "generic" });
  }
  redirect("/");
}

export async function sendNewNumber(): Promise<JoinState> {
  try {
    const result = await resendNumber();
    if (result === "sent") {
      return { status: "done" };
    }
    return failed({
      form: result === "gone" ? "numberGone" : "tooManyNumbers",
    });
  } catch (error) {
    log.error("auth.send_number_failed", errorFields(error));
    return failed({ form: "generic" });
  }
}

/** The code's own messages: `wrong` and `tooMany` under app.joining.code. */
export async function enterCode(
  _previous: JoinState,
  formData: FormData
): Promise<JoinState> {
  const session = await requireSession();
  const code = z.string().max(200).safeParse(formData.get("code"));
  const result = code.success
    ? await joiningStore().redeemCode(session.user.id, code.data)
    : "wrong";
  if (result !== "ok") {
    return failed({ code: result === "wrong" ? "wrong" : "tooMany" });
  }
  redirect("/");
}

export async function askForCall(): Promise<void> {
  const session = await requireSession();
  await joiningStore().askForCall(
    session.user.id,
    (await getLocale()) as Locale
  );
  kickJobsAfterResponse();
  redirect("/interest");
}

export async function saveCallDetails(
  _previous: JoinState,
  formData: FormData
): Promise<JoinState> {
  const session = await requireSession();
  const details = callDetailsSchema.safeParse(fields(formData));
  if (!details.success) {
    return failed(fieldErrors(details.error));
  }
  await joiningStore().saveCallDetails(session.user.id, details.data);
  return { status: "done" };
}

export async function saveBusiness(
  _previous: JoinState,
  formData: FormData
): Promise<JoinState> {
  const session = await requireSession();
  const business = joinSchema.safeParse({
    website: "",
    description: "",
    ...fields(formData),
    noWebsite: formData.has("noWebsite"),
  });
  if (!business.success) {
    return failed(fieldErrors(business.error));
  }
  const result = await joiningStore().saveBusiness(
    session.user.id,
    business.data,
    (await getLocale()) as Locale,
    readTimeZone(formData.get("timeZone"))
  );
  if (result === "taken") {
    return failed({ website: "taken" });
  }
  if (result === "ok") {
    kickPreparationAfterResponse();
  }
  // Without a code, home leads back to the page that asks for one.
  redirect("/");
}
