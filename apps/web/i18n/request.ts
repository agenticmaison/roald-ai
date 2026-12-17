import { isLocale, loadMessages } from "@repo/internationalization";
import { routing } from "@repo/internationalization/routing";
import { getRequestConfig } from "next-intl/server";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = isLocale(requested) ? requested : routing.defaultLocale;

  return { locale, messages: await loadMessages(locale) };
});
