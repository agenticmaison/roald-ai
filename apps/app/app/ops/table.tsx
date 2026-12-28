import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps, ReactNode } from "react";

// The dashboard's two tables. They share their first columns, so what is
// under Used and under Status lines up.

const CELL = "border-border border-b align-middle leading-[1.35]";

/** For a computer. On a phone it scrolls sideways instead of squashing. */
export const DashboardTable = ({
  children,
  columns,
}: {
  readonly children: ReactNode;
  /** Widths out of 1344, the width of the design's table. */
  readonly columns: readonly number[];
}) => (
  <div className="@container mt-3.5 max-lg:overflow-x-auto">
    <table className="isolate w-full table-fixed border-collapse text-left max-lg:min-w-[56rem]">
      <colgroup>
        {columns.map((width, index) => (
          <col
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list.
            key={index}
            style={{ width: `${(width / 1344) * 100}%` }}
          />
        ))}
      </colgroup>
      {children}
    </table>
  </div>
);

export const HeadCell = ({
  className,
  ...properties
}: ComponentProps<"th">) => (
  <th
    className={cn(
      "border-foreground border-b-2 pb-2.5 font-medium text-muted-foreground",
      className
    )}
    scope="col"
    {...properties}
  />
);

export const NameCell = ({
  className,
  ...properties
}: ComponentProps<"th">) => (
  <th
    className={cn("h-19 pr-6 font-semibold text-[1.25rem]", CELL, className)}
    scope="row"
    {...properties}
  />
);

export const Cell = ({ className, ...properties }: ComponentProps<"td">) => (
  <td className={cn(CELL, className)} {...properties} />
);

/** The second, quieter line in a cell. */
export const Under = ({ children }: { readonly children: ReactNode }) => (
  <span className="block truncate font-medium text-[1.0625rem] text-muted-foreground">
    {children}
  </span>
);
