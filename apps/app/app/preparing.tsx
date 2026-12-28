"use client";

import { cn } from "@repo/design-system/lib/utils";
import type { PreparationStep } from "@repo/interview/types";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { StartInterviewForm } from "@/app/start-interview-form";
import { ProgressRing } from "@/components/progress-ring";
import { Story, StoryItem } from "@/components/story";

const REFRESH_MS = 3000;
const STEPS: readonly PreparationStep[] = ["reading", "searching", "writing"];

interface PreparingProperties {
  readonly hasWebsite: boolean;
  /** What is being done now, or null when the questions are ready. */
  readonly step: PreparationStep | null;
}

/** The wait for the first questions, and the button once they are ready. */
export const Preparing = ({ hasWebsite, step }: PreparingProperties) => {
  const t = useTranslations("app.preparing");
  const router = useRouter();
  const ready = step === null;
  const done = ready ? STEPS.length : STEPS.indexOf(step);

  useEffect(() => {
    if (ready) {
      return;
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [ready, router]);

  const ring = {
    label: t("ring", { done }),
    lit: (done / STEPS.length) * 100,
    turning: !ready,
  };
  const status = (index: number) => {
    if (index < done) {
      return t("done");
    }
    return index === done ? t("now") : t("next");
  };

  return (
    <Story
      lead={t("lead")}
      list={STEPS.map((item, index) => (
        <StoryItem
          className={cn(
            // The line that fills under a finished step.
            "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[3px] after:origin-left after:bg-foreground after:transition-transform after:duration-500",
            index >= done && "after:scale-x-0",
            index === done && "font-bold",
            index > done && "text-muted-foreground"
          )}
          key={item}
          number={index + 1}
          status={<span>{status(index)}</span>}
        >
          {t(item === "reading" && !hasWebsite ? "readingAbout" : item)}
        </StoryItem>
      ))}
      ring={<ProgressRing {...ring} className="size-74" />}
      title={t("title")}
    >
      {ready ? (
        <StartInterviewForm />
      ) : (
        <ProgressRing {...ring} className="mt-6 size-7.5 lg:hidden" small />
      )}
    </Story>
  );
};
