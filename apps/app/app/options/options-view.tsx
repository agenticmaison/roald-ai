"use client";

import { DisplayHeading } from "@repo/design-system/components/display-heading";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/design-system/components/ui/alert-dialog";
import { Button } from "@repo/design-system/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import { cn } from "@repo/design-system/lib/utils";
import { type FormatLocale, formatHkd } from "@repo/scope/format";
import type {
  ChoiceView,
  OptionsPageData,
  OptionView,
  StatusView,
} from "@repo/synthesis/view";
import { Info, MessageSquare, PanelRightClose } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { PAGE_WIDTH } from "@/components/page";
import { type ChatTurn, OptionsChatPanel } from "./options-chat";

// Proposals and scope share one page. A compact orientation strip above the
// grid sets payment and revision expectations upfront. Selecting a proposal
// opens a confirmation modal before generating the deposit invoice and
// navigating to /proposals/deposit.

const NONE_OPTION_ID = "none";
const POLL_MS = 2000;
const DESKTOP_MEDIA = "(min-width: 768px)";

interface ActiveRegeneration {
  id: string;
  round: number;
  status: StatusView["status"];
  step: StatusView["step"];
  targetOptionId: string;
}

interface OptionsViewProperties {
  readonly data: OptionsPageData;
  readonly heading: string;
}

const useMoney = () => {
  const locale = useLocale() as FormatLocale;
  return (amount: number) => formatHkd(amount, locale);
};

const formatDeliveryDate = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "zh-Hant" ? "zh-Hant-HK" : "en-HK", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

const InfoPopover = ({
  ariaLabel,
  body,
  heading,
  label,
  labelClassName,
  testId,
}: {
  readonly ariaLabel: string;
  readonly body: string;
  readonly heading?: string;
  readonly label: string;
  readonly labelClassName?: string;
  readonly testId?: string;
}) => (
  <Popover>
    <PopoverTrigger asChild>
      <button
        aria-label={ariaLabel}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 self-start text-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2",
          labelClassName
        )}
        data-testid={testId ? `${testId}-trigger` : undefined}
        type="button"
      >
        <span>{label}</span>
        <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      </button>
    </PopoverTrigger>
    <PopoverContent
      align="start"
      className="w-80 text-sm leading-relaxed"
      data-testid={testId ? `${testId}-popover` : undefined}
    >
      {heading ? (
        <p className="mb-1.5 text-muted-foreground text-sm">{heading}</p>
      ) : null}
      <p>{body}</p>
    </PopoverContent>
  </Popover>
);

const ProcessOrientationStrip = ({
  depositHkd,
  freeRounds,
}: {
  readonly depositHkd: number;
  readonly freeRounds: number;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const steps = [
    {
      num: "01",
      title: t("processSteps.reviewTitle"),
      body: t("processSteps.reviewBody", { rounds: freeRounds }),
    },
    {
      num: "02",
      title: t("processSteps.depositTitle", { deposit: money(depositHkd) }),
      body: t("processSteps.depositBody"),
    },
    {
      num: "03",
      title: t("processSteps.verifyTitle"),
      body: t("processSteps.verifyBody"),
    },
    {
      num: "04",
      title: t("processSteps.buildTitle"),
      body: t("processSteps.buildBody"),
    },
  ];
  return (
    <section
      aria-label={t("processLabel")}
      className="grid grid-cols-1 border border-border sm:grid-cols-2 lg:grid-cols-4"
      data-testid="process-orientation"
    >
      {steps.map((step, index) => (
        <div
          className={cn(
            "flex flex-col gap-1 px-4 py-3",
            index > 0 && "border-border border-t sm:border-t-0",
            index % 2 === 1 && "sm:border-l",
            index >= 2 && "sm:border-t lg:border-t-0",
            index > 0 && "lg:border-l"
          )}
          key={step.num}
        >
          <div className="flex items-baseline gap-2">
            <span className="font-bold text-foreground text-sm">
              {step.num}
            </span>
            <span className="font-semibold text-sm">{step.title}</span>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {step.body}
          </p>
        </div>
      ))}
    </section>
  );
};

const Prices = ({
  depositHkd,
  launchCustomerLimit,
  launchDiscountPercent,
  launchOffer,
  option,
}: {
  readonly depositHkd: number;
  readonly launchCustomerLimit: number;
  readonly launchDiscountPercent: number;
  readonly launchOffer: boolean;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const buildPrice = launchOffer ? option.launchPrice : option.originalPrice;
  const remainingBalance = Math.max(0, buildPrice - depositHkd);

  let monthlyLabel = t("perMonth", {
    amount: money(option.monthlyFeeStandard),
  });
  if (option.includedMonths > 0) {
    monthlyLabel = t("freeThenPerMonth", {
      months: option.includedMonths,
      amount: money(option.monthlyFeeIntroductory),
    });
  } else if (option.monthlyFeeIntroductory !== option.monthlyFeeStandard) {
    monthlyLabel = t("monthlyLater", {
      amount: money(option.monthlyFeeIntroductory),
      standard: money(option.monthlyFeeStandard),
    });
  }

  const launchBody =
    option.includedMonths > 0
      ? t("launchNote", {
          discount: launchDiscountPercent,
          limit: launchCustomerLimit,
          deposit: money(depositHkd),
          months: option.includedMonths,
        })
      : t("launchNoteNoFreeMonths", {
          discount: launchDiscountPercent,
          limit: launchCustomerLimit,
          deposit: money(depositHkd),
        });

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          {launchOffer ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <InfoPopover
                ariaLabel={t("launchOfferInfo")}
                body={launchBody}
                heading={t("launchOfferInfo")}
                label={t("buildPrice")}
                labelClassName="text-muted-foreground"
                testId="launch-offer"
              />
              <span className="font-bold text-foreground text-sm">
                {t("launchBadge", { discount: launchDiscountPercent })}
              </span>
            </div>
          ) : (
            <span className="text-muted-foreground text-sm">
              {t("buildPrice")}
            </span>
          )}
          {launchOffer ? (
            <span className="flex items-baseline gap-2">
              <s className="text-muted-foreground" data-testid="original-price">
                <span className="sr-only">{t("originalPrice")} </span>
                {money(option.originalPrice)}
              </s>
              <span
                className="font-semibold text-lg"
                data-testid="launch-price"
              >
                <span className="sr-only">{t("launchPrice")} </span>
                {money(option.launchPrice)}
              </span>
            </span>
          ) : (
            <span
              className="font-semibold text-lg"
              data-testid="original-price"
            >
              {money(option.originalPrice)}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-sm">
            {t("monthlyFee")}
          </span>
          <span className="text-lg" data-testid="monthly-fee">
            {monthlyLabel}
          </span>
        </div>
      </div>

      <div
        className="flex flex-col gap-0.5 border border-border bg-muted/40 px-4 py-3"
        data-testid="deposit-summary"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-bold text-foreground text-sm">
            {t("depositLabel")}
          </span>
          <span className="font-semibold text-lg">{money(depositHkd)}</span>
        </div>
        <p className="text-muted-foreground text-sm">
          {remainingBalance > 0
            ? t("depositNote", { balance: money(remainingBalance) })
            : t("depositNoteZeroBalance")}
        </p>
      </div>
    </div>
  );
};

const ScopePickBadge = ({ option }: { readonly option: OptionView }) => {
  const t = useTranslations("app.options");
  if (!option.isPick) {
    return null;
  }
  if (!option.pickReason) {
    return (
      <span className="font-bold text-foreground text-sm">{t("pick")}</span>
    );
  }
  return (
    <InfoPopover
      ariaLabel={t("whyPick")}
      body={option.pickReason}
      heading={t("whyPick")}
      label={t("pick")}
      labelClassName="font-bold text-foreground"
      testId="pick-reason"
    />
  );
};

const Scope = ({
  depositHkd,
  launchCustomerLimit,
  launchDiscountPercent,
  launchOffer,
  option,
}: {
  readonly depositHkd: number;
  readonly launchCustomerLimit: number;
  readonly launchDiscountPercent: number;
  readonly launchOffer: boolean;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const locale = useLocale();
  const { scope } = option;
  const { connections } = scope.pricingInputs;

  return (
    <article
      aria-label={t("scopeLabel")}
      className="flex flex-col gap-5"
      data-testid="scope"
    >
      <div className="flex flex-col gap-2">
        <ScopePickBadge option={option} />
        <DisplayHeading as="h2" size="section">
          {option.name}
        </DisplayHeading>
        <p className="text-foreground leading-relaxed">{scope.whatItDoes}</p>
      </div>

      {scope.whatItChanges ? (
        <section className="flex flex-col gap-2 border-border border-t pt-4">
          <h3 className="text-muted-foreground text-sm">
            {t("whatItChanges")}
          </h3>
          <p className="text-foreground leading-relaxed">
            {scope.whatItChanges}
          </p>
        </section>
      ) : null}

      <section
        className="flex flex-wrap gap-x-8 gap-y-3 border-border border-t pt-4 text-sm"
        data-testid="scope-meta"
      >
        <div className="flex flex-col gap-0.5">
          <span className="text-muted-foreground text-sm">
            {t("estimatedDelivery")}
          </span>
          <span className="text-foreground">
            {t("deliveryDate", {
              date: formatDeliveryDate(scope.deliveryDate, locale),
            })}{" "}
            · {t("trialShort", { days: scope.trial.days })}
          </span>
        </div>
        {connections.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            <span className="text-muted-foreground text-sm">
              {t("connections")}
            </span>
            <span className="text-foreground">
              {connections
                .map((connection) =>
                  t("connectionShort", {
                    system: connection.system,
                    planTier: connection.planTier,
                  })
                )
                .join(" · ")}
            </span>
          </div>
        ) : null}
      </section>

      <div className="border-border border-t pt-4">
        <Prices
          depositHkd={depositHkd}
          launchCustomerLimit={launchCustomerLimit}
          launchDiscountPercent={launchDiscountPercent}
          launchOffer={launchOffer}
          option={option}
        />
      </div>
    </article>
  );
};

const ChatToggleButton = ({
  chatOpen,
  onToggle,
  turnCount,
}: {
  readonly chatOpen: boolean;
  readonly onToggle: () => void;
  readonly turnCount: number;
}) => {
  const t = useTranslations("app.options");
  let label = t("chatButton");
  if (chatOpen) {
    label = t("chatMinimize");
  } else if (turnCount > 0) {
    label = t("chatResume", { count: turnCount });
  }
  return (
    <Button
      aria-expanded={chatOpen}
      onClick={onToggle}
      size="lg"
      type="button"
      variant="outline"
    >
      {chatOpen ? (
        <PanelRightClose aria-hidden="true" className="h-4 w-4" />
      ) : (
        <MessageSquare aria-hidden="true" className="h-4 w-4" />
      )}
      <span>{label}</span>
    </Button>
  );
};

const ChooseConfirmModal = ({
  buildPrice,
  depositHkd,
  failed,
  isSwitch,
  onConfirm,
  onOpenChange,
  open,
  optionName,
  saving,
}: {
  readonly buildPrice: number;
  readonly depositHkd: number;
  readonly failed: boolean;
  readonly isSwitch: boolean;
  readonly onConfirm: () => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly open: boolean;
  readonly optionName: string;
  readonly saving: boolean;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const balance = Math.max(0, buildPrice - depositHkd);

  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent data-testid="choose-confirm-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {isSwitch
              ? t("confirmModalSwitchTitle", { name: optionName })
              : t("confirmModalTitle", { name: optionName })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("confirmModalLead", { deposit: money(depositHkd) })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border border-border bg-muted/40 p-4 text-sm">
          <dt className="text-muted-foreground">
            {t("confirmModalBuildPrice")}
          </dt>
          <dd className="text-right">{money(buildPrice)}</dd>
          <dt className="font-semibold text-foreground">
            {t("confirmModalDepositNow")}
          </dt>
          <dd className="text-right font-bold font-semibold text-foreground">
            {money(depositHkd)}
          </dd>
          <dt className="text-muted-foreground">
            {t("confirmModalBalanceLater")}
          </dt>
          <dd className="text-right">{money(balance)}</dd>
        </dl>

        <ul className="flex list-disc flex-col gap-2 pl-5 text-foreground text-sm leading-relaxed">
          <li>{t("confirmModalStep1")}</li>
          <li>{t("confirmModalStep2", { deposit: money(depositHkd) })}</li>
          <li>{t("confirmModalStep3", { deposit: money(depositHkd) })}</li>
        </ul>

        {failed ? (
          <p className="text-sm" role="alert">
            {t("chooseError")}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>
            {t("confirmModalCancel")}
          </AlertDialogCancel>
          <Button disabled={saving} onClick={onConfirm} size="lg" type="button">
            {saving ? t("choosing") : t("confirmModalConfirm")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const ChosenOptionStatus = ({
  choice,
  contactEmail,
  depositHkd,
  optionName,
}: {
  readonly choice: ChoiceView;
  readonly contactEmail: string;
  readonly depositHkd: number;
  readonly optionName: string;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();

  let title = t("confirmTitle", { name: optionName });
  let body = t("chosenPendingBody", {
    ref: choice.invoiceNumber,
    deposit: money(depositHkd),
  });
  if (choice.paid) {
    title = t("depositPaidTitle", { name: optionName });
    body = t("depositPaidBody", {
      ref: choice.invoiceNumber,
      deposit: money(depositHkd),
    });
  } else if (choice.depositReported) {
    title = t("depositReportedTitle", { name: optionName });
    body = t("depositReportedBody", {
      ref: choice.invoiceNumber,
      deposit: money(depositHkd),
    });
  }

  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-3 border-2 border-foreground p-4"
      data-testid="choice-confirmation"
    >
      <div className="flex flex-col gap-1.5">
        <p className="font-semibold">{title}</p>
        <p className="text-foreground text-sm leading-relaxed">{body}</p>
        {choice.locked ? null : (
          <p className="text-muted-foreground text-sm">{t("confirmChange")}</p>
        )}
        <p className="text-muted-foreground text-sm">
          {t("confirmContact", { email: contactEmail })}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/proposals/deposit">{t("viewDepositInvoice")}</Link>
        </Button>
      </div>
    </section>
  );
};

const OptionActions = ({
  chatOpen,
  choice,
  contactEmail,
  depositHkd,
  disabled,
  launchOffer,
  onChosen,
  onToggleChat,
  option,
  turnCount,
}: {
  readonly chatOpen: boolean;
  readonly choice: ChoiceView | null;
  readonly contactEmail: string;
  readonly depositHkd: number;
  readonly disabled: boolean;
  readonly launchOffer: boolean;
  readonly onChosen: (choice: ChoiceView) => void;
  readonly onToggleChat: () => void;
  readonly option: OptionView;
  readonly turnCount: number;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const buildPrice = launchOffer ? option.launchPrice : option.originalPrice;

  const confirmChoose = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch("/api/options/choose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId: option.id }),
      });
      if (response.ok) {
        const body = (await response.json()) as {
          invoiceNumber?: string | null;
        };
        onChosen({
          optionId: option.id,
          locked: false,
          invoiceNumber: body.invoiceNumber ?? "",
          depositReported: false,
          paid: false,
        });
        setConfirmOpen(false);
        setSaving(false);
        router.push("/proposals/deposit");
        return;
      }
    } catch {
      // Shown inside the modal.
    }
    setSaving(false);
    setFailed(true);
  };

  const chatButton = (
    <ChatToggleButton
      chatOpen={chatOpen}
      onToggle={onToggleChat}
      turnCount={turnCount}
    />
  );

  if (choice?.optionId === option.id) {
    return (
      <div className="flex flex-col gap-4">
        <ChosenOptionStatus
          choice={choice}
          contactEmail={contactEmail}
          depositHkd={depositHkd}
          optionName={option.name}
        />
        <div className="flex flex-wrap gap-3">{chatButton}</div>
      </div>
    );
  }

  if (choice?.locked) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 border-2 border-foreground p-4">
          <p className="text-sm leading-relaxed">
            {choice.depositReported
              ? t("lockedDepositReported", { email: contactEmail })
              : t("locked", { email: contactEmail })}
          </p>
          <div>
            <Button asChild variant="outline">
              <Link href="/proposals/deposit">{t("viewSelectedInvoice")}</Link>
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">{chatButton}</div>
      </div>
    );
  }

  const ctaLabel = choice
    ? t("chooseInstead")
    : t("choose", { deposit: money(depositHkd) });

  return (
    <section className="flex flex-col gap-3 border-accent border-l-4 pl-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={saving || disabled}
          onClick={() => {
            setFailed(false);
            setConfirmOpen(true);
          }}
          size="lg"
          type="button"
        >
          {ctaLabel}
        </Button>
        {chatButton}
      </div>
      <ChooseConfirmModal
        buildPrice={buildPrice}
        depositHkd={depositHkd}
        failed={failed}
        isSwitch={choice !== null}
        onConfirm={confirmChoose}
        onOpenChange={(open) => {
          if (!saving) {
            setConfirmOpen(open);
          }
        }}
        open={confirmOpen}
        optionName={option.name}
        saving={saving}
      />
    </section>
  );
};

const NoneOfTheAbovePanel = ({
  chatOpen,
  choice,
  contactEmail,
  onOpenChat,
  rounds,
  turnCount,
}: {
  readonly chatOpen: boolean;
  readonly choice: ChoiceView | null;
  readonly contactEmail: string;
  readonly onOpenChat: () => void;
  readonly rounds: OptionsPageData["rounds"];
  readonly turnCount: number;
}) => {
  const t = useTranslations("app.options");
  const renderBody = () => {
    if (choice?.locked) {
      return (
        <div className="flex flex-col gap-3 border-2 border-foreground p-4">
          <p className="text-sm leading-relaxed">
            {choice.depositReported
              ? t("lockedDepositReported", { email: contactEmail })
              : t("locked", { email: contactEmail })}
          </p>
          <div>
            <Button asChild variant="outline">
              <Link href="/proposals/deposit">{t("viewSelectedInvoice")}</Link>
            </Button>
          </div>
        </div>
      );
    }
    if (!rounds.canAsk) {
      return (
        <section className="flex flex-col gap-2" data-testid="no-rounds">
          <p className="font-medium">{t("noRoundsTitle")}</p>
          <p className="text-muted-foreground">
            {t("noRoundsBody", { email: contactEmail })}
          </p>
        </section>
      );
    }
    const roundsLeft = Math.max(0, rounds.free - rounds.used);
    return (
      <>
        <p className="text-foreground leading-relaxed">{t("noneBody")}</p>
        {roundsLeft === 1 ? (
          <p
            className="border-border border-l-2 pl-3 text-muted-foreground text-sm"
            data-testid="final-round-notice"
          >
            {t("finalRoundNotice")}
          </p>
        ) : null}
        {chatOpen ? null : (
          <div className="flex">
            <ChatToggleButton
              chatOpen={false}
              onToggle={onOpenChat}
              turnCount={turnCount}
            />
          </div>
        )}
      </>
    );
  };

  return (
    <article
      className="flex flex-col gap-4"
      data-testid="none-of-the-above-panel"
    >
      <DisplayHeading as="h2" size="section">
        {t("noneTitle")}
      </DisplayHeading>
      {renderBody()}
    </article>
  );
};

/**
 * A rescoping round: when Roald found nothing workable for part of the
 * request, explains why in plain words.
 */
const Rescope = ({ data }: { readonly data: OptionsPageData }) => {
  const t = useTranslations("app.options");
  const { rescope } = data;
  if (!rescope || rescope.unfilled <= 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="rescope-summary">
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
    </div>
  );
};

const OptionListItem = ({
  chosen,
  fromRound,
  isSelected,
  onKeyDown,
  onSelect,
  option,
  registerRef,
  updating,
}: {
  readonly chosen: boolean;
  readonly fromRound: number | null;
  readonly isSelected: boolean;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly onSelect: () => void;
  readonly option: OptionsPageData["options"][number];
  readonly registerRef: (el: HTMLButtonElement | null) => void;
  readonly updating: boolean;
}) => {
  const t = useTranslations("app.options");
  return (
    <button
      aria-controls="proposal-detail-panel"
      aria-selected={isSelected}
      className={cn(
        "flex w-full cursor-pointer flex-col gap-1 border-t border-l-4 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2",
        isSelected
          ? "border-t-foreground border-l-foreground bg-muted"
          : "border-t-border border-l-transparent hover:bg-muted/50"
      )}
      data-pick={option.isPick ? "true" : undefined}
      data-selected={isSelected ? "true" : undefined}
      data-testid="option"
      id={`option-tab-${option.id}`}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      ref={registerRef}
      role="tab"
      tabIndex={isSelected ? 0 : -1}
      type="button"
    >
      <span className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span
            className="font-semibold text-base md:text-lg"
            id={`option-${option.id}-name`}
          >
            {option.letter}. {option.name}
          </span>
          {option.isPick ? (
            <span className="shrink-0 font-bold text-foreground text-sm">
              {t("pickShort")}
            </span>
          ) : null}
        </span>
        {chosen || updating ? (
          <span className="flex shrink-0 items-center gap-2">
            {chosen ? <span className="text-sm">{t("chosenTag")}</span> : null}
            {updating ? (
              <span
                className="font-bold text-foreground text-sm"
                data-testid="option-updating-tag"
              >
                {t("updatingOption")}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      {fromRound === null ? null : (
        <span
          className={
            option.carried
              ? "text-muted-foreground text-sm"
              : "font-bold text-foreground text-sm"
          }
          data-testid="option-origin"
        >
          {option.carried ? t("keptTag", { round: fromRound }) : t("newTag")}
        </span>
      )}
    </button>
  );
};

const RegeneratingBanner = ({
  stepLabel,
  title,
}: {
  readonly stepLabel: string;
  readonly title: string;
}) => {
  const t = useTranslations("app.options");
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-1 border-accent border-l-4 bg-muted/60 px-4 py-3"
      data-testid="regenerating-banner"
    >
      <p className="font-medium text-foreground text-sm">{title}</p>
      <p className="text-muted-foreground text-sm">{stepLabel}</p>
      <p className="text-muted-foreground text-xs">{t("updatingHint")}</p>
    </section>
  );
};

const RegenerateFailedBanner = ({
  contactEmail,
}: {
  readonly contactEmail: string;
}) => {
  const t = useTranslations("app.options");
  return (
    <section
      className="flex flex-col gap-3 border-2 border-foreground p-4"
      data-testid="regenerating-failed"
      role="alert"
    >
      <p className="font-medium">{t("regenerateFailedTitle")}</p>
      <p className="text-muted-foreground text-sm">
        {t("regenerateFailedBody", { email: contactEmail })}
      </p>
      <Button
        className="self-start"
        onClick={() => window.location.reload()}
        type="button"
        variant="outline"
      >
        {t("regenerateReload")}
      </Button>
    </section>
  );
};

const regenMeta = (regen: ActiveRegeneration | null, options: OptionView[]) => {
  const isRegenerating = regen !== null && regen.status !== "failed";
  const isRegenFailed = regen !== null && regen.status === "failed";
  const targetOptionId =
    isRegenerating &&
    regen.targetOptionId !== NONE_OPTION_ID &&
    options.some((o) => o.id === regen.targetOptionId)
      ? regen.targetOptionId
      : null;
  return {
    isRegenerating,
    isRegenFailed,
    controlsLocked: isRegenerating || isRegenFailed,
    targetOptionId,
  };
};

const initialRegen = (
  pending: OptionsPageData["pendingSynthesis"]
): ActiveRegeneration | null =>
  pending
    ? {
        id: pending.id,
        round: pending.round,
        status: pending.status,
        step: pending.step,
        targetOptionId: NONE_OPTION_ID,
      }
    : null;

const pollSynthesisStatus = async (id: string): Promise<StatusView | null> => {
  try {
    const response = await fetch(
      `/api/synthesis/status?id=${encodeURIComponent(id)}`,
      { cache: "no-store" }
    );
    return response.ok ? ((await response.json()) as StatusView) : null;
  } catch {
    return null;
  }
};

const useRegeneration = (data: OptionsPageData) => {
  const router = useRouter();
  const [regen, setRegen] = useState<ActiveRegeneration | null>(() =>
    initialRegen(data.pendingSynthesis)
  );

  useEffect(() => {
    if (!regen || regen.status === "failed") {
      return;
    }
    if (regen.status === "complete") {
      router.refresh();
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const next = await pollSynthesisStatus(regen.id);
      if (cancelled) {
        return;
      }
      setRegen((current) => {
        if (!current || current.id !== regen.id) {
          return current;
        }
        return next
          ? {
              ...current,
              round: next.round,
              status: next.status,
              step: next.step,
            }
          : { ...current };
      });
    }, POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [regen, router]);

  const startRegen = useCallback(
    ({
      synthesisId,
      targetOptionId,
    }: {
      synthesisId: string;
      targetOptionId: string;
    }) => {
      setRegen({
        id: synthesisId,
        round: data.round + 1,
        status: "queued",
        step: "record",
        targetOptionId,
      });
    },
    [data.round]
  );

  const clearRegen = useCallback(() => setRegen(null), []);

  return { regen, startRegen, clearRegen };
};

const defaultOptionId = (options: OptionView[]): string =>
  (options.find((o) => o.isPick) ?? options[0])?.id ?? NONE_OPTION_ID;

const isChatOpenFor = (
  activeKey: string,
  canRegenerate: boolean,
  openChats: Record<string, boolean>
): boolean =>
  activeKey === NONE_OPTION_ID
    ? canRegenerate && (openChats[NONE_OPTION_ID] ?? false)
    : (openChats[activeKey] ?? false);

const OptionsDetailPane = ({
  activeTurns,
  chatOpen,
  choice,
  contactEmail,
  controlsLocked,
  depositHkd,
  launchCustomerLimit,
  launchDiscountPercent,
  launchOffer,
  onChosen,
  onOpenNoneChat,
  onToggleChat,
  regenStepLabel,
  rounds,
  selected,
  targetOptionId,
}: {
  readonly activeTurns: ChatTurn[];
  readonly chatOpen: boolean;
  readonly choice: ChoiceView | null;
  readonly contactEmail: string;
  readonly controlsLocked: boolean;
  readonly depositHkd: number;
  readonly launchCustomerLimit: number;
  readonly launchDiscountPercent: number;
  readonly launchOffer: boolean;
  readonly onChosen: (choice: ChoiceView) => void;
  readonly onOpenNoneChat: () => void;
  readonly onToggleChat: () => void;
  readonly regenStepLabel: string;
  readonly rounds: OptionsPageData["rounds"];
  readonly selected: OptionView | null;
  readonly targetOptionId: string | null;
}) => {
  const t = useTranslations("app.options");
  if (!selected) {
    return (
      <NoneOfTheAbovePanel
        chatOpen={chatOpen}
        choice={choice}
        contactEmail={contactEmail}
        onOpenChat={onOpenNoneChat}
        rounds={rounds}
        turnCount={activeTurns.length}
      />
    );
  }
  return (
    <>
      {targetOptionId === selected.id ? (
        <RegeneratingBanner
          stepLabel={regenStepLabel}
          title={t("updatingOption")}
        />
      ) : null}
      <Scope
        depositHkd={depositHkd}
        launchCustomerLimit={launchCustomerLimit}
        launchDiscountPercent={launchDiscountPercent}
        launchOffer={launchOffer}
        option={selected}
      />
      <OptionActions
        chatOpen={chatOpen}
        choice={choice}
        contactEmail={contactEmail}
        depositHkd={depositHkd}
        disabled={controlsLocked}
        launchOffer={launchOffer}
        onChosen={onChosen}
        onToggleChat={onToggleChat}
        option={selected}
        turnCount={activeTurns.length}
      />
    </>
  );
};

export const OptionsView = ({ data, heading }: OptionsViewProperties) => {
  const t = useTranslations("app.options");
  const tWaiting = useTranslations("app.waiting");
  const [selectedId, setSelectedId] = useState(() =>
    defaultOptionId(data.options)
  );
  const [choice, setChoice] = useState(data.choice);
  const { regen, startRegen, clearRegen } = useRegeneration(data);
  const prevSynthesisId = useRef(data.synthesisId);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  // Retains open/hidden state and messages independently per proposal.
  // "None of the above" only auto-opens on desktop viewports so it never
  // hijacks the screen with a bottom sheet on mobile.
  const [openChats, setOpenChats] = useState<Record<string, boolean>>({});
  const [threads, setThreads] = useState<Record<string, ChatTurn[]>>({});

  useEffect(() => {
    if (prevSynthesisId.current === data.synthesisId) {
      return;
    }
    prevSynthesisId.current = data.synthesisId;
    setChoice(data.choice);
    clearRegen();
    setSelectedId((current) =>
      current === NONE_OPTION_ID || data.options.some((o) => o.id === current)
        ? current
        : defaultOptionId(data.options)
    );
  }, [clearRegen, data.choice, data.options, data.synthesisId]);

  const addTurn = useCallback((key: string, turn: ChatTurn) => {
    setThreads((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), turn],
    }));
  }, []);

  const removeTurn = useCallback((key: string, turnId: string) => {
    setThreads((current) => ({
      ...current,
      [key]: (current[key] ?? []).filter((turn) => turn.id !== turnId),
    }));
  }, []);

  const selected =
    selectedId === NONE_OPTION_ID
      ? null
      : (data.options.find((o) => o.id === selectedId) ??
        data.options[0] ??
        null);
  const activeKey = selected ? selected.id : NONE_OPTION_ID;
  const activeTurns = threads[activeKey] ?? [];
  const roundsLeft = Math.max(0, data.rounds.free - data.rounds.used);
  const canRegenerate = data.rounds.canAsk && !(choice?.locked ?? false);
  const { isRegenerating, isRegenFailed, controlsLocked, targetOptionId } =
    regenMeta(regen, data.options);
  const regenStepLabel =
    regen && regen.step !== "done"
      ? tWaiting(`steps.${regen.step}`)
      : tWaiting("ready");
  const showTopRegenBanner = isRegenerating && targetOptionId === null;
  const chatOpen = isChatOpenFor(activeKey, canRegenerate, openChats);

  const selectTab = (id: string) => {
    setSelectedId(id);
    if (
      id === NONE_OPTION_ID &&
      canRegenerate &&
      typeof window !== "undefined" &&
      window.matchMedia(DESKTOP_MEDIA).matches
    ) {
      setOpenChats((current) =>
        NONE_OPTION_ID in current
          ? current
          : { ...current, [NONE_OPTION_ID]: true }
      );
    }
  };

  const tabOrder = [...data.options.map((o) => o.id), NONE_OPTION_ID];

  const onTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentId: string
  ) => {
    const index = tabOrder.indexOf(currentId);
    if (index === -1) {
      return;
    }
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown") {
      nextIndex = (index + 1) % tabOrder.length;
    } else if (event.key === "ArrowUp") {
      nextIndex = (index - 1 + tabOrder.length) % tabOrder.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabOrder.length - 1;
    }
    if (nextIndex === null) {
      return;
    }
    event.preventDefault();
    const nextId = tabOrder[nextIndex];
    if (nextId) {
      selectTab(nextId);
      tabRefs.current[nextId]?.focus();
    }
  };

  const toggleActiveChat = () => {
    setOpenChats((current) => ({
      ...current,
      [activeKey]: !(current[activeKey] ?? false),
    }));
  };

  const closeActiveChat = () => {
    setOpenChats((current) => ({ ...current, [activeKey]: false }));
  };

  const openNoneChat = () => {
    setOpenChats((current) => ({ ...current, [NONE_OPTION_ID]: true }));
  };

  return (
    <div className="flex min-h-[calc(100dvh-var(--navbar-height))] w-full flex-1">
      <main
        className={cn("min-w-0 flex-1", chatOpen ? "pb-96 md:pb-16" : "pb-16")}
      >
        <div className={cn(PAGE_WIDTH, "flex flex-col gap-6 pt-6")}>
          <DisplayHeading>{heading}</DisplayHeading>
          <ProcessOrientationStrip
            depositHkd={data.depositHkd}
            freeRounds={data.rounds.free}
          />
          {isRegenFailed ? (
            <RegenerateFailedBanner contactEmail={data.contactEmail} />
          ) : null}
          {showTopRegenBanner ? (
            <RegeneratingBanner
              stepLabel={regenStepLabel}
              title={t("updatingAll")}
            />
          ) : null}
          <Rescope data={data} />
          <div
            className={cn(
              "grid grid-cols-1 gap-x-10 gap-y-8 pt-2",
              chatOpen
                ? "xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
                : "md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
            )}
          >
            <div
              className={cn(
                "flex flex-col gap-3",
                chatOpen
                  ? "xl:sticky xl:top-[calc(var(--navbar-height)+1.5rem)] xl:self-start"
                  : "md:sticky md:top-[calc(var(--navbar-height)+1.5rem)] md:self-start"
              )}
            >
              <span
                className="text-muted-foreground text-sm"
                id="options-label"
              >
                {t("listLabel")}
              </span>
              <div
                aria-labelledby="options-label"
                aria-orientation="vertical"
                className="flex flex-col border-border border-b"
                data-testid="options"
                role="tablist"
              >
                {data.options.map((option) => (
                  <OptionListItem
                    chosen={choice?.optionId === option.id}
                    fromRound={data.rescope?.fromRound ?? null}
                    isSelected={activeKey === option.id}
                    key={option.id}
                    onKeyDown={(event) => onTabKeyDown(event, option.id)}
                    onSelect={() => selectTab(option.id)}
                    option={option}
                    registerRef={(el) => {
                      tabRefs.current[option.id] = el;
                    }}
                    updating={targetOptionId === option.id}
                  />
                ))}
                <button
                  aria-controls="proposal-detail-panel"
                  aria-selected={activeKey === NONE_OPTION_ID}
                  className={cn(
                    "flex w-full cursor-pointer items-center border-t border-l-4 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2",
                    activeKey === NONE_OPTION_ID
                      ? "border-t-foreground border-l-foreground bg-muted"
                      : "border-t-border border-l-transparent hover:bg-muted/50"
                  )}
                  data-selected={
                    activeKey === NONE_OPTION_ID ? "true" : undefined
                  }
                  data-testid="option-none"
                  id={`option-tab-${NONE_OPTION_ID}`}
                  onClick={() => selectTab(NONE_OPTION_ID)}
                  onKeyDown={(event) => onTabKeyDown(event, NONE_OPTION_ID)}
                  ref={(el) => {
                    tabRefs.current[NONE_OPTION_ID] = el;
                  }}
                  role="tab"
                  tabIndex={activeKey === NONE_OPTION_ID ? 0 : -1}
                  type="button"
                >
                  <span
                    className="font-semibold text-base text-muted-foreground md:text-lg"
                    id="option-none-name"
                  >
                    {data.noneLetter}. {t("noneOption")}
                  </span>
                </button>
              </div>
            </div>
            <div
              aria-labelledby={`option-tab-${activeKey}`}
              className="flex flex-col gap-6"
              id="proposal-detail-panel"
              role="tabpanel"
            >
              <OptionsDetailPane
                activeTurns={activeTurns}
                chatOpen={chatOpen}
                choice={choice}
                contactEmail={data.contactEmail}
                controlsLocked={controlsLocked}
                depositHkd={data.depositHkd}
                launchCustomerLimit={data.launchCustomerLimit}
                launchDiscountPercent={data.launchDiscountPercent}
                launchOffer={data.launchOffer}
                onChosen={setChoice}
                onOpenNoneChat={openNoneChat}
                onToggleChat={toggleActiveChat}
                regenStepLabel={regenStepLabel}
                rounds={data.rounds}
                selected={selected}
                targetOptionId={targetOptionId}
              />
            </div>
          </div>
        </div>
      </main>
      <OptionsChatPanel
        canRegenerate={canRegenerate}
        onAddTurn={addTurn}
        onClose={closeActiveChat}
        onRegenerating={startRegen}
        onRemoveTurn={removeTurn}
        open={chatOpen}
        regenerating={controlsLocked}
        roundsLeft={roundsLeft}
        selectedId={activeKey}
        selectedName={selected?.name ?? t("noneOption")}
        turns={activeTurns}
      />
    </div>
  );
};
