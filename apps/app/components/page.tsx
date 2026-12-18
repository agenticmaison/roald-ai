import { cn } from "@repo/design-system/lib/utils";
import type { ReactNode } from "react";

/**
 * The one page width in apps/app, the same as the public site's. The header and every page's content sit
 * in it, so the wordmark, the language switch and the content share the
 * same left and right edges on every page.
 */
export const PAGE_WIDTH = "mx-auto w-full max-w-6xl px-5 sm:px-8";

// Reading and form columns sit at the left edge of the page width.
const COLUMNS = {
  full: "",
  text: "max-w-3xl",
  form: "max-w-md",
} as const;

interface PageProperties {
  readonly children: ReactNode;
  /** Gaps and padding for the column. */
  readonly className?: string;
  /** How wide the content column is: the full page width, a reading column or a form column. */
  readonly column?: keyof typeof COLUMNS;
}

export const Page = ({
  children,
  className,
  column = "full",
}: PageProperties) => (
  <main className={PAGE_WIDTH}>
    <div className={cn("flex w-full flex-col", COLUMNS[column], className)}>
      {children}
    </div>
  </main>
);
