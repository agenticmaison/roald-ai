import { defineRouting } from "next-intl/routing";
import { defaultLocale, locales, sitePaths } from "./index";

/** URL-prefixed routing, used by the public site (apps/web). */
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: { mode: "always", prefixes: sitePaths },
});
