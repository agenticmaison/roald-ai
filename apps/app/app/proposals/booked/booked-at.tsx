"use client";

import type { Locale } from "@repo/internationalization";
import { dayAndTime } from "@repo/internationalization/moment";
import type { Call } from "@repo/proposals/calls";
import { useLocale, useTranslations } from "next-intl";
import { useTimeZone } from "@/components/proposals/time-zone";

/** "Tuesday 5 January, 10:00 am your time, for 30 minutes." */
export const BookedAt = ({
  call: { endsAt, startsAt },
  timeZone,
}: {
  readonly call: Call;
  readonly timeZone: string | null;
}) => {
  const t = useTranslations("app.proposals");
  const locale = useLocale() as Locale;
  const zone = useTimeZone(timeZone);
  return t.rich("bookedAt", {
    ...dayAndTime(startsAt, { locale, timeZone: zone }),
    b: (moment) => <b className="max-lg:block">{moment}</b>,
    minutes: Math.round((endsAt.getTime() - startsAt.getTime()) / 60_000),
  });
};
