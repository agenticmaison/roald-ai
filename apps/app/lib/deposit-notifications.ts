import "server-only";
import { getBusinessForOwner } from "@repo/auth/businesses";
import { type EmailDetailRow, sendCustomEmail } from "@repo/email/send";
import {
  isLocale,
  type Locale,
  loadMessages,
} from "@repo/internationalization";
import { errorFields, log } from "@repo/log";
import { parseOperatorEmails } from "@repo/ops/access";
import { keys as opsKeys } from "@repo/ops/keys";
import { formatHkd } from "@repo/scope/format";
import {
  paymentDetailsFromEnv,
  keys as synthesisKeys,
} from "@repo/synthesis/keys";
import type {
  ChoiceNotification,
  DepositReportedNotification,
} from "@repo/synthesis/routes";
import { synthesisStore } from "@repo/synthesis/server";
import { DEPOSIT_HKD, launchOfferOpen } from "@repo/synthesis/view";

const TRAILING_SLASH = /\/$/;

const appUrl = () =>
  (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(
    TRAILING_SLASH,
    ""
  );

const interpolate = (
  template: string,
  values: Record<string, string>
): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");

const operatorRecipients = (): string[] => [
  ...parseOperatorEmails(opsKeys().OPERATOR_EMAILS),
];

const toLocale = (value: string): Locale => (isLocale(value) ? value : "en");

const loadCustomerContext = async (userId: string | null) => {
  if (!userId) {
    return { email: null, businessName: null };
  }
  const [email, business] = await Promise.all([
    synthesisStore().userEmail(userId),
    getBusinessForOwner(userId),
  ]);
  return { email, businessName: business?.name ?? null };
};

/**
 * Emails both the customer (a forwardable deposit invoice with FPS/bank
 * details) and operators (alerting which build was chosen). Failures are
 * logged without PII and never block saving the user's choice.
 */
export const notifyBuildChosen = async (
  event: ChoiceNotification
): Promise<void> => {
  const { interview, option, invoiceNumber, isSwitch } = event;
  const locale = toLocale(interview.locale);
  const { email: customerEmail, businessName } = await loadCustomerContext(
    interview.userId
  );
  const launchOffer = launchOfferOpen();
  const buildPrice = launchOffer ? option.launchPrice : option.originalPrice;
  const balance = Math.max(0, buildPrice - DEPOSIT_HKD);
  const payment = paymentDetailsFromEnv();
  const contactEmail = synthesisKeys().CONTACT_EMAIL;
  const baseUrl = appUrl();
  const tasks: Promise<void>[] = [];

  if (customerEmail) {
    tasks.push(
      (async () => {
        const messages = await loadMessages(locale);
        const copy = messages.email.depositInvoice;
        const depositStr = formatHkd(DEPOSIT_HKD, locale);
        const buildStr = formatHkd(buildPrice, locale);
        const balanceStr = formatHkd(balance, locale);
        const vars = {
          ref: invoiceNumber,
          name: option.scope.name,
          deposit: depositStr,
          email: contactEmail,
        };
        const details: EmailDetailRow[] = [
          { label: copy.refLabel, value: invoiceNumber },
          { label: copy.proposalLabel, value: option.scope.name },
          { label: copy.depositLabel, value: depositStr },
          { label: copy.buildPriceLabel, value: buildStr },
          { label: copy.balanceLabel, value: balanceStr },
        ];
        if (payment.fps) {
          details.push({
            label: copy.fpsLabel,
            value: `${payment.fps.fpsId} (${payment.fps.accountName})`,
          });
        }
        if (payment.bank) {
          const code = payment.bank.bankCode
            ? ` (${payment.bank.bankCode})`
            : "";
          const swift = payment.bank.swiftCode
            ? ` · SWIFT ${payment.bank.swiftCode}`
            : "";
          details.push({
            label: copy.bankLabel,
            value: `${payment.bank.bankName}${code} · ${payment.bank.accountNumber} (${payment.bank.accountName})${swift}`,
          });
        }
        await sendCustomEmail({
          kind: "deposit_invoice",
          locale,
          to: customerEmail,
          subject: interpolate(copy.subject, vars),
          preview: interpolate(copy.preview, vars),
          heading: copy.heading,
          body: interpolate(copy.body, vars),
          details,
          note: interpolate(copy.note, vars),
          action: copy.action,
          url: `${baseUrl}/proposals/deposit?locale=${locale}`,
          ignore: copy.ignore,
        });
      })()
    );
  }

  const operators = operatorRecipients();
  if (operators.length > 0) {
    const who = businessName ?? interview.websiteHost ?? "A customer";
    const actionWord = isSwitch ? "Build switched" : "Build chosen";
    const priceDetail = launchOffer
      ? `${formatHkd(option.launchPrice, "en")} (launch price; original ${formatHkd(option.originalPrice, "en")})`
      : formatHkd(option.originalPrice, "en");
    tasks.push(
      sendCustomEmail({
        kind: "operator_choice",
        locale: "en",
        to: operators,
        subject: `[Roald] ${actionWord}: ${who} — ${option.scope.name} (${invoiceNumber})`,
        preview: `${who} chose ${option.scope.name}. Deposit invoice ${invoiceNumber} generated.`,
        heading: actionWord,
        body: isSwitch
          ? `${who} switched their selected build. Their updated deposit invoice has been shown and emailed to them.`
          : `${who} chose a build proposal. Their deposit invoice has been shown and emailed to them.`,
        details: [
          { label: "Business", value: who },
          { label: "Customer email", value: customerEmail ?? "Unknown" },
          { label: "Proposal", value: option.scope.name },
          { label: "Build price", value: priceDetail },
          { label: "Deposit due", value: formatHkd(DEPOSIT_HKD, "en") },
          { label: "Invoice reference", value: invoiceNumber },
        ],
        action: "Review in Ops",
        url: `${baseUrl}/ops/interviews/${interview.id}#choice`,
      })
    );
  }

  const results = await Promise.allSettled(tasks);
  for (const result of results) {
    if (result.status === "rejected") {
      log.error("options.choose_email_failed", {
        interview_id: interview.id,
        ...errorFields(result.reason),
      });
    }
  }
};

/**
 * Emails operators as soon as the customer clicks "I have paid the deposit",
 * including the reference number and contact phone/WhatsApp number.
 */
export const notifyDepositReported = async (
  event: DepositReportedNotification
): Promise<void> => {
  const operators = operatorRecipients();
  if (operators.length === 0) {
    return;
  }
  const { interview, option, invoiceNumber, payerPhone, referenceNote } = event;
  const { email: customerEmail, businessName } = await loadCustomerContext(
    interview.userId
  );
  const who = businessName ?? interview.websiteHost ?? "A customer";
  const details: EmailDetailRow[] = [
    { label: "Business", value: who },
    { label: "Customer email", value: customerEmail ?? "Unknown" },
    { label: "Proposal", value: option.scope.name },
    { label: "Deposit amount", value: formatHkd(DEPOSIT_HKD, "en") },
    { label: "Invoice reference", value: invoiceNumber },
    { label: "Phone / WhatsApp", value: payerPhone },
  ];
  if (referenceNote) {
    details.push({ label: "Customer transfer note", value: referenceNote });
  }
  await sendCustomEmail({
    kind: "operator_deposit_reported",
    locale: "en",
    to: operators,
    subject: `[Roald] Deposit marked paid: ${who} — ${invoiceNumber}`,
    preview: `${who} marked their HK$3,000 deposit paid (${invoiceNumber}).`,
    heading: "Deposit marked as paid",
    body: `${who} clicked "I have paid" for their ${formatHkd(DEPOSIT_HKD, "en")} deposit. Check your FPS/bank account for reference ${invoiceNumber}, then mark it paid in Ops.`,
    details,
    action: "Open interview in Ops",
    url: `${appUrl()}/ops/interviews/${interview.id}#choice`,
  });
};
