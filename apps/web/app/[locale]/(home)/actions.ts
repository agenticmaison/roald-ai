"use server";

import { query } from "@repo/database";
import {
  type DetailsState,
  type JoinState,
  parseDetails,
  parseEntry,
} from "@/lib/waitlist";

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

/**
 * Adds an email to the waitlist. A repeat email is a quiet success: the
 * visitor learns nothing about who else has joined. No email is sent.
 */
export const joinWaitlist = async (
  _previous: JoinState,
  form: FormData
): Promise<JoinState> => {
  const entry = parseEntry(form);
  if (!entry) {
    return { status: "invalid", email: text(form, "email") };
  }
  try {
    await query(
      `INSERT INTO waitlist (email, locale) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING`,
      [entry.email, entry.locale]
    );
    return { status: "joined", email: entry.email };
  } catch (error) {
    logFailure("waitlist_join_failed", error);
    return { status: "error", email: entry.email };
  }
};

/**
 * Saves the optional name, phone and website. Anyone can post any email
 * here, so it only fills in blanks and never replaces what is already saved,
 * and it answers the same whether or not the email is on the list.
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
  const details = parseDetails(form);
  if (!details) {
    return { status: "error", values };
  }
  try {
    await query(
      `UPDATE waitlist
          SET name = coalesce(name, $2),
              phone = coalesce(phone, $3),
              website = coalesce(website, $4)
        WHERE email = $1`,
      [details.email, details.name, details.phone, details.website]
    );
    return { status: "saved" };
  } catch (error) {
    logFailure("waitlist_details_failed", error);
    return { status: "error", values };
  }
};
