import { cn } from "@repo/design-system/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot as SlotPrimitive } from "radix-ui";
import type * as React from "react";

// Marquee buttons: square, ink, never the accent. The primary (default) button
// is 48px tall; every other control is at least 44px.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border border-transparent font-medium text-base transition-colors disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-accent [&_svg:not([class*='size-'])]:size-5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/85",
        // Destructive actions don't rely on red (the accent is red-orange):
        // an ink outline, a plain verb, and a confirm step in the caller.
        destructive:
          "border-foreground bg-transparent text-foreground hover:bg-foreground hover:text-background",
        outline:
          "border-input bg-background text-foreground hover:border-foreground hover:bg-muted",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        ghost: "text-foreground hover:bg-muted",
        link: "h-auto px-0 text-foreground underline decoration-1 underline-offset-4 hover:decoration-2",
      },
      size: {
        default: "h-11 px-5",
        lg: "h-12 px-6",
        icon: "size-11",
        "icon-lg": "size-12",
      },
    },
    compoundVariants: [
      // The primary button is 48px by default.
      { variant: "default", size: "default", className: "h-12 px-6" },
      { variant: "link", size: ["default", "lg"], className: "h-auto px-0" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? SlotPrimitive.Slot : "button";

  return (
    <Comp
      className={cn(buttonVariants({ variant, size, className }))}
      data-slot="button"
      {...props}
    />
  );
}

export { Button, buttonVariants };
