import {
  defaultLocale,
  isLocale,
  type Locale,
} from "@repo/internationalization";
import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export interface InviteRequest {
  readonly email: string;
  readonly locale: Locale;
}

/** Reads the invitation form. Returns null when the email is not valid. */
export const parseInviteRequest = (form: FormData): InviteRequest | null => {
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

export type InviteState =
  | { readonly status: "idle" }
  | { readonly status: "invalid" }
  | { readonly status: "error" }
  | { readonly status: "success" };
