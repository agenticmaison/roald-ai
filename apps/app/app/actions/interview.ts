"use server";

import { requireSession } from "@repo/auth/session";
import { redirect } from "next/navigation";
import { beginInterview } from "@/lib/interview";

export interface StartState {
  readonly status: "idle" | "taken" | "error";
}

/** "Start the interview". */
export async function startInterview(
  _previous: StartState,
  _formData: FormData
): Promise<StartState> {
  const session = await requireSession();
  const result = await beginInterview(session.user.id);
  if (result !== "started") {
    return { status: result === "taken" ? "taken" : "error" };
  }
  redirect("/interview");
}
