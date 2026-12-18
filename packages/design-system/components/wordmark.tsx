import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

const sizes = {
  sm: "text-2xl",
  md: "text-4xl",
  lg: "text-6xl sm:text-7xl",
  xl: "text-7xl sm:text-8xl md:text-9xl",
} as const;

type WordmarkProperties = Omit<ComponentProps<"span">, "children"> & {
  readonly size?: keyof typeof sizes;
};

// The wordmark is live text in Anton, in ink. In the navbar it sits on orange.
export const Wordmark = ({
  size = "md",
  className,
  ...properties
}: WordmarkProperties) => {
  const t = useTranslations("common");

  return (
    <span
      className={cn(
        "inline-block font-display text-foreground uppercase leading-none",
        sizes[size],
        className
      )}
      data-slot="wordmark"
      translate="no"
      {...properties}
    >
      {t("wordmark")}
    </span>
  );
};
