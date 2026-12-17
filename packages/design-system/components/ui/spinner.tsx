import { Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"

import { cn } from "@repo/design-system/lib/utils"

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  const t = useTranslations("ui")

  return (
    <Loader2Icon
      role="status"
      aria-label={t("loading")}
      className={cn("size-5 animate-spin", className)}
      {...props}
    />
  )
}

export { Spinner }
