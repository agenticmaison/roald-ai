import { SealLetters } from "@repo/design-system/components/am-seal";
import { cn } from "@repo/design-system/lib/utils";
import type { Messages } from "@repo/internationalization";
import type { ReactNode } from "react";
import { LOGO_RETURNS } from "@/lib/house/timing";
import { SECTION_TITLE } from "./type";

const RING_PLACE = "sticky top-(--ring-top) size-(--ring-size)";

/** The logo. Its ring is one joined line that fills up with brass. */
const ProgressRing = ({
  className,
  name,
}: {
  readonly className?: string;
  readonly name?: string;
}) => (
  <svg
    aria-hidden="true"
    className={cn(RING_PLACE, className)}
    data-house={name}
    viewBox="-1250 -1250 2500 2500"
  >
    <g fill="none" strokeWidth="137.5">
      <circle r="1181.2" stroke="currentColor" />
      <circle
        className="[stroke-dasharray:1_2] [stroke-dashoffset:var(--unfilled,1)]"
        pathLength="1"
        r="1181.2"
        stroke="var(--primary)"
        transform="rotate(-90)"
      />
    </g>
    <SealLetters />
  </svg>
);

/**
 * With the live model, its logo stops where this one is, and this one stays
 * beside the steps while they scroll past.
 */
export const PinnedRing = () => (
  <div
    className="pointer-events-none absolute bottom-32 left-(--gutter) z-2 wide:moving:block hidden"
    style={{ top: `calc(var(--view) * ${LOGO_RETURNS})` }}
  >
    <ProgressRing
      className="opacity-0 settled:opacity-100"
      name="pinned-ring"
    />
  </div>
);

const Interview = ({
  answer,
  question,
}: {
  readonly answer: string;
  readonly question: string;
}) => (
  <div className="mt-6.5 max-w-[600px]">
    <p className="font-medium text-[1.375rem]/[1.25] wide:text-[1.625rem]/[1.25] zh:leading-[1.5] tracking-[-0.015em] zh:tracking-normal">
      {question}
    </p>
    <p className="mt-4 border-2 border-input px-5.5 pt-4.5 pb-10">{answer}</p>
  </div>
);

const Proposals = ({
  builds,
  pick,
}: {
  readonly builds: readonly { short: string; title: string }[];
  readonly pick: string;
}) => (
  <ul className="mt-6.5 grid max-w-[600px] gap-px border border-track bg-track">
    {builds.map(({ short, title }, i) => (
      <li
        className={cn(
          "relative grid wide:grid-cols-[200px_1fr] items-baseline gap-x-4 gap-y-1 bg-card px-4.5 wide:px-5.5 py-3.5 wide:py-4",
          i === 0 &&
            "z-1 bg-pick pt-11.5 wide:pt-12.5 outline-2 outline-primary -outline-offset-1"
        )}
        key={title}
      >
        <b className="text-[1.375rem]/[1.42] tracking-[-0.02em] zh:tracking-normal">
          {title}
        </b>
        <span className="huge:text-[1.25rem]/[1.42] text-[1.125rem]/[1.42] text-muted-foreground zh:leading-[1.6]">
          {short}
        </span>
        {i === 0 ? (
          <span className="absolute top-0 left-0 bg-primary px-4.5 wide:px-5.5 py-1 wide:py-1.25 font-bold text-[1.0625rem]/[1.42] text-primary-foreground">
            {pick}
          </span>
        ) : null}
      </li>
    ))}
  </ul>
);

export const Steps = ({
  words: { examples, steps },
}: {
  readonly words: Messages["web"];
}) => {
  const { account, call, interview, pilot, proposals } = steps;
  const list: readonly {
    body: string;
    title: string;
    picture?: ReactNode;
  }[] = [
    account,
    { ...interview, picture: <Interview {...interview} /> },
    {
      ...proposals,
      picture: (
        <Proposals
          builds={[examples.sales, examples.quote, examples.brain]}
          pick={proposals.pick}
        />
      ),
    },
    call,
    pilot,
  ];

  return (
    <section
      className="relative z-1 wide:grid scroll-mt-(--navbar-height) wide:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] wide:gap-x-[8vw] border-track border-t bg-background px-(--gutter) pt-16 wide:pt-26 pb-10 wide:pb-32"
      data-house="steps"
      id="steps"
    >
      <div className="moving:invisible wide:block hidden">
        <ProgressRing />
      </div>
      <div>
        <h2
          className={cn(SECTION_TITLE, "wide:mb-14 max-w-[9em] zh:break-keep")}
        >
          {steps.title}
        </h2>
        <ol className="mt-9 wide:mt-0">
          {list.map(({ body, picture, title }, i) => (
            <li
              className="border-track border-t pt-7 wide:pt-8.5 pb-8 wide:pb-11 wide:first:border-t-0 wide:first:pt-1.5"
              data-house="step"
              key={title}
            >
              <h3 className="grid grid-cols-[1.3em_1fr] wide:grid-cols-[3.0625rem_1fr] text-balance font-bold text-[1.8125rem]/[1.1] wide:text-[2.25rem]/[1.1] zh:leading-[1.3] tracking-[-0.028em] zh:tracking-normal">
                <span>{i + 1}</span>
                <span>{title}</span>
              </h3>
              <div className="wide:ml-12.25">
                <p className="mt-3 max-w-[29em] text-muted-foreground">
                  {body}
                </p>
                {picture}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};
