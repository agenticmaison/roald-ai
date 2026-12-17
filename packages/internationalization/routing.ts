import { defineRouting } from "next-intl/routing";
import { defaultLocale, locales } from "./index";

/** URL-prefixed routing, used by the public site (apps/web). */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "as-needed",
});
