import {
  defaultLocale,
  isLocale,
  type Locale,
} from "@repo/internationalization";
import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Left blank means null. The lengths match the waitlist table's checks.
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null);

const detailsSchema = z.object({
  email: emailSchema,
  name: optional(200),
  phone: optional(50),
  website: optional(2048),
});

export interface WaitlistEntry {
  readonly email: string;
  readonly locale: Locale;
}

export type WaitlistDetails = z.output<typeof detailsSchema>;

/** Reads the hero's form. Returns null when the email is not valid. */
export const parseEntry = (form: FormData): WaitlistEntry | null => {
  const email = emailSchema.safeParse(form.get("email") ?? "");
  if (!email.success) {
    return null;
  }
  const locale = form.get("locale");
  return {
    email: email.data,
    locale: isLocale(locale) ? locale : defaultLocale,
  };
};

/** Reads the optional details asked for after joining. */
export const parseDetails = (form: FormData): WaitlistDetails | null =>
  detailsSchema.safeParse(Object.fromEntries(form)).data ?? null;

export interface JoinState {
  /** As typed, so a failed attempt doesn't clear the field. */
  readonly email: string;
  readonly status: "idle" | "invalid" | "error" | "joined";
}

export interface DetailsState {
  readonly status: "idle" | "error" | "saved";
  /** As typed, so a failed attempt doesn't clear the fields. */
  readonly values?: Readonly<Record<string, string>>;
}
