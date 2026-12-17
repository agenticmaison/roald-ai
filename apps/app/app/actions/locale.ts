"use server";

import { isLocale } from "@repo/internationalization";
import { cookies } from "next/headers";

const ONE_YEAR = 60 * 60 * 24 * 365;

// Sets the language for the whole app (read by i18n/request.ts). Setting a
// cookie in a server action re-renders the current page in the new language.
export async function setLocale(formData: FormData) {
  const locale = formData.get("locale");
  if (!isLocale(locale)) {
    return;
  }
  (await cookies()).set("NEXT_LOCALE", locale, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
  });
}
