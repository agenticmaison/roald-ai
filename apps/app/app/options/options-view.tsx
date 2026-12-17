"use client";

import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import {
  RadioGroup,
  RadioGroupCard,
} from "@repo/design-system/components/ui/radio-group";
import { type FormatLocale, formatHkd } from "@repo/scope/format";
import type { OptionsPageData, OptionView } from "@repo/synthesis/view";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";

// Options and scope share one page. The list is a radio group (arrow keys
// move the selection); the selected option's scope shows beside it on
// desktop and below it on a phone. Vermilion marks Roald's pick and the
// action waiting on the user.

interface OptionsViewProperties {
  readonly data: OptionsPageData;
}

const useMoney = () => {
  const locale = useLocale() as FormatLocale;
  return (amount: number) => formatHkd(amount, locale);
};

const Prices = ({
  launchOffer,
  option,
}: {
  readonly launchOffer: boolean;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  return (
    <span className="flex flex-wrap gap-x-8 gap-y-2">
      <span className="flex flex-col gap-0.5">
        <span className="label-caps text-muted-foreground">
          {t("buildPrice")}
        </span>
        {launchOffer ? (
          <span className="flex items-baseline gap-2 tabular-nums">
            <s className="text-muted-foreground" data-testid="original-price">
              <span className="sr-only">{t("originalPrice")} </span>
              {money(option.originalPrice)}
            </s>
            <span className="font-semibold text-lg" data-testid="launch-price">
              <span className="sr-only">{t("launchPrice")} </span>
              {money(option.launchPrice)}
            </span>
          </span>
        ) : (
          <span
            className="font-semibold text-lg tabular-nums"
            data-testid="original-price"
          >
            {money(option.originalPrice)}
          </span>
        )}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="label-caps text-muted-foreground">
          {t("monthlyFee")}
        </span>
        <span className="text-lg tabular-nums" data-testid="monthly-fee">
          {t("perMonth", { amount: money(option.monthlyFeeIntroductory) })}
        </span>
      </span>
    </span>
  );
};

const Section = ({
  children,
  title,
}: {
  readonly children: ReactNode;
  readonly title: string;
}) => (
  <section className="flex flex-col gap-2 border-border border-t pt-4">
    <h3 className="label-caps">{title}</h3>
    {children}
  </section>
);

const formatDate = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "zh-Hant" ? "zh-Hant-HK" : "en-HK", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

const Scope = ({
  launchOffer,
  option,
}: {
  readonly launchOffer: boolean;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const locale = useLocale();
  const money = useMoney();
  const { scope } = option;
  return (
    <article
      aria-label={t("scopeLabel")}
      className="flex flex-col gap-5"
      data-testid="scope"
    >
      <div className="flex flex-col gap-2">
        {option.isPick ? (
          <span className="label-caps text-accent">{t("pick")}</span>
        ) : null}
        <DisplayHeading as="h2" size="section">
          {option.name}
        </DisplayHeading>
      </div>
      {option.isPick && option.pickReason ? (
        <div className="flex flex-col gap-1 border-accent border-l-4 pl-4">
          <span className="label-caps">{t("whyPick")}</span>
          <p>{option.pickReason}</p>
        </div>
      ) : null}
      <Prices launchOffer={launchOffer} option={option} />
      <p className="text-muted-foreground text-sm">
        {t("monthlyLater", {
          amount: money(option.monthlyFeeIntroductory),
          standard: money(option.monthlyFeeStandard),
        })}
      </p>
      <Section title={t("whatItDoes")}>
        <p>{scope.whatItDoes}</p>
      </Section>
      <Section title={t("whatItChanges")}>
        <p>{scope.whatItChanges}</p>
      </Section>
      <Section title={t("checks")}>
        <ol className="flex list-decimal flex-col gap-2 pl-5">
          {scope.checks.map((check) => (
            <li key={check.description}>
              <p>{check.description}</p>
              <p className="text-muted-foreground text-sm">
                {t("assumes", { assumption: check.assumption })}
              </p>
            </li>
          ))}
        </ol>
      </Section>
      <Section title={t("connections")}>
        {scope.pricingInputs.connections.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {scope.pricingInputs.connections.map((connection) => (
              <li key={connection.system}>
                {t("connection", {
                  system: connection.system,
                  method: connection.method,
                  planTier: connection.planTier,
                })}
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("noConnections")}</p>
        )}
      </Section>
      <Section title={t("delivery")}>
        <p>
          {t("deliveryDate", { date: formatDate(scope.deliveryDate, locale) })}
        </p>
        <p className="text-muted-foreground">
          {t("trialDays", {
            days: scope.trial.days,
            reason: scope.trial.reason,
          })}
        </p>
      </Section>
      <Section title={t("files")}>
        <ul className="flex flex-col gap-1">
          {scope.sampleFiles.map((file) => (
            <li key={file.name}>
              <span className="font-medium">{file.name}</span>
              <span className="text-muted-foreground">
                {" "}
                · {file.description}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t("wontDo")}>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {scope.wontDo.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Section>
    </article>
  );
};

const Choose = ({
  choice,
  contactEmail,
  depositHkd,
  onChosen,
  option,
}: {
  readonly choice: OptionsPageData["choice"];
  readonly contactEmail: string;
  readonly depositHkd: number;
  readonly onChosen: (optionId: string) => void;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  if (choice?.locked) {
    return (
      <p className="border-2 border-foreground p-4">
        {t("locked", { email: contactEmail })}
      </p>
    );
  }
  if (choice?.optionId === option.id) {
    return (
      <section
        aria-live="polite"
        className="flex flex-col gap-2 border-2 border-foreground p-4"
        data-testid="choice-confirmation"
      >
        <p className="font-medium">
          {t("confirmTitle", { name: option.name })}
        </p>
        <p>{t("confirmBody", { deposit: money(depositHkd) })}</p>
        <p className="text-muted-foreground">{t("confirmChange")}</p>
        <p className="text-muted-foreground">
          {t("confirmContact", { email: contactEmail })}
        </p>
      </section>
    );
  }

  const choose = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/options/choose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId: option.id }),
      });
      if (response.ok) {
        onChosen(option.id);
        setSaving(false);
        return;
      }
    } catch {
      // Shown below.
    }
    setSaving(false);
    setFailed(true);
  };

  return (
    <section className="flex flex-col gap-3 border-accent border-l-4 pl-4">
      <Button
        className="self-start"
        disabled={saving}
        onClick={choose}
        size="lg"
        type="button"
      >
        {saving ? t("choosing") : t(choice ? "chooseInstead" : "choose")}
      </Button>
      {failed ? <p role="alert">{t("chooseError")}</p> : null}
    </section>
  );
};

const NotRight = ({ data }: { readonly data: OptionsPageData }) => {
  const t = useTranslations("app.options");
  if (!data.rounds.canAsk) {
    return (
      <section className="flex flex-col gap-2" data-testid="no-rounds">
        <p className="font-medium">{t("noRoundsTitle")}</p>
        <p className="text-muted-foreground">
          {t("noRoundsBody", { email: data.contactEmail })}
        </p>
      </section>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Button asChild className="self-start" variant="outline">
        <Link href="/options/rescope">{t("notRight")}</Link>
      </Button>
      <span className="text-muted-foreground text-sm">
        {t("roundsLeft", { left: data.rounds.free - data.rounds.used })}
      </span>
    </div>
  );
};

/**
 * A rescoping round: what carried over, and when Roald found nothing
 * workable for part of the request, why, in plain words.
 */
const Rescope = ({ data }: { readonly data: OptionsPageData }) => {
  const t = useTranslations("app.options");
  const { rescope } = data;
  if (!rescope) {
    return null;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="rescope-summary">
      {rescope.kept > 0 ? (
        <p className="max-w-prose">
          {t("rescopeIntro", {
            kept: rescope.kept,
            round: rescope.fromRound,
            replaced: rescope.replaced,
          })}
        </p>
      ) : null}
      {rescope.unfilled > 0 ? (
        <section
          className="flex max-w-prose flex-col gap-2 border-2 border-foreground p-4"
          data-testid="rescope-note"
        >
          <p className="font-medium">{t("notFoundTitle")}</p>
          {rescope.note ? <p>{rescope.note}</p> : null}
          {data.options.length < 3 ? (
            <p className="text-muted-foreground">
              {t("fewer", { count: data.options.length })}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
};

export const OptionsView = ({ data }: OptionsViewProperties) => {
  const t = useTranslations("app.options");
  const pick = data.options.find((o) => o.isPick) ?? data.options[0];
  const [selectedId, setSelectedId] = useState(pick?.id ?? "");
  const [choice, setChoice] = useState(data.choice);
  const selected =
    data.options.find((o) => o.id === selectedId) ?? data.options[0];
  if (!selected) {
    // A rescoping round where nothing was workable: say why, and let the
    // user tell Roald more.
    return (
      <div className="flex flex-col gap-8">
        <Rescope data={data} />
        <NotRight data={data} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <Rescope data={data} />
      <div className="grid grid-cols-1 gap-x-12 gap-y-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:grid-rows-[auto_1fr]">
        <div className="flex flex-col gap-3 md:col-start-1 md:row-start-1">
          <span className="label-caps" id="options-label">
            {t("listLabel")}
          </span>
          <RadioGroup
            aria-labelledby="options-label"
            className="flex flex-col gap-0"
            data-testid="options"
            onValueChange={setSelectedId}
            value={selected.id}
          >
            {data.options.map((option) => {
              const isSelected = option.id === selected.id;
              return (
                <RadioGroupCard
                  aria-describedby={`option-${option.id}-details`}
                  aria-labelledby={`option-${option.id}-name`}
                  className={`cursor-pointer border-t-2 p-4 ${
                    isSelected
                      ? "border-foreground bg-muted"
                      : "border-border hover:bg-muted/50"
                  }`}
                  data-pick={option.isPick ? "true" : undefined}
                  data-selected={isSelected ? "true" : undefined}
                  data-testid="option"
                  key={option.id}
                  // Selection follows keyboard focus, as radios do. (Radix
                  // skips this on the first arrow key after a mouse click.)
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible")) {
                      setSelectedId(option.id);
                    }
                  }}
                  value={option.id}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span
                        className="font-semibold text-lg"
                        id={`option-${option.id}-name`}
                      >
                        {option.name}
                      </span>
                      {choice?.optionId === option.id ? (
                        <span className="label-caps">{t("chosenTag")}</span>
                      ) : null}
                    </span>
                    {data.rescope ? (
                      <span
                        className="label-caps text-muted-foreground"
                        data-testid="option-origin"
                      >
                        {option.carried
                          ? t("keptTag", { round: data.rescope.fromRound })
                          : t("newTag")}
                      </span>
                    ) : null}
                    <span
                      className="flex flex-col gap-2"
                      id={`option-${option.id}-details`}
                    >
                      {option.isPick ? (
                        <span className="label-caps text-accent">
                          {t("pick")}
                        </span>
                      ) : null}
                      <Prices launchOffer={data.launchOffer} option={option} />
                    </span>
                  </span>
                </RadioGroupCard>
              );
            })}
          </RadioGroup>
          {data.launchOffer ? (
            <p className="text-muted-foreground text-sm">{t("launchNote")}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-6 md:col-start-2 md:row-span-2 md:row-start-1">
          <Scope launchOffer={data.launchOffer} option={selected} />
          <Choose
            choice={choice}
            contactEmail={data.contactEmail}
            depositHkd={data.depositHkd}
            onChosen={(optionId) => setChoice({ optionId, locked: false })}
            option={selected}
          />
        </div>
        <div className="md:col-start-1 md:row-start-2 md:self-start">
          <NotRight data={data} />
        </div>
      </div>
    </div>
  );
};
