"use client";

import { DisplayHeading } from "@repo/design-system/components/display-heading";
import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { cn } from "@repo/design-system/lib/utils";
import { type FormatLocale, formatHkd } from "@repo/scope/format";
import type { PaymentDetails } from "@repo/synthesis/keys";
import { ArrowLeft, Check, Copy, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Page } from "@/components/page";

interface DepositViewProperties {
  readonly buildPriceHkd: number;
  readonly businessName: string;
  readonly chosenAt: string;
  readonly contactEmail: string;
  readonly deliveryDate: string;
  readonly depositHkd: number;
  readonly depositPayerPhone: string | null;
  readonly depositReferenceNote: string | null;
  readonly depositReportedAt: string | null;
  readonly includedMonths: number;
  readonly invoiceNumber: string;
  readonly paid: boolean;
  readonly payment: PaymentDetails;
  readonly proposalName: string;
  readonly trialDays: number;
  readonly userEmail: string;
}

const formatIsoDate = (iso: string, locale: string, dateOnly = false) =>
  new Intl.DateTimeFormat(locale === "zh-Hant" ? "zh-Hant-HK" : "en-HK", {
    dateStyle: "long",
    timeZone: dateOnly ? "UTC" : "Asia/Hong_Kong",
  }).format(new Date(dateOnly ? `${iso}T00:00:00Z` : iso));

const CopyButton = ({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}) => {
  const t = useTranslations("app.deposit");
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable (e.g. non-secure context): silently ignore.
    }
  };

  return (
    <button
      aria-label={`${t("copy")} ${label}`}
      className="label-caps inline-flex shrink-0 cursor-pointer items-center gap-1 border border-border px-2 py-1 text-foreground text-xs transition-colors hover:border-foreground hover:bg-muted print:hidden"
      onClick={onCopy}
      type="button"
    >
      {copied ? (
        <Check aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
      ) : (
        <Copy aria-hidden="true" className="h-3.5 w-3.5" />
      )}
      <span>{copied ? t("copied") : t("copy")}</span>
    </button>
  );
};

const DetailField = ({
  copyable = false,
  label,
  mono = false,
  value,
}: {
  readonly copyable?: boolean;
  readonly label: string;
  readonly mono?: boolean;
  readonly value: string;
}) => (
  <div className="flex items-start justify-between gap-3 border-border border-t pt-3 first:border-t-0 first:pt-0">
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="label-caps text-muted-foreground">{label}</span>
      <span
        className={cn(
          "break-all text-foreground text-sm sm:text-base",
          mono && "font-mono font-semibold"
        )}
      >
        {value}
      </span>
    </div>
    {copyable ? <CopyButton label={label} value={value} /> : null}
  </div>
);

const StatusBadge = ({
  paid,
  reported,
}: {
  readonly paid: boolean;
  readonly reported: boolean;
}) => {
  const t = useTranslations("app.deposit");
  if (paid) {
    return (
      <span className="label-caps border border-foreground bg-foreground px-2.5 py-1 text-background">
        {t("statusPaid")}
      </span>
    );
  }
  if (reported) {
    return (
      <span className="label-caps border border-accent px-2.5 py-1 text-accent">
        {t("statusPending")}
      </span>
    );
  }
  return (
    <span className="label-caps border border-foreground px-2.5 py-1 text-foreground">
      {t("statusDue")}
    </span>
  );
};

const DepositConfirmForm = ({
  contactEmail,
  depositHkd,
  initialNote,
  initialPhone,
  invoiceNumber,
  onReported,
  reportedAt,
}: {
  readonly contactEmail: string;
  readonly depositHkd: number;
  readonly initialNote: string | null;
  readonly initialPhone: string | null;
  readonly invoiceNumber: string;
  readonly onReported: (info: {
    note: string | null;
    phone: string;
    reportedAt: string;
  }) => void;
  readonly reportedAt: string | null;
}) => {
  const t = useTranslations("app.deposit");
  const locale = useLocale() as FormatLocale;
  const router = useRouter();
  const money = (amount: number) => formatHkd(amount, locale);
  const [editing, setEditing] = useState(reportedAt === null);
  const [phone, setPhone] = useState(initialPhone ?? "");
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedPhone = phone.trim();
    if (trimmedPhone.length < 4) {
      setError(t("phoneRequired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/options/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payerPhone: trimmedPhone,
          referenceNote: note.trim(),
        }),
      });
      if (response.ok) {
        const body = (await response.json()) as { reportedAt?: string | null };
        onReported({
          phone: trimmedPhone,
          note: note.trim() || null,
          reportedAt: body.reportedAt ?? new Date().toISOString(),
        });
        setEditing(false);
        setBusy(false);
        router.refresh();
        return;
      }
      if (response.status === 409) {
        router.refresh();
        setBusy(false);
        return;
      }
    } catch {
      // Shown below.
    }
    setBusy(false);
    setError(t("markPaidError", { email: contactEmail }));
  };

  if (reportedAt && !editing) {
    return (
      <section
        aria-live="polite"
        className="flex flex-col gap-4 border-2 border-foreground p-6 print:hidden"
        data-testid="deposit-reported-card"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-lg">{t("reportedHeading")}</h2>
          <Button
            onClick={() => setEditing(true)}
            size="default"
            type="button"
            variant="outline"
          >
            {t("reportedEdit")}
          </Button>
        </div>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="label-caps text-muted-foreground">
              {t("reportedPhone")}
            </dt>
            <dd className="font-medium text-foreground">{phone}</dd>
          </div>
          {note ? (
            <div>
              <dt className="label-caps text-muted-foreground">
                {t("reportedNote")}
              </dt>
              <dd className="text-foreground">{note}</dd>
            </div>
          ) : null}
        </dl>
        <p className="text-muted-foreground text-sm">
          {t("receiptHint", { email: contactEmail, ref: invoiceNumber })}
        </p>
      </section>
    );
  }

  let submitLabel = t("markPaidButton", { deposit: money(depositHkd) });
  if (busy) {
    submitLabel = t("markingPaid");
  } else if (reportedAt) {
    submitLabel = t("updateButton");
  }

  return (
    <section
      className="flex flex-col gap-4 border-accent border-l-4 bg-muted/40 p-6 print:hidden"
      data-testid="deposit-confirm-form"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-lg">{t("confirmTitle")}</h2>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {t("confirmIntro")}
        </p>
      </div>
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label className="font-medium text-sm" htmlFor="deposit-phone">
              {t("phoneLabel")}
            </label>
            <Input
              autoComplete="tel"
              disabled={busy}
              id="deposit-phone"
              maxLength={40}
              onChange={(event) => setPhone(event.target.value)}
              placeholder={t("phonePlaceholder")}
              required
              type="tel"
              value={phone}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="font-medium text-sm" htmlFor="deposit-note">
              {t("noteLabel")}
            </label>
            <Input
              disabled={busy}
              id="deposit-note"
              maxLength={200}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("notePlaceholder")}
              type="text"
              value={note}
            />
          </div>
        </div>
        {error ? (
          <p className="text-sm" role="alert">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy} size="lg" type="submit">
            {submitLabel}
          </Button>
          {reportedAt ? (
            <Button
              disabled={busy}
              onClick={() => setEditing(false)}
              size="lg"
              type="button"
              variant="outline"
            >
              {t("cancelEdit")}
            </Button>
          ) : null}
        </div>
        <p className="text-muted-foreground text-xs">
          {t("receiptHint", { email: contactEmail, ref: invoiceNumber })}
        </p>
      </form>
    </section>
  );
};

export const DepositView = ({
  buildPriceHkd,
  businessName,
  chosenAt,
  contactEmail,
  deliveryDate,
  depositHkd,
  depositPayerPhone,
  depositReferenceNote,
  depositReportedAt,
  includedMonths,
  invoiceNumber,
  paid,
  payment,
  proposalName,
  trialDays,
  userEmail,
}: DepositViewProperties) => {
  const t = useTranslations("app.deposit");
  const locale = useLocale() as FormatLocale;
  const money = (amount: number) => formatHkd(amount, locale);
  const [reported, setReported] = useState<{
    note: string | null;
    phone: string | null;
    reportedAt: string | null;
  }>({
    reportedAt: depositReportedAt,
    phone: depositPayerPhone,
    note: depositReferenceNote,
  });

  const remainingBalance = Math.max(0, buildPriceHkd - depositHkd);
  const hasReported = reported.reportedAt !== null;
  const hasPaymentMethod = payment.fps !== null || payment.bank !== null;
  const formattedDelivery = formatIsoDate(deliveryDate, locale, true);

  let bannerText = t("bannerDue", { deposit: money(depositHkd) });
  if (paid) {
    bannerText = t("bannerPaid", { deposit: money(depositHkd) });
  } else if (hasReported) {
    bannerText = t("bannerReported", {
      deposit: money(depositHkd),
      ref: invoiceNumber,
    });
  }

  return (
    <Page className="gap-8 pt-6 pb-16 print:gap-6 print:py-0" column="text">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4"
          href="/proposals"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          <span>{t("backToProposals")}</span>
        </Link>
        <Button
          onClick={() => window.print()}
          size="default"
          type="button"
          variant="outline"
        >
          <Printer aria-hidden="true" className="h-4 w-4" />
          <span>{t("printInvoice")}</span>
        </Button>
      </div>

      <section
        aria-live="polite"
        className={cn(
          "border-l-4 px-4 py-3 text-sm leading-relaxed print:hidden",
          paid ? "border-foreground bg-muted/60" : "border-accent bg-muted/40"
        )}
        data-testid="deposit-status-banner"
      >
        <p className="font-medium text-foreground">{bannerText}</p>
      </section>

      <article
        className="flex flex-col gap-6 border-2 border-foreground p-6 sm:p-8"
        data-testid="deposit-invoice"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-border border-b pb-5">
          <div className="flex flex-col gap-1">
            <span className="label-caps text-muted-foreground">
              {payment.legalName}
            </span>
            <DisplayHeading as="h1" size="section">
              {t("invoiceHeading")}
            </DisplayHeading>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <StatusBadge paid={paid} reported={hasReported} />
            <div className="text-sm sm:text-right">
              <p className="label-caps text-muted-foreground">
                {t("invoiceRef")}
              </p>
              <p className="font-mono font-semibold" data-testid="invoice-ref">
                {invoiceNumber}
              </p>
            </div>
            <div className="text-sm sm:text-right">
              <p className="label-caps text-muted-foreground">
                {t("issueDate")}
              </p>
              <p>{formatIsoDate(chosenAt, locale)}</p>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-6 text-sm sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <span className="label-caps text-muted-foreground">
              {t("fromLabel")}
            </span>
            <p className="font-semibold text-foreground">{payment.legalName}</p>
            <p className="text-muted-foreground">{contactEmail}</p>
          </div>
          <div className="flex flex-col gap-1">
            <span className="label-caps text-muted-foreground">
              {t("billToLabel")}
            </span>
            <p className="font-semibold text-foreground">{businessName}</p>
            <p className="text-muted-foreground">{userEmail}</p>
          </div>
        </div>

        <div className="border-foreground border-t-2 pt-4">
          <div className="flex items-baseline justify-between gap-4 border-border border-b pb-2">
            <span className="label-caps text-muted-foreground">
              {t("descriptionCol")}
            </span>
            <span className="label-caps text-muted-foreground">
              {t("amountCol")}
            </span>
          </div>
          <div className="flex items-start justify-between gap-4 py-4">
            <div className="flex flex-col gap-1">
              <p className="font-semibold text-base text-foreground">
                {t("lineItemTitle", { name: proposalName })}
              </p>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {remainingBalance > 0
                  ? t("lineItemSub", {
                      buildPrice: money(buildPriceHkd),
                      balance: money(remainingBalance),
                    })
                  : t("lineItemSubZero", {
                      buildPrice: money(buildPriceHkd),
                    })}
              </p>
            </div>
            <p className="shrink-0 font-semibold text-base tabular-nums">
              {money(depositHkd)}
            </p>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-foreground border-t pt-4">
            <span className="font-semibold text-base">{t("totalDueNow")}</span>
            <span
              className="font-semibold text-xl tabular-nums"
              data-testid="invoice-total"
            >
              {money(depositHkd)}
            </span>
          </div>
        </div>

        <p className="border-border border-t pt-4 text-muted-foreground text-xs leading-relaxed">
          {t("invoiceRefundNote", { deposit: money(depositHkd) })}
        </p>
      </article>

      <section
        className="flex flex-col gap-5"
        data-testid="payment-instructions"
      >
        <DisplayHeading as="h2" size="section">
          {t("howToPayTitle")}
        </DisplayHeading>

        <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-foreground bg-muted/40 p-4">
          <div className="flex flex-col gap-1">
            <span className="label-caps text-accent">
              {t("referenceReminderTitle")}
            </span>
            <p className="font-mono font-semibold text-lg">{invoiceNumber}</p>
            <p className="text-muted-foreground text-sm">
              {t("referenceReminderBody", { ref: invoiceNumber })}
            </p>
          </div>
          <CopyButton label={t("invoiceRef")} value={invoiceNumber} />
        </div>

        {hasPaymentMethod ? (
          <div
            className={cn(
              "grid grid-cols-1 gap-5",
              payment.fps && payment.bank && "md:grid-cols-2"
            )}
          >
            {payment.fps ? (
              <div
                className="flex flex-col gap-3 border border-border p-5"
                data-testid="payment-fps"
              >
                <h3 className="font-semibold text-base">{t("fpsTitle")}</h3>
                <div className="flex flex-col gap-3">
                  <DetailField
                    copyable
                    label={t("fpsId")}
                    mono
                    value={payment.fps.fpsId}
                  />
                  <DetailField
                    copyable
                    label={t("accountName")}
                    value={payment.fps.accountName}
                  />
                  <DetailField
                    copyable
                    label={t("amountLabel")}
                    mono
                    value={money(depositHkd)}
                  />
                </div>
              </div>
            ) : null}

            {payment.bank ? (
              <div
                className="flex flex-col gap-3 border border-border p-5"
                data-testid="payment-bank"
              >
                <h3 className="font-semibold text-base">{t("bankTitle")}</h3>
                <div className="flex flex-col gap-3">
                  <DetailField
                    label={t("bankName")}
                    value={payment.bank.bankName}
                  />
                  {payment.bank.bankCode ? (
                    <DetailField
                      copyable
                      label={t("bankCode")}
                      mono
                      value={payment.bank.bankCode}
                    />
                  ) : null}
                  <DetailField
                    copyable
                    label={t("accountNumber")}
                    mono
                    value={payment.bank.accountNumber}
                  />
                  <DetailField
                    copyable
                    label={t("accountName")}
                    value={payment.bank.accountName}
                  />
                  {payment.bank.swiftCode ? (
                    <DetailField
                      copyable
                      label={t("swiftCode")}
                      mono
                      value={payment.bank.swiftCode}
                    />
                  ) : null}
                  <DetailField
                    copyable
                    label={t("amountLabel")}
                    mono
                    value={money(depositHkd)}
                  />
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="border border-border p-5 text-muted-foreground text-sm leading-relaxed">
            {t("paymentUnavailable", {
              email: contactEmail,
              ref: invoiceNumber,
            })}
          </p>
        )}
      </section>

      {paid ? null : (
        <DepositConfirmForm
          contactEmail={contactEmail}
          depositHkd={depositHkd}
          initialNote={reported.note}
          initialPhone={reported.phone}
          invoiceNumber={invoiceNumber}
          onReported={setReported}
          reportedAt={reported.reportedAt}
        />
      )}

      <section
        className="flex flex-col gap-4 border-border border-t pt-6"
        data-testid="deposit-next-steps"
      >
        <DisplayHeading as="h2" size="section">
          {t("nextStepsTitle")}
        </DisplayHeading>
        <ol className="flex flex-col gap-4 text-sm leading-relaxed">
          <li className="flex flex-col gap-1">
            <span className="font-semibold text-foreground">
              {t("step1Title")}
            </span>
            <p className="text-muted-foreground">
              {t("step1Body", {
                deposit: money(depositHkd),
                ref: invoiceNumber,
              })}
            </p>
          </li>
          <li className="flex flex-col gap-1">
            <span className="font-semibold text-foreground">
              {t("step2Title")}
            </span>
            <p className="text-muted-foreground">{t("step2Body")}</p>
          </li>
          <li className="flex flex-col gap-1">
            <span className="font-semibold text-foreground">
              {t("step3Title")}
            </span>
            <p className="text-muted-foreground">
              {remainingBalance > 0
                ? t("step3Body", { balance: money(remainingBalance) })
                : t("step3BodyZero")}
            </p>
          </li>
          <li className="flex flex-col gap-1">
            <span className="font-semibold text-foreground">
              {t("step4Title", { days: trialDays })}
            </span>
            <p className="text-muted-foreground">
              {includedMonths > 0
                ? t("step4Body", {
                    date: formattedDelivery,
                    days: trialDays,
                    months: includedMonths,
                  })
                : t("step4BodyNoFreeMonths", {
                    date: formattedDelivery,
                    days: trialDays,
                  })}
            </p>
          </li>
        </ol>
        <p className="text-muted-foreground text-sm">
          {t("contactLine", { email: contactEmail })}
        </p>
      </section>
    </Page>
  );
};
