"use server";

import { query } from "@repo/database";
import { type InviteState, parseInviteRequest } from "@/lib/invite";

/**
 * Stores an invitation request. A repeat email is a quiet success: the visitor
 * learns nothing about who else has asked. No email is sent.
 */
export const requestInvite = async (
  _previous: InviteState,
  form: FormData
): Promise<InviteState> => {
  const request = parseInviteRequest(form);
  if (!request) {
    return { status: "invalid" };
  }
  try {
    await query(
      `INSERT INTO invite_requests (email, locale) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING`,
      [request.email, request.locale]
    );
    return { status: "success" };
  } catch (error) {
    // One JSON line, without the email (engineering conventions).
    console.error(
      JSON.stringify({
        event: "invite_request_failed",
        error: error instanceof Error ? error.name : "unknown",
        code: (error as { code?: string } | null)?.code,
      })
    );
    return { status: "error" };
  }
};
