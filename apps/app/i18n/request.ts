import {
  defaultLocale,
  isLocale,
  loadMessages,
  matchLocale,
} from "@repo/internationalization";
import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

// The app has no locale in its URLs. The locale comes from the NEXT_LOCALE
// cookie, then the browser's Accept-Language header.
export default getRequestConfig(async () => {
  const cookieLocale = (await cookies()).get("NEXT_LOCALE")?.value;
  const locale = isLocale(cookieLocale)
    ? cookieLocale
    : (matchLocale((await headers()).get("accept-language")) ?? defaultLocale);

  return { locale, messages: await loadMessages(locale) };
});
