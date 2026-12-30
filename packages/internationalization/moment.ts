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

const DAY = { day: "numeric", month: "long", weekday: "long" } as const;
const TIME = { hour: "numeric", hour12: true, minute: "2-digit" } as const;

/** "Tuesday 5 January" and "10:00 am", for sentences that place them. */
export const dayAndTime = (
  date: Date,
  { locale, timeZone }: { locale: Locale; timeZone: string | null }
): { day: string; time: string } => {
  const parts = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(LANGUAGE[locale], {
      ...options,
      timeZone: timeZone ?? "UTC",
    });
    const found = Object.fromEntries(
      format.formatToParts(date).map(({ type, value }) => [type, value])
    );
    return { found, whole: format.format(date) };
  };
  const day = parts(DAY);
  const time = parts(TIME);
  if (locale === "zh-Hant") {
    return { day: day.whole, time: time.whole };
  }
  const { dayPeriod = "", hour, minute } = time.found;
  return {
    day: `${day.found.weekday} ${day.found.day} ${day.found.month}`,
    // Noon and midnight are 12, which en-GB writes as 0.
    time: `${Number(hour) || 12}:${minute} ${dayPeriod.toLowerCase()}`,
  };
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
  const { day, time } = dayAndTime(date, { locale, timeZone });
  const chinese = locale === "zh-Hant";
  const moment = chinese ? `${day} ${time}` : `${time}, ${day}`;
  if (!nameZone) {
    return moment;
  }
  const zone = timeZone
    ? new Intl.DateTimeFormat(LANGUAGE[locale], {
        timeZone,
        timeZoneName: "longGeneric",
      })
        .formatToParts(date)
        .find(({ type }) => type === "timeZoneName")?.value
    : "UTC";
  return chinese ? `${moment}（${zone}）` : `${moment} (${zone})`;
};
