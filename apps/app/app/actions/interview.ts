"use server";

import { getBusinessForOwner } from "@repo/auth/businesses";
import { requireSession } from "@repo/auth/session";
import { isLocale } from "@repo/internationalization";
import { interviewStore } from "@repo/interview/server";
import { log } from "@repo/log";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { kickJobsAfterResponse } from "@/lib/interview";

export interface StartState {
  readonly status: "idle" | "taken" | "error";
}

/**
 * "Start the interview": creates the interview (one per business website),
 * enqueues the website read and starts it right after the response.
 */
export async function startInterview(
  _previous: StartState,
  _formData: FormData
): Promise<StartState> {
  const session = await requireSession();
  const business = await getBusinessForOwner(session.user.id);
  if (!business) {
    return { status: "error" };
  }
  const locale = await getLocale();
  const result = await interviewStore().startInterview(
    business,
    session.user.id,
    isLocale(locale) ? locale : "en"
  );
  if (!result.ok) {
    log.info("interview.start_refused", { reason: result.reason });
    return { status: "taken" };
  }
  if (result.created) {
    log.info("interview.started", { interview_id: result.interview.id });
    kickJobsAfterResponse();
  }
  redirect("/interview");
}
