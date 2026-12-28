import * as React from "react"

import { cn } from "@repo/design-system/lib/utils"

// The brass outline and the bar on the left that shows which field is active,
// shared with the text area and the select.
const fieldStyles =
  "w-full min-w-0 border-2 border-input bg-transparent px-4 text-[1.1875rem] text-foreground outline-none focus-visible:shadow-[inset_6px_0_0_var(--input)] disabled:cursor-not-allowed disabled:opacity-50 lg:px-5 lg:text-lg lg:focus-visible:shadow-[inset_8px_0_0_var(--input)]"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(fieldStyles, "h-15 lg:h-17", className)}
      {...props}
    />
  )
}

export { fieldStyles, Input }
