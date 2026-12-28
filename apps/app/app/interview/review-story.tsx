import { useTranslations } from "next-intl";
import { AnswersDialog } from "@/components/answers-dialog";
import { ProgressRing } from "@/components/progress-ring";
import { Story, StoryItem } from "@/components/story";
import type { GivenAnswer } from "@/lib/answers";

const STEPS = ["read", "email", "call"] as const;

/** Shown when the interview ends, and whenever they come back after that. */
export const ReviewStory = ({
  answers,
}: {
  readonly answers: readonly GivenAnswer[];
}) => {
  const t = useTranslations("app");
  return (
    <Story
      lead={t("reviewing.body")}
      list={STEPS.map((step, index) => (
        <StoryItem key={step} number={index + 1}>
          {t(`reviewing.steps.${step}`)}
        </StoryItem>
      ))}
      ring={
        <ProgressRing
          className="size-74"
          label={t("interview.topics", { covered: 5, total: 5 })}
          lit={100}
        />
      }
      title={t("reviewing.title")}
    >
      <div className="mt-3.5 flex flex-col items-start lg:mt-5 lg:flex-row lg:items-center lg:gap-8">
        <AnswersDialog
          answers={answers}
          className="shrink-0"
          invert
          label={t("reviewing.readBack")}
        />
        <p>{t("reviewing.saved")}</p>
      </div>
    </Story>
  );
};
