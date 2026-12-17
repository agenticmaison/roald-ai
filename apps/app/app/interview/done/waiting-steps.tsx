"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { stepsFor } from "@repo/synthesis/steps";
import type { StatusView } from "@repo/synthesis/view";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

// Roald's steps with the current one marked, polling the status route. On
// completion it moves to the options page; on failure it says so.

const POLL_MS = 2000;

interface WaitingStepsProperties {
  readonly contactEmail: string;
  readonly initial: StatusView;
  readonly synthesisId: string;
}

type StepState = "done" | "current" | "next";

const STATE_LABEL = {
  done: "stepDone",
  current: "stepCurrent",
  next: "stepNext",
} as const;

const stateOf = (
  index: number,
  current: number,
  complete: boolean
): StepState => {
  if (complete || index < current) {
    return "done";
  }
  return index === current ? "current" : "next";
};

export const WaitingSteps = ({
  contactEmail,
  initial,
  synthesisId,
}: WaitingStepsProperties) => {
  const t = useTranslations("app.waiting");
  const router = useRouter();
  const [status, setStatus] = useState<StatusView>(initial);

  useEffect(() => {
    if (status.status === "complete" || status.status === "failed") {
      if (status.status === "complete") {
        router.push("/options");
      }
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/synthesis/status?id=${synthesisId}`,
          { cache: "no-store" }
        );
        if (response.ok) {
          setStatus((await response.json()) as StatusView);
          return;
        }
      } catch {
        // Try again on the next tick.
      }
      setStatus((current) => ({ ...current }));
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [router, status, synthesisId]);

  const complete = status.status === "complete";
  const failed = status.status === "failed";
  // A rescoping round reads the feedback instead of mapping again.
  const steps = stepsFor(status.round);
  const current = complete
    ? steps.length
    : Math.max(0, steps.indexOf(status.step));

  if (failed) {
    return (
      <section
        className="flex flex-col gap-3 border-2 border-foreground p-4"
        data-testid="synthesis-failed"
        role="alert"
      >
        <p className="font-medium">{t("failedTitle")}</p>
        <p className="text-muted-foreground">{t("failedBody")}</p>
        <p className="text-muted-foreground">
          {t("contact", { email: contactEmail })}
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <p className="max-w-prose text-lg">
        {status.round > 1 ? t("bodyRescope") : t("body")}
      </p>
      <section aria-label={t("stepsLabel")} className="flex flex-col gap-2">
        <span className="label-caps">{t("stepsLabel")}</span>
        <ol aria-live="polite" className="flex flex-col" data-testid="steps">
          {steps.map((step, index) => {
            const state = stateOf(index, current, complete);
            return (
              <li
                aria-current={state === "current" ? "step" : undefined}
                className="flex items-baseline justify-between gap-4 border-border border-t py-3"
                data-state={state}
                key={step}
              >
                <span
                  className={
                    state === "next"
                      ? "text-muted-foreground"
                      : "font-medium text-foreground"
                  }
                >
                  {t(`steps.${step}`)}
                </span>
                <span
                  className={
                    state === "current"
                      ? "label-caps text-accent"
                      : "label-caps text-muted-foreground"
                  }
                >
                  {t(STATE_LABEL[state])}
                </span>
              </li>
            );
          })}
        </ol>
      </section>
      {complete ? (
        <div aria-live="polite" className="flex flex-col gap-3">
          <p className="font-medium">{t("ready")}</p>
          <Button asChild className="self-start">
            <Link href="/options">{t("seeOptions")}</Link>
          </Button>
        </div>
      ) : (
        <p className="border-accent border-l-4 pl-4">{t("leave")}</p>
      )}
    </div>
  );
};
