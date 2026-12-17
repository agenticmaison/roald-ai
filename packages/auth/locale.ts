import { isLocale, type Locale, matchLocale } from "@repo/internationalization";

const LOCALE_COOKIE = "NEXT_LOCALE";

const readCookie = (
  header: string | null,
  name: string
): string | undefined => {
  for (const part of header?.split(";") ?? []) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return;
};

/** The visitor's locale: the NEXT_LOCALE cookie, then Accept-Language. */
export const localeFromHeaders = (
  headers: Headers | null | undefined
): Locale => {
  const cookie = readCookie(headers?.get("cookie") ?? null, LOCALE_COOKIE);
  if (isLocale(cookie)) {
    return cookie;
  }
  return matchLocale(headers?.get("accept-language") ?? null);
};
