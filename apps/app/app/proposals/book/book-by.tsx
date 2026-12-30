"use client";

import type { Locale } from "@repo/internationalization";
import { deadlineText } from "@repo/internationalization/moment";
import { useLocale, useTranslations } from "next-intl";
import { useTimeZone } from "@/components/proposals/time-zone";

/** "Book by 6:00 pm, Tuesday 29 December", where the browser is. */
export const BookBy = ({
  endsAt,
  timeZone,
}: {
  readonly endsAt: Date;
  readonly timeZone: string | null;
}) => {
  const t = useTranslations("app.proposals");
  const locale = useLocale() as Locale;
  const zone = useTimeZone(timeZone);
  return t("bookNow", {
    deadline: deadlineText(endsAt, { locale, timeZone: zone }),
  });
};
