export type FormatLocale = "en" | "zh-Hant";

const formatters: Record<FormatLocale, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en", { maximumFractionDigits: 0 }),
  "zh-Hant": new Intl.NumberFormat("zh-Hant", { maximumFractionDigits: 0 }),
};

/** Formats whole HK dollars, e.g. `HK$28,000`, the same way in both locales. */
export const formatHkd = (amount: number, locale: FormatLocale): string => {
  const digits = formatters[locale].format(Math.abs(Math.round(amount)));
  return `${amount < 0 ? "-" : ""}HK$${digits}`;
};
