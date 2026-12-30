import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";

/**
 * The one page width in apps/app. The navbar and every page's content sit in
 * it, so the seal, the controls and the content share the same left and right
 * edges on every page: 48px from the edge of a 1440px screen, 20px on a phone.
 */
export const PAGE_WIDTH = "mx-auto w-full max-w-[90rem] px-5 lg:px-12";

// Reading and form columns sit at the left edge of the page width.
const COLUMNS = {
  full: "",
  text: "max-w-4xl",
} as const;

interface PageProperties {
  readonly children: ReactNode;
  /** Gaps and padding for the column. */
  readonly className?: string;
  /** How wide the content column is: the full page width or a reading column. */
  readonly column?: keyof typeof COLUMNS;
  /** The other mode's colours, for a page that marks a pause or an ending. */
  readonly invert?: boolean;
}

export const Page = ({
  children,
  className,
  column = "full",
  invert = false,
}: PageProperties) => (
  <main className={cn("flex-1", invert && "swap-mode")}>
    <div className={PAGE_WIDTH}>
      <div className={cn("flex w-full flex-col", COLUMNS[column], className)}>
        {children}
      </div>
    </div>
  </main>
);
