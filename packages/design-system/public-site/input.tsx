import { cn } from "@repo/design-system/lib/utils";
import type * as React from "react";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-11 w-full min-w-0 border border-input bg-background px-3 py-2 text-base text-foreground transition-colors selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground hover:border-foreground focus-visible:border-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "file:inline-flex file:h-7 file:border-0 file:bg-transparent file:font-medium file:text-base file:text-foreground",
        "aria-invalid:border-accent",
        className
      )}
      data-slot="input"
      type={type}
      {...props}
    />
  );
}

export { Input };
