"use server";

import { randomUUID } from "node:crypto";
import { getPool, query, transaction } from "@repo/database";
import {
  handleWaitlistEmailJob,
  WAITLIST_EMAIL_JOB,
} from "@repo/email/waitlist-job";
import { type Locale, sitePaths } from "@repo/internationalization";
import { enqueueJob } from "@repo/jobs/queue";
import { createRegistry, registerJob } from "@repo/jobs/registry";
import { runJobs } from "@repo/jobs/runner";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  type DetailsState,
  type JoinState,
  parseDetails,
  parseEntry,
  parseWaitlistId,
  WAITLIST_COOKIE,
} from "@/lib/waitlist";

/** Hard hourly cap on anonymous waitlist confirmation emails to protect Resend quota. */
const MAX_WAITLIST_EMAILS_PER_HOUR = 50;
/** Fixed advisory lock key serializing the hourly budget check across bursts. */
const WAITLIST_EMAIL_BUDGET_LOCK = 72_819;

const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

// One JSON line, without what the visitor typed (engineering conventions).
const logFailure = (event: string, error: unknown) => {
  console.error(
    JSON.stringify({
      event,
      error: error instanceof Error ? error.name : "unknown",
      code: (error as { code?: string } | null)?.code,
    })
  );
};

const waitlistRegistry = createRegistry();
registerJob(waitlistRegistry, WAITLIST_EMAIL_JOB, (payload) =>
  handleWaitlistEmailJob(payload, async (id) => {
    const rows = await query<{ email: string; locale: Locale }>(
      "SELECT email, locale FROM waitlist WHERE id = $1",
      [id]
    );
    return rows[0] ?? null;
  })
);

const kickWaitlistEmail = async (): Promise<void> => {
  try {
    await runJobs({
      db: getPool(),
      registry: waitlistRegistry,
      maxJobs: 1,
      deadlineMs: 20_000,
    });
  } catch (error) {
    logFailure("waitlist_email_kick_failed", error);
  }
};

/**
 * Adds an email to the waitlist, queues a durable confirmation email for new
 * sign-ups only, issues an opaque UUID cookie only for the new row, and
 * navigates to the waitlist confirmation page.
 */
export const joinWaitlist = async (
  _previous: JoinState,
  form: FormData
): Promise<JoinState> => {
  const entry = parseEntry(form);
  if (!entry) {
    return { status: "invalid", email: text(form, "email") };
  }
  let waitlistId: string | null = null;
  let queuedEmail = false;
  try {
    const result = await transaction(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `INSERT INTO waitlist (email, locale) VALUES ($1, $2)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [entry.email, entry.locale]
      );
      const id = rows[0]?.id ?? null;
      if (!id) {
        return { id: null, queued: false };
      }
      await tx.query("SELECT pg_advisory_xact_lock($1)", [
        WAITLIST_EMAIL_BUDGET_LOCK,
      ]);
      const { rows: budget } = await tx.query<{ recent: number }>(
        `SELECT count(*)::int AS recent FROM jobs
          WHERE kind = $1 AND created_at > now() - interval '1 hour'`,
        [WAITLIST_EMAIL_JOB]
      );
      if ((budget[0]?.recent ?? 0) >= MAX_WAITLIST_EMAILS_PER_HOUR) {
        return { id, queued: false };
      }
      await enqueueJob(
        tx,
        WAITLIST_EMAIL_JOB,
        { waitlistId: id },
        { maxAttempts: 3 }
      );
      return { id, queued: true };
    });
    waitlistId = result.id;
    queuedEmail = result.queued;
  } catch (error) {
    logFailure("waitlist_join_failed", error);
    return { status: "error", email: entry.email };
  }
  const store = await cookies();
  // Issue an indistinguishable opaque UUID cookie for both new and repeat
  // sign-ups: repeat sign-ups get a non-matching UUID so the page looks the
  // same without revealing membership or touching the existing row.
  store.set(WAITLIST_COOKIE, waitlistId ?? randomUUID(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 3600,
  });
  if (queuedEmail) {
    after(kickWaitlistEmail);
  } else if (waitlistId) {
    logFailure("waitlist_email_budget_exceeded", new Error("budget_exceeded"));
  }
  redirect(`${sitePaths[entry.locale]}/waitlist`);
};

/**
 * Saves the optional name, phone and website for the newly created row
 * authorized by the opaque waitlist cookie and bound to the rendered form.
 */
export const saveDetails = async (
  _previous: DetailsState,
  form: FormData
): Promise<DetailsState> => {
  const values = {
    name: text(form, "name"),
    phone: text(form, "phone"),
    website: text(form, "website"),
  };
  const cookieStore = await cookies();
  const cookieId = parseWaitlistId(cookieStore.get(WAITLIST_COOKIE)?.value);
  const formId = parseWaitlistId(text(form, "waitlistId"));
  const details = parseDetails(form);
  if (!(cookieId && formId && cookieId === formId && details)) {
    return { status: "error", values };
  }
  try {
    await query(
      `UPDATE waitlist
          SET name = coalesce(name, $2),
              phone = coalesce(phone, $3),
              website = coalesce(website, $4)
        WHERE id = $1`,
      [cookieId, details.name, details.phone, details.website]
    );
    cookieStore.delete(WAITLIST_COOKIE);
    return { status: "saved" };
  } catch (error) {
    logFailure("waitlist_details_failed", error);
    return { status: "error", values };
  }
};
