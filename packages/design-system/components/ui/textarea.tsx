import * as React from "react"

import { fieldStyles } from "@repo/design-system/components/ui/input"
import { cn } from "@repo/design-system/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        fieldStyles,
        "field-sizing-content flex min-h-28 resize-none py-3.5 lg:py-4",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
