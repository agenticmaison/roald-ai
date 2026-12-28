import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps } from "react";

const sizes = {
  // A section inside a page.
  section: "text-3xl sm:text-4xl",
  // The page title.
  page: "text-5xl sm:text-6xl md:text-7xl",
  // The one oversized figure on a screen, such as a price.
  figure: "text-7xl tabular-nums sm:text-8xl md:text-9xl",
} as const;

type DisplayHeadingProperties = ComponentProps<"h1"> & {
  readonly as?: "h1" | "h2" | "h3" | "p" | "div";
  readonly size?: keyof typeof sizes;
};

// Anton in capitals, for page titles, the one oversized figure and empty states.
export const DisplayHeading = ({
  as: Component = "h1",
  size = "page",
  className,
  ...properties
}: DisplayHeadingProperties) => (
  <Component
    className={cn(
      "text-balance font-display uppercase leading-[0.95] tracking-normal",
      sizes[size],
      className
    )}
    data-slot="display-heading"
    {...properties}
  />
);
