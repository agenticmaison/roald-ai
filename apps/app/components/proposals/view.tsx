import { cn } from "@repo/design-system/lib/utils";
import type { Locale } from "@repo/internationalization";
import type { Call } from "@repo/proposals/calls";
import { type Build, offerPrice, type Shown } from "@repo/proposals/content";
import { formatHkd } from "@repo/scope";
import { getTranslations } from "next-intl/server";
import { PAGE_WIDTH } from "@/components/page";
import { BuildIcon } from "./build-icon";
import { CallBar, OfferBar } from "./offer-bar";

// The three proposals as the customer sees them, on their own page and in
// Sean's preview. A table on a computer, one build after another on a phone.

const ROWS = [
  "problem",
  "whatItDoes",
  "price",
  "readyToTry",
  "connectsTo",
  "monthlyFee",
] as const;

/** One line of the table: its rule, padding and baseline are the same everywhere. */
const LINE = "border-border lg:border-t lg:pt-2.5 lg:pb-3 lg:leading-[1.44]";
const FIRST = "lg:border-t-0 lg:pt-0";

export const ProposalsView = async ({
  book,
  call = null,
  locale,
  offerEndsAt,
  shown,
  timeZone,
}: {
  /** Where "Book a call" leads. Null in the preview, where it does nothing. */
  readonly book: string | null;
  readonly call?: Call | null;
  readonly locale: Locale;
  readonly offerEndsAt: Date;
  readonly shown: Shown;
  readonly timeZone: string | null;
}) => {
  const t = await getTranslations({ locale, namespace: "app.proposals" });
  const now = new Date();
  // The deadline and the price are decided here. The page only counts down.
  const open = now < offerEndsAt;
  const reduced = call ? call.saved : open;
  const price = ({ fullPrice }: Build) =>
    formatHkd(reduced ? offerPrice(fullPrice) : fullPrice, locale);

  return (
    <>
      <main className="on-table relative flex-1 lg:pb-5" lang={locale}>
        <div
          aria-hidden="true"
          className="on-dark absolute inset-x-0 top-0 hidden h-66 lg:block"
        />
        <div
          className={cn(
            PAGE_WIDTH,
            "relative max-lg:px-0 lg:grid lg:grid-rows-[16.5rem_repeat(7,auto)]"
          )}
          style={{
            gridTemplateColumns: `232fr ${shown.builds
              .map((_, index) => (index === shown.pick ? "392fr" : "360fr"))
              .join(" ")}`,
          }}
        >
          <h1 className="on-dark flex items-center text-balance px-5 pt-5.5 font-bold text-[2.125rem]/[1.08] tracking-[-0.03em] lg:max-w-52 lg:px-0 lg:pt-0 lg:pb-10 lg:text-[2.375rem]/[1.08]">
            {t("title")}
          </h1>
          <div
            aria-hidden="true"
            className="hidden text-muted-foreground lg:col-start-1 lg:row-[3/-1] lg:grid lg:grid-rows-subgrid"
          >
            {ROWS.map((row, index) => (
              <p className={cn(LINE, index === 0 && FIRST)} key={row}>
                {t(row)}
              </p>
            ))}
          </div>
          {shown.builds.map((build, index) => (
            <BuildColumn
              build={build}
              // biome-ignore lint/suspicious/noArrayIndexKey: always three, in this order.
              key={index}
              labels={Object.fromEntries(ROWS.map((row) => [row, t(row)]))}
              order={index}
              pick={index === shown.pick ? t("pick") : null}
              price={price(build)}
            />
          ))}
        </div>
        {open || call ? (
          <p className="border-border border-t px-5 pt-4.5 pb-5.5 text-muted-foreground lg:hidden">
            {t("offerMore")}
          </p>
        ) : null}
      </main>
      {call ? (
        <CallBar
          book={
            book &&
            `/proposals/book?change=${encodeURIComponent(call.bookingUid)}`
          }
          call={call}
          now={now}
          timeZone={timeZone}
        />
      ) : (
        <OfferBar
          book={book}
          endsAt={offerEndsAt.getTime()}
          now={now.getTime()}
          timeZone={timeZone}
        />
      )}
    </>
  );
};

const BuildColumn = ({
  build,
  labels,
  order,
  pick,
  price,
}: {
  readonly build: Build;
  readonly labels: Record<string, string>;
  readonly order: number;
  /** "Our pick", on the build we recommend. */
  readonly pick: string | null;
  readonly price: string;
}) => {
  const words = { ...build, price };
  const side = pick
    ? "bg-pick px-4.25 lg:pr-5 lg:pl-6 border-pick-line border-x-3"
    : "px-5 lg:pr-0 lg:pl-8";
  return (
    <article
      aria-labelledby={`build-${order}`}
      className="lg:row-[1/-1] lg:grid lg:grid-rows-subgrid"
      data-am-icon-trigger=""
    >
      <div
        className={cn(
          "on-dark relative h-44 pt-7 pl-5 lg:h-auto lg:pt-9.5",
          pick ? "h-51.5 lg:pl-6.75" : "lg:pl-8"
        )}
      >
        <BuildIcon
          className="max-lg:[--scale:0.56]! max-lg:[--size:7rem]! max-lg:[&>svg]:size-28"
          name={build.icon}
          order={order}
          size={148}
        />
        {pick ? (
          <p className="absolute inset-x-0 bottom-0 overflow-hidden font-bold text-[1.1875rem] tracking-[-0.01em] lg:text-[1.25rem]">
            <span className="flex h-10.5 items-center bg-pick-line px-5 text-primary-foreground motion-safe:animate-tag lg:h-11 lg:px-6.75">
              {pick}
            </span>
          </p>
        ) : null}
      </div>
      <h2
        className={cn(
          side,
          "pt-4.5 font-bold text-[1.75rem]/[1.15] tracking-[-0.03em] [overflow-wrap:anywhere] lg:pb-2 lg:text-[2rem]/[1.15]"
        )}
        id={`build-${order}`}
      >
        {build.name}
      </h2>
      <dl
        className={cn(
          side,
          "pt-2 pb-3 lg:row-[3/-1] lg:grid lg:grid-rows-subgrid lg:px-0 lg:py-0",
          pick && "border-b-3"
        )}
      >
        {ROWS.map((row, index) => (
          <div
            className={cn(
              LINE,
              "grid grid-cols-[7.25rem_1fr] gap-x-3 not-last:border-b pt-2.5 pb-2.75 lg:block lg:border-b-0!",
              pick ? "lg:pr-5 lg:pl-6" : "lg:pl-8",
              index === 0 && FIRST
            )}
            key={row}
          >
            <dt className="text-muted-foreground lg:sr-only">{labels[row]}</dt>
            <dd
              className={cn(
                "text-pretty [overflow-wrap:anywhere]",
                index === 0 && "lg:text-balance"
              )}
            >
              {words[row]}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
};
