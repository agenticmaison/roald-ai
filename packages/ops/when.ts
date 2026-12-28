// Dates and times as the admin pages write them, in Sean's time zone.

const ZONE = "Asia/Hong_Kong";
/** Ahead of UTC, all year: the zone has no summer time. */
const ZONE_HOURS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;

const WORKING_DAYS_TO_REPLY = 2;
const DUE_HOUR = 18;

const parts = (date: Date, options: Intl.DateTimeFormatOptions) => {
  const found: Record<string, string> = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-GB", {
    ...options,
    timeZone: ZONE,
  }).formatToParts(date)) {
    found[type] = value;
  }
  return found;
};

/** The day it is in Sean's zone, as a count, so days can be compared. */
const dayNumber = (date: Date): number =>
  Math.floor((date.getTime() + ZONE_HOURS * 60 * MINUTE_MS) / DAY_MS);

/** "6:05 pm" */
export const timeOf = (date: Date): string => {
  const { dayPeriod, hour, minute } = parts(date, {
    hour: "numeric",
    hour12: true,
    minute: "2-digit",
  });
  return `${hour === "0" ? "12" : hour}:${minute} ${dayPeriod?.toLowerCase()}`;
};

/** "Wednesday 30 December", or "Wed 30 Dec". */
export const dateOf = (date: Date, length: "long" | "short" = "long") => {
  const { day, month, weekday } = parts(date, {
    day: "numeric",
    month: length,
    weekday: length,
  });
  return `${weekday} ${day} ${month}`;
};

const RELATIVE: Record<number, string> = {
  [-1]: "tomorrow",
  0: "today",
  1: "yesterday",
};

/** "today", "yesterday", "8 days ago", then the date. */
export const dayOf = (date: Date, now: Date): string => {
  const days = dayNumber(now) - dayNumber(date);
  if (days > 1 && days <= 30) {
    return `${days} days ago`;
  }
  return RELATIVE[days] ?? dateOf(date);
};

/** "today", "yesterday", then "20 December". */
export const dayMonthOf = (date: Date, now: Date): string => {
  const { day, month } = parts(date, { day: "numeric", month: "long" });
  return RELATIVE[dayNumber(now) - dayNumber(date)] ?? `${day} ${month}`;
};

/** "6:00 pm, today" or "6:00 pm, Wednesday 30 December". */
export const momentOf = (
  date: Date,
  now: Date,
  length: "long" | "short" = "long"
): string =>
  `${timeOf(date)}, ${RELATIVE[dayNumber(now) - dayNumber(date)] ?? dateOf(date, length)}`;

/** "12 minutes ago", "3 hours ago", then the day. */
export const agoOf = (date: Date, now: Date): string => {
  const minutes = Math.floor((now.getTime() - date.getTime()) / MINUTE_MS);
  if (minutes < 1) {
    return "just now";
  }
  if (minutes < 60) {
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 12) {
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  return dayOf(date, now);
};

/**
 * When someone's proposals are due: we promise them within 2 working days,
 * so 6 pm on the second one after they finished. Public holidays count as
 * working days.
 */
export const dueAt = (finished: Date): Date => {
  let day = dayNumber(finished);
  for (let left = WORKING_DAYS_TO_REPLY; left > 0; ) {
    day += 1;
    // Day 0, 1 January 1970, was a Thursday.
    const weekday = (day + 4) % 7;
    if (weekday !== 0 && weekday !== 6) {
      left -= 1;
    }
  }
  return new Date(day * DAY_MS + (DUE_HOUR - ZONE_HOURS) * 60 * MINUTE_MS);
};
