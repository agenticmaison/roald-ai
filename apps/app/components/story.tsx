import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";
import { PAGE_WIDTH } from "@/components/page";

interface StoryProperties {
  /** What sits under the numbered list. */
  readonly children?: ReactNode;
  readonly lead: ReactNode;
  /** The numbered list, as `StoryItem`s. */
  readonly list: ReactNode;
  readonly ring: ReactNode;
  readonly title: string;
}

/** A page that says what happens next, in the other mode's colours. */
export const Story = ({
  children,
  lead,
  list,
  ring,
  title,
}: StoryProperties) => (
  <div className={cn(PAGE_WIDTH, "pt-7 pb-10 lg:pt-11")}>
    {/* The wording says where the line breaks on a wide screen, where the rest
        starts at the same height under one line or two. */}
    <DisplayHeading className="lg:min-h-[2lh] lg:whitespace-pre-line">
      {title}
    </DisplayHeading>
    <div className="mt-5 flex justify-between gap-16 lg:mt-21">
      <div className="flex w-full max-w-246 flex-col">
        <p className="max-w-[26em] text-pretty text-[1.1875rem] lg:max-w-230 lg:text-balance lg:text-lg">
          {lead}
        </p>
        <ol
          aria-live="polite"
          className="mt-6 border-border border-t text-[1.0625rem] lg:mt-7 lg:text-[1.25rem]"
        >
          {list}
        </ol>
        {children}
      </div>
      <div className="mt-27 hidden shrink-0 lg:block">{ring}</div>
    </div>
  </div>
);

export const StoryItem = ({
  children,
  className,
  number,
  status,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly number: number;
  readonly status?: ReactNode;
}) => (
  <li
    className={cn(
      "relative grid min-h-16.5 grid-cols-[1.875rem_1fr_auto] items-center gap-x-1 text-balance border-border border-b py-2 lg:min-h-17 lg:grid-cols-[3.25rem_1fr_auto]",
      className
    )}
  >
    <b className="font-bold">{number}</b>
    <span>{children}</span>
    {status}
  </li>
);
