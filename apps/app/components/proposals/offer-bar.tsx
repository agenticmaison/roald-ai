"use client";

import { Button } from "@repo/design-system/components/ui/button";
import type { Locale } from "@repo/internationalization";
import { dayAndTime, deadlineText } from "@repo/internationalization/moment";
import type { Call } from "@repo/proposals/calls";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PAGE_WIDTH } from "@/components/page";
import { useTimeZone } from "./time-zone";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const BAR_TITLE =
  "font-bold text-[1.03125rem]/[1.32] tracking-[-0.015em] lg:text-[1.3125rem]/[1.25] lg:tracking-[-0.02em]";

interface OfferBarProperties {
  readonly book: string | null;
  readonly endsAt: number;
  /** The server's time when it made the page. */
  readonly now: number;
  /** Where they were when they joined. Until the browser says where it is. */
  readonly timeZone: string | null;
}

/**
 * The bar at the bottom: how long the 50% off lasts, and the button. The
 * server decides whether it has ended. This only counts down to it, by the
 * server's clock, and then asks again.
 */
export const OfferBar = ({
  book,
  endsAt,
  now,
  timeZone,
}: OfferBarProperties) => {
  const t = useTranslations("app.proposals");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const zone = useTimeZone(timeZone);
  const [passed, setPassed] = useState(0);
  const open = now < endsAt;
  const left = Math.max(0, endsAt - now - passed);

  useEffect(() => {
    if (!open) {
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const since = Date.now() - started;
      setPassed(since);
      if (now + since >= endsAt) {
        clearInterval(timer);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt, now, open, router]);

  const deadline = deadlineText(new Date(endsAt), { locale, timeZone: zone });

  return (
    <section
      aria-label={t("call")}
      className="on-table sticky bottom-0 z-20 border-border border-t"
    >
      <div
        className={`${PAGE_WIDTH} grid items-center gap-x-3.5 gap-y-3 pt-3.5 pb-4 lg:min-h-31.75 lg:gap-x-8 lg:py-4 ${open ? "grid-cols-[3.25rem_1fr] lg:grid-cols-[10rem_1fr_15rem] xl:grid-cols-[12.5rem_1fr_20.5rem]" : "lg:grid-cols-[1fr_15rem] xl:grid-cols-[1fr_20.5rem]"}`}
      >
        {open ? <TimeLeft left={left} /> : null}
        <div className={open ? "xl:pl-6.75" : undefined}>
          <p className={BAR_TITLE}>
            {t(open ? "offer" : "ended", { deadline })}
          </p>
          <p
            className={`mt-1.25 text-muted-foreground ${open ? "hidden lg:block" : ""}`}
          >
            {t(open ? "offerMore" : "endedMore")}
          </p>
        </div>
        <Button
          asChild={book !== null}
          className={`h-14 text-[1.25rem] lg:h-18 lg:text-2xl ${open ? "col-span-2 lg:col-span-1" : ""}`}
          type={book ? undefined : "button"}
        >
          {book ? <a href={book}>{t("book")}</a> : t("book")}
        </Button>
      </div>
    </section>
  );
};

/** The bar once a call is booked. */
export const CallBar = ({
  book,
  call: { saved, startsAt },
  now,
  timeZone,
}: {
  /** Where the time can be changed. Null in Sean's preview. */
  readonly book: string | null;
  readonly call: Call;
  readonly now: Date;
  readonly timeZone: string | null;
}) => {
  const t = useTranslations("app.proposals");
  const locale = useLocale() as Locale;
  const moment = dayAndTime(startsAt, {
    locale,
    timeZone: useTimeZone(timeZone),
  });
  const over = startsAt < now;
  return (
    <section
      aria-label={t("call")}
      className="on-table sticky bottom-0 z-20 border-border border-t"
    >
      <div
        className={`${PAGE_WIDTH} grid items-center gap-x-3.5 gap-y-3 pt-3.5 pb-4 lg:min-h-31.75 lg:grid-cols-[1fr_15rem] lg:gap-x-8 lg:py-4 xl:grid-cols-[1fr_20.5rem]`}
      >
        <div>
          <p className={BAR_TITLE}>
            {t(over ? "callWas" : "callOn", moment)}
            {saved ? ` ${t("saved")}` : null}
          </p>
          {over ? null : (
            <p className="mt-1.25 hidden text-muted-foreground lg:block">
              {t("callMore")}
            </p>
          )}
        </div>
        {over ? null : (
          <Button
            asChild={book !== null}
            className="h-14 text-[1.25rem] lg:h-18 lg:text-2xl"
            type={book ? undefined : "button"}
            variant="outline"
          >
            {book ? (
              <Link href={book}>{t("changeTime")}</Link>
            ) : (
              t("changeTime")
            )}
          </Button>
        )}
      </div>
    </section>
  );
};

/** Whole hours, then minutes in the last hour. */
const TimeLeft = ({ left }: { readonly left: number }) => {
  const t = useTranslations("app.proposals");
  const hours = Math.floor(left / HOUR_MS);
  const minutes = Math.ceil(left / MINUTE_MS);
  return (
    <div className="flex items-center gap-3.5">
      <div className="relative grid size-13 shrink-0 place-items-center font-bold text-[1.1875rem] lg:size-18 lg:text-[1.625rem] lg:tracking-[-0.02em]">
        <svg
          aria-hidden="true"
          className="absolute inset-0 -rotate-90"
          fill="none"
          strokeWidth="7"
          viewBox="-36 -36 72 72"
        >
          <circle className="stroke-track" r="32.5" />
          <circle
            pathLength="1"
            r="32.5"
            stroke="currentColor"
            strokeDasharray={`${left / DAY_MS} 1`}
          />
        </svg>
        <span>{hours || minutes}</span>
      </div>
      <p className="max-lg:sr-only lg:max-w-18 lg:leading-[1.2]">
        {hours ? t("hoursLeft", { hours }) : t("minutesLeft", { minutes })}
      </p>
    </div>
  );
};
