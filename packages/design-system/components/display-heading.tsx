import { cn } from "@repo/design-system/lib/utils";
import type { ComponentProps } from "react";

const sizes = {
  // A section inside a page.
  section: "text-[1.625rem]/[1.2] tracking-[-0.03em] lg:text-[2rem]",
  // The page title: 41px on a phone, 82px on a 1440px screen.
  page: "text-[clamp(2.5625rem,5.7vw,5.125rem)]/[1.06] tracking-[-0.04em] lg:leading-[1.02] lg:tracking-[-0.045em]",
} as const;

type DisplayHeadingProperties = ComponentProps<"h1"> & {
  readonly as?: "h1" | "h2" | "h3" | "p" | "div";
  readonly size?: keyof typeof sizes;
};

export const DisplayHeading = ({
  as: Component = "h1",
  size = "page",
  className,
  ...properties
}: DisplayHeadingProperties) => (
  <Component
    className={cn("text-balance font-[650]", sizes[size], className)}
    data-slot="display-heading"
    {...properties}
  />
);
