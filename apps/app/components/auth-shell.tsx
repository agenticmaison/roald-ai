import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";

interface AuthShellProperties {
  readonly children: ReactNode;
  /** The other mode's colours, for "check your email" and links that stopped working. */
  readonly invert?: boolean;
  readonly lead?: string;
  readonly title: string;
}

// The frame for the account pages: the title on the left half and the form on
// the panel to its right. On a phone they stack, with the lead line on top.
export const AuthShell = ({
  children,
  invert = false,
  lead,
  title,
}: AuthShellProperties) => (
  <main
    className={cn(
      "flex flex-1 flex-col lg:grid lg:grid-cols-2",
      invert && "swap-mode"
    )}
  >
    {/* Lines up with the seal, also on screens wider than the page width. */}
    <div
      className={cn(
        "flex flex-col-reverse justify-end gap-2 px-5 pt-5 lg:flex-col lg:justify-start lg:gap-6.5 lg:pt-11.5 lg:pr-8 lg:pl-[max(3rem,calc(50vw-42rem))]",
        // A pause or an ending says what happened first, also on a phone.
        invert && "flex-col justify-start gap-4 pt-7"
      )}
    >
      <DisplayHeading className="break-words">{title}</DisplayHeading>
      {lead ? (
        <p
          className={cn(
            "max-w-120 text-pretty text-muted-foreground lg:text-lg",
            invert && "max-lg:text-foreground"
          )}
        >
          {lead}
        </p>
      ) : null}
    </div>
    <div
      className={cn(
        "px-5 pt-7.5 pb-16 lg:bg-card lg:px-[clamp(2rem,5.5vw,5rem)] lg:pt-14",
        invert && "pt-5"
      )}
    >
      <div className="flex w-full max-w-140 flex-col">{children}</div>
    </div>
  </main>
);

/** The spacing between the fields of a form in the shell. */
export const FORM = "flex flex-col gap-5.5 lg:gap-6.5";

/** The underlined links beside a form. */
export const TEXT_LINK =
  "inline-flex min-h-11 items-center underline decoration-1 underline-offset-6 hover:decoration-2";
