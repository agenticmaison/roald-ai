import en from "./messages/en.json" with { type: "json" };

export const locales = ["en", "zh-Hant"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

/** Each language's path on the public site, the way airwallex.com does it. */
export const sitePaths = {
  en: "/en-hk",
  "zh-Hant": "/zh-hk",
} as const satisfies Record<Locale, string>;

export type Messages = typeof en;

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (locales as readonly string[]).includes(value);

export const loadMessages = async (locale: Locale): Promise<Messages> =>
  (await import(`./messages/${locale}.json`)).default as Messages;

/** Picks the best supported locale from an Accept-Language header. */
export const matchLocale = (acceptLanguage: string | null): Locale => {
  if (!acceptLanguage) {
    return defaultLocale;
  }
  const tags = acceptLanguage
    .split(",")
    .map((part) => part.split(";")[0]?.trim().toLowerCase() ?? "");
  for (const tag of tags) {
    if (tag === "en" || tag.startsWith("en-")) {
      return "en";
    }
    if (tag.startsWith("zh")) {
      return "zh-Hant";
    }
  }
  return defaultLocale;
};
