"use client";

import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@repo/design-system/components/ui/popover";
import {
  RadioGroup,
  RadioGroupCard,
} from "@repo/design-system/components/ui/radio-group";
import { cn } from "@repo/design-system/lib/utils";
import { type FormatLocale, formatHkd } from "@repo/scope/format";
import type {
  OptionsPageData,
  OptionView,
  StatusView,
} from "@repo/synthesis/view";
import { Info, MessageSquare, PanelRightClose, ThumbsUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { PAGE_WIDTH } from "@/components/page";
import { type ChatTurn, OptionsChatPanel } from "./options-chat";

// Options and scope share one page. On desktop, opening chat docks a resizable
// side panel to the right edge so nothing behind it is ever blocked. Each
// option (and "None of the above") keeps its own chat thread and open/minimized
// state independently when switching options.

const NONE_OPTION_ID = "none";
const POLL_MS = 2000;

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

const HoverInfoPopover = ({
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
}) => {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const openNow = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(true);
  };

  const scheduleClose = () => {
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = null;
    }, 120);
  };

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <button
          aria-label={ariaLabel}
          className={`label-caps inline-flex cursor-pointer items-center gap-1.5 self-start underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 ${labelClassName ?? ""}`}
          data-testid={testId ? `${testId}-trigger` : undefined}
          onClick={() => setOpen((current) => !current)}
          onMouseEnter={openNow}
          onMouseLeave={scheduleClose}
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
        onMouseEnter={openNow}
        onMouseLeave={scheduleClose}
      >
        {heading ? (
          <p className="label-caps mb-1.5 text-muted-foreground">{heading}</p>
        ) : null}
        <p>{body}</p>
      </PopoverContent>
    </Popover>
  );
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
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-4">
      <div className="flex flex-col gap-0.5">
        {launchOffer ? (
          <HoverInfoPopover
            ariaLabel={t("launchOfferInfo")}
            body={t("launchNote")}
            label={t("buildPrice")}
            labelClassName="text-muted-foreground"
            testId="launch-offer"
          />
        ) : (
          <span className="label-caps text-muted-foreground">
            {t("buildPrice")}
          </span>
        )}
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
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="label-caps text-muted-foreground">
          {t("monthlyFee")}
        </span>
        <span className="text-lg tabular-nums" data-testid="monthly-fee">
          {monthlyLabel}
        </span>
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
    return <span className="label-caps text-accent">{t("pick")}</span>;
  }
  return (
    <HoverInfoPopover
      ariaLabel={t("whyPick")}
      body={option.pickReason}
      heading={t("whyPick")}
      label={t("pick")}
      labelClassName="text-accent"
      testId="pick-reason"
    />
  );
};

const Scope = ({
  launchOffer,
  option,
}: {
  readonly launchOffer: boolean;
  readonly option: OptionView;
}) => {
  const t = useTranslations("app.options");
  const { scope } = option;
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
          <h3 className="label-caps text-muted-foreground">
            {t("whatItChanges")}
          </h3>
          <p className="text-foreground leading-relaxed">
            {scope.whatItChanges}
          </p>
        </section>
      ) : null}
      <div className="border-border border-t pt-4">
        <Prices launchOffer={launchOffer} option={option} />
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

const OptionActions = ({
  chatOpen,
  choice,
  contactEmail,
  depositHkd,
  disabled,
  onChosen,
  onToggleChat,
  option,
  turnCount,
}: {
  readonly chatOpen: boolean;
  readonly choice: OptionsPageData["choice"];
  readonly contactEmail: string;
  readonly depositHkd: number;
  readonly disabled: boolean;
  readonly onChosen: (optionId: string) => void;
  readonly onToggleChat: () => void;
  readonly option: OptionView;
  readonly turnCount: number;
}) => {
  const t = useTranslations("app.options");
  const money = useMoney();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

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

  const chatButton = (
    <ChatToggleButton
      chatOpen={chatOpen}
      onToggle={onToggleChat}
      turnCount={turnCount}
    />
  );

  if (choice?.locked) {
    return (
      <div className="flex flex-col gap-4">
        <p className="border-2 border-foreground p-4">
          {t("locked", { email: contactEmail })}
        </p>
        <div className="flex flex-wrap gap-3">{chatButton}</div>
      </div>
    );
  }
  if (choice?.optionId === option.id) {
    return (
      <div className="flex flex-col gap-4">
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
        <div className="flex flex-wrap gap-3">{chatButton}</div>
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-3 border-accent border-l-4 pl-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={saving || disabled}
          onClick={choose}
          size="lg"
          type="button"
        >
          {saving ? t("choosing") : t(choice ? "chooseInstead" : "choose")}
        </Button>
        {chatButton}
      </div>
      {failed ? <p role="alert">{t("chooseError")}</p> : null}
    </section>
  );
};

const NoneOfTheAbovePanel = ({
  chatOpen,
  choiceLocked,
  contactEmail,
  onOpenChat,
  rounds,
  turnCount,
}: {
  readonly chatOpen: boolean;
  readonly choiceLocked: boolean;
  readonly contactEmail: string;
  readonly onOpenChat: () => void;
  readonly rounds: OptionsPageData["rounds"];
  readonly turnCount: number;
}) => {
  const t = useTranslations("app.options");
  const renderBody = () => {
    if (choiceLocked) {
      return (
        <p className="border-2 border-foreground p-4">
          {t("locked", { email: contactEmail })}
        </p>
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
 * A rescoping round: what carried over, and when Roald found nothing
 * workable for part of the request, why, in plain words.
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
  onSelect,
  option,
  updating,
}: {
  readonly chosen: boolean;
  readonly fromRound: number | null;
  readonly isSelected: boolean;
  readonly onSelect: () => void;
  readonly option: OptionsPageData["options"][number];
  readonly updating: boolean;
}) => {
  const t = useTranslations("app.options");
  return (
    <RadioGroupCard
      aria-labelledby={`option-${option.id}-name`}
      className={`cursor-pointer border-t-2 p-4 ${
        isSelected
          ? "border-foreground bg-muted"
          : "border-border hover:bg-muted/50"
      }`}
      data-pick={option.isPick ? "true" : undefined}
      data-selected={isSelected ? "true" : undefined}
      data-testid="option"
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) {
          onSelect();
        }
      }}
      value={option.id}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="flex min-w-0 items-center gap-2">
            <span
              className="font-semibold text-base md:text-lg"
              id={`option-${option.id}-name`}
            >
              {option.letter}. {option.name}
            </span>
            {option.isPick ? (
              <span
                className="inline-flex shrink-0 text-accent"
                title={t("pick")}
              >
                <ThumbsUp aria-hidden="true" className="h-4 w-4" />
                <span className="sr-only">{t("pick")}</span>
              </span>
            ) : null}
          </span>
          {chosen || updating ? (
            <span className="flex shrink-0 items-center gap-2">
              {chosen ? (
                <span className="label-caps">{t("chosenTag")}</span>
              ) : null}
              {updating ? (
                <span
                  className="label-caps text-accent"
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
                ? "label-caps text-muted-foreground"
                : "label-caps text-accent"
            }
            data-testid="option-origin"
          >
            {option.carried ? t("keptTag", { round: fromRound }) : t("newTag")}
          </span>
        )}
      </span>
    </RadioGroupCard>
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
    ? canRegenerate && (openChats[NONE_OPTION_ID] ?? true)
    : (openChats[activeKey] ?? false);

const OptionsDetailPane = ({
  activeTurns,
  chatOpen,
  choice,
  contactEmail,
  controlsLocked,
  depositHkd,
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
  readonly choice: OptionsPageData["choice"];
  readonly contactEmail: string;
  readonly controlsLocked: boolean;
  readonly depositHkd: number;
  readonly launchOffer: boolean;
  readonly onChosen: (optionId: string) => void;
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
        choiceLocked={choice?.locked ?? false}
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
      <Scope launchOffer={launchOffer} option={selected} />
      <OptionActions
        chatOpen={chatOpen}
        choice={choice}
        contactEmail={contactEmail}
        depositHkd={depositHkd}
        disabled={controlsLocked}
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
  // Retains open/hidden state and messages independently per option (and
  // defaults "None of the above" to open when selected).
  const [openChats, setOpenChats] = useState<Record<string, boolean>>({
    [NONE_OPTION_ID]: true,
  });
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
    <div className="flex min-h-[calc(100dvh-3.75rem)] w-full flex-1">
      <main
        className={cn("min-w-0 flex-1", chatOpen ? "pb-96 md:pb-16" : "pb-16")}
      >
        <div className={cn(PAGE_WIDTH, "flex flex-col gap-8 pt-6")}>
          <DisplayHeading>{heading}</DisplayHeading>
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
              "grid grid-cols-1 gap-x-10 gap-y-8",
              chatOpen
                ? "xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
                : "md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
            )}
          >
            <div
              className={cn(
                "flex flex-col gap-3",
                chatOpen
                  ? "xl:sticky xl:top-20 xl:self-start"
                  : "md:sticky md:top-20 md:self-start"
              )}
            >
              <span
                className="label-caps text-muted-foreground"
                id="options-label"
              >
                {t("listLabel")}
              </span>
              <RadioGroup
                aria-labelledby="options-label"
                className="flex flex-col gap-0"
                data-testid="options"
                onValueChange={setSelectedId}
                value={activeKey}
              >
                {data.options.map((option) => (
                  <OptionListItem
                    chosen={choice?.optionId === option.id}
                    fromRound={data.rescope?.fromRound ?? null}
                    isSelected={activeKey === option.id}
                    key={option.id}
                    onSelect={() => setSelectedId(option.id)}
                    option={option}
                    updating={targetOptionId === option.id}
                  />
                ))}
                <RadioGroupCard
                  aria-labelledby="option-none-name"
                  className={`cursor-pointer border-t-2 p-4 ${
                    activeKey === NONE_OPTION_ID
                      ? "border-foreground bg-muted"
                      : "border-border hover:bg-muted/50"
                  }`}
                  data-selected={
                    activeKey === NONE_OPTION_ID ? "true" : undefined
                  }
                  data-testid="option-none"
                  onFocus={(event) => {
                    if (event.currentTarget.matches(":focus-visible")) {
                      setSelectedId(NONE_OPTION_ID);
                    }
                  }}
                  value={NONE_OPTION_ID}
                >
                  <span
                    className="font-semibold text-base text-muted-foreground md:text-lg"
                    id="option-none-name"
                  >
                    {data.noneLetter}. {t("noneOption")}
                  </span>
                </RadioGroupCard>
              </RadioGroup>
            </div>
            <div className="flex flex-col gap-6">
              <OptionsDetailPane
                activeTurns={activeTurns}
                chatOpen={chatOpen}
                choice={choice}
                contactEmail={data.contactEmail}
                controlsLocked={controlsLocked}
                depositHkd={data.depositHkd}
                launchOffer={data.launchOffer}
                onChosen={(optionId) => setChoice({ optionId, locked: false })}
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
