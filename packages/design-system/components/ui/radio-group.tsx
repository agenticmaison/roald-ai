"use client"

import * as React from "react"
import { RadioGroup as RadioGroupPrimitive } from "radix-ui"

import { cn } from "@repo/design-system/lib/utils"

function RadioGroup({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn("grid gap-3", className)}
      {...props}
    />
  )
}

// Square like everything else; the selected state is a filled inner square,
// where a checkbox shows a tick. 20px with an invisible 44px hit area.
function RadioGroupItem({
  className,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        "relative aspect-square size-5 shrink-0 border border-input bg-background transition-colors after:absolute after:-inset-3 hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-accent data-[state=checked]:border-foreground",
        className
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex size-full items-center justify-center"
      >
        <span className="block size-2.5 bg-foreground" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  )
}

// A whole card as one radio: the card is the control, so a click anywhere
// on it selects it and keeps focus there for the arrow keys. The square
// indicator sits at the top left.
function RadioGroupCard({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-card"
      className={cn(
        "group/radio-card flex w-full items-start gap-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="mt-1 flex size-5 shrink-0 items-center justify-center border border-input bg-background group-hover/radio-card:border-foreground group-data-[state=checked]/radio-card:border-foreground"
      >
        <RadioGroupPrimitive.Indicator className="block size-2.5 bg-foreground" />
      </span>
      {children}
    </RadioGroupPrimitive.Item>
  )
}

export { RadioGroup, RadioGroupCard, RadioGroupItem }
