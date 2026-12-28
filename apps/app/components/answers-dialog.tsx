"use client";

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@repo/design-system/components/ui/dialog";
import { cn } from "@repo/design-system/lib/utils";
import { useTranslations } from "next-intl";
import { TEXT_LINK } from "@/components/auth-shell";
import type { GivenAnswer } from "@/lib/answers";

/** A link that opens what someone has answered so far. */
export const AnswersDialog = ({
  answers,
  className,
  invert = false,
  label,
}: {
  readonly answers: readonly GivenAnswer[];
  readonly className?: string;
  /** Opened from a page in the other mode's colours. */
  readonly invert?: boolean;
  readonly label: string;
}) => {
  const t = useTranslations("app.interview");
  return (
    <Dialog>
      <DialogTrigger className={cn(TEXT_LINK, className)}>
        {label}
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className={cn(
          "max-lg:translate-none max-h-[min(48rem,90dvh)] max-w-full grid-rows-[auto_minmax(0,1fr)] gap-0 p-0 pt-0 max-lg:top-auto max-lg:bottom-0 max-lg:left-0 sm:max-w-full lg:max-h-[min(45rem,90dvh)] lg:max-w-230 [&>[data-slot=dialog-close]]:top-4 [&>[data-slot=dialog-close]]:right-2.5 lg:[&>[data-slot=dialog-close]]:top-7 lg:[&>[data-slot=dialog-close]]:right-8 [&>[data-slot=dialog-close]_svg]:size-6",
          invert && "swap-mode"
        )}
      >
        <DialogTitle className="border-border border-b px-5 py-5.5 pr-16 font-bold text-[1.625rem]/[1.2] tracking-[-0.03em] lg:px-12 lg:py-8 lg:text-[2rem]">
          {t("answers")}
        </DialogTitle>
        {/* Focusable, so the arrow keys scroll it. */}
        <ol
          className="overflow-y-auto px-5 lg:px-12"
          data-testid="answers"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region has to take focus
          tabIndex={0}
        >
          {answers.map(({ answer, id, question }) => (
            <li
              className="flex flex-col gap-1.5 border-border not-first:border-t py-5.5 lg:gap-3 lg:py-7"
              key={id}
            >
              <p className="whitespace-pre-wrap text-muted-foreground">
                {question}
              </p>
              <p className="whitespace-pre-wrap text-[1.1875rem] lg:text-lg">
                {answer}
              </p>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
};
