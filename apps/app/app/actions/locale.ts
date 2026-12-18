"use server";

import { isLocale } from "@repo/internationalization";
import { cookies } from "next/headers";
import { LOCALE_COOKIE } from "@/lib/locale-cookie";

// Sets the language for the whole app (read by i18n/request.ts). Setting a
// cookie in a server action re-renders the current page in the new language.
export async function setLocale(locale: unknown) {
  if (isLocale(locale)) {
    (await cookies()).set({ ...LOCALE_COOKIE, value: locale });
  }
}
