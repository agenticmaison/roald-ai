import type { Locale } from "./index";

/** A browser's own words for where it is, or null when we can't use them. */
export const readTimeZone = (value: unknown): string | null => {
  try {
    return typeof value === "string" && value.length <= 64
      ? new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions()
          .timeZone
      : null;
  } catch {
    return null;
  }
};

const LANGUAGE: Record<Locale, string> = {
  en: "en-GB",
  "zh-Hant": "zh-Hant-TW",
};

/**
 * A deadline as the customer reads it: "6:00 pm, Tuesday 29 December". An
 * email can be opened anywhere, so it names the time zone as well.
 */
export const deadlineText = (
  date: Date,
  {
    locale,
    nameZone = false,
    timeZone,
  }: { locale: Locale; nameZone?: boolean; timeZone: string | null }
): string => {
  const read = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(LANGUAGE[locale], {
      ...options,
      timeZone: timeZone ?? "UTC",
    });
  const part = (
    type: Intl.DateTimeFormatPartTypes,
    options: Intl.DateTimeFormatOptions
  ) =>
    read(options)
      .formatToParts(date)
      .find((found) => found.type === type)?.value ?? "";

  const zone = timeZone
    ? part("timeZoneName", { timeZoneName: "longGeneric" })
    : "UTC";
  const time = { hour: "numeric", hour12: true, minute: "2-digit" } as const;
  const day = { day: "numeric", month: "long", weekday: "long" } as const;
  if (locale === "zh-Hant") {
    const moment = read({ ...day, ...time }).format(date);
    return nameZone ? `${moment}（${zone}）` : moment;
  }
  // Noon and midnight are 12, which en-GB writes as 0.
  const hour = Number(part("hour", time)) || 12;
  const moment = `${hour}:${part("minute", time)} ${part("dayPeriod", time).toLowerCase()}, ${part("weekday", day)} ${part("day", day)} ${part("month", day)}`;
  return nameZone ? `${moment} (${zone})` : moment;
};
